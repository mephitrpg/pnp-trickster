import { writePsdUint8Array, type Layer } from "ag-psd";
import { zipSync, strToU8 } from "fflate";

// Raster exports use the same physical page size as the PDF at print resolution.
const DPI = 300, SCALE = DPI / 72;
type RasterLayer = { name: string; x: number; y: number; canvas: OffscreenCanvas; hidden?: boolean };
type RasterPage = { layers: RasterLayer[] };
export class LayeredDocument {
  width: number; height: number; pages: RasterPage[] = [];
  cutGuides: OffscreenCanvas;
  guides: { location: number; direction: "vertical" | "horizontal" }[] = [];
  constructor(public points: number[]) {
    this.width = Math.round(points[0] * SCALE); this.height = Math.round(points[1] * SCALE);
    if (this.width > 30000 || this.height > 30000 || this.width * this.height > 100_000_000) throw new Error("LAYERED_PAGE_TOO_LARGE");
    this.cutGuides = new OffscreenCanvas(this.width, this.height);
  }
  page() {
    const page = { layers: [] };
    this.pages.push(page); return page;
  }
  card(page: RasterPage, x: number, y: number, w: number, h: number, bleed: number, bleedColor: string, image: OffscreenCanvas | null, rotated: boolean, face: string) {
    const left = Math.round(x * SCALE), top = Math.round((this.points[1] - y - h) * SCALE);
    const right = Math.round((x + w) * SCALE), bottom = Math.round((this.points[1] - y) * SCALE);
    const canvas = new OffscreenCanvas(Math.max(1, right - left), Math.max(1, bottom - top));
    const ctx = canvas.getContext("2d");
    if (bleed) { ctx.fillStyle = bleedColor; ctx.fillRect(0, 0, canvas.width, canvas.height); }
    const b = bleed * SCALE, cw = canvas.width - 2 * b, ch = canvas.height - 2 * b;
    ctx.save(); ctx.translate(b, b);
    if (!image) { ctx.fillStyle = "white"; ctx.fillRect(0, 0, cw, ch); }
    else if (!rotated) ctx.drawImage(image, 0, 0, cw, ch);
    else if (face === "front") { ctx.translate(cw, 0); ctx.rotate(Math.PI / 2); ctx.drawImage(image, 0, 0, ch, cw); }
    else { ctx.translate(0, ch); ctx.rotate(-Math.PI / 2); ctx.drawImage(image, 0, 0, ch, cw); }
    ctx.restore();
    page.layers.push({ name: `Card ${page.layers.length + 1} (${face})`, x: left, y: top, canvas });
    for (const value of [left + b, right - b]) this.guides.push({ location: value, direction: "vertical" });
    for (const value of [top + b, bottom - b]) this.guides.push({ location: value, direction: "horizontal" });
  }
  line(page: RasterPage, start: { x: number; y: number }, end: { x: number; y: number }, thickness: number, dashed = false) {
    const ctx = this.cutGuides.getContext("2d"); ctx.strokeStyle = dashed ? "#808080" : "#474747"; ctx.lineWidth = Math.max(1, thickness * SCALE);
    if (dashed) ctx.setLineDash([3 * SCALE, 3 * SCALE]);
    ctx.beginPath(); ctx.moveTo(start.x * SCALE, (this.points[1] - start.y) * SCALE); ctx.lineTo(end.x * SCALE, (this.points[1] - end.y) * SCALE); ctx.stroke(); ctx.setLineDash([]);
  }
  async save(format: "psd" | "ora") {
    const flat = new OffscreenCanvas(this.width, this.height), ctx = flat.getContext("2d");
    ctx.fillStyle = "white"; ctx.fillRect(0, 0, this.width, this.height);
    for (const layer of this.pages[0].layers) ctx.drawImage(layer.canvas, layer.x, layer.y);
    ctx.drawImage(this.cutGuides, 0, 0);
    const paper = new OffscreenCanvas(this.width, this.height); const p = paper.getContext("2d"); p.fillStyle = "white"; p.fillRect(0, 0, this.width, this.height);
    const imageData = (canvas: OffscreenCanvas) => canvas.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height);
    if (format === "psd") {
      const children: Layer[] = [{ name: "Paper", imageData: imageData(paper) }, ...this.pages.map((page, index) => ({ name: `Page ${index + 1}`, hidden: index > 0, opened: true, children: [
        ...page.layers.map(layer => ({ name: layer.name, left: layer.x, top: layer.y, imageData: imageData(layer.canvas) }))
      ] })), { name: "Cut and fold guides", imageData: imageData(this.cutGuides) }];
      const unique = [...new Map(this.guides.map(guide => [`${guide.direction}:${Math.round(guide.location * 32)}`, guide])).values()];
      return writePsdUint8Array({ width: this.width, height: this.height, imageData: imageData(flat), children, imageResources: { gridAndGuidesInformation: { guides: unique }, resolutionInfo: { horizontalResolution: DPI, verticalResolution: DPI, horizontalResolutionUnit: "PPI", verticalResolutionUnit: "PPI", widthUnit: "Inches", heightUnit: "Inches" } } });
    }
    const files: Record<string, Uint8Array> = { mimetype: strToU8("image/openraster") };
    const png = async (path: string, canvas: OffscreenCanvas) => { files[path] = new Uint8Array(await (await canvas.convertToBlob({ type: "image/png" })).arrayBuffer()); };
    await png("mergedimage.png", flat);
    await png("data/guides.png", this.cutGuides);
    await png("data/paper.png", paper);
    let xml = `<?xml version="1.0" encoding="UTF-8"?><image version="0.0.3" w="${this.width}" h="${this.height}" xres="${DPI}" yres="${DPI}" name="Cards"><stack>`;
    xml += `<layer name="Cut and fold guides" src="data/guides.png" x="0" y="0" opacity="1" visibility="visible" composite-op="svg:src-over"/>`;
    for (let i = 0; i < this.pages.length; i++) {
      const page = this.pages[i]; xml += `<stack name="Page ${i + 1}" visibility="${i ? "hidden" : "visible"}" opacity="1" composite-op="svg:src-over" isolation="isolate">`;
      const layers = page.layers.slice().reverse();
      for (let j = 0; j < layers.length; j++) { const layer = layers[j], path = `data/page${i}-layer${j}.png`; await png(path, layer.canvas); xml += `<layer name="${layer.name}" src="${path}" x="${layer.x}" y="${layer.y}" opacity="1" visibility="${layer.hidden ? "hidden" : "visible"}" composite-op="svg:src-over"/>`; }
      xml += "</stack>";
    }
    files["stack.xml"] = strToU8(xml + `<layer name="Paper" src="data/paper.png" x="0" y="0" opacity="1" visibility="visible" composite-op="svg:src-over"/></stack></image>`);
    return zipSync(files, { level: 0 });
  }
}

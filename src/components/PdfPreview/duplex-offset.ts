import { PDFDocument, PDFName, PDFNumber } from "../../../vendor/pdf-lib.esm.min.js";

export type DuplexOffset = { x: number; y: number };
const MM_TO_PT = 72 / 25.4;

/** Move even pages in millimetres, right/down as seen in the preview. */
export async function applyDuplexOffset(bytes: Uint8Array | ArrayBuffer, offset: DuplexOffset): Promise<Uint8Array> {
  if (!Number.isFinite(offset.x) || !Number.isFinite(offset.y)) throw new Error("Invalid duplex offset");
  const original = new Uint8Array(bytes);
  if (offset.x === 0 && offset.y === 0) return original;

  const pdf = await PDFDocument.load(original);
  for (let index = 1; index < pdf.getPageCount(); index += 2) {
    const page = pdf.getPage(index);
    const rotation = ((page.getRotation().angle % 360) + 360) % 360;
    const unit = page.node.lookupMaybe(PDFName.of("UserUnit"), PDFNumber)?.asNumber() ?? 1;
    if (rotation % 90 !== 0 || !Number.isFinite(unit) || unit <= 0) throw new Error("Invalid page geometry");
    const x = offset.x * MM_TO_PT / unit;
    const y = offset.y * MM_TO_PT / unit;
    // /Rotate changes the relationship between PDF coordinates and the visible axes.
    const [dx, dy] = rotation === 90 ? [y, x]
      : rotation === 180 ? [-x, y]
      : rotation === 270 ? [-y, -x] : [x, -y];
    page.translateContent(dx, dy);
  }
  return pdf.save();
}

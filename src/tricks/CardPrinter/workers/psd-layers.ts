import type { Layer, Psd } from "ag-psd";
import { psdCanvasFile, readPsdDocument } from "../../../utils/psd-image.ts";
import type { LayerVisibility, PsdLayerNode } from "../logic/psd-layers.ts";
import { drawDropShadows, releaseDropShadows } from "./psd-drop-shadow.ts";

export type OpenPsdRequest = { file: File };
export type OpenPsdResult = { source: File; layers: PsdLayerNode[]; approximate: boolean };
export type RenderPsdRequest = { documentId: string; file: File; visibility: LayerVisibility };

const blendModes: Record<string, GlobalCompositeOperation> = {
  normal: "source-over", "pass through": "source-over", darken: "darken", multiply: "multiply",
  "color burn": "color-burn", lighten: "lighten", screen: "screen", "color dodge": "color-dodge",
  "linear dodge": "lighter", overlay: "overlay", "soft light": "soft-light", "hard light": "hard-light",
  difference: "difference", exclusion: "exclusion", hue: "hue", saturation: "saturation", color: "color", luminosity: "luminosity",
};

export function psdLayerTree(layers: Layer[], parent = ""): PsdLayerNode[] {
  return layers.map((layer, index) => {
    const id = parent ? `${parent}/${index}` : String(index);
    return { id, name: layer.name || "", visible: !layer.hidden, ...(layer.children ? { children: psdLayerTree(layer.children, id) } : {}) };
  });
}

function approximateLayers(layers: Layer[]): boolean {
  return layers.some(layer => Boolean(layer.adjustment || layer.effects || layer.vectorMask || layer.blendMode && !blendModes[layer.blendMode]) || approximateLayers(layer.children || []));
}

function releasePsd(psd: Psd) {
  const release = (layers: Layer[]) => layers.forEach(layer => {
    releaseDropShadows(layer);
    for (const canvas of [layer.canvas, layer.mask?.canvas, layer.realMask?.canvas]) if (canvas) { canvas.width = 0; canvas.height = 0; }
    release(layer.children || []);
  });
  release(psd.children || []);
  if (psd.canvas) { psd.canvas.width = 0; psd.canvas.height = 0; }
}

export async function openPsd({ file }: OpenPsdRequest): Promise<OpenPsdResult> {
  const psd = await readPsdDocument(file, { skipLayerImageData: true });
  try {
    if (!psd.canvas) throw new Error("PSD has no composite image");
    return {
      source: await psdCanvasFile(psd.canvas as unknown as OffscreenCanvas, file),
      layers: psdLayerTree(psd.children || []),
      approximate: approximateLayers(psd.children || []),
    };
  } finally { releasePsd(psd); }
}

// Keep only the most recently edited document decoded, shared by all its copies.
let cached: { id: string; psd: Psd } | undefined;
export function releasePsdDocument({ documentId }: { documentId?: string }) {
  if (cached && (!documentId || cached.id === documentId)) { releasePsd(cached.psd); cached = undefined; }
}

function dispose(canvas: OffscreenCanvas) { canvas.width = 0; canvas.height = 0; }

function applyMask(canvas: OffscreenCanvas, layer: Layer) {
  const mask = layer.mask;
  if (!mask?.canvas || mask.disabled) return;
  const ctx = canvas.getContext("2d");
  const maskCanvas = new OffscreenCanvas(canvas.width, canvas.height);
  try {
    const maskCtx = maskCanvas.getContext("2d");
    const background = mask.defaultColor ?? 255;
    maskCtx.fillStyle = `rgb(${background} ${background} ${background})`;
    maskCtx.fillRect(0, 0, canvas.width, canvas.height);
    maskCtx.drawImage(mask.canvas, (mask.left || 0) + (mask.positionRelativeToLayer ? layer.left || 0 : 0), (mask.top || 0) + (mask.positionRelativeToLayer ? layer.top || 0 : 0));
    const image = maskCtx.getImageData(0, 0, canvas.width, canvas.height);
    const density = mask.userMaskDensity ?? 1;
    for (let i = 0; i < image.data.length; i += 4) image.data[i + 3] = 255 - (255 - image.data[i]) * density;
    maskCtx.putImageData(image, 0, 0);
    ctx.save();
    ctx.globalCompositeOperation = "destination-in";
    ctx.drawImage(maskCanvas, 0, 0);
    ctx.restore();
  } finally { dispose(maskCanvas); }
}

/** ag-psd returns the stack bottom first. Keep original indices as visibility keys. */
export function compositePsdLayers(psd: Psd, visibility: LayerVisibility): OffscreenCanvas {
  const render = (layers: Layer[], target: OffscreenCanvas, parent = "") => {
    const ctx = target.getContext("2d");
    for (let index = 0; index < layers.length; index++) {
      const layer = layers[index], id = parent ? `${parent}/${index}` : String(index);
      if (layer.clipping) continue;
      let next = index + 1;
      while (layers[next]?.clipping) next++;
      if (!(visibility[id] ?? !layer.hidden)) { index = next - 1; continue; }
      const opacity = layer.opacity ?? 1;
      const hasMask = layer.mask?.canvas && !layer.mask.disabled;
      // Pass-through groups blend their children directly with the backdrop.
      if (layer.children && layer.blendMode === "pass through" && opacity === 1 && (layer.fillOpacity ?? 1) === 1 && !hasMask && next === index + 1) {
        render(layer.children, target, id);
        continue;
      }
      const buffer = new OffscreenCanvas(psd.width, psd.height);
      try {
        const bufferCtx = buffer.getContext("2d");
        if (layer.children) render(layer.children, buffer, id);
        else if (layer.canvas) { drawDropShadows(bufferCtx, layer); bufferCtx.drawImage(layer.canvas, layer.left || 0, layer.top || 0); }
        applyMask(buffer, layer);
        if (next > index + 1) {
          const base = new OffscreenCanvas(psd.width, psd.height);
          try {
            base.getContext("2d").drawImage(buffer, 0, 0);
            // Blend on opaque base colors, then restore its alpha once for the whole stack.
            const colors = bufferCtx.getImageData(0, 0, psd.width, psd.height);
            for (let pixel = 3; pixel < colors.data.length; pixel += 4) colors.data[pixel] = 255;
            bufferCtx.putImageData(colors, 0, 0);
            for (let clipped = index + 1; clipped < next; clipped++) {
              const entry = layers[clipped], clippedId = parent ? `${parent}/${clipped}` : String(clipped);
              if (!(visibility[clippedId] ?? !entry.hidden)) continue;
              const clippedCanvas = new OffscreenCanvas(psd.width, psd.height);
              try {
                const clippedCtx = clippedCanvas.getContext("2d");
                if (entry.children) render(entry.children, clippedCanvas, clippedId);
                else if (entry.canvas) { drawDropShadows(clippedCtx, entry); clippedCtx.drawImage(entry.canvas, entry.left || 0, entry.top || 0); }
                applyMask(clippedCanvas, entry);
                bufferCtx.save();
                bufferCtx.globalAlpha = (entry.opacity ?? 1) * (entry.fillOpacity ?? 1);
                bufferCtx.globalCompositeOperation = blendModes[entry.blendMode] || "source-over";
                bufferCtx.drawImage(clippedCanvas, 0, 0);
                bufferCtx.restore();
              } finally { dispose(clippedCanvas); }
            }
            bufferCtx.globalCompositeOperation = "destination-in";
            bufferCtx.drawImage(base, 0, 0);
          } finally { dispose(base); }
        }
        ctx.save();
        ctx.globalAlpha = opacity * (layer.fillOpacity ?? 1);
        ctx.globalCompositeOperation = blendModes[layer.blendMode] || "source-over";
        ctx.drawImage(buffer, 0, 0);
        ctx.restore();
      } finally { dispose(buffer); }
      index = next - 1;
    }
  };
  const canvas = new OffscreenCanvas(psd.width, psd.height);
  try { render(psd.children || [], canvas); return canvas; }
  catch (error) { dispose(canvas); throw error; }
}

export async function renderPsd({ documentId, file, visibility }: RenderPsdRequest): Promise<File> {
  if (cached?.id !== documentId) {
    releasePsdDocument({});
    cached = { id: documentId, psd: await readPsdDocument(file, { skipCompositeImageData: true }) };
  }
  const canvas = compositePsdLayers(cached.psd, visibility);
  try { return await psdCanvasFile(canvas, file); }
  finally { dispose(canvas); }
}

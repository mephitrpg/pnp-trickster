import { prepareWorkerImage } from "../../../utils/prepare-worker-image.ts";
import { isPsdFile, preparePsdImage } from "../../../utils/psd-image.ts";
import { openPsd, renderPsd, releasePsdDocument } from "./psd-layers.ts";

export type ThumbnailRequest = {
  source: Blob; columns?: number; rows?: number;
  rects?: Array<{ x: number; y: number; width: number; height: number }> | null;
  tiles?: Blob[] | null;
};

const MAX_SIDE = 320;
async function thumbnail(bitmap: ImageBitmap, x = 0, y = 0, width = bitmap.width, height = bitmap.height) {
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
  try {
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Unable to create card thumbnail");
    context.drawImage(bitmap, x, y, width, height, 0, 0, canvas.width, canvas.height);
    return await canvas.convertToBlob({ type: "image/png" });
  } finally { canvas.width = 0; canvas.height = 0; }
}

/** One decode per grid, or per rectified tile. Never decode the sheet for every card. */
export async function thumbnails({ source, columns = 1, rows = 1, rects, tiles }: ThumbnailRequest): Promise<Blob[]> {
  const result: Blob[] = [];
  if (tiles?.length) {
    for (const tile of tiles) {
      const bitmap = await createImageBitmap(tile);
      try { result.push(await thumbnail(bitmap)); }
      finally { bitmap.close(); }
    }
    return result;
  }
  const bitmap = await createImageBitmap(source);
  try {
    const width = Math.floor(bitmap.width / columns), height = Math.floor(bitmap.height / rows);
    for (let index = 0; index < columns * rows; index++) {
      const bounds = rects?.[index] || { x: index % columns * width, y: Math.floor(index / columns) * height, width, height };
      result.push(await thumbnail(bitmap, bounds.x, bounds.y, bounds.width, bounds.height));
    }
    return result;
  } finally { bitmap.close(); }
}

export const imageOperations = {
  prepare: (file: File) => isPsdFile(file) ? preparePsdImage(file) : prepareWorkerImage(file),
  thumbnails,
  openPsd,
  renderPsd,
  releasePsdDocument,
};

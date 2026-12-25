import type { Psd, ReadOptions } from "ag-psd";

export const isPsdFile = (file: File): boolean => /\.psd$/i.test(file.name) || ["image/vnd.adobe.photoshop", "image/psd", "image/x-psd", "application/psd", "application/x-photoshop"].includes(file.type.toLowerCase());

export async function readPsdDocument(file: Blob, options: ReadOptions = {}): Promise<Psd> {
  const { initializeCanvas, readPsd } = await import("ag-psd");
  initializeCanvas(
    (width, height) => new OffscreenCanvas(width, height) as unknown as HTMLCanvasElement,
    (width, height) => new ImageData(width, height)
  );
  return readPsd(await file.arrayBuffer(), {
    skipThumbnail: true,
    skipLinkedFilesData: true,
    imageResourcesWhitelist: [],
    ...options,
  });
}

export async function psdCanvasFile(canvas: OffscreenCanvas, file: File): Promise<File> {
  const blob = await canvas.convertToBlob({ type: "image/png" });
  return new File([blob], file.name.replace(/(?:\.psd)?$/i, ".png"), { type: "image/png", lastModified: file.lastModified });
}

/** Use the saved composite so masks, effects and layer visibility match Photoshop. */
export async function preparePsdImage(file: File): Promise<File> {
  const psd = await readPsdDocument(file, { skipLayerImageData: true });
  const canvas = psd.canvas as unknown as OffscreenCanvas | undefined;
  if (!canvas) throw new Error("PSD has no composite image");
  try {
    return await psdCanvasFile(canvas, file);
  } finally { canvas.width = 0; canvas.height = 0; }
}

export const DEFAULT_CROP_DPI = 300;
export function cropImageSize(pixelWidth: number, pixelHeight: number, dpi: { x: number; y: number } | null | undefined, widthMm: number, heightMm: number) {
  return { width: pixelWidth / (dpi?.x || DEFAULT_CROP_DPI) * 25.4 / widthMm, height: pixelHeight / (dpi?.y || DEFAULT_CROP_DPI) * 25.4 / heightMm };
}

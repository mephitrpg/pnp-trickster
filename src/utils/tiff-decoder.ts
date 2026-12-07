import UTIF from "../../vendor/utif/UTIF.mjs";

export function decodeTiff(bytes: ArrayBuffer) {
  const pages = UTIF.decode(bytes);
  if (!pages.length) throw new Error("Invalid TIFF file");
  const page = pages[0];
  UTIF.decodeImage(bytes, page);
  return { width: page.width, height: page.height, pixels: new Uint8ClampedArray(UTIF.toRGBA8(page)) };
}

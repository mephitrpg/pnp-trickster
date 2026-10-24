export async function prepareWorkerImage(file: File): Promise<File> {
  if (!(["image/tiff", "image/tif"].includes(file.type.toLowerCase()) || /\.tiff?$/i.test(file.name))) return file;
  const decoder = (self as unknown as { UTIF: Window["UTIF"] }).UTIF;
  const bytes = await file.arrayBuffer();
  const pages = decoder.decode(bytes);
  if (!pages.length) throw new Error("Invalid TIFF file");
  decoder.decodeImage(bytes, pages[0]);
  const canvas = new OffscreenCanvas(pages[0].width, pages[0].height);
  try {
    const context = canvas.getContext("2d");
    if (!context) throw new Error("TIFF conversion failed");
    context.putImageData(new ImageData(new Uint8ClampedArray(decoder.toRGBA8(pages[0])), canvas.width, canvas.height), 0, 0);
    const blob = await canvas.convertToBlob({ type: "image/png" });
    return new File([blob], file.name.replace(/\.tiff?$/i, ".png"), { type: "image/png" });
  } finally { canvas.width = 0; canvas.height = 0; }
}

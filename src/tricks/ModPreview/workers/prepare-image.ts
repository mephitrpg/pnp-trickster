import { decodeTiff } from "../../../utils/tiff-decoder";

export async function prepareWorkerImage(file: File): Promise<File> {
  if (!(["image/tiff", "image/tif"].includes(file.type.toLowerCase()) || /\.tiff?$/i.test(file.name))) return file;
  const bytes = await file.arrayBuffer();
  const image = decodeTiff(bytes);
  const canvas = new OffscreenCanvas(image.width, image.height);
  try {
    const context = canvas.getContext("2d");
    if (!context) throw new Error("TIFF conversion failed");
    context.putImageData(new ImageData(image.pixels, canvas.width, canvas.height), 0, 0);
    const blob = await canvas.convertToBlob({ type: "image/png" });
    return new File([blob], file.name.replace(/\.tiff?$/i, ".png"), { type: "image/png" });
  } finally { canvas.width = 0; canvas.height = 0; }
}

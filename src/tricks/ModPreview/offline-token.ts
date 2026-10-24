import { prepareWorkerImage } from "./workers/prepare-image";
import type { Axes } from "./model";
import { tokenContour } from "./token-contour";
import { readRawTexture } from "./raw-texture";

export type OfflineToken = { units: (number | null)[]; simplifiedUnits?: (number | null)[]; contourPixels: { width: number; height: number }; sampleWidth: number; sampleHeight: number; source?: "image" | "rawt"; rawFallback?: boolean };
export type TokenGeometrySettings = { thickness?: number; scale: Axes; standUp?: boolean; mergeDistance?: number };

// Independent bounds calculation. The installed model importer normalizes the
// source rectangle to 14 square game units, retaining its aspect ratio, and
// generates token contours from fully opaque pixels. No game code is bundled.
// Contour simplification and GPU mipmap differences make these estimates.
export function estimateTokenBounds(data: Uint8ClampedArray, width: number, height: number, aspect: number, settings: TokenGeometrySettings): OfflineToken {
  let left = width, right = -1, top = height, bottom = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (data[(y * width + x) * 4 + 3] !== 255) continue;
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  if (right < left || bottom < top || !(aspect > 0)) throw new Error("mpOfflineNoContour");
  let contourPixels = { width: right - left + 1, height: bottom - top + 1 };
  let simplifiedPixels: { width: number; height: number } | undefined;
  // Fully opaque rectangles use the non-alpha token path. Other images are
  // bounded by generated vertices, not the outer edges of occupied pixels.
  const hasTransparency = data.some((value, index) => index % 4 === 3 && value !== 255);
  if (hasTransparency) {
    const vertices = tokenContour(data, width, height, Math.max(0, settings.mergeDistance ?? 0));
    if (vertices.length < 3) throw new Error("mpOfflineNoContour");
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [x, y] of vertices) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
    simplifiedPixels = { width: maxX - minX, height: maxY - minY };
    // Texture resampling changes which corner survives distance reduction. Keep
    // the unsimplified vertex envelope as the main estimate, and expose the
    // reduction result for comparison rather than silently trusting unstable tips.
    contourPixels = { width: right - left, height: bottom - top };
    if (!contourPixels.width || !contourPixels.height) throw new Error("mpOfflineNoContour");
  }
  const baseWidth = Math.sqrt(14 * aspect) * contourPixels.width / width;
  const baseDepth = Math.sqrt(14 / aspect) * contourPixels.height / height;
  const thickness = typeof settings.thickness === "number" && Number.isFinite(settings.thickness) && settings.thickness >= 0 ? settings.thickness : null;
  const scale = settings.scale.map(Math.abs);
  // Root rotation is excluded, just as with normalized runtime bounds. StandUp
  // rotates the generated mesh inside the object before root scale is applied.
  const units = settings.standUp
    ? [baseWidth * scale[0], thickness === null ? null : thickness * scale[2], baseDepth * scale[1]]
    : [baseWidth * scale[0], baseDepth * scale[2], thickness === null ? null : thickness * scale[1]];
  const simplifiedUnits = simplifiedPixels ? settings.standUp
    ? [Math.sqrt(14 * aspect) * simplifiedPixels.width / width * scale[0], thickness === null ? null : thickness * scale[2], Math.sqrt(14 / aspect) * simplifiedPixels.height / height * scale[1]]
    : [Math.sqrt(14 * aspect) * simplifiedPixels.width / width * scale[0], Math.sqrt(14 / aspect) * simplifiedPixels.height / height * scale[2], thickness === null ? null : thickness * scale[1]] : undefined;
  return { units, simplifiedUnits, contourPixels, sampleWidth: width, sampleHeight: height };
}

export async function loadOfflineToken(file: File | undefined, settings: TokenGeometrySettings, rawFile?: File): Promise<OfflineToken> {
  const texture = await loadTokenPixels(file, rawFile, settings);
  const bounds = estimateTokenBounds(texture.data, texture.width, texture.height, texture.aspect, settings);
  return { ...bounds, units: texture.source === "rawt" ? bounds.simplifiedUnits || bounds.units : bounds.units, source: texture.source, rawFallback: texture.rawFallback };
}

export async function loadTokenPixels(file: File | undefined, rawFile?: File, settings?: TokenGeometrySettings) {
  if (rawFile) {
    try {
      const texture = readRawTexture(await rawFile.arrayBuffer());
      if (settings) estimateTokenBounds(texture.data, texture.width, texture.height, texture.aspect, settings);
      return { ...texture, source: "rawt" as const, rawFallback: false };
    } catch { /* Unsupported/stale RAWT files retain an explicitly labeled image estimate. */ }
  }
  if (!file) throw new Error("mpOfflineMissingShape");
  const source = await prepareWorkerImage(file);
  const bitmap = await createImageBitmap(source);
  const canvas = new OffscreenCanvas(1, 1);
  try {
    let width = bitmap.width, height = bitmap.height;
    // Match the token importer's outline-resolution cap. Keeping the original
    // aspect ratio avoids changing physical size when pixel resolution changes.
    while (width > 1024 && height > 1024) { width = Math.floor(width / 2); height = Math.floor(height / 2); }
    canvas.width = width; canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("mpOfflineNoContour");
    context.drawImage(bitmap, 0, 0, width, height);
    return { data: context.getImageData(0, 0, width, height).data, width, height, aspect: bitmap.width / bitmap.height, source: "image" as const, rawFallback: !!rawFile };
  } finally { bitmap.close(); canvas.width = 0; canvas.height = 0; }
}

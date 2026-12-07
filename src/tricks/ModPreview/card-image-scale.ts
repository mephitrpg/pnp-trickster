import type { Axes } from "./model";
import type { ImageSize } from "./token-image-scale";

// Standard rectangular TTS card mesh, calibrated from the normalized visual
// bounds of ENTROPY's Missions deck and checked against two other decks.
// CardManager adapts X by the cell aspect * 1.4286. Custom/DLC meshes may vary.
const CARD_WIDTH = 2.143731395155301;
const CARD_HEIGHT = 3.06247351356892;
const ASPECT_MULTIPLIER = 1.4286;

export function offlineCardUnits(pixels: ImageSize, columns: number, rows: number, scale: Axes): ImageSize | null {
  if (![pixels.width, pixels.height, columns, rows, Math.abs(scale[0]), Math.abs(scale[2])].every(n => Number.isFinite(n) && n > 0)) return null;
  const aspect = (pixels.width / columns) / (pixels.height / rows);
  return {
    width: CARD_WIDTH * aspect * ASPECT_MULTIPLIER * Math.abs(scale[0]),
    height: CARD_HEIGHT * Math.abs(scale[2]),
  };
}

// The source bitmap supplies only the per-card aspect ratio. Its DPI never
// participates in this object-size calculation.
export function offlineCardReference(pixels: ImageSize, columns: number, rows: number, scale: Axes, mmPerUnit: number): ImageSize | null {
  const units = offlineCardUnits(pixels, columns, rows, scale);
  if (!units || !(mmPerUnit > 0 && Number.isFinite(mmPerUnit))) return null;
  return { width: units.width * mmPerUnit, height: units.height * mmPerUnit };
}

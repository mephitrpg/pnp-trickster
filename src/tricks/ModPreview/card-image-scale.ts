import type { Axes } from "./model";
import type { ImageSize } from "./token-image-scale";

// Standard rectangular card mesh bounds from the locally installed assets.
// CardManager adapts only X by (sheet aspect / grid aspect) * 1.4286.
// These are estimates: scripts and custom/DLC card meshes may alter the result.
const CARD_WIDTH = 2.1437315940856934;
const CARD_HEIGHT = 3.0624735355377197;
const ASPECT_MULTIPLIER = 1.4286;

export function offlineCardReference(pixels: ImageSize, columns: number, rows: number, scale: Axes, mmPerUnit: number): ImageSize | null {
  if (![pixels.width, pixels.height, columns, rows, mmPerUnit, Math.abs(scale[0]), Math.abs(scale[2])].every(n => Number.isFinite(n) && n > 0)) return null;
  const aspect = (pixels.width / columns) / (pixels.height / rows);
  return {
    width: CARD_WIDTH * aspect * ASPECT_MULTIPLIER * Math.abs(scale[0]) * mmPerUnit,
    height: CARD_HEIGHT * Math.abs(scale[2]) * mmPerUnit,
  };
}

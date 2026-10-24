import { measuredPrintDimensions, type TtsMeasurement } from "./measurements";
import type { OfflineToken } from "./offline-token";

export type ImageSize = { width: number; height: number };

export function tokenImageSourceReference(source: ImageSize, mmPerUnit: number): ImageSize | null {
  const aspect = source.width / source.height;
  if (!(aspect > 0 && Number.isFinite(aspect) && mmPerUnit > 0 && Number.isFinite(mmPerUnit))) return null;
  return { width: Math.sqrt(14 * aspect) * mmPerUnit, height: Math.sqrt(14 / aspect) * mmPerUnit };
}

export function tokenImageScalePercent(target: ImageSize, reference: ImageSize) {
  const percent = target.width / reference.width * 100;
  return Number.isFinite(percent) && percent > 0 ? percent : null;
}

export function tokenImageScaleReference({ runtime, calibrated, offline, standUp, mmPerUnit }: {
  runtime?: TtsMeasurement; calibrated?: TtsMeasurement; offline?: OfflineToken; standUp?: boolean; mmPerUnit: number;
}) {
  // Captured and offline bounds already include the object's JSON scale.
  const captured = runtime || (offline?.source === "rawt" ? undefined : calibrated);
  const units = captured ? measuredPrintDimensions(captured, 1).units : offline?.units;
  const width = units?.[0];
  const height = units?.[standUp ? 2 : 1];
  if (!(width > 0 && height > 0 && mmPerUnit > 0)) return null;
  const size: ImageSize = { width: width * mmPerUnit, height: height * mmPerUnit };
  return Object.values(size).every(Number.isFinite) ? size : null;
}

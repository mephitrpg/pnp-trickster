/** Removes insignificant floating-point noise while preserving useful precision. */
export function stabilizeNumber(value: number) {
  return Math.round(value * 1_000_000_000) / 1_000_000_000;
}

/** Removes the tiny floating-point error commonly found in image DPI metadata. */
export function normalizeDpi(value: number) {
  const stableValue = stabilizeNumber(value);
  const nearestInteger = Math.round(stableValue);
  return Number.isFinite(stableValue) && Math.abs(stableValue - nearestInteger) < 0.001 ? nearestInteger : stableValue;
}

import type { Axes, ModelReference } from "./model";

// Multipliers of the selected TTS mesh's bounds, before any attachment or
// script changes. The mesh's base dimensions are not stored in a save file.
export function surfaceMeshFactors(ref: Pick<ModelReference, "surfaceKind" | "scale" | "tileThickness" | "tileStretch" | "tableKind">, width: number, height: number): Axes | null {
  if (!(width > 0 && height > 0 && Number.isFinite(width) && Number.isFinite(height))) return null;
  const aspect = width / height;
  const scale = ref.scale.map(Math.abs);
  if (ref.surfaceKind === "tile") {
    if (ref.tileStretch === undefined || ref.tileThickness === undefined || !(ref.tileThickness >= 0)) return null;
    return [(ref.tileStretch ? aspect : 1) * scale[0], 5 * ref.tileThickness * scale[1], scale[2]];
  }
  if (ref.surfaceKind === "board") {
    const tableFactor = ref.tableKind === "Table_RPG" ? 1.4 : ref.tableKind === "Table_Custom" ? 1.6 : ref.tableKind === "Table_Circular" ? 1.2 : 1;
    return [aspect * tableFactor * scale[0], tableFactor * scale[1], tableFactor * scale[2]];
  }
  return null;
}

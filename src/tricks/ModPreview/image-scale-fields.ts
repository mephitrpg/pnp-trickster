import { evaluateDimension } from "./arithmetic";

export type ImageSize = { width: number; height: number };
export type ScaleField = "widthMm" | "heightMm" | "widthInch" | "heightInch";
export type ScaleFields = Record<ScaleField, string>;
const inputValue = (value: number) => String(Number(value.toPrecision(12)));

export function imageScaleFields(size: ImageSize): ScaleFields {
  return { widthMm: inputValue(size.width), heightMm: inputValue(size.height), widthInch: inputValue(size.width / 25.4), heightInch: inputValue(size.height / 25.4) };
}

export function scaleFieldDimension(field: ScaleField, draft: string) {
  const value = evaluateDimension(draft);
  return value === null ? null : value * (field.endsWith("Inch") ? 25.4 : 1);
}

export function updateImageScaleFields(previous: ScaleFields, field: ScaleField, draft: string, proportions: ImageSize, keepProportions = false): ScaleFields {
  const mm = scaleFieldDimension(field, draft);
  if (mm === null || !Number.isFinite(mm)) return { ...previous, [field]: draft };
  if (!keepProportions) {
    const width = field.startsWith("width");
    return { ...previous, [width ? "widthMm" : "heightMm"]: inputValue(mm), [width ? "widthInch" : "heightInch"]: inputValue(mm / 25.4), [field]: draft };
  }
  const size = field.startsWith("width")
    ? { width: mm, height: mm / proportions.width * proportions.height }
    : { width: mm / proportions.height * proportions.width, height: mm };
  return { ...imageScaleFields(size), [field]: draft };
}

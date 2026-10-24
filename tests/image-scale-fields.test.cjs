const assert = require("node:assert/strict");
const test = require("node:test");
const { importTypeScript } = require("./load-typescript.cjs");

test("modal starts at image print dimensions and converts both axes to inches", async () => {
  const { imageScaleFields } = await importTypeScript("../src/tricks/ModPreview/image-scale-fields.ts");
  assert.deepEqual(imageScaleFields({ width: 50.8, height: 25.4 }), { widthMm: "50.8", heightMm: "25.4", widthInch: "2", heightInch: "1" });
});

test("every input synchronizes mm, inches and proportions while retaining the active formula", async () => {
  const { imageScaleFields, updateImageScaleFields, scaleFieldDimension } = await importTypeScript("../src/tricks/ModPreview/image-scale-fields.ts");
  const size = { width: 50.8, height: 25.4 };
  const initial = imageScaleFields(size);
  const target = { widthMm: "101.6", heightMm: "50.8", widthInch: "4", heightInch: "2" };
  for (const [field, formula] of [["widthMm", "50,8 * 2"], ["heightMm", "25.4 + 25.4"], ["widthInch", "(2 + 2)"], ["heightInch", "4 / 2"]]) {
    const fields = updateImageScaleFields(initial, field, formula, size, true);
    assert.deepEqual(fields, { ...target, [field]: formula });
    assert.equal(scaleFieldDimension(field, fields[field]), field.startsWith("width") ? 101.6 : 50.8);
    assert.deepEqual(updateImageScaleFields(initial, field, "1 /", size, true), { ...initial, [field]: "1 /" });
  }
});

test("dimensions are independent by default while units stay synchronized", async () => {
  const { imageScaleFields, updateImageScaleFields } = await importTypeScript("../src/tricks/ModPreview/image-scale-fields.ts");
  const size = { width: 50.8, height: 25.4 };
  const initial = imageScaleFields(size);
  for (const [field, formula] of [["widthMm", "50.8 * 2"], ["widthInch", "2 * 2"], ["heightMm", "25.4 * 2"], ["heightInch", "1 + 1"]]) {
    const width = field.startsWith("width");
    const target = width ? { widthMm: "101.6", widthInch: "4" } : { heightMm: "50.8", heightInch: "2" };
    assert.deepEqual(updateImageScaleFields(initial, field, formula, size), { ...initial, ...target, [field]: formula });
    assert.deepEqual(updateImageScaleFields(initial, field, "1 /", size), { ...initial, [field]: "1 /" });
  }
});

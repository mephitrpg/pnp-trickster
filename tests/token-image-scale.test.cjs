const assert = require("node:assert/strict");
const test = require("node:test");
const { importTypeScript } = require("./load-typescript.cjs");

test("scale reference uses already-scaled mesh bounds and the selected unit multiplier", async () => {
  const { tokenImageScaleReference } = await importTypeScript("../src/tricks/ModPreview/token-image-scale.ts");
  const runtime = { scale: { x: 2, y: 3, z: 4 }, size: { x: 2, y: .3, z: 4 } };
  const reference = tokenImageScaleReference({ runtime, mmPerUnit: 25.4 });
  assert.deepEqual(reference, { width: 50.8, height: 101.6 });
  assert.equal(25.4 / reference.width * 100, 50);
  assert.deepEqual(tokenImageScaleReference({ runtime, mmPerUnit: 10 }), { width: 20, height: 40 });
  assert.deepEqual(tokenImageScaleReference({ runtime, mmPerUnit: 10, standUp: true }), { width: 20, height: 3 });
});

test("reference selects the same geometry source as the token dimensions table", async () => {
  const { tokenImageScaleReference: reference } = await importTypeScript("../src/tricks/ModPreview/token-image-scale.ts");
  const calibrated = { size: { x: 2, y: .2, z: 3 } };
  const offline = { units: [4, 5, .4] };
  assert.deepEqual(reference({ calibrated, offline, mmPerUnit: 10 }), { width: 20, height: 30 });
  assert.deepEqual(reference({ calibrated, offline: { ...offline, source: "rawt" }, mmPerUnit: 10 }), { width: 40, height: 50 });
  assert.deepEqual(reference({ offline, mmPerUnit: 10, standUp: true }), { width: 40, height: 4 });
  assert.equal(reference({ mmPerUnit: 25.4 }), null);
  assert.equal(reference({ offline: { units: [null, 5, .4] }, mmPerUnit: 25.4 }), null);
  assert.equal(reference({ offline, mmPerUnit: Infinity }), null);
});

test("card dimensions set the scale from the card width", async () => {
  const { tokenImageScalePercent, tokenImageSourceReference } = await importTypeScript("../src/tricks/ModPreview/token-image-scale.ts");
  const reference = tokenImageSourceReference({ width: 2, height: 1 }, 25.4);
  assert.deepEqual(reference, { width: Math.sqrt(28) * 25.4, height: Math.sqrt(7) * 25.4 });
  assert.equal(tokenImageScalePercent({ width: reference.width / 2, height: reference.height / 2 }, reference), 50);
  assert.equal(tokenImageScalePercent({ width: 1, height: 1 }, { width: 0, height: 1 }), null);
});

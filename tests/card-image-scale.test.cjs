const assert = require("node:assert/strict");
const test = require("node:test");
const { importTypeScript } = require("./load-typescript.cjs");

test("offline card scale uses grid aspect and object scale without captured measurements", async () => {
  const { offlineCardReference, offlineCardUnits } = await importTypeScript("../src/tricks/ModPreview/card-image-scale.ts");
  const { tokenImageScalePercent } = await importTypeScript("../src/tricks/ModPreview/token-image-scale.ts");
  // A 5 x 7 sheet containing 750 x 1050 px cards at 300 DPI.
  const reference = offlineCardReference({ width: 3750, height: 7350 }, 5, 7, [2.14, 1, 2.14], 25.4);
  assert.deepEqual(offlineCardUnits({ width: 3750, height: 7350 }, 5, 7, [2.14, 1, 2.14]), { width: reference.width / 25.4, height: reference.height / 25.4 });
  assert.ok(Math.abs(reference.width - 65.499) < .01);
  assert.ok(Math.abs(reference.height - 91.699) < .01);
  const percent = tokenImageScalePercent({ width: 63.5, height: 88.9 }, reference);
  assert.ok(Math.abs(percent - 96.949) < .001);
  assert.deepEqual(reference, offlineCardReference({ width: 750, height: 1050 }, 1, 1, [2.14, 1, 2.14], 25.4));
  const doubled = offlineCardReference({ width: 3750, height: 7350 }, 5, 7, [4.28, 1, 4.28], 25.4);
  assert.equal(tokenImageScalePercent({ width: 63.5, height: 88.9 }, doubled), percent / 2);
  assert.equal(offlineCardReference({ width: 750, height: 1050 }, 0, 1, [1, 1, 1], 25.4), null);
});

test("Mission Card 1527cf retains its deck scale and estimates 41 x 63 mm", async () => {
  const { offlineCardReference } = await importTypeScript("../src/tricks/ModPreview/card-image-scale.ts");
  const dimensions = offlineCardReference({ width: 3388, height: 1488 }, 7, 2, [1.47006345, 1, 1.47006345], 25.4);
  assert.ok(dimensions);
  assert.ok(Math.abs(dimensions.width - 41) < .05);
  assert.ok(Math.abs(dimensions.height - 63) < .05);
});

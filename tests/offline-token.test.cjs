const assert = require("node:assert/strict");
const test = require("node:test");
const { importTypeScript } = require("./load-typescript.cjs");
const pixels = (w, h, opaque) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[(y * w + x) * 4 + 3] = opaque(x, y);
  return data;
};

test("offline token bounds use the opaque contour and JSON scale instead of image DPI", async () => {
  const { estimateTokenBounds } = await importTypeScript("../src/tricks/ModPreview/offline-token.ts");
  const settings = { scale: [2, 3, 4], thickness: .2 };
  const result = estimateTokenBounds(pixels(10, 10, (x, y) => x >= 2 && x < 8 && y >= 1 && y < 9 ? 255 : 254), 10, 10, 1, settings);
  assert.deepEqual(result.contourPixels, { width: 5, height: 7 });
  [Math.sqrt(14) * .5 * 2, Math.sqrt(14) * .7 * 4, .2 * 3].forEach((expected, i) => assert.ok(Math.abs(result.units[i] - expected) < 1e-12));
  const larger = estimateTokenBounds(pixels(20, 20, (x, y) => x >= 4 && x < 16 && y >= 2 && y < 18 ? 255 : 0), 20, 20, 1, settings);
  assert.deepEqual(larger.contourPixels, { width: 11, height: 15 });
  // Pixel centers approach the continuous contour as resolution increases.
  assert.ok(larger.units[0] > result.units[0]);
  assert.equal(larger.units[2], result.units[2]);
});
test("offline token bounds preserve image aspect, standing orientation and missing thickness", async () => {
  const { estimateTokenBounds } = await importTypeScript("../src/tricks/ModPreview/offline-token.ts");
  const data = pixels(20, 10, () => 255);
  const flat = estimateTokenBounds(data, 20, 10, 2, { scale: [1, 1, 1] });
  assert.deepEqual(flat.units, [Math.sqrt(28), Math.sqrt(7), null]);
  const standing = estimateTokenBounds(data, 20, 10, 2, { scale: [-2, 3, 4], thickness: .1, standUp: true });
  assert.deepEqual(standing.units, [Math.sqrt(28) * 2, .4, Math.sqrt(7) * 3]);
  assert.throws(() => estimateTokenBounds(pixels(2, 2, () => 254), 2, 2, 1, { scale: [1, 1, 1] }), /mpOfflineNoContour/);
});

test("contour reduction honors merge distance and keeps disconnected islands in the bounds", async () => {
  const { tokenContour } = await importTypeScript("../src/tricks/ModPreview/token-contour.ts");
  const data = pixels(50, 50, (x, y) => (x >= 2 && x < 20 && y >= 2 && y < 20) || (x >= 30 && x < 45 && y >= 30 && y < 45) ? 255 : 0);
  const contour = tokenContour(data, 50, 50, 3);
  assert.equal(Math.min(...contour.map(p => p[0])), 2);
  assert.equal(Math.max(...contour.map(p => p[0])), 44);
  const triangle = pixels(50, 50, (x, y) => x >= 5 && x <= 40 && y >= 5 && y <= x ? 255 : 0);
  const full = tokenContour(triangle, 50, 50, 0);
  const reduced = tokenContour(triangle, 50, 50, 100);
  assert.ok(full.length > reduced.length);
});

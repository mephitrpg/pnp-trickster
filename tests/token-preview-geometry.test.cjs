const assert = require("node:assert/strict");
const test = require("node:test");
const { importTypeScript } = require("./load-typescript.cjs");

test("token sides project the image contour through the whole thickness", async () => {
  const { tokenPreviewGeometry } = await importTypeScript("../src/tricks/ModPreview/token-preview-geometry.ts");
  const width = 8, height = 6, pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 1; y < 5; y++) for (let x = 2; x < 7; x++) pixels[(y * width + x) * 4 + 3] = 255;
  const geometry = tokenPreviewGeometry(pixels, width, height);
  try {
    const position = geometry.getAttribute("position"), uv = geometry.getAttribute("uv");
    const sides = geometry.groups.filter(group => group.materialIndex === 1);
    assert.ok(sides.length);
    const depths = new Map();
    for (const group of sides) for (let i = group.start; i < group.start + group.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      const px = Math.floor(uv.getX(i) * width), py = Math.floor(uv.getY(i) * height);
      assert.equal(pixels[((height - 1 - py) * width + px) * 4 + 3], 255, "side samples an opaque contour pixel");
      const key = `${x},${y},${uv.getX(i)},${uv.getY(i)}`, values = depths.get(key) || new Set();
      values.add(z); depths.set(key, values);
    }
    assert.ok([...depths.values()].every(values => values.has(0) && values.has(1)));
    assert.ok(new Set([...depths.keys()]).size > 1, "different contour points sample different parts of the image");
  } finally { geometry.dispose(); }
});

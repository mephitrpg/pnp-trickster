const assert = require("node:assert/strict");
const test = require("node:test");
const { importTypeScript } = require("./load-typescript.cjs");
const modulePromise = importTypeScript("../src/tricks/ModPreview/token-stl.ts");

function pixels(width, height, alpha) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data[(y * width + x) * 4 + 3] = alpha(x, y);
  return data;
}

function inspect(buffer, touchingShells = false) {
  const view = new DataView(buffer), count = view.getUint32(80, true);
  assert.equal(buffer.byteLength, 84 + count * 50);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity], edges = new Map();
  let volume = 0;
  for (let i = 0; i < count; i++) {
    const vertices = Array.from({ length: 3 }, (_, j) => Array.from({ length: 3 }, (_, k) => view.getFloat32(84 + i * 50 + 12 + j * 12 + k * 4, true)));
    for (const vertex of vertices) vertex.forEach((value, k) => { min[k] = Math.min(min[k], value); max[k] = Math.max(max[k], value); });
    const [a, b, c] = vertices;
    volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    for (let j = 0; j < 3; j++) {
      const key = [vertices[j].join(","), vertices[(j + 1) % 3].join(",")].sort().join("|");
      edges.set(key, (edges.get(key) || 0) + 1);
    }
  }
  for (const count of edges.values()) {
    if (touchingShells) assert.equal(count % 2, 0, "touching closed shells have paired edge incidences");
    else assert.equal(count, 2, "every mesh edge has two incident triangles");
  }
  return { size: max.map((value, i) => value - min[i]), volume };
}

test("STL exports a closed solid with the calculated millimeter dimensions", async () => {
  const { tokenStl } = await modulePromise;
  const data = pixels(4, 2, () => 255);
  const result = inspect(tokenStl(data, 4, 2, [40, 20, 3]));
  assert.deepEqual(result.size, [40, 20, 3]);
  assert.ok(Math.abs(result.volume - 2400) < 1e-6);
  const standing = inspect(tokenStl(data, 4, 2, [40, 3, 20], true));
  assert.deepEqual(standing.size, [40, 3, 20]);
  assert.ok(Math.abs(standing.volume - 2400) < 1e-6);
});

test("transparent holes remain void and disconnected islands are retained", async () => {
  const { tokenStl, tokenShapes } = await modulePromise;
  const data = pixels(9, 5, (x, y) => (x < 5 && !(x >= 1 && x <= 3 && y >= 1 && y <= 3)) || (x >= 7 && y >= 1 && y <= 3) ? 255 : 0);
  const shapes = tokenShapes(data, 9, 5);
  assert.equal(shapes.length, 2);
  assert.equal(shapes.reduce((sum, shape) => sum + shape.holes.length, 0), 1);
  const result = inspect(tokenStl(data, 9, 5, [9, 5, 2]));
  assert.ok(Math.abs(result.volume - (25 - 9 + 6) * 2) < 1e-6);
});

test("diagonal contacts stay separate and semitransparent pixels are empty", async () => {
  const { tokenShapes, tokenStl } = await modulePromise;
  const data = pixels(3, 3, (x, y) => x === y ? 255 : 254);
  assert.equal(tokenShapes(data, 3, 3).length, 3);
  // Diagonal pixels form separate closed shells that touch along vertical edges.
  assert.ok(Math.abs(inspect(tokenStl(data, 3, 3, [3, 3, 1]), true).volume - 3) < 1e-6);
  assert.throws(() => tokenStl(data, 3, 3, [3, 3, 0]), /mpStlDimensions/);
  assert.throws(() => tokenShapes(pixels(3, 3, () => 0), 3, 3), /mpOfflineNoContour/);
});

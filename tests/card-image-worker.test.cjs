const assert = require("node:assert/strict");
const test = require("node:test");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { compileTypeScript, importTypeScript } = require("./load-typescript.cjs");

test("thumbnail batches decode grids once and preserve crop coordinates and aspect ratio", async () => {
  const { thumbnails } = await importTypeScript("../src/tricks/CardPrinter/workers/image-operations.ts");
  const previous = { createImageBitmap: global.createImageBitmap, OffscreenCanvas: global.OffscreenCanvas };
  const bitmaps = [], canvases = [];
  let fail = false;
  global.createImageBitmap = async source => {
    const bitmap = { ...source, closed: false, close() { this.closed = true; } };
    bitmaps.push(bitmap);
    return bitmap;
  };
  global.OffscreenCanvas = class {
    constructor(width, height) { Object.assign(this, { width, height }); canvases.push(this); }
    getContext() { return { drawImage: (...args) => { this.crop = args.slice(1); } }; }
    async convertToBlob() {
      if (fail) throw new Error("encode failed");
      return new Blob([JSON.stringify({ width: this.width, height: this.height, crop: this.crop })]);
    }
  };
  try {
    const grid = await thumbnails({ source: { width: 1600, height: 1200 }, columns: 4, rows: 3 });
    assert.equal(bitmaps.length, 1);
    assert.equal(grid.length, 12);
    for (let index = 0; index < grid.length; index++) {
      assert.deepEqual(JSON.parse(await grid[index].text()), {
        width: 320, height: 320,
        crop: [index % 4 * 400, Math.floor(index / 4) * 400, 400, 400, 0, 0, 320, 320]
      });
    }
    const rects = await thumbnails({ source: { width: 1600, height: 1200 }, rects: [{ x: 100, y: 200, width: 600, height: 300 }] });
    assert.deepEqual(JSON.parse(await rects[0].text()), { width: 320, height: 160, crop: [100, 200, 600, 300, 0, 0, 320, 160] });
    const tiles = await thumbnails({ source: {}, tiles: [{ width: 120, height: 240 }, { width: 1280, height: 640 }] });
    assert.equal(bitmaps.length, 4, "Rectified tiles do not decode the original scan again");
    assert.deepEqual(await Promise.all(tiles.map(async tile => {
      const { width, height } = JSON.parse(await tile.text()); return [width, height];
    })), [[120, 240], [320, 160]]);
    fail = true;
    await assert.rejects(thumbnails({ source: { width: 400, height: 600 } }), /encode failed/);
    assert.ok(bitmaps.every(bitmap => bitmap.closed), "Decodes are released on success and failure");
    assert.ok(canvases.every(canvas => canvas.width === 0 && canvas.height === 0), "Pixel buffers are released");
    fail = false;
    assert.equal((await thumbnails({ source: { width: 100, height: 100 } })).length, 1);
  } finally { Object.assign(global, previous); }
});

test("the image worker serializes batches and keeps accepting requests after a failure", async () => {
  const source = compileTypeScript(readFileSync(path.join(__dirname, "../src/tricks/CardPrinter/workers/image-worker.ts"), "utf8")).replace(/^import .*\r?\n/, "\n");
  let handler, releaseFirst, nextId = 0, active = 0, maximum = 0;
  const replies = new Map(), started = [];
  const gate = new Promise(resolve => { releaseFirst = resolve; });
  const operations = { async prepare(payload) {
    started.push(payload); active++; maximum = Math.max(maximum, active);
    try {
      if (payload === "bad") { await gate; throw new Error("decode failed"); }
      return new Blob([payload]);
    } finally { active--; }
  } };
  vm.compileFunction(source, ["imageOperations", "self"])(operations, {
    addEventListener: (_, listener) => { handler = listener; },
    postMessage: message => { replies.get(message.id)(message); replies.delete(message.id); }
  });
  const send = (type, payload) => new Promise(resolve => {
    const id = ++nextId; replies.set(id, resolve); handler({ data: { id, type, payload } });
  });
  const first = send("prepare", "bad"), second = send("prepare", "good");
  await new Promise(setImmediate);
  assert.deepEqual(started, ["bad"]);
  releaseFirst();
  assert.equal((await first).error, "decode failed");
  assert.equal(await (await second).result.text(), "good");
  assert.equal(maximum, 1);
  assert.equal((await send("invalid", null)).error, "Unknown image operation");
  assert.equal(await (await send("prepare", "retry")).result.text(), "retry");
});

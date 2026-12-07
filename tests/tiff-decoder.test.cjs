const assert = require("node:assert/strict");
const test = require("node:test");
const { deflateSync } = require("node:zlib");
const { importTypeScript } = require("./load-typescript.cjs");

// A one-pixel grayscale TIFF, using either an uncompressed or Deflate strip.
function tiff(compressed) {
  const pixels = compressed ? deflateSync(Buffer.from([120])) : Buffer.from([120]);
  const fields = [
    [256, 4, 1], [257, 4, 1], [258, 3, 8], [259, 3, compressed ? 8 : 1],
    [262, 3, 1], [273, 4, 8 + 2 + 10 * 12 + 4], [277, 3, 1],
    [278, 4, 1], [279, 4, pixels.length], [284, 3, 1],
  ];
  const bytes = Buffer.alloc(8 + 2 + fields.length * 12 + 4 + pixels.length);
  bytes.write("II"); bytes.writeUInt16LE(42, 2); bytes.writeUInt32LE(8, 4);
  bytes.writeUInt16LE(fields.length, 8);
  fields.forEach(([tag, type, value], index) => {
    const offset = 10 + index * 12;
    bytes.writeUInt16LE(tag, offset); bytes.writeUInt16LE(type, offset + 2);
    bytes.writeUInt32LE(1, offset + 4); bytes.writeUInt32LE(value, offset + 8);
  });
  pixels.copy(bytes, bytes.length - pixels.length);
  return bytes;
}

test("TIFF conversion decodes plain and Deflate images in both browser and worker paths", async () => {
  const { prepareImageFile } = await importTypeScript("../src/tricks/CardPrinter/logic/model.ts");
  const { prepareWorkerImage } = await importTypeScript("../src/tricks/ModPreview/workers/prepare-image.ts");
  const previous = { document: global.document, OffscreenCanvas: global.OffscreenCanvas, ImageData: global.ImageData };
  const captured = [];
  class Canvas {
    constructor(width, height) { this.width = width; this.height = height; }
    getContext() { return { putImageData: data => captured.push(data) }; }
    toBlob(callback) { callback(new Blob(["png"], { type: "image/png" })); }
    async convertToBlob() { return new Blob(["png"], { type: "image/png" }); }
  }
  global.document = { createElement: () => new Canvas() };
  global.OffscreenCanvas = Canvas;
  global.ImageData = class { constructor(data, width, height) { Object.assign(this, { data, width, height }); } };
  try {
    for (const compressed of [false, true]) {
      for (const prepare of [prepareImageFile, prepareWorkerImage]) {
        const result = await prepare(new File([tiff(compressed)], "sample.tiff", { type: "image/tiff" }));
        assert.equal(result.name, "sample.png");
        assert.equal(result.type, "image/png");
        const image = captured.pop();
        assert.deepEqual([image.width, image.height, ...image.data], [1, 1, 120, 120, 120, 255]);
      }
    }
  } finally {
    Object.assign(global, previous);
  }
});

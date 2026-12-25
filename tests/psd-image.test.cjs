const assert = require("node:assert/strict");
const test = require("node:test");
const { writePsdUint8Array } = require("ag-psd");
const { importTypeScript } = require("./load-typescript.cjs");

const pixels = [255, 0, 0, 255, 20, 40, 60, 128];
function psd() {
  return writePsdUint8Array({
    width: 2, height: 1,
    imageData: { width: 2, height: 1, data: Uint8ClampedArray.from(pixels) },
    children: [{ name: "Hidden layer", hidden: true, imageData: { width: 2, height: 1, data: new Uint8ClampedArray(8).fill(255) } }],
    imageResources: { resolutionInfo: {
      horizontalResolution: 300, verticalResolution: 150,
      horizontalResolutionUnit: "PPCM", verticalResolutionUnit: "PPI",
      widthUnit: "Centimeters", heightUnit: "Inches",
    } },
  });
}

test("Card Printer accepts PSD selections and drops with extensions or Photoshop MIME types", async () => {
  const { IMAGE_ACCEPT, validImageFiles, prepareImageFile } = await importTypeScript("../src/tricks/CardPrinter/logic/model.ts");
  const files = [
    new File([], "cards.PSD"),
    new File([], "front", { type: "image/vnd.adobe.photoshop" }),
    new File([], "back", { type: "application/x-photoshop" }),
    new File([], "ignored.txt", { type: "text/plain" }),
  ];
  assert.ok(IMAGE_ACCEPT.split(",").includes(".psd"));
  assert.deepEqual(validImageFiles(files), files.slice(0, 3));
  const png = new File([], "cards.png", { type: "image/png" });
  assert.equal(await prepareImageFile(png), png);
});

test("worker imports the saved PSD composite at full size with alpha and releases canvases", async () => {
  const { imageOperations } = await importTypeScript("../src/tricks/CardPrinter/workers/image-operations.ts");
  const previous = { OffscreenCanvas: global.OffscreenCanvas, ImageData: global.ImageData };
  const canvases = [];
  let fail = false;
  global.ImageData = class {
    constructor(width, height) { Object.assign(this, { width, height, data: new Uint8ClampedArray(width * height * 4) }); }
  };
  global.OffscreenCanvas = class {
    constructor(width, height) { Object.assign(this, { width, height }); canvases.push(this); }
    getContext() { return { putImageData: image => { this.image = image; } }; }
    async convertToBlob() {
      if (fail) throw new Error("encode failed");
      return new Blob([JSON.stringify({ width: this.width, height: this.height, pixels: [...this.image.data] })], { type: "image/png" });
    }
  };
  try {
    const bytes = psd();
    for (const [name, type, output] of [["cards.PSD", "", "cards.png"], ["back", "application/psd", "back.png"]]) {
      const result = await imageOperations.prepare(new File([bytes], name, { type, lastModified: 1234 }));
      assert.equal(result.type, "image/png");
      assert.equal(result.name, output);
      assert.equal(result.lastModified, 1234);
      assert.deepEqual(JSON.parse(await result.text()), { width: 2, height: 1, pixels });
    }
    fail = true;
    await assert.rejects(imageOperations.prepare(new File([bytes], "bad.psd")), /encode failed/);
    assert.ok(canvases.every(canvas => canvas.width === 0 && canvas.height === 0));
    fail = false;
    await assert.rejects(imageOperations.prepare(new File(["invalid"], "invalid.psd")));
    assert.equal((await imageOperations.prepare(new File([bytes], "retry.psd"))).type, "image/png");
  } finally { Object.assign(global, previous); }
});

test("PSD print resolution survives import and missing or truncated metadata is ignored", async () => {
  const { readImageDpi } = await importTypeScript("../src/tricks/CardPrinter/utils/image-dpi.ts");
  const bytes = psd();
  assert.deepEqual(await readImageDpi(new Blob([bytes])), { x: 300, y: 150 });
  assert.equal(await readImageDpi(new Blob([bytes.slice(0, 35)])), null);
  const withoutDpi = writePsdUint8Array({ width: 1, height: 1, imageData: { width: 1, height: 1, data: Uint8ClampedArray.from([0, 0, 0, 255]) } });
  assert.equal(await readImageDpi(new Blob([withoutDpi])), null);
});

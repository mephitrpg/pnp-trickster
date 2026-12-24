const assert = require("node:assert/strict");
const test = require("node:test");
const { readPsd, initializeCanvas } = require("ag-psd");
const { unzipSync, strFromU8 } = require("fflate");
const { importTypeScript } = require("./load-typescript.cjs");

test("layered exports share paper and cut guides outside the page groups", async () => {
  initializeCanvas(() => { throw new Error("Unexpected canvas request"); }, (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }));
  const previous = global.OffscreenCanvas;
  global.OffscreenCanvas = class {
    constructor(width, height) { this.width = width; this.height = height; }
    async convertToBlob() { return { arrayBuffer: async () => new Uint8Array([1]).buffer }; }
    getContext() {
      return {
        fillRect() {}, drawImage() {}, save() {}, restore() {}, translate() {}, rotate() {},
        strokeRect() {}, setLineDash() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
        getImageData: () => ({ width: this.width, height: this.height, data: new Uint8ClampedArray(this.width * this.height * 4) })
      };
    }
  };
  try {
    const { LayeredDocument } = await importTypeScript("../src/tricks/CardPrinter/workers/layered-document.ts");
    const doc = new LayeredDocument([20, 20]);
    const page = doc.page();
    doc.card(page, 2, 2, 10, 10, 0, "#000000", new OffscreenCanvas(2, 2), false, "front");
    doc.line(page, { x: 2, y: 1 }, { x: 2, y: 2 }, .35);
    const second = doc.page();
    doc.card(second, 2, 2, 10, 10, 0, "#000000", new OffscreenCanvas(2, 2), false, "back");
    const psd = readPsd(await doc.save("psd"), { useImageData: true });
    assert.deepEqual(psd.children.map(layer => layer.name), ["Paper", "Page 1", "Page 2", "Cut and fold guides"]);
    assert.deepEqual(psd.children[1].children.map(layer => layer.name), ["Card 1 (front)"]);
    assert.deepEqual(psd.children[2].children.map(layer => layer.name), ["Card 1 (back)"]);
    assert.equal(psd.children[1].hidden, false);
    assert.equal(psd.children[2].hidden, true);
    assert.equal(psd.imageResources.gridAndGuidesInformation.guides.length, 4);
    const xml = strFromU8(unzipSync(await doc.save("ora"))["stack.xml"]);
    assert.match(xml, /<stack><layer name="Cut and fold guides"[^>]*\/><stack name="Page 1"/);
    assert.match(xml, /<\/stack><layer name="Paper"[^>]*\/><\/stack><\/image>$/);
    assert.equal((xml.match(/name="Cut and fold guides"/g) || []).length, 1);
    assert.equal((xml.match(/name="Paper"/g) || []).length, 1);
    assert.doesNotMatch(xml, /Selection guides/);
  } finally { global.OffscreenCanvas = previous; }
});

const assert = require("node:assert/strict");
const test = require("node:test");
const { importTypeScript } = require("./load-typescript.cjs");

test("PSD shadow spread preserves alpha and expands behind text", async () => {
  const { spreadShadowAlpha } = await importTypeScript("../src/tricks/CardPrinter/workers/psd-drop-shadow.ts");
  const alpha = new Uint8Array(25); alpha[12] = 192;
  assert.deepEqual(spreadShadowAlpha(alpha, 5, 5, 1), Uint8Array.from([
    0,0,0,0,0, 0,192,192,192,0, 0,192,192,192,0, 0,192,192,192,0, 0,0,0,0,0,
  ]));
  assert.deepEqual(spreadShadowAlpha(alpha, 5, 5, 0), alpha);
  assert.deepEqual(spreadShadowAlpha(Uint8Array.from([255,0,0]), 3, 1, 2), Uint8Array.from([255,255,255]));
});

test("PSD tree keeps duplicate names distinct and visibility respects hidden parents without changing children", async () => {
  const { psdLayerTree } = await importTypeScript("../src/tricks/CardPrinter/workers/psd-layers.ts");
  const { layerIsVisible, usesOriginalVisibility } = await importTypeScript("../src/tricks/CardPrinter/logic/psd-layers.ts");
  const tree = psdLayerTree([
    { name: "Background" },
    { name: "Variants", hidden: true, children: [{ name: "Text" }, { name: "Text", hidden: true }] },
  ]);
  assert.deepEqual(tree.map(node => node.id), ["0", "1"]);
  assert.deepEqual(tree[1].children.map(node => node.id), ["1/0", "1/1"]);
  assert.equal(layerIsVisible(tree[1]), false);
  assert.equal(layerIsVisible(tree[1].children[0]), true);
  assert.equal(layerIsVisible(tree[1], { "1": true }), true);
  assert.equal(usesOriginalVisibility(tree, {}), true);
  assert.equal(usesOriginalVisibility(tree, { "1/1": true }), false);
  assert.equal(usesOriginalVisibility(tree, { "1": false, "1/1": false }), true);
});

test("PSD rendering follows Photoshop stacking order and keeps visibility tied to the original layer paths", async () => {
  const { compositePsdLayers } = await importTypeScript("../src/tricks/CardPrinter/workers/psd-layers.ts");
  const previous = global.OffscreenCanvas;
  const drawn = [];
  global.OffscreenCanvas = class {
    constructor(width, height) { Object.assign(this, { width, height }); }
    getContext() {
      return {
        save() {}, restore() {},
        drawImage(image) { if (image.layerName) drawn.push(image.layerName); },
        getImageData: () => ({ data: new Uint8ClampedArray(this.width * this.height * 4) }),
        putImageData() {},
      };
    }
  };
  const layer = (name, extra = {}) => ({ name: "Duplicate name", canvas: { layerName: name }, ...extra });
  const psd = { width: 1, height: 1, children: [
    layer("background"),
    { name: "Group", children: [layer("group bottom", { hidden: true }), layer("group top")] },
    layer("top"),
  ] };
  const render = (document, visibility) => { drawn.length = 0; compositePsdLayers(document, visibility); return [...drawn]; };
  try {
    assert.deepEqual(render(psd, {}), ["background", "group top", "top"]);
    assert.deepEqual(render(psd, { "2": false, "1/1": false, "1/0": true }), ["background", "group bottom"]);
    assert.deepEqual(render(psd, { "1": false }), ["background", "top"]);
    assert.deepEqual(render(psd, {}), ["background", "group top", "top"], "Rendering another copy does not alter default visibility");
    const clipped = { width: 1, height: 1, children: [
      layer("background"), layer("clipping base"),
      layer("lower clipping", { clipping: true }), layer("upper clipping", { clipping: true }),
    ] };
    assert.deepEqual(render(clipped, {}), ["background", "clipping base", "lower clipping", "upper clipping"]);
    assert.deepEqual(render(clipped, { "1": false }), ["background"], "A hidden base hides its clipping stack");
    assert.deepEqual(render(clipped, { "3": false }), ["background", "clipping base", "lower clipping"]);
    const pages = { width: 1, height: 1, children: [
      { name: "Pag 1", hidden: true, blendMode: "pass through", children: [layer("page 1 base"), layer("page 1 text")] },
      { name: "Pag 2", blendMode: "pass through", children: [layer("page 2 base"), layer("page 2 text")] },
    ] };
    assert.deepEqual(render(pages, { "0": true, "1": false }), ["page 1 base", "page 1 text"], "The full-page base must not cover the group's children");
    assert.deepEqual(render(pages, { "0": true, "1": false, "0/1": false }), ["page 1 base"]);
  } finally { global.OffscreenCanvas = previous; }
});

test("PSD copies own their images, card settings and visibility, and retain the original document after save/restore", async () => {
  const { cloneSpriteInstance, initialState, saveState, restoreState, releaseImage } = await importTypeScript("../src/tricks/CardPrinter/logic/model.ts");
  const previous = { Image: global.Image, indexedDB: global.indexedDB };
  global.Image = class {
    set src(value) { this._src = value; queueMicrotask(() => this.onload()); }
    get src() { return this._src; }
  };
  let saved;
  const database = {
    close() {},
    transaction() {
      const transaction = { objectStore: () => ({ put(value) { saved = structuredClone(value); queueMicrotask(() => transaction.oncomplete()); } }) };
      return transaction;
    },
  };
  global.indexedDB = { open() { const request = { result: database }; queueMicrotask(() => request.onsuccess()); return request; } };
  const source = new Blob(["composite"], { type: "image/png" });
  const document = { id: "psd", original: new File(["original PSD bytes"], "cards.psd"), composite: source, layers: [{ id: "0", name: "Art", visible: true }], approximate: false };
  const template = {
    id: "original", fileName: "cards.psd", source, name: "", image: { src: "" }, psdDocument: document,
    layerVisibility: { "0": false }, gridNumber: 1, columns: 1, rows: 1, gridType: "sprite", printDpi: 300,
    manualGrid: { columns: 1, rows: 1 }, backIndex: null,
    cards: [{ selected: false, copies: 0, backSelected: true, isBack: false, backId: null, frontScale: "cover", backScale: "contain" }],
    detectedRects: null, detectedRegions: [{ corners: [{ x: 1, y: 2 }] }],
    detectedTiles: [{ source, image: { src: "" } }],
  };
  let copy, restored;
  try {
    copy = await cloneSpriteInstance(template);
    assert.notEqual(copy.id, template.id);
    assert.equal(copy.psdDocument, document);
    assert.notEqual(copy.layerVisibility, template.layerVisibility);
    assert.notEqual(copy.image, template.image);
    assert.notEqual(copy.detectedTiles[0].image, template.detectedTiles[0].image);
    assert.equal(copy.cards[0].backSelected, false);
    assert.equal(copy.cards[0].copies, 0);
    assert.equal(copy.cards[0].frontScale, "cover");
    copy.layerVisibility["0"] = true;
    copy.cards[0].copies = 3; copy.cards[0].selected = true;
    copy.detectedRegions[0].corners[0].x = 100;
    assert.equal(template.layerVisibility["0"], false);
    assert.equal(template.cards[0].copies, 0);
    assert.equal(template.detectedRegions[0].corners[0].x, 1);
    const state = { ...initialState(), sprites: [template, copy] };
    await saveState(state);
    assert.equal(saved.sprites[0].psdDocument, saved.sprites[1].psdDocument);
    assert.equal(await saved.sprites[0].psdDocument.original.text(), "original PSD bytes");
    restored = await restoreState(saved, { initialSelection() { throw new Error("Unexpected reinitialization"); } });
    assert.deepEqual(restored.sprites.map(sprite => sprite.layerVisibility), [{ "0": false }, { "0": true }]);
    assert.deepEqual(restored.sprites.map(sprite => sprite.cards[0].copies), [0, 3]);
    assert.equal(restored.sprites[0].psdDocument.id, "psd");
    assert.equal(restored.sprites[1].source.type, "image/png");
  } finally {
    if (copy) { releaseImage(copy.image); copy.detectedTiles?.forEach(tile => releaseImage(tile.image)); }
    restored?.sprites.forEach(sprite => releaseImage(sprite.image));
    Object.assign(global, previous);
  }
});

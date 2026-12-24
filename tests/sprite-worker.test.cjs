const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { compileTypeScript, importTypeScript } = require("./load-typescript.cjs");
let PDFDocument, PDFDict, PDFName, decodePDFRawStream, degrees, rgb, cropImageSize;

test.before(async () => {
  ({ cropImageSize } = await importTypeScript("../src/tricks/CardPrinter/utils/crop-size.ts"));
  const library = readFileSync(path.join(__dirname, "../vendor/pdf-lib.esm.min.js"));
  ({ PDFDocument, PDFDict, PDFName, decodePDFRawStream, degrees, rgb } = await import(`data:text/javascript;base64,${library.toString("base64")}`));
});

const workerPath = path.join(__dirname, "../src/tricks/CardPrinter/workers/sprite-worker.ts");
// Run the actual worker handler with the vendored pdf-lib library. Only the
// browser image APIs are replaced; PDF encoding and parsing remain real.
const workerSource = compileTypeScript(readFileSync(workerPath, "utf8")).replace(/^import .*\r?\n/gm, "\n");
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aoyoAAAAASUVORK5CYII=", "base64");

function makeWorker() {
  let messageHandler;
  let response;
  const streamedPages = [];
  const drawCalls = [];
  const bitmaps = [];
  const fills = [];
  class OffscreenCanvas {
    constructor(width, height) {
      this.width = width;
      this.height = height;
    }
    getContext() {
      return {
        fillRect() { fills.push(this.fillStyle); },
        drawImage(bitmap, x, y, width, height) {
          if (bitmap.name) drawCalls.push({ source: bitmap.name, x, y, width, height });
        }
      };
    }
    async convertToBlob() {
      return { arrayBuffer: async () => Uint8Array.from(png).buffer };
    }
  }
  // Compile in this realm so pdf-lib's instanceof checks see native arrays.
  vm.compileFunction(workerSource, ["PDFDocument", "degrees", "rgb", "cropImageSize", "OffscreenCanvas", "createImageBitmap", "self"], { filename: workerPath })(
    PDFDocument, degrees, rgb, cropImageSize, OffscreenCanvas,
    async (source) => {
      assert.ok(source, "Image decoding requires a source");
      const bitmap = { ...source, closed: false, close() { this.closed = true; } };
      bitmaps.push(bitmap);
      return bitmap;
    },
    {
      addEventListener(type, handler) {
        assert.equal(type, "message");
        messageHandler = handler;
      },
      postMessage(message) { if (message.page) streamedPages.push(message.page); else response = message; }
    }
  );
  return {
    drawCalls, bitmaps, fills, streamedPages,
    async send(type, payload, streamPages = false) {
      response = undefined;
      await messageHandler({ data: { id: 1, type, payload, streamPages } });
      assert.equal(response?.id, 1, "Worker responds to the original request");
      return response;
    }
  };
}

test("streamed previews contain embedded images on every page, including reused images", async () => {
  const worker = makeWorker();
  const payload = payloadFor("back", [{ id: "back", kind: "file", source: { name: "back", width: 3, height: 5 } }]);
  payload.selected = Array.from({ length: 3 }, () => ({ ...payload.selected[0] }));
  payload.width = 100; payload.height = 100;
  const response = await worker.send("create-pdf", payload, true);
  assert.equal(response.error, undefined, response.error);
  assert.equal(worker.streamedPages.length, 4);
  for (const bytes of worker.streamedPages) {
    const pdf = await PDFDocument.load(bytes);
    const images = pdf.getPage(0).node.Resources().lookup(PDFName.of("XObject"), PDFDict);
    for (const key of images.keys()) assert.ok(pdf.context.lookup(images.get(key)), "Preview image reference resolves");
  }
});

function payloadFor(backId = null, backs = []) {
  return {
    sprites: [{
      id: "sheet", source: { name: "sheet", width: 4, height: 2 },
      columns: 2, rows: 1, backIndex: 1
    }],
    backs,
    selected: [{ spriteId: "sheet", columns: 2, rows: 1, index: 0, backId }],
    mode: "both", width: 63, height: 88
  };
}

async function exportedImageCounts(worker, payload) {
  const response = await worker.send("create-pdf", payload);
  assert.equal(response.error, undefined, response.error);
  assert.ok(response.result instanceof Uint8Array);
  const pdf = await PDFDocument.load(response.result);
  assert.ok(worker.bitmaps.every((bitmap) => bitmap.closed), "Export releases decoded images");
  return pdf.getPages().map((page) => {
    const images = page.node.Resources().lookupMaybe(PDFName.of("XObject"), PDFDict);
    return images?.keys().length || 0;
  });
}

for (const { name, backId, backs } of [
  { name: "an unassigned back", backId: null, backs: [] },
  { name: "a deleted back", backId: "deleted", backs: [] },
  { name: "undefined and null saved backs", backId: "deleted", backs: [undefined, null] },
  { name: "a back whose sprite was deleted", backId: "back", backs: [{ id: "back", kind: "sprite-grid-card", spriteId: "deleted" }] }
]) {
  test(`exports a front and a blank reverse for ${name}`, async () => {
    const worker = makeWorker();
    assert.deepEqual(await exportedImageCounts(worker, payloadFor(backId, backs)), [1, 0]);
    assert.deepEqual(worker.drawCalls, [{ source: "sheet", x: 0, y: 0, width: 2, height: 2 }]);
  });
}

test("exports a file back after ignoring invalid saved entries", async () => {
  const worker = makeWorker();
  const back = { id: "back", kind: "file", source: { name: "back-file", width: 3, height: 5 } };
  assert.deepEqual(await exportedImageCounts(worker, payloadFor("back", [undefined, null, back])), [1, 1]);
  assert.deepEqual(worker.drawCalls[1], { source: "back-file", x: 0, y: 0, width: 3, height: 5 });
});

test("alternates each back page with its matching front page", async () => {
  const worker = makeWorker();
  const selected = Array.from({ length: 7 }, (_, index) => ({ spriteId: "sheet", columns: 2, rows: 1, index: 0, backId: "back" }));
  const payload = { ...payloadFor("back", [{ id: "back", kind: "file", source: { name: "back-file", width: 3, height: 5 } }]), selected, width: 100, height: 100 };
  const response = await worker.send("create-pdf", payload);
  assert.equal(response.error, undefined, response.error);
  const pages = (await PDFDocument.load(response.result)).getPages();
  const imageRefs = pages.map(page => {
    const images = page.node.Resources().lookupMaybe(PDFName.of("XObject"), PDFDict);
    return images.keys().map(key => images.get(key).toString());
  });
  assert.deepEqual(imageRefs.map(refs => refs.length), [2, 2, 2, 2, 2, 2, 1, 1]);
  const front = imageRefs[0][0], back = imageRefs[1][0];
  assert.notEqual(front, back);
  imageRefs.forEach((refs, index) => assert.ok(refs.every(ref => ref === (index % 2 ? back : front))));
  assert.deepEqual(worker.drawCalls.map(({ source }) => source), ["sheet", "back-file"]);
});

test("uses landscape A4 pages when requested", async () => {
  const worker = makeWorker();
  const response = await worker.send("create-pdf", { ...payloadFor(), orientation: "landscape" });
  assert.equal(response.error, undefined, response.error);
  const [page] = (await PDFDocument.load(response.result)).getPages();
  assert.ok(page.getWidth() > page.getHeight());
});

test("uses the requested page format and defaults to A4", async () => {
  for (const [pageFormat, expected] of [["Letter", [612, 792]], [undefined, [595.28, 841.89]]]) {
    const response = await makeWorker().send("create-pdf", { ...payloadFor(), pageFormat });
    assert.equal(response.error, undefined, response.error);
    const [page] = (await PDFDocument.load(response.result)).getPages();
    assert.ok(Math.abs(page.getWidth() - expected[0]) < .01);
    assert.ok(Math.abs(page.getHeight() - expected[1]) < .01);
  }
});

for (const back of [
  { id: "back", kind: "sprite-grid-card", spriteId: "sheet" },
  { id: "back", kind: "sprite", spriteId: "sheet", index: 1 }
]) {
  test(`exports the selected tile for a ${back.kind} back`, async () => {
    const worker = makeWorker();
    assert.deepEqual(await exportedImageCounts(worker, payloadFor("back", [back])), [1, 1]);
    assert.deepEqual(worker.drawCalls[1], { source: "sheet", x: 2, y: 0, width: 2, height: 2 });
  });
}

for (const [mode, expectedImages] of [["front", [1]], ["back", [0]]]) {
  test(`exports only the requested ${mode} side without an assigned back`, async () => {
    const worker = makeWorker();
    assert.deepEqual(await exportedImageCounts(worker, { ...payloadFor(), mode }), expectedImages);
  });
}

test("serializes the original worker error name and stack", async () => {
  const response = await makeWorker().send("unknown-request", {});
  assert.match(response.error, /is not a function/);
  assert.equal(response.errorName, "TypeError");
  assert.match(response.errorStack, /^TypeError: /);
  assert.ok(response.errorStack.includes(workerPath), "Stack identifies the worker source");
  assert.equal(response.result, undefined);
});

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < .00001, `${actual} should equal ${expected}`);
const pageContents = page => page.node.Contents().asArray().map(ref =>
  Buffer.from(decodePDFRawStream(page.doc.context.lookup(ref)).decode()).toString()).join("\n");

// Recover the actual image transforms from the exported PDF, rather than
// reproducing the worker's layout calculation in the test.
function imagePlacements(page) {
  const tokens = pageContents(page).trim().split(/\s+/), stack = [], images = [];
  let matrix = [1, 0, 0, 1, 0, 0];
  tokens.forEach((token, index) => {
    if (token === "q") stack.push(matrix.slice());
    if (token === "Q") matrix = stack.pop();
    if (token === "cm") {
      const [a, b, c, d, e, f] = matrix;
      const [A, B, C, D, E, F] = tokens.slice(index - 6, index).map(Number);
      matrix = [a * A + c * B, b * A + d * B, a * C + c * D, b * C + d * D, a * E + c * F + e, b * E + d * F + f];
    }
    if (token === "Do") images.push(matrix.slice());
  });
  return images;
}

function foldPayload(count, options = {}) {
  return {
    sprites: Array.from({ length: count }, (_, index) => ({
      id: `front-${index}`, columns: 1, rows: 1, backIndex: null,
      source: { name: `front-${index}`, width: 3, height: 5 }
    })),
    backs: Array.from({ length: count }, (_, index) => ({
      id: `back-${index}`, kind: "file", source: { name: `back-${index}`, width: 3, height: 5 }
    })),
    selected: Array.from({ length: count }, (_, index) => ({
      spriteId: `front-${index}`, columns: 1, rows: 1, index: 0, backId: `back-${index}`
    })),
    mode: "gutter-fold", width: 63, height: 88, ...options
  };
}

for (const { name, count, options, expected, rotated } of [
  { name: "portrait poker cards", count: 5, options: {}, expected: [8, 2], rotated: true },
  { name: "landscape poker cards", count: 5, options: { orientation: "landscape" }, expected: [8, 2], rotated: false },
  { name: "multiple columns and a partial row", count: 14, options: { width: 30, height: 60 }, expected: [24, 4], rotated: false },
  { name: "Letter sheets", count: 5, options: { pageFormat: "Letter" }, expected: [8, 2], rotated: true }
]) {
  test(`gutter fold pairs ${name} at true size across the sheet centre`, async () => {
    const worker = makeWorker(), payload = foldPayload(count, options);
    const response = await worker.send("create-pdf", payload);
    assert.equal(response.error, undefined, response.error);
    const pdf = await PDFDocument.load(response.result);
    assert.deepEqual(pdf.getPages().map(page => imagePlacements(page).length), expected);
    assert.deepEqual(worker.drawCalls.map(({ source }) => source), Array.from({ length: count }, (_, i) => [`front-${i}`, `back-${i}`]).flat());
    assert.ok(worker.bitmaps.every(bitmap => bitmap.closed));
    for (const page of pdf.getPages()) {
      const images = imagePlacements(page), pageWidth = page.getWidth();
      for (let index = 0; index < images.length; index += 2) {
        const front = images[index], back = images[index + 1];
        for (const image of [front, back]) {
          near(Math.hypot(image[0], image[1]), payload.width * 72 / 25.4);
          near(Math.hypot(image[2], image[3]), payload.height * 72 / 25.4);
          near(rotated ? image[0] : image[1], 0);
          const corners = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => [
            image[0] * x + image[2] * y + image[4], image[1] * x + image[3] * y + image[5]
          ]);
          assert.ok(corners.every(([x, y]) => x >= 24 - .00001 && x <= pageWidth - 24 + .00001 && y >= 24 - .00001 && y <= page.getHeight() - 24 + .00001));
        }
        // Reflect the back's top and bottom centres through the fold. They must
        // coincide with the front, including asymmetric art and quarter turns.
        for (const y of [0, 1]) {
          const fx = front[0] / 2 + front[2] * y + front[4], fy = front[1] / 2 + front[3] * y + front[5];
          const bx = back[0] / 2 + back[2] * y + back[4], by = back[1] / 2 + back[3] * y + back[5];
          near(fx + bx, pageWidth);
          near(fy, by);
          assert.ok(fx < pageWidth / 2 && bx > pageWidth / 2);
        }
      }
      const content = pageContents(page);
      assert.match(content, /\[\s*3\s+3\s*\]\s+0\s+d/, "Fold line is dashed");
      const lines = [...content.matchAll(/([\d.eE+-]+) ([\d.eE+-]+) m\s+([\d.eE+-]+) ([\d.eE+-]+) l/g)];
      const fold = lines.find(line => Math.abs(Number(line[1]) - pageWidth / 2) < .00001 && Math.abs(Number(line[3]) - pageWidth / 2) < .00001);
      assert.ok(fold, "Fold line is at the physical sheet centre");
      near(Number(fold[2]), 24);
      near(Number(fold[4]), page.getHeight() - 24);
    }
  });
}

test("gutter fold keeps missing backs blank without shifting later pairs", async () => {
  const worker = makeWorker(), payload = foldPayload(3);
  payload.selected[1].backId = "deleted";
  const response = await worker.send("create-pdf", payload);
  assert.equal(response.error, undefined, response.error);
  const [page] = (await PDFDocument.load(response.result)).getPages();
  const images = imagePlacements(page);
  assert.equal(images.length, 5);
  assert.deepEqual(worker.drawCalls.map(({ source }) => source), ["front-0", "back-0", "front-1", "front-2", "back-2"]);
  // The last back remains opposite the last front, leaving the middle back blank.
  near(images[3][4] + images[3][2] / 2 + images[4][4] + images[4][2] / 2, page.getWidth());
  near(images[3][5] + images[3][1] / 2, images[4][5] + images[4][1] / 2);
});

test("gutter fold rejects an oversized pair before decoding images", async () => {
  const worker = makeWorker();
  const response = await worker.send("create-pdf", foldPayload(1, { width: 200, height: 200 }));
  assert.equal(response.error, "GUTTER_FOLD_DOES_NOT_FIT");
  assert.equal(response.result, undefined);
  assert.equal(worker.bitmaps.length, 0);
});


test("bleed adds colored space outside trim boxes and keeps duplex aligned", async () => {
  const worker = makeWorker();
  const payload = payloadFor("back", [{ id: "back", kind: "file", source: { name: "back", width: 4, height: 2 } }]);
  Object.assign(payload, { bleed: 3, bleedColor: "#ff0000" });
  payload.selected.push({ ...payload.selected[0] });
  const response = await worker.send("create-pdf", payload);
  assert.equal(response.error, undefined, response.error);
  const [front, back] = (await PDFDocument.load(response.result)).getPages();
  const fronts = imagePlacements(front), backs = imagePlacements(back), mm = 72 / 25.4;
  assert.equal(fronts.length, 2);
  assert.equal(backs.length, 2);
  near(fronts[0][0], 63 * mm);
  near(fronts[1][4] - fronts[0][4], 69 * mm);
  for (let i = 0; i < 2; i++) {
    near(fronts[i][4] + backs[i][4] + 63 * mm, front.getWidth());
    near(fronts[i][5], backs[i][5]);
  }
  const content = pageContents(front);
  assert.match(content, /1 0 0 rg/, "Bleed uses the chosen color");
  const lines = [...content.matchAll(/([\d.eE+-]+) ([\d.eE+-]+) m\s+([\d.eE+-]+) ([\d.eE+-]+) l/g)];
  for (const x of [fronts[0][4], fronts[0][4] + 63 * mm, fronts[1][4], fronts[1][4] + 63 * mm]) {
    assert.ok(lines.some(line => Math.abs(Number(line[1]) - x) < .00001 && Math.abs(Number(line[3]) - x) < .00001), `trim mark at ${x}`);
  }
});

test("canvas uses its selected background color", async () => {
  const worker = makeWorker(), payload = payloadFor();
  payload.mode = "front";
  payload.selected[0].frontScale = "crop";
  payload.canvasColor = "#123456";
  const response = await worker.send("create-pdf", payload);
  assert.equal(response.error, undefined, response.error);
  assert.ok(worker.fills.includes("#123456"));
});

test("bleed that makes a card too large is rejected before decoding", async () => {
  const worker = makeWorker(), payload = payloadFor();
  Object.assign(payload, { mode: "front", width: 190, height: 200, bleed: 10 });
  const response = await worker.send("create-pdf", payload);
  assert.equal(response.error, "CARD_DOES_NOT_FIT");
  assert.equal(worker.bitmaps.length, 0);
});


test("gutter-fold bleed preserves mirrored trim boxes when cards rotate", async () => {
  const worker = makeWorker(), payload = foldPayload(2, { bleed: 3 });
  const response = await worker.send("create-pdf", payload);
  assert.equal(response.error, undefined, response.error);
  const [page] = (await PDFDocument.load(response.result)).getPages();
  const images = imagePlacements(page), mm = 72 / 25.4;
  for (let i = 0; i < images.length; i += 2) {
    const front = images[i], back = images[i + 1];
    near(Math.hypot(front[0], front[1]), 63 * mm);
    near(Math.hypot(front[2], front[3]), 88 * mm);
    for (const y of [0, 1]) {
      near(front[0] / 2 + front[2] * y + front[4] + back[0] / 2 + back[2] * y + back[4], page.getWidth());
      near(front[1] / 2 + front[3] * y + front[5], back[1] / 2 + back[3] * y + back[5]);
    }
  }
});

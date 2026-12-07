const assert = require("node:assert/strict");
const test = require("node:test");
const { importTypeScript } = require("./load-typescript.cjs");

const operations = importTypeScript("../src/components/PdfPreview/duplex-offset.ts");
const pdfLib = import("../vendor/pdf-lib.esm.min.js");
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.00001, `${actual} should equal ${expected}`);

async function contents(page) {
  const { decodePDFRawStream } = await pdfLib;
  return (page.node.Contents()?.asArray() ?? []).map(ref =>
    Buffer.from(decodePDFRawStream(page.doc.context.lookup(ref)).decode()).toString()).join("\n");
}

test("duplex offsets affect only even pages, preserve geometry and leave the input untouched", async () => {
  const { PDFDocument } = await pdfLib;
  const { applyDuplexOffset } = await operations;
  const source = await PDFDocument.create();
  for (let index = 0; index < 5; index++) {
    const page = source.addPage([300 + index * 10, 500]);
    page.setCropBox(10, 20, 250, 400);
    page.setTrimBox(20, 30, 230, 380);
    page.drawText(`PAGE_${index + 1}`, { x: 100, y: 200 });
  }
  const bytes = await source.save();
  const untouched = bytes.slice();
  const original = await PDFDocument.load(bytes);
  const corrected = await PDFDocument.load(await applyDuplexOffset(bytes, { x: 1.5, y: -2.3 }));
  assert.deepEqual(bytes, untouched);
  assert.equal(corrected.getPageCount(), 5);
  for (let index = 0; index < 5; index++) {
    const page = corrected.getPage(index);
    assert.deepEqual(page.getMediaBox(), original.getPage(index).getMediaBox());
    assert.deepEqual(page.getCropBox(), original.getPage(index).getCropBox());
    assert.deepEqual(page.getTrimBox(), original.getPage(index).getTrimBox());
    if (index % 2 === 0) {
      assert.equal(await contents(page), await contents(original.getPage(index)));
    } else {
      const translation = (await contents(page)).match(/1 0 0 1 ([\d.eE+-]+) ([\d.eE+-]+) cm/);
      assert.ok(translation);
      near(Number(translation[1]), 1.5 * 72 / 25.4);
      near(Number(translation[2]), 2.3 * 72 / 25.4);
      assert.ok((await contents(page)).includes(await contents(original.getPage(index))));
    }
  }
});

test("offset directions stay right/down on rotated and cropped pages, including nonstandard PDF units", async () => {
  const { PDFDocument, PDFName, PDFNumber, degrees } = await pdfLib;
  const { applyDuplexOffset } = await operations;
  for (const unit of [1, 2]) for (const angle of [0, 90, 180, 270, -90]) {
    const source = await PDFDocument.create();
    source.addPage();
    const back = source.addPage([300, 500]);
    back.setRotation(degrees(angle));
    back.setCropBox(25, 30, 200, 400);
    back.node.set(PDFName.of("UserUnit"), PDFNumber.of(unit));
    back.drawRectangle({ x: 100, y: 200, width: 10, height: 10 });
    const result = await PDFDocument.load(await applyDuplexOffset(await source.save(), { x: -1.2, y: 2.4 }));
    const page = result.getPage(1);
    assert.deepEqual(page.getRotation(), back.getRotation());
    assert.deepEqual(page.getCropBox(), back.getCropBox());
    const translation = (await contents(page)).match(/1 0 0 1 ([\d.eE+-]+) ([\d.eE+-]+) cm/);
    const dx = Number(translation[1]), dy = Number(translation[2]);
    // Project the saved PDF displacement into the displayed right/down axes.
    const radians = angle * Math.PI / 180;
    near((dx * Math.cos(radians) + dy * Math.sin(radians)) * unit, -1.2 * 72 / 25.4);
    near((dx * Math.sin(radians) - dy * Math.cos(radians)) * unit, 2.4 * 72 / 25.4);
  }
});

test("zero offsets return the exact original bytes and blank backs remain valid", async () => {
  const { PDFDocument } = await pdfLib;
  const { applyDuplexOffset } = await operations;
  const source = await PDFDocument.create();
  source.addPage([200, 300]);
  source.addPage([200, 300]);
  const bytes = await source.save();
  assert.deepEqual(await applyDuplexOffset(bytes.buffer, { x: 0, y: 0 }), bytes);
  const corrected = await PDFDocument.load(await applyDuplexOffset(bytes, { x: -3, y: 4 }));
  assert.equal(corrected.getPageCount(), 2);
  assert.deepEqual(corrected.getPage(1).getSize(), { width: 200, height: 300 });
  for (const x of [NaN, Infinity, -Infinity]) {
    await assert.rejects(() => applyDuplexOffset(bytes, { x, y: 0 }), /Invalid duplex offset/);
  }
});

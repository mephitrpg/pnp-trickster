const assert = require("node:assert/strict");
const test = require("node:test");
const { importTypeScript } = require("./load-typescript.cjs");

const operations = importTypeScript("../src/tricks/PdfPrinter/operations.ts");
const model = importTypeScript("../src/tricks/PdfPrinter/model.ts");
const pdfLib = import("../vendor/pdf-lib.esm.min.js");
const asFile = bytes => ({ arrayBuffer: async () => Uint8Array.from(bytes).buffer });
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.0001, `${actual} should equal ${expected}`);

// Inspect the saved PDF's content and nested forms, including all references that
// must survive copying the normalized source into the output document.
async function formText(page) {
  const { PDFName, decodePDFRawStream } = await pdfLib;
  function visit(dict) {
    const resources = dict.lookup(PDFName.of("Resources"));
    const forms = resources?.lookup(PDFName.of("XObject"));
    if (!forms) return [];
    return forms.entries().flatMap(([, ref]) => {
      const stream = page.doc.context.lookup(ref);
      assert.ok(stream, "Every embedded form reference must resolve");
      const content = Buffer.from(decodePDFRawStream(stream).decode()).toString();
      const texts = [...content.matchAll(/<([\da-f]+)>\s*Tj/gi)].map(match => Buffer.from(match[1], "hex").toString());
      return [...texts, ...visit(stream.dict)];
    });
  }
  return visit(page.node);
}

test("booklet transforms accept valid blank PDF pages", async () => {
  const { PDFDocument } = await import("../vendor/pdf-lib.esm.min.js");
  const { joinPagesSideBySide, splitPagesInHalf } = await importTypeScript("../src/tricks/PdfPrinter/operations.ts");
  const source = await PDFDocument.create();
  source.addPage([200, 300]);
  source.addPage([200, 300]);
  const bytes = await source.save();
  const file = { arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };

  const joined = await PDFDocument.load(await joinPagesSideBySide(file));
  assert.equal(joined.getPageCount(), 1);
  assert.deepEqual(joined.getPage(0).getSize(), { width: 400, height: 300 });

  const split = await PDFDocument.load(await splitPagesInHalf(file));
  assert.equal(split.getPageCount(), 4);
  assert.deepEqual(split.getPage(0).getSize(), { width: 100, height: 300 });
});

test("booklet PDF places reading pages in fold order on both sides", async () => {
  const { PDFDocument } = await pdfLib;
  const { createBooklet } = await operations;
  const { DEFAULT_BOOKLET, MM_TO_PT } = await model;
  const source = await PDFDocument.create();
  for (let number = 1; number <= 8; number++) source.addPage([200, 300]).drawText(`READING_PAGE_${number}`);
  const result = await PDFDocument.load(await createBooklet(asFile(await source.save())));
  assert.equal(result.getPageCount(), 4);
  assert.deepEqual(await Promise.all(result.getPages().map(formText)), [
    ["READING_PAGE_8", "READING_PAGE_1"], ["READING_PAGE_2", "READING_PAGE_7"],
    ["READING_PAGE_6", "READING_PAGE_3"], ["READING_PAGE_4", "READING_PAGE_5"]
  ]);
  for (const page of result.getPages()) {
    near(page.getWidth(), DEFAULT_BOOKLET.sheetWidth * MM_TO_PT);
    near(page.getHeight(), DEFAULT_BOOKLET.sheetHeight * MM_TO_PT);
  }
});

test("one, odd and complete booklets pad the end of the reading sequence", async () => {
  const { PDFDocument } = await pdfLib;
  const { createBooklet } = await operations;
  const { getBookletPages } = await model;
  for (const count of [1, 3, 4, 5]) {
    const source = await PDFDocument.create();
    for (let index = 1; index <= count; index++) source.addPage([140, 200]).drawText(String(index));
    const result = await PDFDocument.load(await createBooklet(asFile(await source.save())));
    assert.equal(result.getPageCount(), Math.ceil(count / 4) * 2);
    const texts = await Promise.all(result.getPages().map(formText));
    assert.deepEqual(texts.flat().sort(), Array.from({ length: count }, (_, index) => String(index + 1)).sort());
    assert.deepEqual(texts[0], count % 4 === 0 ? [String(count), "1"] : ["1"]);
    assert.ok(getBookletPages(count).slice(count).every(page => page === null));
  }
});

test("a ten-page PDF reads 1 to 10 followed by two blanks when the sheets are folded", async () => {
  const { PDFDocument, decodePDFRawStream } = await pdfLib;
  const { createBooklet } = await operations;
  const { bookletOrder, getBookletPages } = await model;
  const source = await PDFDocument.create();
  for (let number = 1; number <= 10; number++) source.addPage([140, 200]).drawText(`PAGE_${number}`);
  const result = await PDFDocument.load(await createBooklet(asFile(await source.save())));
  assert.deepEqual(await Promise.all(result.getPages().map(formText)), [
    ["PAGE_1"], ["PAGE_2"], ["PAGE_10", "PAGE_3"],
    ["PAGE_4", "PAGE_9"], ["PAGE_8", "PAGE_5"], ["PAGE_6", "PAGE_7"]
  ]);
  // Recover the actual left/right placements from the saved PDF, then read the
  // nested sheets as a folded booklet, from the front cover to the back cover.
  const slots = await Promise.all(result.getPages().map(async page => {
    const content = page.node.Contents().asArray().map(ref => Buffer.from(decodePDFRawStream(result.context.lookup(ref)).decode()).toString()).join("\n");
    const draws = [...content.matchAll(/q\s*1 0 0 1 ([\d.eE+-]+) ([\d.eE+-]+) cm[\s\S]*?\/[^\s]+ Do\s*Q/g)];
    const texts = await formText(page);
    assert.equal(draws.length, texts.length);
    const pair = [null, null];
    draws.forEach((draw, index) => { pair[Number(draw[1]) < page.getWidth() / 2 ? 0 : 1] = texts[index]; });
    return pair;
  }));
  const folded = [[0, 1], [1, 0], [2, 1], [3, 0], [4, 1], [5, 0], [5, 1], [4, 0], [3, 1], [2, 0], [1, 1], [0, 0]].map(([side, slot]) => slots[side][slot]);
  assert.deepEqual(folded, [...Array.from({ length: 10 }, (_, index) => `PAGE_${index + 1}`), null, null]);
  assert.deepEqual(getBookletPages(10), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, null, null]);
  assert.deepEqual(bookletOrder(10), [[null, 0], [1, null], [9, 2], [3, 8], [7, 4], [5, 6]]);
  assert.deepEqual(bookletOrder(0), []);
});

test("automatic splitting keeps single covers and splits horizontal and vertical spreads", async () => {
  const { PDFDocument } = await pdfLib;
  const { inspectPdf, splitPagesInHalf, createBooklet } = await operations;
  const { DEFAULT_SPLIT } = await model;
  const source = await PDFDocument.create();
  for (const size of [[140, 200], [280, 200], [140, 400], [140, 200]]) source.addPage(size);
  const file = asFile(await source.save());
  const split = { ...DEFAULT_SPLIT, mode: "auto" };
  const result = await PDFDocument.load(await splitPagesInHalf(file, split));
  assert.equal(result.getPageCount(), 6);
  assert.deepEqual(await inspectPdf(asFile(await result.save())), Array.from({ length: 6 }, () => ({ width: 140, height: 200 })));
  const booklet = await PDFDocument.load(await createBooklet(file, undefined, split));
  assert.equal(booklet.getPageCount(), 4);
});

test("manual single-page choices protect same-size covers; asymmetric splits keep reading order", async () => {
  const { PDFDocument, PDFName } = await pdfLib;
  const { splitPagesInHalf } = await operations;
  const { DEFAULT_SPLIT } = await model;
  const source = await PDFDocument.create();
  source.addPage([400, 300]).drawText("COVER");
  source.addPage([400, 300]).drawText("SPREAD");
  const result = await PDFDocument.load(await splitPagesInHalf(asFile(await source.save()), {
    ...DEFAULT_SPLIT, mode: "vertical", position: 40, overrides: { 0: "single" }
  }));
  assert.deepEqual(result.getPages().map(page => page.getSize()), [
    { width: 400, height: 300 }, { width: 160, height: 300 }, { width: 240, height: 300 }
  ]);
  assert.deepEqual(await formText(result.getPage(0)), ["COVER"]);
  const forms = result.getPage(2).node.lookup(PDFName.of("Resources")).lookup(PDFName.of("XObject"));
  const right = result.context.lookup(forms.values()[0]);
  assert.deepEqual(right.dict.lookup(PDFName.of("BBox")).asArray().map(n => n.asNumber()), [160, 0, 400, 300]);
});

test("cropped and rotated originals split according to their visible orientation", async () => {
  const { PDFDocument, degrees } = await pdfLib;
  const { inspectPdf, splitPagesInHalf } = await operations;
  const source = await PDFDocument.create();
  for (const rotation of [0, 90, 180, 270]) {
    const page = source.addPage([500, 600]);
    page.setCropBox(50, 100, 200, 400);
    page.setRotation(degrees(rotation));
    page.drawText(`ROTATION_${rotation}`, { x: 60, y: 120 });
  }
  const file = asFile(await source.save());
  assert.deepEqual(await inspectPdf(file), [
    { width: 200, height: 400 }, { width: 400, height: 200 },
    { width: 200, height: 400 }, { width: 400, height: 200 }
  ]);
  const result = await PDFDocument.load(await splitPagesInHalf(file));
  assert.deepEqual(result.getPages().map(page => page.getSize()), [
    { width: 100, height: 400 }, { width: 100, height: 400 },
    { width: 200, height: 200 }, { width: 200, height: 200 },
    { width: 100, height: 400 }, { width: 100, height: 400 },
    { width: 200, height: 200 }, { width: 200, height: 200 }
  ]);
  for (let index = 0; index < 8; index++) assert.deepEqual(await formText(result.getPage(index)), [`ROTATION_${[0, 90, 180, 270][Math.floor(index / 2)]}`]);
});

test("booklet stretches every source shape to the exact finished dimensions without a gap", async () => {
  const { PDFDocument, PDFName, decodePDFRawStream } = await pdfLib;
  const { createBooklet } = await operations;
  const { DEFAULT_BOOKLET, DEFAULT_SPLIT, MM_TO_PT } = await model;
  const source = await PDFDocument.create();
  for (const size of [[100, 200], [140, 200], [200, 100], [120, 300]]) source.addPage(size);
  const options = { ...DEFAULT_BOOKLET, pageWidth: 63, pageHeight: 88 };
  const result = await PDFDocument.load(await createBooklet(asFile(await source.save()), options, { ...DEFAULT_SPLIT, mode: "none" }));
  const fold = options.sheetWidth / 2 * MM_TO_PT;
  for (const page of result.getPages()) {
    const content = page.node.Contents().asArray().map(ref => Buffer.from(decodePDFRawStream(result.context.lookup(ref)).decode()).toString()).join("\n");
    const draws = [...content.matchAll(/q\s*1 0 0 1 ([\d.eE+-]+) ([\d.eE+-]+) cm\s*1 0 0 1 0 0 cm\s*([\d.eE+-]+) 0 0 ([\d.eE+-]+) 0 0 cm\s*1 0 0 1 0 0 cm\s*\/([^\s]+) Do/g)];
    assert.equal(draws.length, 2);
    const forms = page.node.lookup(PDFName.of("Resources")).lookup(PDFName.of("XObject"));
    draws.forEach((draw, slot) => {
      const bounds = forms.lookup(PDFName.of(draw[5])).dict.lookup(PDFName.of("BBox")).asArray().map(n => n.asNumber());
      const width = (bounds[2] - bounds[0]) * Number(draw[3]);
      const height = (bounds[3] - bounds[1]) * Number(draw[4]);
      near(Number(draw[1]), ((options.sheetWidth - options.pageWidth * 2) / 2 + slot * options.pageWidth) * MM_TO_PT);
      near(Number(draw[1]) + (slot === 0 ? width : 0), fold);
      near(Number(draw[2]) + height / 2, options.sheetHeight / 2 * MM_TO_PT);
      near(width, options.pageWidth * MM_TO_PT);
      near(height, options.pageHeight * MM_TO_PT);
    });
  }
});

test("booklet preserves each cropped page aspect and aligns it to the fold", async () => {
  const { PDFDocument, PDFName, decodePDFRawStream } = await pdfLib;
  const { createBooklet } = await operations;
  const { DEFAULT_BOOKLET, DEFAULT_SPLIT, MM_TO_PT, getBookletLayout } = await model;
  const source = await PDFDocument.create();
  source.addPage([300, 200]);
  const options = { ...DEFAULT_BOOKLET, pageWidth: 63, pageHeight: 88 };
  const split = { ...DEFAULT_SPLIT, mode: "vertical", position: 30 };
  const result = await PDFDocument.load(await createBooklet(asFile(await source.save()), options, split, true));
  const layout = getBookletLayout(options);
  const expectedAspects = [90 / 200, 210 / 200];
  for (const [side, page] of result.getPages().entries()) {
    const content = page.node.Contents().asArray().map(ref => Buffer.from(decodePDFRawStream(result.context.lookup(ref)).decode()).toString()).join("\n");
    const draws = [...content.matchAll(/q\s*1 0 0 1 ([\d.eE+-]+) ([\d.eE+-]+) cm\s*1 0 0 1 0 0 cm\s*([\d.eE+-]+) 0 0 ([\d.eE+-]+) 0 0 cm\s*1 0 0 1 0 0 cm\s*\/([^\s]+) Do/g)];
    assert.equal(draws.length, 1);
    const draw = draws[0];
    const forms = page.node.lookup(PDFName.of("Resources")).lookup(PDFName.of("XObject"));
    const bounds = forms.lookup(PDFName.of(draw[5])).dict.lookup(PDFName.of("BBox")).asArray().map(n => n.asNumber());
    const width = (bounds[2] - bounds[0]) * Number(draw[3]);
    const height = (bounds[3] - bounds[1]) * Number(draw[4]);
    near(width / height, expectedAspects[side]);
    near(Number(draw[1]) + (side === 0 ? 0 : width), (layout.x + layout.pageWidth) * MM_TO_PT);
    near(Number(draw[2]) + height / 2, (layout.y + layout.pageHeight / 2) * MM_TO_PT);
    assert.ok(width <= layout.pageWidth * MM_TO_PT + 0.001 && height <= layout.pageHeight * MM_TO_PT + 0.001);
  }
});

test("original proportion crop marks follow both page edges and the fold", async () => {
  const { getOriginalPageLayout, getOriginalCropMarks } = await model;
  const layout = { x: 10, y: 10, pageWidth: 80, pageHeight: 100, sheetWidth: 180, sheetHeight: 120 };
  const pages = [getOriginalPageLayout(layout, { width: 1, height: 2 }, 0), getOriginalPageLayout(layout, { width: 2, height: 1 }, 1)];
  const marks = getOriginalCropMarks(pages);
  assert.deepEqual(pages, [{ x: 40, y: 10, width: 50, height: 100 }, { x: 90, y: 40, width: 80, height: 40 }]);
  for (const [x, y] of [[40, 10], [40, 110], [90, 10], [90, 110], [90, 40], [90, 80], [170, 40], [170, 80]]) {
    assert.ok(marks.some(line => line.x1 === x && line.x2 === x && (line.y1 === y + 1 || line.y2 === y - 1)), `vertical mark at ${x}, ${y}`);
  }
  for (const [x, y] of [[40, 10], [40, 110], [170, 40], [170, 80]]) {
    assert.ok(marks.some(line => line.y1 === y && line.y2 === y && (line.x1 === x + 1 || line.x2 === x - 1)), `horizontal mark at ${x}, ${y}`);
  }
});

test("booklet stretches square content and draws crop marks outside finished pages", async () => {
  const { PDFDocument, decodePDFRawStream } = await pdfLib;
  const { createBooklet } = await operations;
  const { DEFAULT_BOOKLET, MM_TO_PT } = await model;
  const source = await PDFDocument.create();
  source.addPage([100, 100]).drawText("SQUARE");
  const result = await PDFDocument.load(await createBooklet(asFile(await source.save()), { ...DEFAULT_BOOKLET, cropMarks: true }));
  const page = result.getPage(0);
  const streams = page.node.Contents().asArray().map(ref => result.context.lookup(ref));
  const content = streams.map(stream => Buffer.from(decodePDFRawStream(stream).decode()).toString()).join("\n");
  const translation = content.match(/1 0 0 1 ([\d.]+) ([\d.]+) cm/);
  // The square cover fills the right 140 × 200 mm slot.
  near(Number(translation[1]), 148.5 * MM_TO_PT);
  near(Number(translation[2]), 5 * MM_TO_PT);
  assert.equal((content.match(/\nS\n/g) || []).length, 10, "Ten external crop mark strokes");
  assert.deepEqual(await formText(page), ["SQUARE"]);
});

test("invalid dimensions and crop marks that do not fit are rejected instead of silently resizing", async () => {
  const { PDFDocument } = await pdfLib;
  const { createBooklet } = await operations;
  const { DEFAULT_BOOKLET } = await model;
  const source = await PDFDocument.create();
  source.addPage();
  const file = asFile(await source.save());
  await assert.rejects(createBooklet(file, { ...DEFAULT_BOOKLET, pageWidth: 150 }), /pagesDoNotFit/);
  await assert.rejects(createBooklet(file, { ...DEFAULT_BOOKLET, pageHeight: 210, cropMarks: true }), /marksDoNotFit/);
  await assert.rejects(createBooklet(file, { ...DEFAULT_BOOKLET, pageHeight: NaN }), /invalidDimensions/);
});

test("booklet margins position pages from the top and left and reserve space for crop marks", async () => {
  const { getBookletLayout, getCropMarks } = await model;
  const options = { sheetWidth: 220, sheetHeight: 300, pageWidth: 90, pageHeight: 250, marginLeft: 10, marginTop: 15, cropMarks: true };
  const layout = getBookletLayout(options);
  assert.equal(layout.x, 10);
  assert.equal(layout.y, 35);
  assert.equal(getCropMarks(layout).length, 10);
  assert.throws(() => getBookletLayout({ ...options, marginLeft: 2 }), /marksDoNotFit/);
  assert.throws(() => getBookletLayout({ ...options, marginTop: 51 }), /pagesDoNotFit/);
  assert.throws(() => getBookletLayout({ ...options, marginLeft: 37 }), /marksDoNotFit/);
});

test("finished pages exceeding half-sheet width or sheet height do not fit", async () => {
  const { getBookletLayout } = await model;
  const options = { sheetWidth: 210, sheetHeight: 297, pageWidth: 105, pageHeight: 297, marginLeft: 0, marginTop: 0, cropMarks: false };
  assert.doesNotThrow(() => getBookletLayout(options));
  assert.throws(() => getBookletLayout({ ...options, pageWidth: 105.1 }), /pagesDoNotFit/);
  assert.throws(() => getBookletLayout({ ...options, pageHeight: 297.1 }), /pagesDoNotFit/);
  assert.throws(() => getBookletLayout({ ...options, marginLeft: 1 }), /pagesDoNotFit/);
  assert.throws(() => getBookletLayout({ ...options, cropMarks: true }), /marksDoNotFit/);
});

test("fractional dimensions remain exact across margins, crop marks, fitting and layout", async () => {
  const { fitFinishedPage, updateBookletMargins, getBookletLayout, getCropMarks, roundMillimeters, resizeFinishedPage } = await model;
  const settings = { sheetWidth: 215.9, sheetHeight: 279.4, pageWidth: 100, pageHeight: 200, marginLeft: 0.1, marginRight: 0.2, marginTop: 0.3, marginBottom: 0.4, cropMarks: true };
  const fitted = fitFinishedPage(settings.sheetWidth, settings.sheetHeight, settings);
  assert.deepEqual([fitted.pageWidth, fitted.pageHeight], [103.8, 270.7]);
  const layout = getBookletLayout(fitted);
  assert.equal(getCropMarks(layout).length, 10);
  let current = fitted;
  for (let i = 0; i < 50; i++) {
    current = updateBookletMargins(current, { marginLeft: 1.1 }, false);
    current = updateBookletMargins(current, { marginLeft: 0.1 }, false);
    current = updateBookletMargins(current, { cropMarks: false }, false);
    current = updateBookletMargins(current, { cropMarks: true }, false);
  }
  assert.deepEqual([current.pageWidth, current.pageHeight, current.marginLeft], [103.8, 270.7, 0.1]);
  assert.doesNotThrow(() => getBookletLayout(current));
  assert.throws(() => getBookletLayout({ ...current, cropMarks: false, pageWidth: 107.801 }), /pagesDoNotFit/);
  assert.equal(roundMillimeters(0.1 + 0.2), 0.3);
  const ratio = 63 / 88;
  assert.equal(resizeFinishedPage(settings, "pageWidth", 63, ratio).pageHeight, 88);
});

test("increasing margins and enabling crop marks resize pages to fit", async () => {
  const { updateBookletMargins, getBookletLayout, getBookletPosition, resizeFinishedPage } = await model;
  const initial = { sheetWidth: 210, sheetHeight: 297, pageWidth: 105, pageHeight: 297, marginLeft: 0, marginTop: 0, cropMarks: false };
  const margins = updateBookletMargins(initial, { marginLeft: 10, marginTop: 20 }, false);
  assert.equal(margins.pageWidth, 100);
  assert.equal(margins.pageHeight, 277);
  const restored = updateBookletMargins(margins, { marginLeft: 0, marginTop: 0 }, false);
  assert.deepEqual([restored.pageWidth, restored.pageHeight], [105, 297]);
  const otherMargins = updateBookletMargins(initial, { marginRight: 10, marginBottom: 20 }, false);
  assert.deepEqual([otherMargins.pageWidth, otherMargins.pageHeight], [100, 277]);
  const restoredOther = updateBookletMargins(otherMargins, { marginRight: 0, marginBottom: 0 }, false);
  assert.deepEqual([restoredOther.pageWidth, restoredOther.pageHeight], [105, 297]);
  const marked = updateBookletMargins(initial, { cropMarks: true }, false);
  assert.deepEqual([marked.marginLeft, marked.marginTop, marked.pageWidth, marked.pageHeight], [0, 0, 101, 289]);
  assert.doesNotThrow(() => getBookletLayout(marked));
  const unmarked = updateBookletMargins(marked, { cropMarks: false, marginLeft: 0, marginTop: 0 }, false);
  assert.deepEqual([unmarked.pageWidth, unmarked.pageHeight], [105, 297]);
  const withMargins = { ...initial, pageWidth: 101, pageHeight: 289, marginLeft: 4, marginRight: 4, marginTop: 4, marginBottom: 4 };
  const markedWithMargins = updateBookletMargins(withMargins, { cropMarks: true }, false);
  assert.deepEqual([markedWithMargins.pageWidth, markedWithMargins.pageHeight], [97, 281]);
  assert.deepEqual([markedWithMargins.marginLeft, markedWithMargins.marginRight, markedWithMargins.marginTop, markedWithMargins.marginBottom], [4, 4, 4, 4]);
  const restoredWithMargins = updateBookletMargins(markedWithMargins, { cropMarks: false }, false);
  assert.deepEqual([restoredWithMargins.pageWidth, restoredWithMargins.pageHeight], [101, 289]);
  const proportional = updateBookletMargins(initial, { marginTop: 20 }, true);
  near(proportional.pageWidth / proportional.pageHeight, initial.pageWidth / initial.pageHeight);
  const centered = { ...initial, pageHeight: 148.5, marginTop: 74.25 };
  const centeredMarked = updateBookletMargins(centered, { cropMarks: true }, true);
  let position = getBookletPosition(centeredMarked);
  near(position.y, centeredMarked.sheetHeight - position.y - centeredMarked.pageHeight);
  near(position.x, centeredMarked.sheetWidth - position.x - 2 * centeredMarked.pageWidth);
  assert.doesNotThrow(() => getBookletLayout(centeredMarked));
  const centeredUnmarked = updateBookletMargins(centeredMarked, { cropMarks: false, marginLeft: 0 }, true);
  position = getBookletPosition(centeredUnmarked);
  near(position.y, centeredUnmarked.sheetHeight - position.y - centeredUnmarked.pageHeight);
  near(position.x, centeredUnmarked.sheetWidth - position.x - 2 * centeredUnmarked.pageWidth);
  const resized = resizeFinishedPage(marked, "pageWidth", 80, null);
  assert.deepEqual([resized.marginTop, resized.marginBottom, resized.marginLeft, resized.marginRight], [0, 0, 0, 0]);
});

test("the sample PDF detects single covers, double, triple, quadruple and quintuple pages", async () => {
  const { readFile } = require("node:fs/promises");
  const { fixturePath } = await import("../scripts/create-pdf-booklet-fixture.mjs");
  const { inspectPdf, splitPages, createBooklet } = await operations;
  const { DEFAULT_SPLIT, MM_TO_PT, resolvePageSplit } = await model;
  const { PDFDocument } = await pdfLib;
  const file = asFile(await readFile(fixturePath));
  const pages = await inspectPdf(file);
  const settings = { ...DEFAULT_SPLIT, mode: "auto" };
  const detected = pages.map((page, index) => resolvePageSplit(page, index, settings));
  assert.equal(pages.length, 9);
  assert.deepEqual(detected.map(split => split.parts), [1, 2, 3, 1, 4, 3, 2, 5, 1]);
  assert.deepEqual(detected.map(split => split.mode), ["single", "vertical", "vertical", "single", "vertical", "horizontal", "horizontal", "vertical", "single"]);
  const split = await PDFDocument.load(await splitPages(file, settings));
  assert.equal(split.getPageCount(), 22);
  for (const page of split.getPages()) {
    near(page.getWidth(), 140 * MM_TO_PT);
    near(page.getHeight(), 200 * MM_TO_PT);
  }
  assert.ok((await formText(split.getPage(0))).some(text => text.includes("COPERTINA")));
  assert.ok((await formText(split.getPage(21))).some(text => text.includes("RETROCOPERTINA")));
  const booklet = await PDFDocument.load(await createBooklet(file, undefined, settings));
  assert.equal(booklet.getPageCount(), 12, "22 reading pages plus two blanks make six duplex sheets");
});

test("manual counts can mix triples, quadruples and vertical triples with intact covers", async () => {
  const { PDFDocument } = await pdfLib;
  const { splitPages } = await operations;
  const { DEFAULT_SPLIT, getLogicalPages } = await model;
  const source = await PDFDocument.create();
  for (const size of [[120, 200], [360, 200], [480, 200], [120, 600], [120, 200]]) source.addPage(size);
  const settings = { ...DEFAULT_SPLIT, mode: "vertical", parts: 3, position: 40, overrides: {
    0: "single", 2: { mode: "vertical", parts: 4 }, 3: { mode: "horizontal", parts: 3 }, 4: "single"
  } };
  const result = await PDFDocument.load(await splitPages(asFile(await source.save()), settings));
  assert.equal(result.getPageCount(), 12);
  for (const page of result.getPages()) { near(page.getWidth(), 120); near(page.getHeight(), 200); }
  const logical = getLogicalPages(source.getPages().map(page => page.getSize()), settings);
  assert.deepEqual(logical.map(page => page.sourceIndex), [0, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 4]);
  assert.deepEqual(logical.slice(8, 11).map(page => page.partIndex), [0, 1, 2]);
  near(logical[8].bounds.top, 600);
  near(logical[8].bounds.bottom, 400);
  near(logical[10].bounds.top, 200);
  near(logical[10].bounds.bottom, 0);
});

test("rotated cropped triples follow the visible page direction", async () => {
  const { PDFDocument, degrees } = await pdfLib;
  const { splitPages } = await operations;
  const { DEFAULT_SPLIT } = await model;
  const source = await PDFDocument.create();
  for (const rotation of [0, 90, 180, 270]) {
    const page = source.addPage([740, 400]);
    page.setCropBox(50, 50, 600, 200);
    page.setRotation(degrees(rotation));
  }
  const result = await PDFDocument.load(await splitPages(asFile(await source.save()), { ...DEFAULT_SPLIT, mode: "auto", singlePageAspect: 1 }));
  assert.equal(result.getPageCount(), 12);
  for (const page of result.getPages()) { near(page.getWidth(), 200); near(page.getHeight(), 200); }
});

test("invalid manual section counts are rejected", async () => {
  const { getLogicalPages, DEFAULT_SPLIT } = await model;
  for (const parts of [0, 1, 2.5, NaN, 101]) assert.throws(() => getLogicalPages([{ width: 400, height: 200 }], { ...DEFAULT_SPLIT, mode: "vertical", parts }), /Invalid split count/);
});

test("single/double detection uses source pages even when the requested page shape differs", async () => {
  const { readFile } = require("node:fs/promises");
  const { resolve } = require("node:path");
  const { fixturesDirectory } = await import("../scripts/create-pdf-booklet-fixtures.mjs");
  const { inspectPdf, splitPages } = await operations;
  const { DEFAULT_SPLIT, getLogicalPages, MM_TO_PT } = await model;
  const { PDFDocument } = await pdfLib;
  const file = asFile(await readFile(resolve(fixturesDirectory, "02-singole-e-doppie.pdf")));
  const pages = await inspectPdf(file);
  for (const aspect of [0.5, 0.7, 1]) {
    const options = { ...DEFAULT_SPLIT, mode: "auto", singlePageAspect: aspect };
    const logical = getLogicalPages(pages, options);
    assert.deepEqual(pages.map((_, index) => logical.filter(page => page.sourceIndex === index).length), [1, 2, 1, 2, 1, 2, 1]);
    const split = await PDFDocument.load(await splitPages(file, options));
    assert.equal(split.getPageCount(), 10);
    for (const page of split.getPages()) { near(page.getWidth(), 140 * MM_TO_PT); near(page.getHeight(), 200 * MM_TO_PT); }
  }
});

test("square and landscape originals supply their own single-page shape", async () => {
  const { DEFAULT_SPLIT, getLogicalPages } = await model;
  for (const [width, height] of [[100, 100], [200, 100]]) {
    const pages = [{ width, height }, { width: width * 2, height }, { width, height: height * 3 }, { width, height }];
    const logical = getLogicalPages(pages, { ...DEFAULT_SPLIT, mode: "auto" });
    assert.deepEqual(pages.map((_, index) => logical.filter(page => page.sourceIndex === index).length), [1, 2, 3, 1]);
    for (const page of logical) { near(page.width, width); near(page.height, height); }
  }
});

test("finished dimensions follow the dominant page shape after the configured cuts", async () => {
  const { DEFAULT_BOOKLET, DEFAULT_SPLIT, getLogicalPages, getLogicalPageAspect, resizeFinishedPage } = await model;
  const originals = [{ width: 400, height: 200 }, { width: 420, height: 200 }, { width: 140, height: 400 }];
  const split = { ...DEFAULT_SPLIT, mode: "vertical", parts: 3, overrides: { 0: "single", 2: { mode: "horizontal", parts: 2 } } };
  const aspect = getLogicalPageAspect(getLogicalPages(originals, split));
  near(aspect, 0.7); // Five 140 × 200 pages outweigh the unusual cover.
  const width = resizeFinishedPage({ ...DEFAULT_BOOKLET, pageWidth: 63, pageHeight: 88 }, "pageWidth", 63, aspect);
  assert.equal(width.pageWidth, 63);
  assert.equal(width.pageHeight, 90);
  const height = resizeFinishedPage(width, "pageHeight", 100, aspect);
  assert.equal(height.pageWidth, 70);
  assert.equal(height.pageHeight, 100);
  assert.equal(resizeFinishedPage(height, "pageWidth", 60, null).pageHeight, 100);
  assert.equal(height.sheetWidth, DEFAULT_BOOKLET.sheetWidth);
  const updated = getLogicalPages(originals, { ...split, parts: 6 });
  near(getLogicalPageAspect(updated), 0.35);
  assert.equal(resizeFinishedPage(width, "pageWidth", 63, getLogicalPageAspect(updated)).pageHeight, 180);
  assert.equal(getLogicalPageAspect([]), null);
});

test("all combination PDFs produce their documented page counts and booklet sizes", async t => {
  const { readFile } = require("node:fs/promises");
  const { resolve } = require("node:path");
  const { fixturesDirectory } = await import("../scripts/create-pdf-booklet-fixtures.mjs");
  const manifest = JSON.parse(await readFile(resolve(fixturesDirectory, "manifest.json"), "utf8"));
  const { PDFDocument } = await pdfLib;
  const { inspectPdf, splitPages, createBooklet } = await operations;
  const { getLogicalPages, getBookletPages, MM_TO_PT } = await model;
  assert.deepEqual(manifest.map(entry => entry.expected.readingPages), [8, 10, 12, 12, 29, 14, 7, 9]);
  assert.deepEqual(manifest.map(entry => entry.expected.blankPages), [0, 2, 0, 0, 3, 2, 1, 3]);
  for (const entry of manifest) await t.test(entry.filename, async () => {
    const bytes = await readFile(resolve(fixturesDirectory, entry.filename));
    const file = asFile(bytes);
    const source = await PDFDocument.load(bytes);
    const visible = await inspectPdf(file);
    assert.equal(source.getPageCount(), entry.expected.sourcePages);
    const logical = getLogicalPages(visible, entry.split);
    assert.equal(logical.length, entry.expected.readingPages);
    for (const [index, original] of entry.originals.entries()) {
      assert.equal(source.getPage(index).getRotation().angle, original.rotation);
      near(source.getPage(index).getCropBox().x, original.cropMarginMm * MM_TO_PT);
      assert.equal(logical.filter(page => page.sourceIndex === index).length, original.parts);
    }
    const split = await PDFDocument.load(await splitPages(file, entry.split));
    assert.equal(split.getPageCount(), entry.expected.readingPages);
    let index = 0;
    for (const original of entry.originals) for (let part = 0; part < original.parts; part++, index++) {
      near(split.getPage(index).getWidth(), original.sectionWidthMm * MM_TO_PT);
      near(split.getPage(index).getHeight(), original.sectionHeightMm * MM_TO_PT);
    }
    const booklet = await PDFDocument.load(await createBooklet(file, undefined, entry.split));
    assert.equal(booklet.getPageCount(), entry.expected.pdfSides);
    assert.equal(entry.expected.pdfSides * 2 - logical.length, entry.expected.blankPages);
    assert.ok(getBookletPages(logical.length).slice(logical.length).every(page => page === null));
    if (entry.filename.startsWith("08-")) assert.equal(getLogicalPages(visible, { ...entry.split, overrides: {} }).length, 11, "Same-size covers need the documented manual exclusions");
  });
});

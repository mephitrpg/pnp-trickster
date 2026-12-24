import { PDFDocument, degrees, rgb } from "../../../vendor/pdf-lib.esm.min.js";
import { bookletOrder, DEFAULT_BOOKLET, DEFAULT_SPLIT, getBookletLayout, getCropMarks, getOriginalCropMarks, getOriginalPageLayout, getLogicalPages, MM_TO_PT, type BookletOptions, type SourcePage, type SplitOptions } from "./model.ts";

type PdfFile = { arrayBuffer: () => Promise<ArrayBuffer> };

const ensureEmbeddablePage = (page) => {
  // pdf-lib cannot embed an otherwise valid blank page without a Contents stream.
  if (!page.node.Contents()) page.drawRectangle({ x: 0, y: 0, width: 0, height: 0, opacity: 0 });
};

function visiblePage(page) {
  const crop = page.getCropBox();
  const media = page.getMediaBox();
  const x = Math.max(crop.x, media.x), y = Math.max(crop.y, media.y);
  const width = Math.min(crop.x + crop.width, media.x + media.width) - x;
  const height = Math.min(crop.y + crop.height, media.y + media.height) - y;
  const rotation = ((page.getRotation().angle % 360) + 360) % 360;
  if (width <= 0 || height <= 0 || rotation % 90 !== 0) throw new Error("Invalid page geometry");
  return { x, y, width, height, rotation };
}

function displayedSize(page): SourcePage {
  const { width, height, rotation } = visiblePage(page);
  return rotation % 180 === 0 ? { width, height } : { width: height, height: width };
}

export async function inspectPdf(file: PdfFile): Promise<SourcePage[]> {
  const source = await PDFDocument.load(await file.arrayBuffer());
  return source.getPages().map(displayedSize);
}

/** Bake the visible crop and clockwise /Rotate into vector content before splitting. */
async function normalizeSource(file: PdfFile) {
  const source = await PDFDocument.load(await file.arrayBuffer());
  const normalized = await PDFDocument.create();
  for (const page of source.getPages()) {
    ensureEmbeddablePage(page);
    const { x, y, width, height, rotation } = visiblePage(page);
    const embedded = await normalized.embedPage(page, { left: x, bottom: y, right: x + width, top: y + height });
    const size = displayedSize(page);
    normalized.addPage([size.width, size.height]).drawPage(embedded, {
      x: rotation === 180 ? width : rotation === 270 ? height : 0,
      y: rotation === 90 ? width : rotation === 180 ? height : 0,
      width, height, rotate: degrees(-rotation)
    });
  }
  // Materialize the embedded XObjects before another document copies these pages.
  await normalized.flush();
  return normalized;
}

export async function splitPages(file: PdfFile, options: SplitOptions = { ...DEFAULT_SPLIT, mode: "vertical" }) {
  const source = await normalizeSource(file);
  const output = await PDFDocument.create();
  const pages = source.getPages();
  for (const logical of getLogicalPages(pages.map(page => page.getSize()), options)) {
    const embedded = await output.embedPage(pages[logical.sourceIndex], logical.bounds);
    output.addPage([logical.width, logical.height]).drawPage(embedded, { width: logical.width, height: logical.height });
  }

  return output.save();
}

export const splitPagesInHalf = splitPages;

export async function createBooklet(file: PdfFile, options: BookletOptions = DEFAULT_BOOKLET, split: SplitOptions = DEFAULT_SPLIT, preserveOriginalAspect = false) {
  const layout = getBookletLayout(options);
  const source = await normalizeSource(file);
  const output = await PDFDocument.create();
  const pages = source.getPages();
  const logical = getLogicalPages(pages.map(page => page.getSize()), split);
  for (const pair of bookletOrder(logical.length)) {
    const sheet = output.addPage([layout.sheetWidth * MM_TO_PT, layout.sheetHeight * MM_TO_PT]);
    const pageLayouts = pair.map((index, slot) => getOriginalPageLayout(layout, index === null ? null : logical[index], slot));
    for (const [slot, index] of pair.entries()) {
      if (index === null) continue;
      const page = logical[index];
      const embedded = await output.embedPage(pages[page.sourceIndex], page.bounds);
      const bounds = preserveOriginalAspect ? pageLayouts[slot] : { x: layout.x + slot * layout.pageWidth, y: layout.y, width: layout.pageWidth, height: layout.pageHeight };
      sheet.drawPage(embedded, {
        x: bounds.x * MM_TO_PT, y: bounds.y * MM_TO_PT,
        width: bounds.width * MM_TO_PT, height: bounds.height * MM_TO_PT
      });
    }
    if (options.cropMarks) for (const line of (preserveOriginalAspect ? getOriginalCropMarks(pageLayouts) : getCropMarks(layout))) sheet.drawLine({
      start: { x: line.x1 * MM_TO_PT, y: line.y1 * MM_TO_PT },
      end: { x: line.x2 * MM_TO_PT, y: line.y2 * MM_TO_PT },
      thickness: 0.4, color: rgb(0, 0, 0)
    });
  }
  output.setTitle("Booklet");
  return output.save();
}

export async function joinPagesSideBySide(file: PdfFile) {
  const source = await normalizeSource(file);
  const output = await PDFDocument.create();
  const pages = source.getPages();

  for (let index = 0; index < pages.length; index += 2) {
    const first = pages[index];
    const second = pages[index + 1];
    ensureEmbeddablePage(first);
    if (second) ensureEmbeddablePage(second);
    const { width, height } = first.getSize();
    const joined = output.addPage([width * 2, height]);
    joined.drawPage(await output.embedPage(first), { x: 0, y: 0, width, height });
    if (second) {
      const secondSize = second.getSize();
      const scale = Math.min(width / secondSize.width, height / secondSize.height);
      joined.drawPage(await output.embedPage(second), {
        x: width + (width - secondSize.width * scale) / 2,
        y: (height - secondSize.height * scale) / 2,
        width: secondSize.width * scale,
        height: secondSize.height * scale
      });
    }
  }

  return output.save();
}

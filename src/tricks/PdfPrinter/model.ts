export type SourcePage = { width: number; height: number };
export type PageSplit = "single" | "vertical" | "horizontal";
export type PageSplitSetting = { mode: PageSplit; parts: number };
// Strings retain compatibility with previously saved per-page choices.
export type PageSplitOverride = PageSplit | PageSplitSetting;
export type SplitOptions = {
  mode: "none" | "auto" | "vertical" | "horizontal";
  position: number;
  parts?: number;
  singlePageAspect: number;
  overrides: Record<number, PageSplitOverride>;
};
export type BookletOptions = {
  sheetWidth: number;
  sheetHeight: number;
  pageWidth: number;
  pageHeight: number;
  marginLeft?: number;
  marginTop?: number;
  marginRight?: number;
  marginBottom?: number;
  cropMarks: boolean;
};
export type LogicalPage = SourcePage & {
  sourceIndex: number;
  part: "whole" | "left" | "right" | "top" | "bottom" | "section";
  partIndex: number;
  partCount: number;
  bounds: { left: number; bottom: number; right: number; top: number };
};

export const MAX_SPLIT_PARTS = 100;
export const DEFAULT_SPLIT: SplitOptions = { mode: "auto", parts: 2, position: 50, singlePageAspect: 0.7, overrides: {} };
export const DEFAULT_BOOKLET: BookletOptions = { sheetWidth: 297, sheetHeight: 210, pageWidth: 140, pageHeight: 200, cropMarks: true };
export const PAPER_SIZES = { A5: [148, 210], A4: [210, 297], A3: [297, 420], Letter: [215.9, 279.4], Legal: [215.9, 355.6] } as const;
export const MM_TO_PT = 72 / 25.4;
const MICRONS_PER_MM = 1000;
const toMicrons = (mm: number) => Math.round(mm * MICRONS_PER_MM);
const toMm = (microns: number) => microns / MICRONS_PER_MM;
export const roundMillimeters = (mm: number) => toMm(toMicrons(mm));

export function fitFinishedPage(width: number, height: number, options: BookletOptions): BookletOptions {
  const crop = options.cropMarks ? 8000 : 0;
  const availableWidth = toMicrons(width) - toMicrons(options.marginLeft ?? 0) - toMicrons(options.marginRight ?? 0) - crop;
  const availableHeight = toMicrons(height) - toMicrons(options.marginTop ?? 0) - toMicrons(options.marginBottom ?? 0) - crop;
  return { ...options, pageWidth: toMm(Math.max(1000, Math.floor(availableWidth / 2))), pageHeight: toMm(Math.max(1000, availableHeight)) };
}

function checkedParts(parts: number) {
  if (!Number.isInteger(parts) || parts < 2 || parts > MAX_SPLIT_PARTS) throw new Error("Invalid split count");
  return parts;
}

export function resolvePageSplit(page: SourcePage, index: number, options: SplitOptions): PageSplitSetting {
  const override = options.overrides[index];
  const mode = typeof override === "string" ? override : override?.mode;
  if (mode === "single" || (!override && options.mode === "none")) return { mode: "single", parts: 1 };
  if (mode || options.mode !== "auto") return {
    mode: mode || options.mode as PageSplit,
    parts: checkedParts(typeof override === "object" ? override.parts : options.parts ?? 2)
  };
  // Infer the nearest whole number of equally sized source pages in either
  // direction. The print size must never determine where source pages are cut.
  const aspect = page.width / page.height;
  const error = (ratio: number) => Math.abs(Math.log(ratio / options.singlePageAspect));
  const candidates = [{ mode: "single" as PageSplit, parts: 1, error: error(aspect) }];
  const across = Math.round(aspect / options.singlePageAspect);
  const down = Math.round(options.singlePageAspect / aspect);
  if (across >= 2 && across <= MAX_SPLIT_PARTS) candidates.push({ mode: "vertical", parts: across, error: error(aspect / across) });
  if (down >= 2 && down <= MAX_SPLIT_PARTS) candidates.push({ mode: "horizontal", parts: down, error: error(aspect * down) });
  candidates.sort((a, b) => a.error - b.error);
  const best = candidates[0];
  return best.error <= Math.log(1.25) ? { mode: best.mode, parts: best.parts } : { mode: "single", parts: 1 };
}

/** Use the smallest originals as possible single-page references, keeping the
 * saved aspect as a fallback for documents containing only spreads. */
export function getSourceSplitOptions(pages: SourcePage[], options: SplitOptions): SplitOptions {
  if (options.mode !== "auto" || !pages.length) return options;
  const smallest = pages.reduce((area, page) => Math.min(area, page.width * page.height), Infinity);
  const candidates = new Set([options.singlePageAspect, ...pages
    .filter(page => page.width * page.height <= smallest * 1.01)
    .map(page => page.width / page.height)]);
  const score = (aspect: number) => pages.reduce((sum, page, index) => {
    if (options.overrides[index]) return sum;
    const split = resolvePageSplit(page, index, { ...options, singlePageAspect: aspect });
    const ratio = page.width / page.height * (split.mode === "horizontal" ? split.parts : split.mode === "vertical" ? 1 / split.parts : 1);
    // Prefer fewer cuts when several source shapes explain the document equally well.
    return sum + Math.abs(Math.log(ratio / aspect)) + split.parts * 0.0001;
  }, 0);
  let aspect = options.singlePageAspect, best = score(aspect);
  for (const candidate of candidates) {
    const error = score(candidate);
    if (error < best) { aspect = candidate; best = error; }
  }
  return aspect === options.singlePageAspect ? options : { ...options, singlePageAspect: aspect };
}

/** Percentages from the left/top; only two-part splits can be asymmetric. */
export function getSplitPositions(split: PageSplitSetting, position: number): number[] {
  if (split.mode === "single") return [];
  if (split.parts === 2) return [position];
  return Array.from({ length: split.parts - 1 }, (_, index) => 100 * (index + 1) / split.parts);
}

export function getLogicalPages(pages: SourcePage[], options: SplitOptions): LogicalPage[] {
  if (!Number.isFinite(options.position) || options.position <= 0 || options.position >= 100) throw new Error("Invalid split position");
  options = getSourceSplitOptions(pages, options);
  return pages.flatMap(({ width, height }, sourceIndex): LogicalPage[] => {
    const split = resolvePageSplit({ width, height }, sourceIndex, options);
    const edges = [0, ...getSplitPositions(split, options.position).map(percent => percent / 100), 1];
    return Array.from({ length: split.parts }, (_, partIndex) => {
      const start = edges[partIndex], end = edges[partIndex + 1];
      const bounds = split.mode === "vertical"
        ? { left: width * start, bottom: 0, right: width * end, top: height }
        : split.mode === "horizontal"
          ? { left: 0, bottom: height * (1 - end), right: width, top: height * (1 - start) }
          : { left: 0, bottom: 0, right: width, top: height };
      const part = split.mode === "single" ? "whole" : split.parts > 2 ? "section"
        : split.mode === "vertical" ? partIndex === 0 ? "left" : "right" : partIndex === 0 ? "top" : "bottom";
      return { sourceIndex, part, partIndex, partCount: split.parts, width: bounds.right - bounds.left, height: bounds.top - bounds.bottom, bounds };
    });
  });
}

/** Use the most common shape after splitting, so an unusual cover does not
 * determine the proportions of the whole booklet. */
export function getLogicalPageAspect(pages: SourcePage[]): number | null {
  const groups: { aspect: number; count: number }[] = [];
  for (const { width, height } of pages) {
    const aspect = width / height;
    if (!Number.isFinite(aspect) || aspect <= 0) continue;
    const group = groups.find(group => Math.abs(Math.log(aspect / group.aspect)) < 0.001);
    if (group) group.count++; else groups.push({ aspect, count: 1 });
  }
  return groups.sort((a, b) => b.count - a.count)[0]?.aspect ?? null;
}

export function resizeFinishedPage(options: BookletOptions, key: "pageWidth" | "pageHeight", value: number, aspect: number | null): BookletOptions {
  value = roundMillimeters(value);
  const next = { ...options, [key]: value };
  if (aspect !== null && Number.isFinite(aspect) && aspect > 0) {
    if (key === "pageWidth") next.pageHeight = roundMillimeters(value / aspect);
    else next.pageWidth = roundMillimeters(value * aspect);
  }
  return next;
}

export function updateBookletMargins(options: BookletOptions, changes: { marginLeft?: number; marginTop?: number; marginRight?: number; marginBottom?: number; cropMarks?: boolean }, keepProportions: boolean): BookletOptions {
  const oldLeft = options.marginLeft ?? Math.max(0, (options.sheetWidth - 2 * options.pageWidth) / 2);
  const oldTop = options.marginTop ?? Math.max(0, (options.sheetHeight - options.pageHeight) / 2);
  const oldRight = options.marginRight ?? Math.max(0, options.sheetWidth - oldLeft - 2 * options.pageWidth);
  const oldBottom = options.marginBottom ?? Math.max(0, options.sheetHeight - oldTop - options.pageHeight);
  const cropMarks = changes.cropMarks ?? options.cropMarks;
  const marginLeft = roundMillimeters(changes.marginLeft ?? oldLeft), marginTop = roundMillimeters(changes.marginTop ?? oldTop);
  const marginRight = roundMillimeters(changes.marginRight ?? oldRight), marginBottom = roundMillimeters(changes.marginBottom ?? oldBottom);
  const cropSpace = cropMarks ? 8000 : 0, oldCropSpace = options.cropMarks ? 8000 : 0;
  const originalWidth = toMicrons(options.pageWidth), originalHeight = toMicrons(options.pageHeight);
  const maxWidth = Math.max(1000, Math.floor((toMicrons(options.sheetWidth) - toMicrons(marginLeft) - toMicrons(marginRight) - cropSpace) / 2));
  const maxHeight = Math.max(1000, toMicrons(options.sheetHeight) - toMicrons(marginTop) - toMicrons(marginBottom) - cropSpace);
  const width = Math.min(maxWidth, Math.max(1000, Math.floor(originalWidth - (toMicrons(marginLeft) - toMicrons(oldLeft) + toMicrons(marginRight) - toMicrons(oldRight) + cropSpace - oldCropSpace) / 2)));
  const height = Math.min(maxHeight, Math.max(1000, originalHeight - (toMicrons(marginTop) - toMicrons(oldTop) + toMicrons(marginBottom) - toMicrons(oldBottom) + cropSpace - oldCropSpace)));
  const widthScale = width / originalWidth, heightScale = height / originalHeight;
  const intendedScale = widthScale < 1 || heightScale < 1 ? Math.min(widthScale, heightScale) : Math.max(widthScale, heightScale);
  const scale = Math.min(intendedScale, maxWidth / originalWidth, maxHeight / originalHeight);
  const pageWidth = toMm(keepProportions ? Math.min(maxWidth, Math.round(originalWidth * scale)) : width);
  const pageHeight = toMm(keepProportions ? Math.min(maxHeight, Math.round(originalHeight * scale)) : height);
  return { ...options, marginLeft, marginTop, marginRight, marginBottom, cropMarks, pageWidth, pageHeight };
}

/** Reading order after printing and folding, including trailing blank pages. */
export function getBookletPages(count: number): (number | null)[] {
  return Array.from({ length: Math.ceil(count / 4) * 4 }, (_, index) => index < count ? index : null);
}

/** Impose the reading sequence onto the front/back sides of nested sheets. */
export function bookletOrder(count: number): [number | null, number | null][] {
  const pages = getBookletPages(count);
  const padded = pages.length;
  return Array.from({ length: padded / 2 }, (_, side) => side % 2 === 0
    ? [pages[padded - 1 - side], pages[side]]
    : [pages[side], pages[padded - 1 - side]]);
}

export function getBookletLayout(options: BookletOptions) {
  const { sheetWidth, sheetHeight, pageWidth, pageHeight, cropMarks } = options;
  if (![sheetWidth, sheetHeight, pageWidth, pageHeight].every(n => Number.isFinite(n) && toMicrons(n) > 0)) throw new Error("invalidDimensions");
  const { left, top, right, bottom, x, y } = getBookletPosition(options);
  if ([options.marginLeft, options.marginTop, options.marginRight, options.marginBottom].some(n => n !== undefined && (!Number.isFinite(n) || n < 0))) throw new Error("invalidDimensions");
  const sheetW = toMicrons(sheetWidth), sheetH = toMicrons(sheetHeight), pageW = toMicrons(pageWidth), pageH = toMicrons(pageHeight);
  if (sheetW - toMicrons(left) - toMicrons(right) - 2 * pageW < 0 || sheetH - toMicrons(top) - toMicrons(bottom) - pageH < 0) throw new Error("pagesDoNotFit");
  if (cropMarks && [x, y, toMm(sheetW) - x - 2 * toMm(pageW), toMm(sheetH) - y - toMm(pageH)].some(margin => Math.round(margin * 2000) < 8000)) throw new Error("marksDoNotFit");
  return { x, y, pageWidth: toMm(pageW), pageHeight: toMm(pageH), sheetWidth: toMm(sheetW), sheetHeight: toMm(sheetH) };
}

export function getBookletPosition(options: BookletOptions) {
  const sheetWidth = toMicrons(options.sheetWidth), sheetHeight = toMicrons(options.sheetHeight);
  const pageWidth = toMicrons(options.pageWidth), pageHeight = toMicrons(options.pageHeight);
  const left = options.marginLeft === undefined ? Math.max(0, Math.floor((sheetWidth - pageWidth * 2) / 2)) : toMicrons(options.marginLeft);
  const top = options.marginTop === undefined ? Math.max(0, Math.floor((sheetHeight - pageHeight) / 2)) : toMicrons(options.marginTop);
  const right = options.marginRight === undefined ? Math.max(0, sheetWidth - left - pageWidth * 2) : toMicrons(options.marginRight);
  const bottom = options.marginBottom === undefined ? Math.max(0, sheetHeight - top - pageHeight) : toMicrons(options.marginBottom);
  return { left: toMm(left), top: toMm(top), right: toMm(right), bottom: toMm(bottom), x: toMm(left + (sheetWidth - left - right - 2 * pageWidth) / 2), y: toMm(bottom + (sheetHeight - top - bottom - pageHeight) / 2) };
}

export function getCropMarks(layout: ReturnType<typeof getBookletLayout>) {
  const { x, y, pageWidth, pageHeight } = layout;
  const lines: { x1: number; y1: number; x2: number; y2: number }[] = [];
  // Half-micrometre units retain exact centering for odd sheet dimensions.
  const left = Math.round(x * 2000), bottom = Math.round(y * 2000);
  const width = toMicrons(pageWidth) * 2, height = toMicrons(pageHeight) * 2;
  const add = (x1: number, y1: number, x2: number, y2: number) => lines.push({ x1: x1 / 2000, y1: y1 / 2000, x2: x2 / 2000, y2: y2 / 2000 });
  for (const edge of [left, left + width, left + 2 * width]) {
    add(edge, bottom - 8000, edge, bottom - 2000);
    add(edge, bottom + height + 2000, edge, bottom + height + 8000);
  }
  for (const edge of [bottom, bottom + height]) {
    add(left - 8000, edge, left - 2000, edge);
    add(left + 2 * width + 2000, edge, left + 2 * width + 8000, edge);
  }
  return lines;
}

/** Fit a source page against the fold, keeping its own proportions. */
export function getOriginalPageLayout(layout: ReturnType<typeof getBookletLayout>, page: SourcePage | null, slot: number) {
  const scale = page ? Math.min(layout.pageWidth / page.width, layout.pageHeight / page.height) : 1;
  const width = page ? page.width * scale : layout.pageWidth;
  const height = page ? page.height * scale : layout.pageHeight;
  return { x: layout.x + layout.pageWidth + (slot === 0 ? -width : 0), y: layout.y + (layout.pageHeight - height) / 2, width, height };
}

/** Crop marks follow each page's outer edge and its top and bottom at the fold. */
export function getOriginalCropMarks(pages: ReturnType<typeof getOriginalPageLayout>[]) {
  const lines: { x1: number; y1: number; x2: number; y2: number }[] = [];
  const add = (x1: number, y1: number, x2: number, y2: number) => {
    if (!lines.some(line => Math.abs(line.x1 - x1) < 0.000001 && Math.abs(line.y1 - y1) < 0.000001 && Math.abs(line.x2 - x2) < 0.000001 && Math.abs(line.y2 - y2) < 0.000001)) lines.push({ x1, y1, x2, y2 });
  };
  pages.forEach(({ x, y, width, height }, slot) => {
    for (const edge of [x, x + width]) {
      add(edge, y - 4, edge, y - 1);
      add(edge, y + height + 1, edge, y + height + 4);
    }
    const outer = slot === 0 ? x : x + width;
    for (const edge of [y, y + height]) {
      if (slot === 0) add(outer - 4, edge, outer - 1, edge);
      else add(outer + 1, edge, outer + 4, edge);
    }
  });
  return lines;
}

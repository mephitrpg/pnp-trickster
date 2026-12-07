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
  const next = { ...options, [key]: value };
  if (aspect !== null && Number.isFinite(aspect) && aspect > 0) {
    if (key === "pageWidth") next.pageHeight = Math.round(value / aspect * 10) / 10;
    else next.pageWidth = Math.round(value * aspect * 10) / 10;
  }
  return next;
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
  if (![sheetWidth, sheetHeight, pageWidth, pageHeight].every(n => Number.isFinite(n) && n > 0)) throw new Error("invalidDimensions");
  const x = (sheetWidth - pageWidth * 2) / 2;
  const y = (sheetHeight - pageHeight) / 2;
  if (x < -0.001 || y < -0.001) throw new Error("pagesDoNotFit");
  if (cropMarks && (x < 4 || y < 4)) throw new Error("marksDoNotFit");
  return { x, y, pageWidth, pageHeight, sheetWidth, sheetHeight };
}

export function getCropMarks(layout: ReturnType<typeof getBookletLayout>) {
  const { x, y, pageWidth, pageHeight } = layout;
  const lines: { x1: number; y1: number; x2: number; y2: number }[] = [];
  for (const edge of [x, x + pageWidth, x + 2 * pageWidth]) {
    lines.push({ x1: edge, y1: y - 4, x2: edge, y2: y - 1 });
    lines.push({ x1: edge, y1: y + pageHeight + 1, x2: edge, y2: y + pageHeight + 4 });
  }
  for (const edge of [y, y + pageHeight]) {
    lines.push({ x1: x - 4, y1: edge, x2: x - 1, y2: edge });
    lines.push({ x1: x + 2 * pageWidth + 1, y1: edge, x2: x + 2 * pageWidth + 4, y2: edge });
  }
  return lines;
}

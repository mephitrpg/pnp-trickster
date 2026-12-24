import { useEffect, useId, useRef, useState } from "react";
import { appStore } from "../../app-core.ts";
import { withLoading } from "../../components/LoadingOverlay/LoadingOverlay.tsx";
import { downloadPdf } from "./download.ts";
import { runPdfWorker } from "./worker-client.ts";
import { useLocalization } from "../../LocalizationProvider.tsx";
import { Input } from "../../components/Input/Input.tsx";
import { Button } from "../../components/Button/Button.tsx";
import Dropdown from "../../components/Dropdown/Dropdown.tsx";
import { SourcePages } from "./SourcePages.tsx";
import { loadPdfJs } from "../../components/PdfPreview/pdfjs.ts";
import { bookletOrder, DEFAULT_BOOKLET, DEFAULT_SPLIT, fitFinishedPage, getBookletLayout, getBookletPosition, getCropMarks, getOriginalCropMarks, getOriginalPageLayout, getLogicalPages, getSourceSplitOptions, MAX_SPLIT_PARTS, PAPER_SIZES, resizeFinishedPage, roundMillimeters, updateBookletMargins, type BookletOptions, type LogicalPage, type SourcePage, type SplitOptions } from "./model.ts";

const STORE_KEY = "pdf-booklet";
const INITIAL_BOOKLET: BookletOptions = { ...DEFAULT_BOOKLET, sheetWidth: 210, sheetHeight: 297, pageWidth: 97, pageHeight: 281, marginLeft: 4, marginTop: 4, marginRight: 4, marginBottom: 4 };
type Paper = keyof typeof PAPER_SIZES | "custom";
type Orientation = "portrait" | "landscape";
type AspectMode = "free" | "finished" | "original";
type SavedState = { file?: File; booklet?: BookletOptions; split?: SplitOptions; keepPageAspect?: boolean; aspectMode?: AspectMode; paper?: Paper; orientation?: Orientation };

function paperFromDimensions({ sheetWidth, sheetHeight }: BookletOptions): Paper {
  return (Object.entries(PAPER_SIZES).find(([, [w, h]]) =>
    (w === sheetWidth && h === sheetHeight) || (h === sheetWidth && w === sheetHeight))?.[0] as Paper | undefined) ?? "custom";
}

function SheetPreview({ booklet, file, logical, order, aspectMode }: { booklet: BookletOptions; file: File | null; logical: LogicalPage[]; order: [number | null, number | null][]; aspectMode: AspectMode }) {
  const { t } = useLocalization();
  const clipId = useId();
  const [images, setImages] = useState<(string | null)[]>([]);
  const [failed, setFailed] = useState(false);
  const firstSide = JSON.stringify((order[0] ?? [null, null]).map(index => index === null ? null : logical[index]));
  useEffect(() => {
    let active = true, loadingTask: any, renderTask: any;
    setImages([]); setFailed(false);
    if (!file) return;
    void (async () => {
      const [pdfjs, data] = await Promise.all([loadPdfJs(), file.arrayBuffer()]);
      if (!active) return;
      loadingTask = pdfjs.getDocument({ data });
      const pdf = await loadingTask.promise;
      const result: (string | null)[] = [];
      for (const logicalPage of JSON.parse(firstSide) as (LogicalPage | null)[]) {
        if (!active) return;
        if (!logicalPage) { result.push(null); continue; }
        const page = await pdf.getPage(logicalPage.sourceIndex + 1);
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: Math.min(1.5, 800 / Math.max(base.width, base.height)) });
        const source = document.createElement("canvas"); source.width = Math.ceil(viewport.width); source.height = Math.ceil(viewport.height);
        renderTask = page.render({ canvasContext: source.getContext("2d"), viewport });
        await renderTask.promise; renderTask = undefined;
        if (!active) return;
        const { bounds } = logicalPage;
        const sx = bounds.left / base.width * viewport.width, sy = (base.height - bounds.top) / base.height * viewport.height;
        const sw = (bounds.right - bounds.left) / base.width * viewport.width, sh = (bounds.top - bounds.bottom) / base.height * viewport.height;
        const cropped = document.createElement("canvas"); cropped.width = Math.max(1, Math.ceil(sw)); cropped.height = Math.max(1, Math.ceil(sh));
        cropped.getContext("2d").drawImage(source, sx, sy, sw, sh, 0, 0, cropped.width, cropped.height);
        result.push(cropped.toDataURL());
      }
      if (active) setImages(result);
    })().catch(error => { if (active) { console.warn("Unable to render layout preview", error); setFailed(true); } });
    return () => { active = false; renderTask?.cancel(); void loadingTask?.destroy(); };
  }, [file, firstSide]);
  const { sheetWidth, sheetHeight, pageWidth, pageHeight, cropMarks } = booklet;
  if (![sheetWidth, sheetHeight, pageWidth, pageHeight].every(value => Number.isFinite(value) && value > 0)) return null;
  const position = getBookletPosition(booklet), x = position.x, y = sheetHeight - position.y - pageHeight;
  const pad = Math.max(sheetWidth, sheetHeight) * 0.06;
  const actualSizes = new Map<string, { width: number; height: number; count: number }>();
  const dimensions = { x: position.x, y: position.y, sheetWidth, sheetHeight, pageWidth, pageHeight };
  for (const page of logical) {
    const actual = aspectMode === "original" ? getOriginalPageLayout(dimensions, page, 0) : { width: pageWidth, height: pageHeight };
    const width = roundMillimeters(actual.width), height = roundMillimeters(actual.height);
    const key = `${width}×${height}`;
    const group = actualSizes.get(key);
    if (group) group.count++; else actualSizes.set(key, { width, height, count: 1 });
  }
  let marks: ReturnType<typeof getCropMarks> = [];
  try {
    const layout = getBookletLayout(booklet);
    if (cropMarks) marks = aspectMode === "original" ? getOriginalCropMarks((order[0] ?? [null, null]).map((index, slot) => getOriginalPageLayout(layout, index === null ? null : logical[index], slot))) : getCropMarks(layout);
  } catch { /* The warning explains why marks cannot be shown. */ }
  return <section className="booklet-layout-preview" aria-label={t.text("layoutPreview")}>
    {logical.length > 0 && <div className="booklet-actual-sizes-card"><strong>{t("actualPrintSizes")}</strong>
      <ul className="booklet-actual-sizes">{Array.from(actualSizes.values(), ({ width, height, count }) => <li key={`${width}×${height}`}><span>{width} × {height} mm</span><small>{t("logicalPageCount", { count })}</small></li>)}</ul>
      {actualSizes.size > 1 && <p>{t("actualPrintSizesVary")}</p>}
    </div>}
    <div className="booklet-layout-details"><strong>{t("layoutPreview")}</strong><p>{t("layoutPreviewHelp")}</p>
      <p>{t("sheetWidth")} × {t("sheetHeight")}: {sheetWidth} × {sheetHeight} mm<br />{t("pageWidth")} × {t("pageHeight")}: {pageWidth} × {pageHeight} mm</p>
      {!file && <p>{t("layoutPreviewUpload")}</p>}
      {(x < -0.001 || y < -0.001 || x + 2 * pageWidth > sheetWidth + 0.001 || y + pageHeight > sheetHeight + 0.001) && <p>{t("layoutPreviewOverflow")}</p>}
      {failed && <p role="status">{t("sourcePreviewError")}</p>}
    </div>
    <svg role="img" aria-label={t.text("layoutPreviewDescription")} viewBox={`${-pad} ${-pad} ${sheetWidth + 2 * pad} ${sheetHeight + 2 * pad}`}>
      <defs><clipPath id={clipId}><rect x={0} y={0} width={sheetWidth} height={sheetHeight} /></clipPath></defs>
      <rect x={0} y={0} width={sheetWidth} height={sheetHeight} className="booklet-layout-sheet" />
      <g clipPath={`url(#${clipId})`}>
        {[0, 1].map(index => <g key={index}>
          {images[index] ? <image href={images[index]} x={x + index * pageWidth} y={y} width={pageWidth} height={pageHeight} preserveAspectRatio={aspectMode === "original" ? (index === 0 ? "xMaxYMid meet" : "xMinYMid meet") : "none"} /> : null}
          {!file && <rect x={x + index * pageWidth} y={y} width={pageWidth} height={pageHeight} className="booklet-layout-page" />}
        </g>)}
      </g>
      {marks.map((line, index) => <line key={index} x1={line.x1} y1={sheetHeight - line.y1} x2={line.x2} y2={sheetHeight - line.y2} className="booklet-layout-mark" />)}
    </svg>
  </section>;
}

export default function PdfPrinter() {
  const { t } = useLocalization();
  const input = useRef<HTMLInputElement>(null);
  const changedByUser = useRef(false);
  const processing = useRef<AbortController | null>(null);
  const pageAspect = useRef<number | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState("uploadPreview");
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [booklet, setBooklet] = useState(INITIAL_BOOKLET);
  const [paper, setPaper] = useState<Paper>("A4");
  const [orientation, setOrientation] = useState<Orientation>("portrait");
  const [aspectMode, setAspectMode] = useState<AspectMode>("finished");
  const keepPageAspect = aspectMode === "finished";
  const [splitSettings, setSplit] = useState(DEFAULT_SPLIT);
  const [pages, setPages] = useState<SourcePage[]>([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [restored, setRestored] = useState(false);
  const split = getSourceSplitOptions(pages, splitSettings);
  const logical = getLogicalPages(pages, split);
  const order = bookletOrder(logical.length);
  let layoutError = "";
  try { getBookletLayout(booklet); } catch (error) { layoutError = (error as Error).message; }
  const unavailable = busy || analyzing || !pages.length;
  const canSplit = logical.length > pages.length;
  const landscape = orientation === "landscape";

  useEffect(() => () => { processing.current?.abort(); }, []);

  useEffect(() => {
    let active = true;
    appStore.get<SavedState>(STORE_KEY).then((saved) => {
      if (active && !changedByUser.current && saved?.file) {
        setFile(saved.file);
        if (saved.booklet) {
          const next = { ...INITIAL_BOOKLET, ...saved.booklet };
          if (saved.booklet.marginLeft === undefined) next.marginLeft = Math.max(0, (next.sheetWidth - 2 * next.pageWidth) / 2);
          if (saved.booklet.marginTop === undefined) next.marginTop = Math.max(0, (next.sheetHeight - next.pageHeight) / 2);
          if (saved.booklet.marginRight === undefined) next.marginRight = Math.max(0, next.sheetWidth - next.marginLeft - 2 * next.pageWidth);
          if (saved.booklet.marginBottom === undefined) next.marginBottom = Math.max(0, next.sheetHeight - next.marginTop - next.pageHeight);
          for (const key of ["sheetWidth", "sheetHeight", "pageWidth", "pageHeight", "marginLeft", "marginRight", "marginTop", "marginBottom"] as const) next[key] = roundMillimeters(next[key]);
          setBooklet(next);
          setPaper(saved.paper ?? paperFromDimensions(next));
          setOrientation(saved.orientation ?? (next.sheetWidth >= next.sheetHeight ? "landscape" : "portrait"));
        }
        setAspectMode(saved.aspectMode ?? (saved.keepPageAspect === false ? "free" : "finished"));
        if (saved.split) setSplit({ ...DEFAULT_SPLIT, ...saved.split });
      }
    }).catch((error) => console.warn("Unable to restore PDF", error)).finally(() => { if (active) setRestored(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!restored) return;
    const timer = window.setTimeout(() => {
      appStore.set(STORE_KEY, file ? { file, booklet, split: splitSettings, aspectMode, paper, orientation } : null).catch(error => console.warn("Unable to save PDF settings", error));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [restored, file, booklet, splitSettings, aspectMode, paper, orientation]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setPages([]);
    if (!file) return;
    setAnalyzing(true);
    setStatus("analyzingPdf");
    void runPdfWorker({ type: "inspect", file }, controller.signal).then(next => {
      if (active) { setPages(next); setStatus("chooseTransform"); }
    }).catch(error => {
      if (active) { console.error(error); setStatus("pdfError"); }
    }).finally(() => { if (active) setAnalyzing(false); });
    return () => { active = false; controller.abort(); };
  }, [file]);

  function chooseFile(nextFile?: File) {
    if (!nextFile || busy) return;
    if (nextFile.type !== "application/pdf" && !/\.pdf$/i.test(nextFile.name)) { setStatus("invalidPdf"); return; }
    if (nextFile.size > 100 * 1024 * 1024) { setStatus("fileTooLarge"); return; }
    changedByUser.current = true;
    setFile(nextFile);
    // A cut position or manual count from another PDF must not affect this one.
    setSplit({ ...DEFAULT_SPLIT, overrides: {} });
  }

  async function previewOriginal() {
    if (!file || busy) return;
    setBusy(true);
    try {
      const bytes = await file.arrayBuffer();
      await window.showPdfPreview(bytes, file.name);
    } catch (error) {
      console.error(error);
      setStatus("pdfError");
    } finally {
      setBusy(false);
    }
  }

  async function process(kind: "booklet" | "split", preview = false) {
    if (!file || unavailable || (kind === "booklet" && layoutError)) return;
    setBusy(true);
    setStatus("preparing");
    const controller = new AbortController();
    processing.current = controller;
    try {
      const bytes = await withLoading(() => runPdfWorker(kind === "booklet"
        ? { type: "booklet", file, booklet, split, preserveOriginalAspect: aspectMode === "original" }
        : { type: "split", file, split }, controller.signal));
      const suffix = kind === "booklet" ? "booklet" : t.text("splitFilenameSuffix");
      const filename = `${file.name.replace(/\.pdf$/i, "")}-${suffix}.pdf`;
      if (preview) await window.showPdfPreview(bytes, filename, { pageLabels: kind === "booklet" ? order.map((pair, index) =>
        `${t.text(index % 2 === 0 ? "sheetFront" : "sheetBack", { number: Math.floor(index / 2) + 1 })} · ${pair.map(page => page === null ? t.text("blankPage") : String(page + 1)).join(" | ")}`
      ) : undefined });
      else downloadPdf(bytes, filename);
      setStatus(preview ? "previewReady" : "downloaded");
    } catch (error) {
      if (!controller.signal.aborted) { console.error(error); setStatus("pdfError"); }
    } finally {
      if (processing.current === controller) processing.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  async function reset() {
    if (!window.confirm(t.text("resetConfirm"))) return;
    changedByUser.current = true;
    await appStore.set(STORE_KEY, null);
    setFile(null);
    setPages([]);
    setAnalyzing(false);
    setBooklet(INITIAL_BOOKLET);
    setPaper("A4");
    setOrientation("portrait");
    setAspectMode("finished");
    setSplit(DEFAULT_SPLIT);
    setStatus("uploadPreview");
    if (input.current) input.current.value = "";
  }

  return <section className="tool-page pdf-booklet-page">
    <p className="eyebrow">{t("bookletEyebrow")}</p>
    <h1>{t("pdfBooklet")}</h1>
    <p className="lede">{t("bookletLede")}</p>
    <div className="panel">
      <div className={`drop-zone${dragging ? " dragging" : ""}`}
        onDragEnter={(event) => { event.preventDefault(); setDragging(true); }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={(event) => { event.preventDefault(); setDragging(false); }}
        onDrop={(event) => { event.preventDefault(); setDragging(false); chooseFile(event.dataTransfer.files[0]); }}>
        <div>
          <div className="upload-icon">↥</div>
          <h2>{t("dropPdf")}</h2>
          <p>{t("orChoose")}</p>
          <Button className="booklet-choose-file" variant="secondary" disabled={busy} onClick={() => input.current?.click()}>{t("choosePdf")}</Button>
          <p className="file-note">{file?.name || t("pdfNote")}</p>
          <input ref={input} type="file" accept="application/pdf,.pdf" hidden disabled={busy}
            onChange={(event) => { chooseFile(event.target.files?.[0]); event.target.value = ""; }} />
        </div>
      </div>
      {file && <div className="pdf-actions"><Button disabled={busy} onClick={() => void previewOriginal()}>{t("previewOriginal")}</Button></div>}
      <fieldset className="booklet-settings" disabled={busy}>
        <legend>{t("printSettings")}</legend>
        <div className="booklet-fields">
          <div className="booklet-field"><span>{t("paper")}</span>
            <Dropdown<Paper> value={paper} defaultValue="A4" options={[...Object.keys(PAPER_SIZES) as (keyof typeof PAPER_SIZES)[], "custom"]}
              label={t.text("paper")} disabled={busy} renderOption={value => value === "custom" ? t.text("customPaper") : value}
              onChange={setPaper} />
          </div>
          <div className="booklet-field"><span>{t("orientation")}</span>
            <Dropdown<Orientation> value={orientation} defaultValue="portrait" options={["portrait", "landscape"]}
              label={t.text("orientation")} disabled={busy} renderOption={value => t.text(value)} onChange={setOrientation} />
          </div>
          {(["sheetWidth", "sheetHeight"] as const).map(key => <label key={key}>{t(key)}<span className="booklet-dimension">
            <Input type="number" aria-label={t.text(key)} value={booklet[key]} min={1} max={2000} step={0.1} precision={3} live disabled={busy || paper !== "custom"} onChange={value => setBooklet(current => ({ ...current, [key]: roundMillimeters(value) }))} /><span>mm</span>
          </span></label>)}
        </div>
        <div className="booklet-fields booklet-finished-dimensions">
          {(["marginTop", "marginBottom", "marginLeft", "marginRight"] as const).map(key => <label key={key}>{t(key)}<span className="booklet-dimension">
            <Input type="number" aria-label={t.text(key)} value={booklet[key] ?? 0} min={0} max={2000} step={1} precision={3} live onChange={value => setBooklet(current => updateBookletMargins(current, { [key]: value }, keepPageAspect))} /><span>mm</span>
          </span></label>)}
        </div>
        <div className="booklet-checkbox-row">
          <label className="booklet-checkbox"><input type="checkbox" checked={booklet.cropMarks} onChange={event => {
            const checked = event.target.checked;
            setBooklet(current => updateBookletMargins(current, { cropMarks: checked }, keepPageAspect));
          }} />{t("cropMarks")}</label>
        </div>
        <div className="booklet-fields booklet-finished-dimensions">
          {(["pageWidth", "pageHeight"] as const).map(key => <label key={key}>{t(key)}<span className="booklet-dimension">
            <Input type="number" aria-label={t.text(key)} value={booklet[key]} min={1} max={2000} step={0.1} precision={3} live onFocus={() => { pageAspect.current = booklet.pageWidth / booklet.pageHeight; }} onBlur={() => { pageAspect.current = null; }} onChange={value => {
              setBooklet(current => resizeFinishedPage(current, key, value, keepPageAspect ? pageAspect.current ?? current.pageWidth / current.pageHeight : null));
            }} /><span>mm</span>
          </span></label>)}
          <div className="booklet-field"><span>{t("pageProportions")}</span>
            <Dropdown<AspectMode> value={aspectMode} defaultValue="finished" options={["free", "finished", "original"]} label={t.text("pageProportions")} disabled={busy}
              renderOption={value => t.text({ free: "freePageAspect", finished: "keepPageAspect", original: "keepOriginalPageAspect" }[value])}
              onChange={value => { pageAspect.current = null; setAspectMode(value); }} />
          </div>
          <Button className="booklet-reset-sheet" variant="secondary" disabled={busy || paper === "custom"} onClick={() => {
            if (paper === "custom") return;
            const size = PAPER_SIZES[paper];
            const width = size[landscape ? 1 : 0], height = size[landscape ? 0 : 1];
            pageAspect.current = null;
            setBooklet(current => fitFinishedPage(width, height, current));
          }}>{t("resetSheetSize")}</Button>
        </div>
        {layoutError && <p className="booklet-error" role="alert">{t(layoutError)}</p>}
        <p className="booklet-help">{t("sizeHelp")}</p>
        <SheetPreview booklet={booklet} file={file} logical={logical} order={order} aspectMode={aspectMode} />
      </fieldset>
      <fieldset className="booklet-settings" disabled={busy}>
        <legend>{t("splitSettings")}</legend>
        <div className="booklet-fields">
          <div className="booklet-field"><span>{t("sourceLayout")}</span>
            <Dropdown<SplitOptions["mode"]> value={split.mode} defaultValue="auto" options={["none", "auto", "vertical", "horizontal"]}
              label={t.text("sourceLayout")} disabled={busy} onChange={value => setSplit(current => ({ ...current, mode: value }))}
              renderOption={value => t.text({ none: "singlePages", auto: "autoSplit", vertical: "splitVertical", horizontal: "splitHorizontal" }[value])} />
          </div>
          {(split.mode === "vertical" || split.mode === "horizontal") && <label>{t("partsPerPage")}
            <Input type="number" aria-label={t.text("globalPartCount")} value={split.parts ?? 2} min={2} max={MAX_SPLIT_PARTS} step={1}
              onChange={value => setSplit(current => ({ ...current, parts: Math.max(2, Math.min(MAX_SPLIT_PARTS, Math.round(value))) }))} />
          </label>}
          <label>{t("splitPosition")}<span className="booklet-dimension"><Input type="number" aria-label={t.text("splitPosition")} value={split.position} min={1} max={99} step={1} onChange={value => setSplit(current => ({ ...current, position: Math.max(1, Math.min(99, value)) }))} /><span>%</span></span></label>
        </div>
        <p className="booklet-help">{t("splitHelp")}</p>
        {Object.keys(split.overrides).length > 0 && <Button className="booklet-clear-overrides" variant="secondary" disabled={busy} onClick={() => setSplit(current => ({ ...current, overrides: {} }))}>{t("clearOverrides")}</Button>}
      </fieldset>
      {file && pages.length > 0 &&
        <SourcePages file={file} pages={pages} split={split} disabled={busy} onChange={(index, value) => setSplit(current => {
          const overrides = { ...current.overrides };
          if (value === "default") delete overrides[index]; else overrides[index] = value;
          return { ...current, overrides };
        })} />
      }
      {file && <div className="pdf-actions">
        <Button disabled={unavailable || !!layoutError} onClick={() => void process("booklet", true)}>{t("previewBooklet")}</Button>
        <Button variant="secondary" disabled={unavailable || !!layoutError} onClick={() => void process("booklet")}>{t("downloadBooklet")}</Button>
        <Button variant="secondary" disabled={unavailable || !canSplit} onClick={() => void process("split")}>{t("downloadSplit")}</Button>
        <Button variant="secondary" disabled={busy || analyzing} onClick={reset}>{t("reset")}</Button>
      </div>}
      <div className="empty-preview" role="status">{t(status)}</div>
    </div>
  </section>;
}

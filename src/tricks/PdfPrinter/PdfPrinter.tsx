import { useEffect, useRef, useState } from "react";
import { appStore } from "../../app-core.ts";
import { withLoading } from "../../components/LoadingOverlay/LoadingOverlay.tsx";
import { downloadPdf } from "./download.ts";
import { runPdfWorker } from "./worker-client.ts";
import { useLocalization } from "../../LocalizationProvider.tsx";
import { Input } from "../../components/Input/Input.tsx";
import { Button } from "../../components/Button/Button.tsx";
import Dropdown from "../../components/Dropdown/Dropdown.tsx";
import { SourcePages } from "./SourcePages.tsx";
import { bookletOrder, DEFAULT_BOOKLET, DEFAULT_SPLIT, getBookletLayout, getLogicalPageAspect, getLogicalPages, getSourceSplitOptions, MAX_SPLIT_PARTS, PAPER_SIZES, resizeFinishedPage, type BookletOptions, type SourcePage, type SplitOptions } from "./model.ts";

const STORE_KEY = "pdf-booklet";
type Paper = keyof typeof PAPER_SIZES | "custom";
type SavedState = { file?: File; booklet?: BookletOptions; split?: SplitOptions; keepPageAspect?: boolean; paper?: Paper };

function paperFromDimensions({ sheetWidth, sheetHeight }: BookletOptions): Paper {
  return (Object.entries(PAPER_SIZES).find(([, [w, h]]) =>
    (w === sheetWidth && h === sheetHeight) || (h === sheetWidth && w === sheetHeight))?.[0] as Paper | undefined) ?? "custom";
}

export default function PdfPrinter() {
  const { t } = useLocalization();
  const input = useRef<HTMLInputElement>(null);
  const changedByUser = useRef(false);
  const processing = useRef<AbortController | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState("uploadPreview");
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [booklet, setBooklet] = useState(DEFAULT_BOOKLET);
  const [paper, setPaper] = useState<Paper>("A4");
  const [keepPageAspect, setKeepPageAspect] = useState(true);
  const lastPageDimension = useRef<"pageWidth" | "pageHeight">("pageWidth");
  const [splitSettings, setSplit] = useState(DEFAULT_SPLIT);
  const [pages, setPages] = useState<SourcePage[]>([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [restored, setRestored] = useState(false);
  const split = getSourceSplitOptions(pages, splitSettings);
  const logical = getLogicalPages(pages, split);
  const pageAspect = getLogicalPageAspect(logical);
  const order = bookletOrder(logical.length);
  let layoutError = "";
  try { getBookletLayout(booklet); } catch (error) { layoutError = (error as Error).message; }
  const unavailable = busy || analyzing || !pages.length;
  const canSplit = logical.length > pages.length;
  const landscape = booklet.sheetWidth >= booklet.sheetHeight;

  useEffect(() => () => { processing.current?.abort(); }, []);

  useEffect(() => {
    let active = true;
    appStore.get<SavedState>(STORE_KEY).then((saved) => {
      if (active && !changedByUser.current && saved?.file) {
        setFile(saved.file);
        if (saved.booklet) {
          const next = { ...DEFAULT_BOOKLET, ...saved.booklet };
          setBooklet(next);
          setPaper(saved.paper ?? paperFromDimensions(next));
        }
        setKeepPageAspect(saved.keepPageAspect ?? true);
        if (saved.split) setSplit({ ...DEFAULT_SPLIT, ...saved.split });
      }
    }).catch((error) => console.warn("Unable to restore PDF", error)).finally(() => { if (active) setRestored(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!restored) return;
    const timer = window.setTimeout(() => {
      appStore.set(STORE_KEY, file ? { file, booklet, split: splitSettings, keepPageAspect, paper } : null).catch(error => console.warn("Unable to save PDF settings", error));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [restored, file, booklet, splitSettings, keepPageAspect, paper]);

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

  useEffect(() => {
    if (!keepPageAspect || pageAspect === null) return;
    setBooklet(current => resizeFinishedPage(current, lastPageDimension.current, current[lastPageDimension.current], pageAspect));
  }, [keepPageAspect, pageAspect]);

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
        ? { type: "booklet", file, booklet, split }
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
    setBooklet(DEFAULT_BOOKLET);
    setPaper("A4");
    setKeepPageAspect(true);
    lastPageDimension.current = "pageWidth";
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
              onChange={value => {
                setPaper(value);
                if (value !== "custom") {
                  const size = PAPER_SIZES[value];
                  setBooklet(current => ({ ...current, sheetWidth: size[landscape ? 1 : 0], sheetHeight: size[landscape ? 0 : 1] }));
                }
              }} />
          </div>
          <div className="booklet-field"><span>{t("orientation")}</span>
            <Dropdown value={landscape ? "landscape" : "portrait"} defaultValue="landscape" options={["landscape", "portrait"]}
              label={t.text("orientation")} disabled={busy} renderOption={value => t.text(value)} onChange={value => {
                if ((value === "landscape") !== landscape) setBooklet(current => ({ ...current, sheetWidth: current.sheetHeight, sheetHeight: current.sheetWidth }));
              }} />
          </div>
          {(["sheetWidth", "sheetHeight"] as const).map(key => <label key={key}>{t(key)}<span className="booklet-dimension">
            <Input type="number" aria-label={t.text(key)} value={booklet[key]} min={1} max={2000} step={0.1} disabled={busy || paper !== "custom"} onChange={value => setBooklet(current => ({ ...current, [key]: value }))} /><span>mm</span>
          </span></label>)}
        </div>
        <div className="booklet-fields booklet-finished-dimensions">
          {(["pageWidth", "pageHeight"] as const).map(key => <label key={key}>{t(key)}<span className="booklet-dimension">
            <Input type="number" aria-label={t.text(key)} value={booklet[key]} min={1} max={2000} step={0.1} onChange={value => {
              lastPageDimension.current = key;
              setBooklet(current => resizeFinishedPage(current, key, value, keepPageAspect ? pageAspect : null));
            }} /><span>mm</span>
          </span></label>)}
        </div>
        <label className="booklet-checkbox"><input type="checkbox" checked={keepPageAspect} onChange={event => setKeepPageAspect(event.target.checked)} />{t("keepPageAspect")}</label>
        <label className="booklet-checkbox"><input type="checkbox" checked={booklet.cropMarks} onChange={event => setBooklet(current => ({ ...current, cropMarks: event.target.checked }))} />{t("cropMarks")}</label>
        <p className="booklet-help">{t("sizeHelp")}</p>
        {layoutError && <p className="booklet-error" role="alert">{t(layoutError)}</p>}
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

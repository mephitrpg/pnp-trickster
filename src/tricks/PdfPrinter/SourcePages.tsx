import { useEffect, useRef, useState } from "react";
import { useLocalization } from "../../LocalizationProvider.tsx";
import Dropdown from "../../components/Dropdown/Dropdown.tsx";
import { Input } from "../../components/Input/Input.tsx";
import { loadPdfJs } from "../../components/PdfPreview/pdfjs.ts";
import { getSplitPositions, MAX_SPLIT_PARTS, MM_TO_PT, resolvePageSplit, type PageSplit, type PageSplitOverride, type SourcePage, type SplitOptions } from "./model.ts";

function Thumbnail({ document, index }: { document: any; index: number }) {
  const { t } = useLocalization();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const element = canvas.current;
    let active = true, task;
    setFailed(false);
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      void (async () => {
        const page = await document.getPage(index + 1);
        if (!active) return;
        const original = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: Math.min(420 / original.width, 360 / original.height) });
        element.width = Math.ceil(viewport.width);
        element.height = Math.ceil(viewport.height);
        task = page.render({ canvasContext: element.getContext("2d"), viewport });
        await task.promise;
      })().catch(error => {
        if (active) { console.warn("Unable to render PDF thumbnail", error); setFailed(true); }
      });
    }, { rootMargin: "200px" });
    if (element && document) observer.observe(element);
    return () => { active = false; observer.disconnect(); task?.cancel(); };
  }, [document, index]);
  return <>{failed && <span className="booklet-thumbnail-error">{t("sourcePreviewError")}</span>}<canvas ref={canvas} aria-hidden="true" /></>;
}

export function SourcePages({ file, pages, split, disabled, onChange }: {
  file: File; pages: SourcePage[]; split: SplitOptions; disabled: boolean;
  onChange: (index: number, value: PageSplitOverride | "default") => void;
}) {
  const { t } = useLocalization();
  const [document, setDocument] = useState<any>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true, loadingTask;
    setDocument(null);
    setFailed(false);
    void (async () => {
      const [pdfjs, data] = await Promise.all([loadPdfJs(), file.arrayBuffer()]);
      if (!active) return;
      loadingTask = pdfjs.getDocument({ data });
      const pdf = await loadingTask.promise;
      if (active) setDocument(pdf);
    })().catch(error => { if (active) { console.warn(error); setFailed(true); } });
    return () => { active = false; void loadingTask?.destroy(); };
  }, [file]);

  return <details className="booklet-source-pages" open>
    <summary>{t("reviewPages", { count: pages.length })}</summary>
    <p className="booklet-help">{t("reviewHelp")}</p>
    {failed && <p role="status">{t("sourcePreviewError")}</p>}
    <div className="booklet-page-grid">
      {pages.map((page, index) => {
        const resolved = resolvePageSplit(page, index, split);
        const override = split.overrides[index];
        const overrideMode = typeof override === "string" ? override : override?.mode;
        return <article className="booklet-source-card" key={index}>
          <div className="booklet-thumbnail" style={{ aspectRatio: page.width / page.height, width: `min(100%, ${240 * page.width / page.height}px)` }}>
            {document && <Thumbnail document={document} index={index} />}
            {getSplitPositions(resolved, split.position).map(position => <div key={position} className={`booklet-split-line is-${resolved.mode}`} style={resolved.mode === "vertical" ? { left: `${position}%` } : { top: `${position}%` }} />)}
          </div>
          <strong>{t("sourcePage", { number: index + 1 })}</strong>
          <small>{(page.width / MM_TO_PT).toFixed(1)} × {(page.height / MM_TO_PT).toFixed(1)} mm · {t(resolved.parts === 1 ? "oneLogicalPage" : "logicalPageCount", { count: resolved.parts })}</small>
          <Dropdown<PageSplit | "default"> value={overrideMode || "default"} defaultValue="default"
            options={["default", "single", "vertical", "horizontal"]} disabled={disabled}
            label={t.text("pageTreatment", { number: index + 1 })} onChange={value => onChange(index, value === "default" || value === "single" ? value : { mode: value, parts: resolved.parts > 1 ? resolved.parts : split.parts ?? 2 })}
            renderOption={value => t.text({ default: "useGlobalSetting", single: "keepSingle", vertical: "splitVertical", horizontal: "splitHorizontal" }[value])} />
          {resolved.mode !== "single" && <label className="booklet-part-count">{t("partsPerPage")}
            <Input type="number" aria-label={t.text("pagePartCount", { number: index + 1 })} value={resolved.parts} min={2} max={MAX_SPLIT_PARTS} step={1} disabled={disabled}
              onChange={value => onChange(index, { mode: resolved.mode, parts: Math.max(2, Math.min(MAX_SPLIT_PARTS, Math.round(value))) })} />
          </label>}
        </article>;
      })}
    </div>
  </details>;
}

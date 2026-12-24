import { tr } from "../../localization.ts";
import { withLoading } from "../LoadingOverlay/LoadingOverlay.tsx";
import { renderToStaticMarkup } from "react-dom/server";
import { createRoot } from "react-dom/client";
import { loadPdfJs } from "./pdfjs.ts";
import { Button } from "../Button/Button.tsx";
import { SplitButton } from "../SplitButton/SplitButton.tsx";
import type { DuplexOffset } from "./duplex-offset.ts";

function DownloadIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 17v3h16v-3" /></svg>;
}

function PrintIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v7H6zM18 12h.01" /></svg>;
}

type DownloadFormat = "pdf" | "psd" | "ora";
const layeredFormats = ["psd", "ora"] as const;
const formatLabels = { psd: "PSD - Photoshop", ora: "ORA - Krita / GIMP" };
function DownloadControls({ layered, disabled, onDownload }: { layered: boolean; disabled: boolean; onDownload: (format: DownloadFormat) => void }) {
  if (!layered) return <Button className="pdf-preview-download" disabled={disabled} onClick={() => onDownload("pdf")}><DownloadIcon />{tr("pdfPreviewDownload")}</Button>;
  return <SplitButton className="pdf-preview-download" disabled={disabled} onClick={() => onDownload("pdf")}
    toggleLabel={tr("pdfPreviewFormat")} options={layeredFormats.map(format => ({ label: formatLabels[format], onClick: () => onDownload(format) }))}>
    <DownloadIcon />{tr("pdfPreviewDownload")}
  </SplitButton>;
}

(() => {
  const offsetStorageKey = "pnp-trickster.pdf-preview.duplex-offset";
  const readOffset = (): DuplexOffset => {
    try {
      const saved = JSON.parse(localStorage.getItem(offsetStorageKey) || "null");
      if (Number.isFinite(saved?.x) && Number.isFinite(saved?.y)) return { x: saved.x, y: saved.y };
    } catch { /* Browser storage may be unavailable or contain invalid data. */ }
    return { x: 0, y: 0 };
  };
  const saveOffset = (offset: DuplexOffset) => {
    try { localStorage.setItem(offsetStorageKey, JSON.stringify(offset)); }
    catch { /* Printing still works when browser storage is unavailable. */ }
  };
  const strings = () => ({
    label: tr("pdfPreviewLabel"), title: tr("pdfPreviewTitle"),
    close: tr("pdfPreviewClose"), print: tr("pdfPreviewPrint"),
    download: tr("pdfPreviewDownload"), page: tr("pdfPreviewPage"),
    error: tr("pdfPreviewError"), offsetTitle: tr("pdfPreviewOffsetTitle"),
    offsetHint: tr("pdfPreviewOffsetHint"), offsetX: tr("pdfPreviewOffsetX"), offsetY: tr("pdfPreviewOffsetY"),
    offsetDirections: tr("pdfPreviewOffsetDirections"), offsetPrintHint: tr("pdfPreviewOffsetPrintHint"),
    apply: tr("pdfPreviewOffsetApply"), reset: tr("pdfPreviewOffsetReset"), offsetError: tr("pdfPreviewOffsetError")
  });

  const previews = new WeakMap<Element, () => void>();

  const closePreview = (modal: Element) => previews.get(modal)?.();
  const showPreview: Window["showPdfPreview"] = async (pdfBytes, filename = "document.pdf", options = {}) => {
    const text = strings();
    const modal = document.createElement("div");
    let closed = false;
    let activeUrl: string;
    let loadingTask: { promise: Promise<any>; destroy(): Promise<void> };
    let renderTask: { promise: Promise<void>; cancel(): void };
    const savedOffset = readOffset();
    let busy = false;
    // Keep an untouched source: repeated adjustments must never accumulate.
    let originalBytes: Uint8Array;
    const events = new AbortController();
    const printFrames = new Map<HTMLIFrameElement, string>();
    let resolveClosed: () => void;
    const previewClosed = new Promise<void>(resolve => { resolveClosed = resolve; });
    modal.className = "pdf-preview-modal";
    modal.innerHTML = renderToStaticMarkup(<div className="pdf-preview-dialog" role="dialog" aria-modal="true" aria-label={text.label}>
      <header>
        <div className="pdf-preview-heading"><p>{text.label}</p><h2>{text.title}</h2></div>
        <div className="pdf-preview-actions">
          <Button variant="secondary" className="pdf-preview-print" data-print-preview="" disabled><PrintIcon />{text.print}</Button>
          <div className="pdf-preview-download-controls" data-download-controls="" />
        </div>
        <Button variant="unstyled" className="pdf-preview-close" aria-label={text.close}>×</Button>
      </header>
      <details className="pdf-preview-offset" open={savedOffset.x !== 0 || savedOffset.y !== 0}>
        <summary><span>{text.offsetTitle}</span><span className="pdf-preview-progress" data-progress="" role="status" aria-live="polite"><span data-percent="">0%</span><span data-progress-page="">{tr("pdfPreviewPageCount", { page: "–", total: "–" })}</span></span></summary>
        <p>{text.offsetHint}</p>
        <form data-offset-form="">
          <label>{text.offsetX}<input name="offsetX" type="number" step="0.1" defaultValue={savedOffset.x} required /></label>
          <label>{text.offsetY}<input name="offsetY" type="number" step="0.1" defaultValue={savedOffset.y} required /></label>
          <Button type="submit" size="small" disabled>{text.apply}</Button>
          <Button variant="secondary" size="small" data-reset-offset="" disabled>{text.reset}</Button>
        </form>
        <p>{text.offsetDirections}</p>
        <p>{text.offsetPrintHint}</p>
      </details>
      <div className="pdf-preview-pages" data-pdf-pages="" />
    </div>);
    const pages = modal.querySelector("[data-pdf-pages]");
    const downloadRoot = createRoot(modal.querySelector("[data-download-controls]"));
    previews.set(modal, () => {
      if (closed) return;
      closed = true;
      downloadRoot.unmount();
      resolveClosed();
      events.abort();
      renderTask?.cancel();
      // The loading task also destroys the loaded document and its PDF.js worker.
      void loadingTask?.destroy().catch(error => console.warn("Unable to dispose PDF preview", error));
      pages.querySelectorAll("canvas").forEach(canvas => { canvas.width = canvas.height = 0; });
      pages.replaceChildren();
      printFrames.forEach((url, frame) => { frame.remove(); URL.revokeObjectURL(url); });
      printFrames.clear();
      if (activeUrl) URL.revokeObjectURL(activeUrl);
      previews.delete(modal);
      modal.remove();
    });
    modal.addEventListener("click", (event) => { if (event.target === modal || (event.target as Element).closest(".pdf-preview-close")) closePreview(modal); }, { signal: events.signal });
    document.body.append(modal);
    const form = modal.querySelector<HTMLFormElement>("[data-offset-form]");
    const inputX = form.elements.namedItem("offsetX") as HTMLInputElement;
    const inputY = form.elements.namedItem("offsetY") as HTMLInputElement;
    const setBusy = (value: boolean) => {
      busy = value;
      modal.querySelectorAll<HTMLButtonElement | HTMLInputElement>("button:not(.pdf-preview-close):not([data-download-controls] button), input:not([data-download-controls] input)").forEach(control => { control.disabled = value; });
      if (!closed) downloadRoot.render(<DownloadControls layered={!!options.createLayered} disabled={value} onDownload={download} />);
    };
    const renderPreview = async (bytes: Uint8Array, pageNumberOffset = 0, singlePage = false, totalPages?: number) => {
      if (closed) return;
      const pdfjs = await loadPdfJs();
      if (closed) return;
      // PDF.js transfers its input buffer to the worker; retain the export bytes.
      loadingTask = pdfjs.getDocument({ data: bytes.slice().buffer });
      const documentProxy = await loadingTask.promise;
      if (closed) return;
      for (let number = 1; number <= documentProxy.numPages; number++) {
        const page = await documentProxy.getPage(number);
        if (closed) return;
        const viewport = page.getViewport({ scale: 1.25 });
        const canvas = document.createElement("canvas");
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        try {
          renderTask = page.render({ canvasContext: canvas.getContext("2d"), viewport });
          await renderTask.promise;
        } finally {
          renderTask = undefined;
          if (closed) canvas.width = canvas.height = 0;
        }
        if (closed) return;
        const figure = document.createElement("figure");
        const displayNumber = number + pageNumberOffset;
        figure.innerHTML = renderToStaticMarkup(<figcaption>{options.pageLabels?.[displayNumber - 1] || tr("pdfPreviewPageCount", { page: displayNumber, total: totalPages ?? documentProxy.numPages })}</figcaption>);
        figure.prepend(canvas);
        pages.append(figure);
      }
      if (singlePage) { await loadingTask.destroy(); loadingTask = undefined; }
    };
    const commitOffset = (): DuplexOffset | undefined => {
      if (busy || closed) return;
      if (!form.checkValidity()) {
        modal.querySelector("details").open = true;
        form.reportValidity();
        return;
      }
      const offset = { x: inputX.valueAsNumber, y: inputY.valueAsNumber };
      saveOffset(offset);
      return offset;
    };
    form.addEventListener("submit", event => { event.preventDefault(); commitOffset(); }, { signal: events.signal });
    modal.querySelector("[data-reset-offset]").addEventListener("click", () => {
      inputX.value = inputY.value = "0";
      commitOffset();
    }, { signal: events.signal });
    async function download(format: DownloadFormat) {
      if (busy || closed) return;
      if (format === "pdf") { Object.assign(document.createElement("a"), { href: activeUrl, download: filename }).click(); return; }
      setBusy(true);
      try {
        const bytes = await withLoading(() => options.createLayered(format, events.signal));
        if (closed) return;
        const url = URL.createObjectURL(new Blob([bytes.slice().buffer], { type: format === "psd" ? "image/vnd.adobe.photoshop" : "image/openraster" }));
        Object.assign(document.createElement("a"), { href: url, download: filename.replace(/\.pdf$/i, "") + "." + format }).click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch (error) {
        if (!closed) { console.error("Unable to create layered document", error); window.alert(tr("pdfPreviewLayeredError")); }
      } finally { if (!closed) setBusy(false); }
    }
    modal.querySelector("[data-print-preview]").addEventListener("click", async () => {
      const offset = commitOffset();
      if (!offset) return;
      setBusy(true);
      try {
        const preparePrint = async () => offset.x === 0 && offset.y === 0 ? originalBytes
          : (await import("./duplex-offset.ts")).applyDuplexOffset(originalBytes, offset);
        const bytes = await withLoading(() => Promise.race([preparePrint(), previewClosed]));
        if (closed || !bytes) return;
        const printUrl = URL.createObjectURL(new Blob([bytes.slice().buffer], { type: "application/pdf" }));
        const frame = document.createElement("iframe");
        frame.hidden = true;
        frame.src = printUrl;
        printFrames.set(frame, printUrl);
        const disposeFrame = () => {
          frame.remove();
          if (printFrames.delete(frame)) URL.revokeObjectURL(printUrl);
        };
        frame.addEventListener("load", () => {
          window.addEventListener("afterprint", disposeFrame, { once: true, signal: events.signal });
          frame.contentWindow?.focus();
          frame.contentWindow?.print();
        }, { once: true, signal: events.signal });
        frame.addEventListener("error", disposeFrame, { once: true, signal: events.signal });
        document.body.append(frame);
      } catch (error) {
        if (closed) return;
        console.error("Unable to prepare PDF for printing", error);
        window.alert(text.offsetError);
      } finally {
        setBusy(false);
      }
    }, { signal: events.signal });
    setBusy(true);
    modal.querySelector<HTMLElement>(".pdf-preview-close")?.focus();
    try {
      const progress = modal.querySelector<HTMLElement>("[data-progress]");
      const percentLabel = progress.querySelector<HTMLElement>("[data-percent]");
      const progressPage = progress.querySelector<HTMLElement>("[data-progress-page]");
      let renderedPages = 0;
      let pageRendering: Promise<void> = Promise.resolve();
      let pageError: unknown;
      let percent = 0;
      let totalPages = 0;
      const source = typeof pdfBytes === "function" ? pdfBytes(
        value => {
          if (closed) return;
          if (typeof value === "number") percent = Math.max(percent, value);
          if (typeof value === "object") {
            totalPages = value.total;
            progressPage.textContent = tr("pdfPreviewPageCount", { page: value.page, total: value.total });
            if (value.phase === "current") return;
            percent = Math.max(percent, Math.floor(value.completed / value.total * 100));
          }
          percentLabel.textContent = `${percent}%`;
        },
        bytes => {
          if (closed) return;
          const pageIndex = renderedPages++;
          const pageCount = totalPages;
          pageRendering = pageRendering.then(() => pageError || closed ? undefined : renderPreview(bytes, pageIndex, true, pageCount)).catch(error => { pageError = error; });
        },
        events.signal
      ) : Promise.resolve(pdfBytes);
      const bytes = await Promise.race([source, previewClosed]);
      if (closed || !bytes) return;
      originalBytes = new Uint8Array(bytes).slice();
      activeUrl = URL.createObjectURL(new Blob([originalBytes.slice().buffer], { type: "application/pdf" }));
      setBusy(false);
      percentLabel.textContent = "";
      progressPage.textContent = "";
      await pageRendering;
      if (pageError) throw pageError;
      if (!closed && !renderedPages) await renderPreview(originalBytes);
    } catch (error) {
      if (closed) return;
      console.error("Unable to preview PDF", error);
      closePreview(modal);
      if (typeof pdfBytes === "function") throw error;
      window.alert(text.error);
    }
  };

  window.showPdfPreview = showPreview;

  document.addEventListener("keydown", (event) => { if (event.key === "Escape") document.querySelectorAll(".pdf-preview-modal:not([hidden])").forEach(closePreview); });
})();

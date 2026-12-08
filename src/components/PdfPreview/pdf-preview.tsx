import { tr } from "../../localization.ts";
import { withLoading } from "../LoadingOverlay/LoadingOverlay.tsx";
import { renderToStaticMarkup } from "react-dom/server";
import { loadPdfJs } from "./pdfjs.ts";
import { Button } from "../Button/Button.tsx";
import type { DuplexOffset } from "./duplex-offset.ts";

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
          <Button variant="secondary" data-print-preview="" disabled>{text.print}</Button>
          <Button data-download-preview="" disabled>{text.download}</Button>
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
    previews.set(modal, () => {
      if (closed) return;
      closed = true;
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
      modal.querySelectorAll<HTMLButtonElement | HTMLInputElement>("button:not(.pdf-preview-close), input").forEach(control => { control.disabled = value; });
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
    modal.querySelector("[data-download-preview]").addEventListener("click", () => {
      if (busy || closed) return;
      const anchor = document.createElement("a");
      anchor.href = activeUrl;
      anchor.download = filename;
      anchor.click();
    }, { signal: events.signal });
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

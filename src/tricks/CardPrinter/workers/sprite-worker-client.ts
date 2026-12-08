import type { PdfGenerationProgress } from "../../../components/PdfPreview/types.ts";

// Load the worker with missing-back guards even if an older URL is cached.
const worker = new Worker(new URL("./sprite-worker.ts", import.meta.url), { type: "module" });
let nextRequestId = 0;
const pending = new Map();

worker.addEventListener("message", ({ data }) => {
  // Ignore messages that are not responses from this worker. This prevents an
  // unexpected event from hiding the actual PDF-generation error below.
  if (!data || typeof data.id !== "number") return;
  const request = pending.get(data.id);
  if (!request) return;
  pending.delete(data.id);
  if (data.error) {
    const error = new Error(data.error);
    if (data.errorName) error.name = data.errorName;
    if (data.errorStack) error.stack = data.errorStack;
    request.reject(error);
  } else {
    request.resolve(data.result);
  }
});

worker.addEventListener("error", (event) => {
  const error = event.error || new Error(event.message || "Sprite worker failed");
  pending.forEach(({ reject }) => reject(error));
  pending.clear();
});

const request = (type, payload) => new Promise((resolve, reject) => {
  const id = ++nextRequestId;
  pending.set(id, { resolve, reject });
  worker.postMessage({ id, type, payload });
});

export const initialSelection = (source, columns, rows, backIndex, detectedRects, detectedTiles) => request("initial-selection", { source, columns, rows, backIndex, detectedRects, detectedTiles });
export const monochrome = (source, columns, rows, index) => request("monochrome", { source, columns, rows, index });
export const createPdf = (payload, onProgress?: (progress: PdfGenerationProgress) => void, onPage?: (bytes: Uint8Array) => void, signal?: AbortSignal): Promise<Uint8Array> => new Promise((resolve, reject) => {
  if (signal?.aborted) { reject(new DOMException("PDF generation cancelled", "AbortError")); return; }
  // PDF generation has its own worker, so cancellation can interrupt even a
  // synchronous save without disturbing image processing requests.
  const pdfWorker = new Worker(new URL("./sprite-worker.ts", import.meta.url), { type: "module" });
  const cleanup = () => { signal?.removeEventListener("abort", cancel); pdfWorker.terminate(); };
  const cancel = () => { cleanup(); reject(new DOMException("PDF generation cancelled", "AbortError")); };
  signal?.addEventListener("abort", cancel, { once: true });
  pdfWorker.addEventListener("message", ({ data }) => {
    if (!data || data.id !== 1) return;
    if (typeof data.progress === "number" || data.progress === "save" || data.progress?.phase === "page" || data.progress?.phase === "current") { onProgress?.(data.progress); return; }
    if (data.page) { onPage?.(data.page); return; }
    cleanup();
    if (data.error) {
      const error = new Error(data.error);
      if (data.errorName) error.name = data.errorName;
      if (data.errorStack) error.stack = data.errorStack;
      reject(error);
    } else resolve(data.result);
  });
  pdfWorker.addEventListener("error", event => { cleanup(); reject(event.error || new Error(event.message || "Sprite worker failed")); });
  try { pdfWorker.postMessage({ id: 1, type: "create-pdf", payload, streamPages: !!onPage }); }
  catch (error) { cleanup(); reject(error); }
});

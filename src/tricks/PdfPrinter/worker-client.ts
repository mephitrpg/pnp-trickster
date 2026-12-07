import type { SourcePage } from "./model.ts";
import type { PdfWorkerRequest } from "./worker.ts";

export function runPdfWorker(request: Extract<PdfWorkerRequest, { type: "inspect" }>, signal?: AbortSignal): Promise<SourcePage[]>;
export function runPdfWorker(request: Exclude<PdfWorkerRequest, { type: "inspect" }>, signal?: AbortSignal): Promise<Uint8Array>;
export function runPdfWorker(request: PdfWorkerRequest, signal?: AbortSignal): Promise<SourcePage[] | Uint8Array> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(new DOMException("PDF processing cancelled", "AbortError")); return; }
    let worker: Worker;
    try { worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }); }
    catch (error) { reject(error); return; }
    const finish = (error?: Error, result?: SourcePage[] | Uint8Array) => {
      signal?.removeEventListener("abort", cancel);
      worker.terminate();
      if (error) reject(error); else resolve(result);
    };
    const cancel = () => finish(new DOMException("PDF processing cancelled", "AbortError"));
    signal?.addEventListener("abort", cancel, { once: true });
    worker.addEventListener("message", ({ data }) => finish(data.error ? new Error(data.error) : undefined, data.result));
    worker.addEventListener("error", event => finish(new Error(event.message || "PDF worker failed")));
    worker.addEventListener("messageerror", () => finish(new Error("Invalid PDF worker response")));
    try { worker.postMessage(request); } catch (error) { finish(error instanceof Error ? error : new Error(String(error))); }
  });
}

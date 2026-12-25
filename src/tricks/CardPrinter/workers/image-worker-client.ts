import type { ThumbnailRequest } from "./image-operations.ts";
import type { OpenPsdResult, RenderPsdRequest } from "./psd-layers.ts";

let worker: Worker;
let nextId = 0;
const pending = new Map<number, { resolve: (value: any) => void; reject: (error: Error) => void }>();

function request<T>(type: string, payload: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    if (!worker) {
      const active = new Worker(new URL("./image-worker.ts", import.meta.url), { type: "module" });
      worker = active;
      const fail = (error: Error) => {
        if (worker !== active) return;
        active.terminate();
        worker = undefined;
        pending.forEach(item => item.reject(error));
        pending.clear();
      };
      active.addEventListener("message", ({ data }) => {
        const item = pending.get(data?.id);
        if (!item) return;
        pending.delete(data.id);
        data.error ? item.reject(new Error(data.error)) : item.resolve(data.result);
      });
      active.addEventListener("error", event => fail(new Error(event.message || "Image worker failed")));
      active.addEventListener("messageerror", () => fail(new Error("Invalid image worker response")));
    }
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    try { worker.postMessage({ id, type, payload }); }
    catch (error) { pending.delete(id); reject(error); }
  });
}

export const prepareImage = (file: File) => request<File>("prepare", file);
export const createThumbnails = (payload: ThumbnailRequest) => request<Blob[]>("thumbnails", payload);
export const openPsd = (file: File) => request<OpenPsdResult>("openPsd", { file });
export const renderPsd = (payload: RenderPsdRequest) => request<File>("renderPsd", payload);
export const releasePsdDocument = (documentId?: string) => request<void>("releasePsdDocument", { documentId });

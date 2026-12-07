import type { WorkerOperations } from "./operations";

// Created on first use so importing the preview never starts background work.
export function createProcessingClient(factory = () => new Worker(new URL("./processing-worker.ts", import.meta.url), { type: "module" })) {
  let worker: Worker | undefined;
  let nextId = 0;
  const pending = new Map<number, { resolve: (value: any) => void; reject: (error: Error) => void }>();
  const dispose = (error = new Error("Mod Preview worker disposed")) => {
    worker?.terminate(); worker = undefined;
    pending.forEach(request => request.reject(error));
    pending.clear();
  };
  return {
    request<K extends keyof WorkerOperations>(type: K, payload: Parameters<WorkerOperations[K]>[0]): Promise<Awaited<ReturnType<WorkerOperations[K]>>> {
      return new Promise((resolve, reject) => {
        try {
          if (!worker) {
            worker = factory();
            const active = worker;
            worker.addEventListener("message", ({ data }) => {
              const request = pending.get(data?.id);
              if (!request) return;
              pending.delete(data.id);
              if (data.error) request.reject(new Error(data.error));
              else request.resolve(data.result);
            });
            worker.addEventListener("error", event => { if (worker === active) dispose(new Error(event.message || "Mod Preview worker failed")); });
            worker.addEventListener("messageerror", () => { if (worker === active) dispose(new Error("Invalid Mod Preview worker response")); });
          }
          const id = ++nextId;
          pending.set(id, { resolve, reject });
          try { worker.postMessage({ id, type, payload }); }
          catch (error) { pending.delete(id); throw error; }
        } catch (error) { reject(error); }
      });
    },
    dispose
  };
}

export const processing = createProcessingClient();
// Gallery work must remain responsive while the selected asset or save is processed.
export const thumbnailProcessing = createProcessingClient();

import type { Axes } from "./model";
import { processing } from "./workers/client";
import { unpackModel } from "./mesh-transfer";
export { disposeModel } from "./dispose-model";
export { createStage, stageModel } from "./stage";

export async function loadModel(file: File) {
  return unpackModel(await processing.request("model", file));
}

export function createThumbnailer() {
  let closed = false;
  let queue = Promise.resolve();
  const urls = new Set<string>();
  const cache = new Map<File, Map<string, Promise<string>>>();
  async function render(file: File, scale: Axes) {
    if (closed) return "";
    const blob = await processing.request("thumbnail", { file, scale });
    if (closed) return "";
    const url = URL.createObjectURL(blob);
    urls.add(url);
    return url;
  }
  return {
    render(file: File, scale: Axes) {
      if (!cache.has(file)) cache.set(file, new Map());
      const variants = cache.get(file)!;
      const key = scale.join(",");
      if (!variants.has(key)) {
        const result = queue.then(() => render(file, scale));
        queue = result.then(() => {}, () => {});
        variants.set(key, result);
      }
      return variants.get(key)!;
    },
    dispose() { closed = true; cache.clear(); urls.forEach(url => URL.revokeObjectURL(url)); urls.clear(); }
  };
}

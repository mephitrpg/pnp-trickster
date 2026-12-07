import type { Axes } from "./model";
import { processing, thumbnailProcessing } from "./workers/client";
import { unpackModel } from "./mesh-transfer";
import type { ObjectGeometry } from "./assembly-bounds";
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
  const fileListIds = new WeakMap<File[], number>();
  let nextFileListId = 0;
  function fileListId(files?: File[]) {
    if (!files) return 0;
    let id = fileListIds.get(files);
    if (!id) { id = ++nextFileListId; fileListIds.set(files, id); }
    return id;
  }
  async function render(file: File, scale: Axes, geometry?: ObjectGeometry, files?: File[], rawTextures?: File[], textureFile?: File) {
    if (closed) return "";
    const blob = await thumbnailProcessing.request("thumbnail", { file, scale, geometry, files, rawTextures, textureFile });
    if (closed) return "";
    const url = URL.createObjectURL(blob);
    urls.add(url);
    return url;
  }
  return {
    render(file: File, scale: Axes, geometry?: ObjectGeometry, files?: File[], rawTextures?: File[], textureFile?: File) {
      if (!cache.has(file)) cache.set(file, new Map());
      const variants = cache.get(file)!;
      const key = JSON.stringify([scale, geometry, textureFile && [textureFile.name, textureFile.size, textureFile.lastModified], geometry && fileListId(files), geometry && fileListId(rawTextures)]);
      if (!variants.has(key)) {
        const result = queue.then(() => render(file, scale, geometry, files, rawTextures, textureFile));
        queue = result.then(() => {}, () => {});
        variants.set(key, result);
      }
      return variants.get(key)!;
    },
    dispose() { closed = true; cache.clear(); urls.forEach(url => URL.revokeObjectURL(url)); urls.clear(); }
  };
}

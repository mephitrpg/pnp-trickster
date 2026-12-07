import { loadModel, disposeModel } from "../mesh";
import { packModel } from "../mesh-transfer";
import { extractReferences, extractImageReferences, extractObjectGuids, matchColliders, matchImages, matchModels, type LocalModel, type ModelReference } from "../model";
import { parseMeasurements } from "../measurements";
import { loadOfflineToken, loadTokenPixels } from "../offline-token";
import { tokenStl } from "../token-stl";
import { tokenObj } from "../token-obj";
import type { Axes } from "../model";
import { prepareWorkerImage } from "./prepare-image";
import { renderThumbnail } from "./thumbnail";
import { loadOfflineAssembly } from "../offline-assembly";
import { Mesh } from "three";
import { tokenPreviewGeometry } from "../token-preview-geometry";

function saveTitle(json: unknown) {
  return json && typeof json === "object" && !Array.isArray(json) && typeof (json as { SaveName?: unknown }).SaveName === "string"
    ? (json as { SaveName: string }).SaveName.trim() || undefined
    : undefined;
}

let imageThumbnailQueue: Promise<void> = Promise.resolve();
function imageThumbnail(file: File): Promise<Blob> {
  const result = imageThumbnailQueue.then(async () => {
    const bitmap = await createImageBitmap(await prepareWorkerImage(file));
    try {
      const factor = Math.min(1, 320 / Math.max(bitmap.width, bitmap.height));
      const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * factor)), Math.max(1, Math.round(bitmap.height * factor)));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Unable to create thumbnail canvas");
      try {
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        return await canvas.convertToBlob({ type: "image/png" });
      } finally { canvas.width = 0; canvas.height = 0; }
    } finally { bitmap.close(); }
  });
  imageThumbnailQueue = result.then(() => {}, () => {});
  return result;
}

export const operations = {
  imageThumbnail,
  assembly: loadOfflineAssembly,
  async tokenPreview({ file, rawFile, dimensions, standUp }: { file?: File; rawFile?: File; dimensions: Axes; standUp?: boolean }) {
    const texture = await loadTokenPixels(file, rawFile);
    const geometry = tokenPreviewGeometry(texture.data, texture.width, texture.height);
    try {
      if (standUp) geometry.rotateX(Math.PI / 2);
      geometry.computeBoundingBox();
      const bounds = geometry.boundingBox!, size = bounds.max.clone().sub(bounds.min);
      geometry.translate(-bounds.min.x, -bounds.min.y, -bounds.min.z);
      geometry.scale(dimensions[0] / size.x, dimensions[1] / size.y, dimensions[2] / size.z);
      return packModel(new Mesh(geometry), dimensions);
    } finally { geometry.dispose(); }
  },
  async stl({ file, rawFile, dimensions, standUp }: { file?: File; rawFile?: File; dimensions: Axes; standUp?: boolean }) {
    const texture = await loadTokenPixels(file, rawFile);
    return new Blob([tokenStl(texture.data, texture.width, texture.height, dimensions, standUp)], { type: "model/stl" });
  },
  async obj({ file, rawFile, image, dimensions, standUp, metadata }: { file?: File; rawFile?: File; image: File; dimensions: Axes; standUp: boolean; metadata: object }) {
    const texture = await loadTokenPixels(file, rawFile);
    return tokenObj(texture.data, texture.width, texture.height, dimensions, standUp, await prepareWorkerImage(image), metadata, file, rawFile);
  },
  thumbnail: renderThumbnail,
  async model(file: File) {
    const { object, size } = await loadModel(file);
    try { return packModel(object, size); }
    finally { disposeModel(object); }
  },
  async modelSize(file: File) {
    const { object, size } = await loadModel(file);
    try { return size; }
    finally { disposeModel(object); }
  },
  async save(file: File) {
    const json = JSON.parse(await file.text());
    if (!json || typeof json !== "object" || Array.isArray(json)) throw new Error("Invalid save");
    return { references: [...extractReferences(json), ...extractImageReferences(json)], objectGuids: extractObjectGuids(json), title: saveTitle(json) || file.name };
  },
  async saveTitle(file: File) {
    const json = JSON.parse(await file.text());
    if (!json || typeof json !== "object" || Array.isArray(json)) throw new Error("Invalid save");
    return saveTitle(json);
  },
  async measurements(file: File) { return parseMeasurements(JSON.parse(await file.text())); },
  match({ references, files }: { references: ModelReference[]; files: LocalModel[] }) {
    const indices = new Map(files.map((file, index) => [file, index]));
    return references.map(ref => {
      const file = ref.role === "image" ? matchImages(ref.url, files) : ref.role === "collider" ? matchColliders(ref.url, files) : matchModels(ref.url, files);
      return file ? indices.get(file) ?? null : null;
    });
  },
  async image({ file }: { file: File }) {
    return { source: await prepareWorkerImage(file) };
  },
  token({ file, settings, rawFile }: { file?: File; settings: Parameters<typeof loadOfflineToken>[1]; rawFile?: File }) {
    return loadOfflineToken(file, settings, rawFile);
  }
};
export type WorkerOperations = typeof operations;

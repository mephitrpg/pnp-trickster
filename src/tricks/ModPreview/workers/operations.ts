import { loadModel, disposeModel } from "../mesh";
import { packModel } from "../mesh-transfer";
import { extractReferences, extractImageReferences, extractObjectGuids, matchColliders, matchImages, matchModels, type LocalModel, type ModelReference } from "../model";
import { parseMeasurements } from "../measurements";
import { loadOfflineToken, loadTokenPixels } from "../offline-token";
import { tokenStl } from "../token-stl";
import type { Axes } from "../model";
import { prepareWorkerImage } from "./prepare-image";
import { renderThumbnail } from "./thumbnail";

function saveTitle(json: unknown) {
  return json && typeof json === "object" && !Array.isArray(json) && typeof (json as { SaveName?: unknown }).SaveName === "string"
    ? (json as { SaveName: string }).SaveName.trim() || undefined
    : undefined;
}

export const operations = {
  async stl({ file, rawFile, dimensions, standUp }: { file?: File; rawFile?: File; dimensions: Axes; standUp?: boolean }) {
    const texture = await loadTokenPixels(file, rawFile);
    return new Blob([tokenStl(texture.data, texture.width, texture.height, dimensions, standUp)], { type: "model/stl" });
  },
  thumbnail: renderThumbnail,
  async model(file: File) {
    const { object, size } = await loadModel(file);
    try { return packModel(object, size); }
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
    return references.map(ref => (ref.role === "image" ? matchImages(ref.url, files) : ref.role === "collider" ? matchColliders(ref.url, files) : matchModels(ref.url, files)).map(file => indices.get(file)!));
  },
  async image({ file }: { file: File }) {
    return { source: await prepareWorkerImage(file) };
  },
  token({ file, settings, rawFile }: { file?: File; settings: Parameters<typeof loadOfflineToken>[1]; rawFile?: File }) {
    return loadOfflineToken(file, settings, rawFile);
  }
};
export type WorkerOperations = typeof operations;

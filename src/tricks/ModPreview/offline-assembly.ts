import { Box3 } from "three";
import { composeAssemblyBounds, type GeometryBounds, type ObjectGeometry } from "./assembly-bounds";
import { matchImages, matchModels, matchRawTextures, type Axes } from "./model";
import { loadOfflineToken } from "./offline-token";
import { disposeModel, loadModel } from "./mesh";

export async function loadOfflineAssembly({ geometry, files, rawTextures, scale }: { geometry: ObjectGeometry; files: File[]; rawTextures: File[]; scale?: Axes }) {
  const cache = new Map<string, Promise<GeometryBounds>>();
  return composeAssemblyBounds(geometry, part => {
    const key = JSON.stringify([part.kind, part.url, part.thickness, part.standUp, part.mergeDistance]);
    let result = cache.get(key);
    if (!result) {
      result = (async (): Promise<GeometryBounds> => {
        if (!part.url) throw Error("Missing geometry");
        if (part.kind === "token") {
          const bounds = await loadOfflineToken(matchImages(part.url, files), { scale: [1, 1, 1], thickness: part.thickness, standUp: part.standUp, mergeDistance: part.mergeDistance }, matchRawTextures(part.url, rawTextures));
          if (bounds.units.some(value => value === null)) throw Error("Unknown token thickness");
          const size = [bounds.units[0], bounds.units[2], bounds.units[1]] as Axes;
          return { min: size.map(value => -value / 2) as Axes, max: size.map(value => value / 2) as Axes, source: bounds.source === "rawt" ? "rawt" : "image" };
        }
        if (part.kind === "mesh") {
          const file = matchModels(part.url, files);
          if (!file) throw Error("Missing mesh");
          const model = await loadModel(file);
          try {
            const bounds = new Box3().setFromObject(model.object);
            return { min: bounds.min.toArray() as Axes, max: bounds.max.toArray() as Axes, source: "mesh" };
          } finally { disposeModel(model.object); }
        }
        throw Error("Unsupported attachment geometry");
      })();
      cache.set(key, result);
    }
    return result;
  }, scale);
}

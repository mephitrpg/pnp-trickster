import * as THREE from "three";
import { loadModel, disposeModel } from "../mesh";
import { createStage, stageModel } from "../stage";
import type { Axes } from "../model";

let renderer: THREE.WebGLRenderer | undefined;
let canvas: OffscreenCanvas | undefined;
let queue = Promise.resolve();

export function renderThumbnail({ file, scale }: { file: File; scale: Axes }): Promise<Blob> {
  const result = queue.then(async () => {
    const { object } = await loadModel(file);
    try {
      if (!renderer) {
        canvas = new OffscreenCanvas(260, 190);
        renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
        renderer.setSize(260, 190, false);
      }
      const { scene, camera } = createStage();
      camera.aspect = 260 / 190;
      camera.updateProjectionMatrix();
      scene.add(stageModel(object, scale));
      renderer.render(scene, camera);
      return await canvas!.convertToBlob({ type: "image/png" });
    } finally { disposeModel(object); }
  });
  queue = result.then(() => {}, () => {});
  return result;
}

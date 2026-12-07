import * as THREE from "three";
import { loadModel, disposeModel } from "../mesh";
import { createStage, stageModel } from "../stage";
import { matchImages, matchModels, matchRawTextures, type Axes } from "../model";
import type { ObjectGeometry } from "../assembly-bounds";
import { loadOfflineToken, loadTokenPixels } from "../offline-token";
import { tokenPreviewGeometry } from "../token-preview-geometry";
import { prepareWorkerImage } from "./prepare-image";

let renderer: THREE.WebGLRenderer | undefined;
let canvas: OffscreenCanvas | undefined;
let queue = Promise.resolve();

export function renderThumbnail({ file, scale, geometry, files = [], rawTextures = [], textureFile }: { file: File; scale: Axes; geometry?: ObjectGeometry; files?: File[]; rawTextures?: File[]; textureFile?: File }): Promise<Blob> {
  const result = queue.then(async () => {
    const textures: THREE.Texture[] = [], bitmaps: ImageBitmap[] = [];
    async function part(node: ObjectGeometry, isRoot = false): Promise<THREE.Group> {
      const group = new THREE.Group();
      if (!isRoot) {
        group.position.set(...node.position);
        group.rotation.set(...node.rotation.map(value => value * Math.PI / 180) as Axes, "YXZ");
        group.scale.set(...node.scale);
      }
      if (node.opacity === 0) {
        for (const child of node.children) group.add(await part(child));
        return group;
      }
      try {
        let object: THREE.Object3D;
        if (node.kind === "mesh" && node.url) {
          const mesh = matchModels(node.url, files);
          if (!mesh) throw new Error("Missing mesh");
          object = (await loadModel(mesh)).object;
          group.add(object);
        } else if (node.kind === "token" && node.url) {
          const image = matchImages(node.url, files), raw = matchRawTextures(node.url, rawTextures);
          const settings = { scale: [1, 1, 1] as Axes, thickness: node.thickness, standUp: node.standUp, mergeDistance: node.mergeDistance };
          const bounds = await loadOfflineToken(image, settings, raw);
          const pixels = await loadTokenPixels(image, bounds.rawFallback ? undefined : raw, settings);
          const shape = tokenPreviewGeometry(pixels.data, pixels.width, pixels.height);
          if (node.standUp) shape.rotateX(Math.PI / 2);
          shape.computeBoundingBox();
          const box = shape.boundingBox!, size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
          shape.translate(-center.x, -center.y, -center.z);
          const dimensions = bounds.units;
          shape.scale((dimensions[0] || .01) / size.x, (dimensions[1] || .01) / size.y, (dimensions[2] || .01) / size.z);
          object = new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ color: 0xb8acf6, side: THREE.DoubleSide }));
          const oriented = new THREE.Group(); oriented.rotation.x = -Math.PI / 2; oriented.add(object); group.add(oriented);
        } else throw new Error("Unsupported object");
        const image = node.textureUrl && matchImages(node.textureUrl, files);
        if (image) {
          try {
            // Three.js cannot apply Texture.flipY to an ImageBitmap; orient the
            // bitmap while decoding so it matches the TextureLoader preview.
            const bitmap = await createImageBitmap(await prepareWorkerImage(image), { imageOrientation: "flipY" }); bitmaps.push(bitmap);
            const texture = new THREE.Texture(bitmap); texture.colorSpace = THREE.SRGBColorSpace; texture.needsUpdate = true; textures.push(texture);
            if (node.kind === "mesh") texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
            object.traverse(child => {
              if (!(child instanceof THREE.Mesh) || !child.geometry.getAttribute("uv")) return;
              (Array.isArray(child.material) ? child.material : [child.material]).forEach(material => material.dispose());
              const material = new THREE.MeshStandardMaterial({ map: texture, side: THREE.DoubleSide, roughness: .8 });
              child.material = material;
            });
          } catch { /* The geometry remains visible when its texture cannot be decoded. */ }
        }
      } catch { /* Keep available parts visible when another part is missing. */ }
      for (const child of node.children) group.add(await part(child));
      return group;
    }
    const object = geometry ? await part(geometry, true) : (await loadModel(file)).object;
    try {
      if (!geometry && textureFile) {
        try {
          const bitmap = await createImageBitmap(await prepareWorkerImage(textureFile), { imageOrientation: "flipY" }); bitmaps.push(bitmap);
          const texture = new THREE.Texture(bitmap); texture.colorSpace = THREE.SRGBColorSpace;
          texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.needsUpdate = true; textures.push(texture);
          object.traverse(child => {
            if (!(child instanceof THREE.Mesh) || !child.geometry.getAttribute("uv")) return;
            (Array.isArray(child.material) ? child.material : [child.material]).forEach(material => material.dispose());
            child.material = new THREE.MeshStandardMaterial({ map: texture, side: THREE.DoubleSide, roughness: .8 });
          });
        } catch { /* Keep the untextured model visible. */ }
      }
      if (new THREE.Box3().setFromObject(object).isEmpty()) throw new Error("No preview geometry");
      if (!renderer) {
        canvas = new OffscreenCanvas(260, 190);
        renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
        renderer.setSize(260, 190, false);
      }
      for (const texture of textures) texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
      const { scene, camera } = createStage();
      camera.aspect = 260 / 190;
      camera.updateProjectionMatrix();
      scene.add(stageModel(object, scale));
      renderer.render(scene, camera);
      return await canvas!.convertToBlob({ type: "image/png" });
    } finally { disposeModel(object); textures.forEach(texture => texture.dispose()); bitmaps.forEach(bitmap => bitmap.close()); }
  });
  queue = result.then(() => {}, () => {});
  return result;
}

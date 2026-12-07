import { disposeModel } from "./dispose-model";
import * as THREE from "three";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import type { Axes } from "./model";

export async function loadModel(file: File): Promise<{ object: THREE.Object3D; size: Axes }> {
  let object: THREE.Object3D;
  if (/\.stl$/i.test(file.name)) {
    const geometry = new STLLoader().parse(await file.arrayBuffer());
    object = new THREE.Mesh(geometry);
  } else object = new OBJLoader().parse(await file.text());
  let vertices = 0;
  const material = new THREE.MeshStandardMaterial({ color: 0xb8acf6, roughness: .6, metalness: .12, side: THREE.DoubleSide });
  object.traverse(child => {
    if (child instanceof THREE.Mesh) {
      const old = Array.isArray(child.material) ? child.material : [child.material];
      old.forEach(item => item?.dispose());
      child.material = material;
      const position = child.geometry.getAttribute("position");
      vertices += position?.count || 0;
      for (let i = 0; i < (position?.array.length || 0); i++) {
        if (!Number.isFinite(position.array[i])) { disposeModel(object); throw new Error("Invalid geometry"); }
      }
      if (!child.geometry.getAttribute("normal")) child.geometry.computeVertexNormals();
    }
  });
  const box = new THREE.Box3().setFromObject(object);
  const size = box.getSize(new THREE.Vector3()).toArray() as Axes;
  if (!vertices || box.isEmpty() || !size.every(Number.isFinite) || Math.max(...size) <= 0) {
    disposeModel(object);
    throw new Error("Empty geometry");
  }
  return { object, size };
}

export { disposeModel } from "./dispose-model";



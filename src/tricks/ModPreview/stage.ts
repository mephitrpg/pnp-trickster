import * as THREE from "three";
import type { Axes } from "./model";

export function stageModel(object: THREE.Object3D, scale: Axes) {
  object.scale.set(...scale);
  const box = new THREE.Box3().setFromObject(object);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const radius = Math.max(size.length() / 2, .0001);
  // Normalize for a stable camera even with very large or very small source units.
  const group = new THREE.Group();
  group.add(object);
  object.position.sub(center);
  group.scale.setScalar(1 / radius);
  return group;
}

export function createStage() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x141a2b);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xe6e5ff, 2.5));
  const light = new THREE.DirectionalLight(0xffffff, 1);
  light.position.set(3, 5, 4);
  scene.add(light);
  const camera = new THREE.PerspectiveCamera(38, 1, .01, 100);
  camera.position.set(2.7, 2, 3);
  camera.lookAt(0, 0, 0);
  return { scene, camera };
}



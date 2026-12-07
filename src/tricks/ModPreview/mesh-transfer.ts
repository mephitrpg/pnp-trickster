import * as THREE from "three";
import type { Axes } from "./model";

type Attribute = { array: THREE.TypedArray; itemSize: number; normalized: boolean };
type Part = {
  kind: "mesh" | "line" | "segments" | "points";
  attributes: Record<string, Attribute>;
  index?: Attribute;
  matrix: number[];
  min: number[];
  max: number[];
  groups: { start: number; count: number; materialIndex?: number }[];
};
export type PackedModel = { parts: Part[]; size: Axes };

// Typed arrays cross the worker boundary by ownership transfer, without JSON
// conversion or rebuilding normals and bounds on the UI thread.
export function packModel(object: THREE.Object3D, size: Axes): PackedModel {
  const parts: Part[] = [];
  object.updateMatrixWorld(true);
  object.traverse(child => {
    if (!(child instanceof THREE.Mesh || child instanceof THREE.Line || child instanceof THREE.Points)) return;
    const geometry = child.geometry;
    const attribute = (value: THREE.BufferAttribute): Attribute => ({ array: value.array, itemSize: value.itemSize, normalized: value.normalized });
    geometry.computeBoundingBox();
    parts.push({
      kind: child instanceof THREE.Mesh ? "mesh" : child instanceof THREE.LineSegments ? "segments" : child instanceof THREE.Line ? "line" : "points",
      attributes: Object.fromEntries(Object.entries(geometry.attributes).map(([name, value]) => [name, attribute(value as THREE.BufferAttribute)])),
      index: geometry.index ? attribute(geometry.index) : undefined,
      matrix: child.matrixWorld.toArray(),
      groups: geometry.groups.map(group => ({ ...group })),
      min: geometry.boundingBox!.min.toArray(), max: geometry.boundingBox!.max.toArray()
    });
  });
  return { parts, size };
}

export function modelTransfers(model: PackedModel): ArrayBuffer[] {
  return [...new Set(model.parts.flatMap(part => [...Object.values(part.attributes), ...(part.index ? [part.index] : [])].map(attribute => attribute.array.buffer as ArrayBuffer)))];
}

export function unpackModel({ parts, size }: PackedModel) {
  const object = new THREE.Group();
  const material = new THREE.MeshStandardMaterial({ color: 0xb8acf6, roughness: .6, metalness: .12, side: THREE.DoubleSide });
  for (const part of parts) {
    const geometry = new THREE.BufferGeometry();
    const attribute = (value: Attribute) => new THREE.BufferAttribute(value.array, value.itemSize, value.normalized);
    for (const [name, value] of Object.entries(part.attributes)) geometry.setAttribute(name, attribute(value));
    for (const group of part.groups || []) geometry.addGroup(group.start, group.count, group.materialIndex);
    if (part.index) geometry.setIndex(attribute(part.index));
    geometry.boundingBox = new THREE.Box3(new THREE.Vector3().fromArray(part.min), new THREE.Vector3().fromArray(part.max));
    geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new THREE.Sphere());
    const child = part.kind === "mesh" ? new THREE.Mesh(geometry, material)
      : part.kind === "points" ? new THREE.Points(geometry, new THREE.PointsMaterial())
      : part.kind === "segments" ? new THREE.LineSegments(geometry, new THREE.LineBasicMaterial())
      : new THREE.Line(geometry, new THREE.LineBasicMaterial());
    child.matrix.fromArray(part.matrix);
    child.matrix.decompose(child.position, child.quaternion, child.scale);
    object.add(child);
  }
  return { object, size };
}

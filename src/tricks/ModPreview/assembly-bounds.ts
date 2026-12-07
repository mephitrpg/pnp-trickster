import { Box3, Euler, Matrix3, Matrix4, Quaternion, Vector3 } from "three";
import type { Axes } from "./model";

export type ObjectGeometry = {
  guid?: string;
  name?: string;
  kind: "token" | "mesh" | "unsupported";
  url?: string;
  textureUrl?: string;
  opacity?: number;
  scale: Axes;
  position: Axes;
  rotation: Axes;
  thickness?: number;
  standUp?: boolean;
  mergeDistance?: number;
  children: ObjectGeometry[];
};
// Group equivalent assemblies without using object identities or world positions.
// Child transforms remain part of the signature because they change the assembly.
export function assemblyGroupKey(root: ObjectGeometry): string {
  function part(node: ObjectGeometry): unknown {
    return [node.kind, node.url, node.textureUrl, node.opacity, node.scale, node.position, node.rotation,
      node.thickness, node.standUp, node.mergeDistance, node.children.map(part)];
  }
  return JSON.stringify([root.opacity, root.children.map(part)]);
}

// Token front normals in the assembly viewer's coordinate system. Root world
// rotation is deliberately omitted, just as in the assembly preview itself.
export function attachmentFaceDirection(root: ObjectGeometry, rootScale: Axes, guid: string): Axes | undefined {
  const initial = new Matrix4().makeScale(...rootScale);
  function visit(node: ObjectGeometry, matrix: Matrix4): Axes | undefined {
    if (node.guid === guid && node.kind === "token") {
      const normal = new Vector3(0, node.standUp ? 0 : 1, node.standUp ? 1 : 0)
        .applyMatrix3(new Matrix3().getNormalMatrix(matrix));
      if (normal.lengthSq() > 0) return normal.normalize().toArray() as Axes;
      return;
    }
    for (const child of node.children) {
      const rotation = new Quaternion().setFromEuler(new Euler(...child.rotation.map(value => value * Math.PI / 180) as Axes, "YXZ"));
      const transform = new Matrix4().compose(new Vector3(...child.position), rotation, new Vector3(...child.scale));
      const result = visit(child, matrix.clone().multiply(transform));
      if (result) return result;
    }
  }
  return visit(root, initial);
}

// Preserve the default camera's angle and roll in the selected token's local
// frame, so switching faces keeps the same composition and image orientation.
export function attachmentCameraFrame(root: ObjectGeometry, rootScale: Axes, guid: string): { direction: Axes; up: Axes } | undefined {
  const initial = new Matrix4().makeScale(...rootScale);
  function visit(node: ObjectGeometry, matrix: Matrix4): { direction: Axes; up: Axes } | undefined {
    if (node.guid === guid && node.kind === "token") {
      const normal = new Vector3(0, node.standUp ? 0 : 1, node.standUp ? 1 : 0).applyMatrix3(new Matrix3().getNormalMatrix(matrix));
      const right = new Vector3(1, 0, 0).transformDirection(matrix);
      if (normal.lengthSq() < 1e-10 || right.lengthSq() < 1e-10) return;
      normal.normalize();
      right.addScaledVector(normal, -right.dot(normal)).normalize();
      const depth = new Vector3().crossVectors(right, normal).normalize();
      const direction = right.clone().multiplyScalar(2.7).addScaledVector(normal, 2).addScaledVector(depth, 3).normalize();
      return { direction: direction.toArray() as Axes, up: normal.toArray() as Axes };
    }
    for (const child of node.children) {
      const rotation = new Quaternion().setFromEuler(new Euler(...child.rotation.map(value => value * Math.PI / 180) as Axes, "YXZ"));
      const transform = new Matrix4().compose(new Vector3(...child.position), rotation, new Vector3(...child.scale));
      const result = visit(child, matrix.clone().multiply(transform));
      if (result) return result;
    }
  }
  return visit(root, initial);
}

export type GeometryBounds = { min: Axes; max: Axes; source: "rawt" | "image" | "mesh" };
export type AssemblyBounds = {
  units: Axes;
  complete: boolean;
  parts: number;
  missing: string[];
  sources: GeometryBounds["source"][];
};

// Attachment transforms in a TTS save are relative to their parent. Container
// contents and alternate states do not contribute to the parent's renderers.
export function objectGeometryOf(context: Record<string, any>, depth = 0): ObjectGeometry {
  const vector = (prefix: string, fallback: number) => ["X", "Y", "Z"].map(axis => {
    const value = context.Transform?.[prefix + axis];
    return typeof value === "number" && Number.isFinite(value) ? value : fallback;
  }) as Axes;
  const image = context.CustomImage;
  const token = image?.CustomToken;
  const kind = token && typeof image.ImageURL === "string" ? "token" : typeof context.CustomMesh?.MeshURL === "string" ? "mesh" : "unsupported";
  return {
    guid: context.GUID, name: context.Nickname || context.Name,
    kind, url: kind === "token" ? image.ImageURL : context.CustomMesh?.MeshURL,
    textureUrl: kind === "token" ? image.ImageURL : context.CustomMesh?.DiffuseURL,
    opacity: typeof context.ColorDiffuse?.a === "number" && Number.isFinite(context.ColorDiffuse.a) ? Math.min(1, Math.max(0, context.ColorDiffuse.a)) : undefined,
    position: vector("pos", 0), rotation: vector("rot", 0), scale: vector("scale", 1),
    thickness: token?.Thickness, standUp: token?.StandUp === true, mergeDistance: token?.MergeDistancePixels,
    children: Array.isArray(context.ChildObjects) && context.ChildObjects.length
      ? depth < 24 ? context.ChildObjects.filter((item: unknown) => item && typeof item === "object").map((item: Record<string, any>) => objectGeometryOf(item, depth + 1))
        : [{ kind: "unsupported", name: "attachment-depth-limit", scale: [1, 1, 1], position: [0, 0, 0], rotation: [0, 0, 0], children: [] }] : [],
  };
}

export async function composeAssemblyBounds(root: ObjectGeometry, resolve: (part: ObjectGeometry) => Promise<GeometryBounds>, rootScale = root.scale): Promise<AssemblyBounds> {
  const union = new Box3();
  const missing: string[] = [], sources = new Set<GeometryBounds["source"]>();
  let parts = 0;
  async function visit(part: ObjectGeometry, matrix: Matrix4) {
    try {
      const bounds = await resolve(part);
      if (![...bounds.min, ...bounds.max].every(Number.isFinite) || bounds.min.some((value, axis) => value > bounds.max[axis])) throw Error("Invalid bounds");
      // Unity merges renderer bounding boxes, rather than just their sizes.
      union.union(new Box3(new Vector3(...bounds.min), new Vector3(...bounds.max)).applyMatrix4(matrix));
      sources.add(bounds.source); parts++;
    } catch { missing.push(part.guid || part.name || part.url || "unknown"); }
    for (const child of part.children) {
      // Unity applies Euler rotations in Z, X, Y order (Three's YXZ).
      const rotation = new Quaternion().setFromEuler(new Euler(...child.rotation.map(value => value * Math.PI / 180) as Axes, "YXZ"));
      const local = new Matrix4().compose(new Vector3(...child.position), rotation, new Vector3(...child.scale));
      await visit(child, matrix.clone().multiply(local));
    }
  }
  // Normalized bounds exclude the root's world position and rotation. Scale
  // still affects both child geometry and the child's position in the parent.
  await visit(root, new Matrix4().makeScale(...rootScale));
  return { units: union.isEmpty() ? [0, 0, 0] : union.getSize(new Vector3()).toArray() as Axes, complete: !missing.length && parts > 0, parts, missing, sources: [...sources] };
}

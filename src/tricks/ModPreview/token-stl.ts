import { ExtrudeGeometry, Group, Mesh, Path, Shape, ShapeUtils, Vector2 } from "three";
import { STLExporter } from "three/addons/exporters/STLExporter.js";
import type { Axes } from "./model";

// Follow pixel edges with solid material on the left. Unlike a single outline,
// these loops retain transparent holes and disconnected opaque islands.
export function tokenShapes(data: Uint8ClampedArray, width: number, height: number): Shape[] {
  type Edge = { x: number; y: number; nx: number; ny: number; used: boolean };
  const edges: Edge[] = [], outgoing = new Map<number, Edge[]>();
  const key = (x: number, y: number) => y * (width + 1) + x;
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && data[((height - 1 - y) * width + x) * 4 + 3] === 255;
  const add = (x: number, y: number, nx: number, ny: number) => {
    const edge = { x, y, nx, ny, used: false }, id = key(x, y);
    edges.push(edge);
    const list = outgoing.get(id) || []; list.push(edge); outgoing.set(id, list);
  };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (!solid(x, y)) continue;
    if (!solid(x, y - 1)) add(x, y, x + 1, y);
    if (!solid(x + 1, y)) add(x + 1, y, x + 1, y + 1);
    if (!solid(x, y + 1)) add(x + 1, y + 1, x, y + 1);
    if (!solid(x - 1, y)) add(x, y + 1, x, y);
  }
  const loops: Vector2[][] = [];
  for (const seed of edges) {
    if (seed.used) continue;
    const points: Vector2[] = [];
    let edge = seed;
    do {
      edge.used = true;
      points.push(new Vector2(edge.x, edge.y));
      if (edge.nx === seed.x && edge.ny === seed.y) break;
      const dx = edge.nx - edge.x, dy = edge.ny - edge.y;
      const candidates = (outgoing.get(key(edge.nx, edge.ny)) || []).filter(next => !next.used);
      // At diagonal contacts, turn left to keep the two islands separate.
      candidates.sort((a, b) => (dx * (b.ny - b.y) - dy * (b.nx - b.x)) - (dx * (a.ny - a.y) - dy * (a.nx - a.x)));
      if (!candidates.length) throw new Error("mpStlError");
      edge = candidates[0];
    } while (true);
    loops.push(points.filter((point, i) => {
      const before = points[(i + points.length - 1) % points.length], after = points[(i + 1) % points.length];
      return (point.x - before.x) * (after.y - point.y) !== (point.y - before.y) * (after.x - point.x);
    }));
  }
  const outer = loops.filter(loop => ShapeUtils.area(loop) > 0).map(loop => ({ loop, shape: new Shape(loop) }));
  const contains = (loop: Vector2[], p: Vector2) => {
    let inside = false;
    for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
      const a = loop[i], b = loop[j];
      if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  };
  for (const hole of loops.filter(loop => ShapeUtils.area(loop) < 0)) {
    const owner = outer.filter(({ loop }) => contains(loop, hole[0])).sort((a, b) => ShapeUtils.area(a.loop) - ShapeUtils.area(b.loop))[0];
    if (!owner) throw new Error("mpStlError");
    owner.shape.holes.push(new Path(hole));
  }
  if (!outer.length) throw new Error("mpOfflineNoContour");
  return outer.map(({ shape }) => shape);
}

export function tokenStl(data: Uint8ClampedArray, width: number, height: number, dimensions: Axes, standUp = false): ArrayBuffer {
  if (!dimensions.every(value => Number.isFinite(value) && value > 0)) throw new Error("mpStlDimensions");
  const geometry = new ExtrudeGeometry(tokenShapes(data, width, height), { depth: 1, bevelEnabled: false, steps: 1, curveSegments: 1 });
  try {
    if (standUp) geometry.rotateX(Math.PI / 2);
    geometry.computeBoundingBox();
    const bounds = geometry.boundingBox!;
    const size = bounds.max.clone().sub(bounds.min);
    geometry.translate(-bounds.min.x, -bounds.min.y, -bounds.min.z);
    geometry.scale(dimensions[0] / size.x, dimensions[1] / size.y, dimensions[2] / size.z);
    const group = new Group();
    group.add(new Mesh(geometry));
    return new STLExporter().parse(group, { binary: true }).buffer as ArrayBuffer;
  } finally { geometry.dispose(); }
}

type Point = [number, number];
type Edge = { a: number; b: number; used: boolean };

// Trace the opaque vertex grid. Stable segment ordering is required because
// distance reduction depends on the loop's starting vertex and direction.
export function tokenContour(data: Uint8ClampedArray, width: number, height: number, mergeDistance = 0): Point[] {
  const opaque = (x: number, y: number) => x >= 0 && x < width && y >= 0 && y < height && data[((height - 1 - y) * width + x) * 4 + 3] === 255;
  const edges: Edge[] = [], adjacent = new Map<number, number[]>();
  const add = (x: number, y: number, dx: number, dy: number) => {
    const a = y * width + x, b = (y + dy) * width + x + dx, index = edges.length;
    edges.push({ a, b, used: false });
    for (const vertex of [a, b]) { const list = adjacent.get(vertex) || []; list.push(index); adjacent.set(vertex, list); }
  };
  for (let x = 0; x < width; x++) for (let y = 0; y < height; y++) {
    if (!opaque(x, y)) continue;
    const n = opaque(x, y + 1), ne = opaque(x + 1, y + 1), e = opaque(x + 1, y), se = opaque(x + 1, y - 1);
    const s = opaque(x, y - 1), w = opaque(x - 1, y), nw = opaque(x - 1, y + 1);
    if (n && (ne || e) !== (nw || w)) add(x, y, 0, 1);
    if (ne && n !== e) add(x, y, 1, 1);
    if (e && (ne || n) !== (se || s)) add(x, y, 1, 0);
    if (se && e !== s) add(x, y, 1, -1);
  }
  const point = (index: number): Point => [index % width, Math.floor(index / width)];
  const result: Point[] = [];
  for (let seed = 0; seed < edges.length; seed++) {
    if (edges[seed].used) continue;
    const initial = edges[seed]; initial.used = true;
    const loop = [{ a: initial.a, b: initial.b }];
    let front = initial.a, tail = initial.b, cursor = seed + 1;
    while (front !== tail) {
      const available = [...(adjacent.get(front) || []), ...(adjacent.get(tail) || [])].filter(index => !edges[index].used);
      if (!available.length) break;
      let index = Math.min(...available.filter(index => index >= cursor));
      if (!Number.isFinite(index)) index = Math.min(...available);
      const edge = edges[index]; edge.used = true; cursor = index + 1;
      if (edge.a === tail || edge.b === tail) {
        const next = edge.a === tail ? edge.b : edge.a;
        loop.push({ a: tail, b: next }); tail = next;
      } else {
        const next = edge.b === front ? edge.a : edge.b;
        loop.unshift({ a: next, b: front }); front = next;
      }
    }
    if (front !== tail || loop.length < 3) continue;
    const compact: { a: number; b: number }[] = [];
    let anchor = loop[0].a, end = loop[0].b;
    for (let i = 1; i < loop.length; i++) {
      const a = point(anchor), b = point(end), c = point(loop[i].b);
      if ((b[0] - a[0]) * (c[1] - a[1]) !== (c[0] - a[0]) * (b[1] - a[1])) {
        compact.push({ a: anchor, b: end }); anchor = loop[i].a;
      }
      end = loop[i].b;
    }
    compact.push({ a: anchor, b: end });
    anchor = compact[0].a;
    for (let i = 1; i < compact.length; i++) {
      const a = point(anchor), b = point(compact[i].b);
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) >= Math.max(0, mergeDistance)) {
        result.push(point(anchor)); anchor = compact[i].a;
      }
    }
    result.push(point(anchor));
  }
  return result;
}

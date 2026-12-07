import { ExtrudeGeometry } from "three";
import { tokenShapes } from "./token-stl";

// Project every vertex onto the image plane. Vertices at opposite ends of an
// extruded edge share UVs, stretching the contour's pixels across the side.
export function tokenPreviewGeometry(data: Uint8ClampedArray, width: number, height: number) {
  const geometry = new ExtrudeGeometry(tokenShapes(data, width, height), { depth: 1, bevelEnabled: false, steps: 1, curveSegments: 1 });
  const position = geometry.getAttribute("position"), uv = geometry.getAttribute("uv"), normal = geometry.getAttribute("normal");
  for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / width, position.getY(i) / height);
  // Contour vertices lie between pixels, where transparent RGB can bleed into
  // the edge. Sample the centre of an adjacent opaque pixel on the inner side.
  for (const group of geometry.groups) if (group.materialIndex === 1) {
    for (let i = group.start; i < group.start + group.count; i++) {
      const x = position.getX(i), y = position.getY(i), nx = normal.getX(i), ny = normal.getY(i);
      let best = Infinity, px = x, py = y;
      for (const ix of [Math.floor(x) - 1, Math.floor(x)]) for (const iy of [Math.floor(y) - 1, Math.floor(y)]) {
        if (ix < 0 || iy < 0 || ix >= width || iy >= height || data[((height - 1 - iy) * width + ix) * 4 + 3] !== 255) continue;
        const dx = ix + .5 - x, dy = iy + .5 - y;
        const score = dx * nx + dy * ny;
        if (score < best) { best = score; px = ix + .5; py = iy + .5; }
      }
      if (best !== Infinity) uv.setXY(i, px / width, py / height);
    }
  }
  return geometry;
}

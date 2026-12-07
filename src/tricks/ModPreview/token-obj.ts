import { ExtrudeGeometry } from "three";
import { tokenShapes } from "./token-stl";
import type { Axes } from "./model";

// A stored ZIP keeps the OBJ, its material and texture together without external dependencies.
function zip(files: { name: string; data: Uint8Array }[]): Blob {
  const encoder = new TextEncoder(), chunks: BlobPart[] = [], directory: BlobPart[] = [];
  let offset = 0;
  const crc32 = (data: Uint8Array) => {
    let crc = 0xffffffff;
    for (const byte of data) { crc ^= byte; for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1)); }
    return (crc ^ 0xffffffff) >>> 0;
  };
  for (const file of files) {
    const name = encoder.encode(file.name), crc = crc32(file.data);
    const local = new Uint8Array(30 + name.length), lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint32(14, crc, true); lv.setUint32(18, file.data.length, true); lv.setUint32(22, file.data.length, true); lv.setUint16(26, name.length, true); local.set(name, 30);
    const central = new Uint8Array(46 + name.length), cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint32(16, crc, true); cv.setUint32(20, file.data.length, true); cv.setUint32(24, file.data.length, true); cv.setUint16(28, name.length, true); cv.setUint32(42, offset, true); central.set(name, 46);
    chunks.push(local as BlobPart, file.data as BlobPart); directory.push(central as BlobPart); offset += local.length + file.data.length;
  }
  const dirSize = directory.reduce<number>((sum, item) => sum + (item as Uint8Array).length, 0), end = new Uint8Array(22), ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true); ev.setUint32(12, dirSize, true); ev.setUint32(16, offset, true);
  return new Blob([...chunks, ...directory, end], { type: "application/zip" });
}

export async function tokenObj(data: Uint8ClampedArray, width: number, height: number, dimensions: Axes, standUp: boolean, image: File, metadata: object, shapeFile?: File, rawFile?: File): Promise<Blob> {
  if (!dimensions.every(value => Number.isFinite(value) && value > 0)) throw new Error("mpStlDimensions");
  const geometry = new ExtrudeGeometry(tokenShapes(data, width, height), { depth: 1, bevelEnabled: false, steps: 1, curveSegments: 1 });
  try {
    // ExtrudeGeometry's cap UVs are in the original image's pixel coordinates.
    const uv = geometry.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / width, uv.getY(i) / height);
    if (standUp) geometry.rotateX(Math.PI / 2);
    geometry.computeBoundingBox();
    const bounds = geometry.boundingBox!, size = bounds.max.clone().sub(bounds.min);
    geometry.translate(-bounds.min.x, -bounds.min.y, -bounds.min.z);
    geometry.scale(dimensions[0] / size.x, dimensions[1] / size.y, dimensions[2] / size.z);
    const pos = geometry.getAttribute("position"), normal = geometry.getAttribute("normal");
    let obj = "# Dimensions in millimeters\nmtllib token.mtl\no token\n";
    for (let i = 0; i < pos.count; i++) obj += `v ${pos.getX(i)} ${pos.getY(i)} ${pos.getZ(i)}\n`;
    for (let i = 0; i < uv.count; i++) obj += `vt ${uv.getX(i)} ${uv.getY(i)}\n`;
    for (let i = 0; i < normal.count; i++) obj += `vn ${normal.getX(i)} ${normal.getY(i)} ${normal.getZ(i)}\n`;
    for (const group of geometry.groups) {
      obj += `usemtl ${group.materialIndex === 0 ? "image" : "edge"}\n`;
      for (let i = group.start; i < group.start + group.count; i += 3) obj += `f ${[i + 1, i + 2, i + 3].map(n => `${n}/${n}/${n}`).join(" ")}\n`;
    }
    const bitmap = await createImageBitmap(image);
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Cannot create texture");
    context.drawImage(bitmap, 0, 0); bitmap.close();
    const texture = await canvas.convertToBlob({ type: "image/png" });
    const encoder = new TextEncoder();
    const files = [
      { name: "token.obj", data: encoder.encode(obj) },
      { name: "token.mtl", data: encoder.encode("newmtl image\nKa 1 1 1\nKd 1 1 1\nmap_Kd texture.png\n\nnewmtl edge\nKa 1 1 1\nKd 1 1 1\n") },
      { name: "texture.png", data: new Uint8Array(await texture.arrayBuffer()) },
      { name: "token.json", data: encoder.encode(JSON.stringify(metadata, null, 2)) }
    ];
    if (shapeFile) {
      const extension = /\.[a-z0-9]+$/i.exec(shapeFile.name)?.[0].toLowerCase() || ".bin";
      files.push({ name: `shape${extension}`, data: new Uint8Array(await shapeFile.arrayBuffer()) });
    }
    if (rawFile) files.push({ name: "shape.rawt", data: new Uint8Array(await rawFile.arrayBuffer()) });
    return zip(files);
  } finally { geometry.dispose(); }
}

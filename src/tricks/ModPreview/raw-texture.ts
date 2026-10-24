export type RawTexture = { data: Uint8ClampedArray; width: number; height: number; aspect: number };

// RAWT wraps Unity texture bytes, including the actual compressed mipmaps. Read
// their alpha directly rather than regenerating it through the browser's canvas.
export function readRawTexture(buffer: ArrayBuffer): RawTexture {
  const bytes = new Uint8Array(buffer), view = new DataView(buffer);
  const fail = () => { throw new Error("mpRawTextureUnsupported"); };
  if (bytes.length < 8 || String.fromCharCode(...bytes.subarray(0, 4)) !== "rawt") return fail();
  const headerLength = view.getUint32(4, true);
  if (headerLength > 65536 || headerLength + 8 > bytes.length) return fail();
  let meta: Record<string, any>;
  try { meta = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + headerLength))); } catch { return fail(); }
  let width = meta.width_new, height = meta.height_new, offset = 8 + headerLength;
  if (![width, height, meta.width_original, meta.height_original].every(n => Number.isInteger(n) && n > 0 && n <= 16384)) return fail();
  const format = meta.format;
  if (![3, 4, 5, 10, 12, 14].includes(format)) return fail();
  const length = (w: number, h: number) => format === 10 || format === 12
    ? Math.ceil(w / 4) * Math.ceil(h / 4) * (format === 12 ? 16 : 8) : w * h * (format === 3 ? 3 : 4);
  while (width > 1024 && height > 1024) {
    if (meta.mip_maps !== true) return fail();
    offset += length(width, height); width = Math.max(1, Math.floor(width / 2)); height = Math.max(1, Math.floor(height / 2));
  }
  if (offset + length(width, height) > bytes.length || width * height > 16777216) return fail();
  const data = new Uint8ClampedArray(width * height * 4);
  const setAlpha = (x: number, y: number, alpha: number) => {
    if (x < width && y < height) data[((height - 1 - y) * width + x) * 4 + 3] = alpha;
  };
  if (format === 10 || format === 12) {
    for (let by = 0; by < height; by += 4) for (let bx = 0; bx < width; bx += 4) {
      if (format === 12) {
        const a = bytes[offset], b = bytes[offset + 1];
        const palette = a > b ? [a, b, ...Array.from({ length: 6 }, (_, i) => Math.round(((6 - i) * a + (i + 1) * b) / 7))]
          : [a, b, ...Array.from({ length: 4 }, (_, i) => Math.round(((4 - i) * a + (i + 1) * b) / 5)), 0, 255];
        let indices = 0;
        for (let i = 0; i < 6; i++) indices += bytes[offset + 2 + i] * 2 ** (8 * i);
        for (let i = 0; i < 16; i++) setAlpha(bx + i % 4, by + Math.floor(i / 4), palette[Math.floor(indices / 2 ** (i * 3)) % 8]);
      } else {
        const transparent = view.getUint16(offset, true) <= view.getUint16(offset + 2, true);
        const indices = view.getUint32(offset + 4, true);
        for (let i = 0; i < 16; i++) setAlpha(bx + i % 4, by + Math.floor(i / 4), transparent && (indices >>> (i * 2) & 3) === 3 ? 0 : 255);
      }
      offset += format === 12 ? 16 : 8;
    }
  } else {
    const stride = format === 3 ? 3 : 4, alphaOffset = format === 5 ? 0 : 3;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) setAlpha(x, y, format === 3 ? 255 : bytes[offset + (y * width + x) * stride + alphaOffset]);
  }
  return { data, width, height, aspect: meta.width_original / meta.height_original };
}


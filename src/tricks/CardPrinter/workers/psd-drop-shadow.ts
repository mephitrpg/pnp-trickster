import type { Layer } from "ag-psd";

/** Maximum alpha in a square neighbourhood, including the transparent image border. */
export function spreadShadowAlpha(source: Uint8Array, width: number, height: number, radius: number): Uint8Array {
  if (!radius) return source.slice();
  const horizontal = new Uint8Array(source.length), result = new Uint8Array(source.length);
  const pass = (input: Uint8Array, output: Uint8Array, length: number, lines: number, stride: number, lineStride: number) => {
    const queue = new Int32Array(length);
    for (let line = 0; line < lines; line++) {
      let head = 0, tail = 0;
      const start = line * lineStride;
      for (let position = 0; position < length + radius; position++) {
        if (position < length) {
          const value = input[start + position * stride];
          while (tail > head && input[start + queue[tail - 1] * stride] <= value) tail--;
          queue[tail++] = position;
        }
        const pixel = position - radius;
        if (pixel < 0) continue;
        while (head < tail && queue[head] < pixel - radius) head++;
        output[start + pixel * stride] = input[start + queue[head] * stride];
      }
    }
  };
  pass(source, horizontal, width, height, 1, width);
  pass(horizontal, result, height, width, width, 1);
  return result;
}

type Shadow = { canvas: OffscreenCanvas; x: number; y: number; opacity: number };
const cache = new WeakMap<Layer, Shadow[]>();

function layerShadows(layer: Layer): Shadow[] {
  const found = cache.get(layer);
  if (found) return found;
  const shadows: Shadow[] = [];
  if (!layer.canvas || layer.effects?.disabled) return shadows;
  const source = layer.canvas.getContext("2d").getImageData(0, 0, layer.canvas.width, layer.canvas.height);
  try {
    for (const effect of layer.effects?.dropShadow || []) {
      if (!effect.enabled || !effect.color || !("r" in effect.color)) continue;
      const scale = layer.effects.scale ?? 1;
      const size = Math.max(0, (effect.size?.value || 0) * scale);
      const spread = Math.max(0, Math.min(1, (effect.choke?.value || 0) / 100));
      const radius = Math.round(size * spread), blur = size * (1 - spread) / 2;
      const padding = Math.ceil(radius + blur * 3);
      const width = source.width + 2 * padding, height = source.height + 2 * padding;
      const alpha = new Uint8Array(width * height);
      for (let y = 0; y < source.height; y++) for (let x = 0; x < source.width; x++) alpha[(y + padding) * width + x + padding] = source.data[(y * source.width + x) * 4 + 3];
      const expanded = spreadShadowAlpha(alpha, width, height, radius);
      const image = new ImageData(width, height);
      for (let pixel = 0; pixel < expanded.length; pixel++) {
        image.data[pixel * 4] = effect.color.r;
        image.data[pixel * 4 + 1] = effect.color.g;
        image.data[pixel * 4 + 2] = effect.color.b;
        image.data[pixel * 4 + 3] = expanded[pixel];
      }
      const canvas = new OffscreenCanvas(width, height);
      canvas.getContext("2d").putImageData(image, 0, 0);
      if (blur) {
        const blurred = new OffscreenCanvas(width, height);
        try {
          const ctx = blurred.getContext("2d");
          ctx.filter = `blur(${blur}px)`; ctx.drawImage(canvas, 0, 0);
          const target = canvas.getContext("2d"); target.clearRect(0, 0, width, height); target.drawImage(blurred, 0, 0);
        } finally { blurred.width = 0; blurred.height = 0; }
      }
      const angle = (effect.angle ?? 120) * Math.PI / 180;
      const distance = (effect.distance?.value || 0) * scale;
      shadows.push({ canvas, x: (layer.left || 0) - padding - Math.cos(angle) * distance, y: (layer.top || 0) - padding + Math.sin(angle) * distance, opacity: effect.opacity ?? 1 });
    }
    cache.set(layer, shadows);
    return shadows;
  } catch (error) { shadows.forEach(shadow => { shadow.canvas.width = 0; shadow.canvas.height = 0; }); throw error; }
}

export function drawDropShadows(context: OffscreenCanvasRenderingContext2D, layer: Layer) {
  if (!layer.effects?.dropShadow?.some(effect => effect.enabled) || layer.effects.disabled) return;
  for (const shadow of layerShadows(layer)) {
    context.save(); context.globalAlpha = shadow.opacity;
    context.drawImage(shadow.canvas, shadow.x, shadow.y); context.restore();
  }
}

export function releaseDropShadows(layer: Layer) {
  cache.get(layer)?.forEach(shadow => { shadow.canvas.width = 0; shadow.canvas.height = 0; });
  cache.delete(layer);
}

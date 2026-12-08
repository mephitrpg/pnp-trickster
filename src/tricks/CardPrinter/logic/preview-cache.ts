import type { Back, PrinterState, Sprite } from "./model.ts";
import type { ThumbnailRequest } from "../workers/image-operations.ts";

type Entry = { urls: string[] };
const renderThumbnails = async (payload: ThumbnailRequest) =>
  (await import("../workers/image-worker-client.ts")).createThumbnails(payload);

export function createPreviewCache(render = renderThumbnails) {
  const sprites = new Map<string, Entry>();
  const backs = new Map<string, Entry>();
  const remove = (entries: Map<string, Entry>, id: string) => {
    entries.get(id)?.urls.forEach(url => URL.revokeObjectURL(url));
    entries.delete(id);
  };
  const prepare = async (entries: Map<string, Entry>, id: string, payload: ThumbnailRequest) => {
    remove(entries, id);
    const entry: Entry = { urls: [] };
    entries.set(id, entry);
    try {
      const blobs = await render(payload);
      // Grid changes/removals can overtake a worker response. Ignore stale batches.
      if (entries.get(id) !== entry) return;
      entry.urls = blobs.map(blob => URL.createObjectURL(blob));
    } catch (error) {
      if (entries.get(id) !== entry) return;
      remove(entries, id);
      throw error;
    }
  };
  return {
    prepareSprite(sprite: Sprite) {
      return prepare(sprites, sprite.id, {
        source: sprite.source, columns: sprite.columns, rows: sprite.rows,
        rects: sprite.detectedRects, tiles: sprite.detectedTiles?.map(tile => tile.source)
      });
    },
    prepareBack(back: Back) {
      return back.kind === "file" && back.source ? prepare(backs, back.id, { source: back.source }) : Promise.resolve();
    },
    tile(sprite: Sprite, index: number) {
      return sprites.get(sprite.id)?.urls[index] || "";
    },
    back(state: PrinterState, back?: Back) {
      if (!back) return "";
      if (back.kind === "sprite" || back.kind === "sprite-grid-card") {
        const sprite = state.sprites.find((item) => item.id === back.spriteId);
        return sprite ? this.tile(sprite, back.kind === "sprite-grid-card" ? sprite.backIndex! : back.index!) : "";
      }
      return backs.get(back.id)?.urls[0] || "";
    },
    clearSprite(id: string) { remove(sprites, id); },
    clearBack(id: string) { remove(backs, id); },
    clear() { sprites.forEach((_, id) => remove(sprites, id)); backs.forEach((_, id) => remove(backs, id)); }
  };
}

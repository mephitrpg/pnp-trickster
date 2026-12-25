import { validImageFiles } from "../logic/model.ts";

export function pasteSpriteImages(event: ClipboardEvent, addSprites: (files: File[]) => void) {
  const target = event.target as HTMLElement | null;
  if (event.defaultPrevented || target?.isContentEditable || target?.closest?.("input, textarea, select, [role='textbox']")) return;
  const files = validImageFiles(event.clipboardData?.files ?? null);
  if (!files.length) return;
  event.preventDefault();
  addSprites(files);
}

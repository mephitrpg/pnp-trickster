export type Axes = [number, number, number];
export type TtsObjectKind = "object" | "deck" | "generic" | "figurine" | "dice" | "coin" | "board" | "chip" | "bag" | "infinite";
export type ModelReference = { id: string; name: string; guids?: string[]; sourceKey?: string; sourceName?: string; url: string; role: "mesh" | "collider" | "image"; scale: Axes; count: number; containerKind?: "deck" | "bag"; ttsObjectKind?: TtsObjectKind; contained?: boolean; columns?: number; rows?: number; cardSheet?: boolean; measurementKind?: "mesh" | "image" | "card"; measurementUrl?: string; imageType?: "token"; tokenThickness?: number; tokenStandUp?: boolean; tokenMergeDistance?: number; tokenShapeUrl?: string };
export const assetType = (entry: ModelReference) => entry.role !== "image" ? "models" : entry.imageType === "token" ? "tokens" : "images";
export type LocalModel = { name: string; webkitRelativePath?: string };
export const isImageFile = (file: LocalModel) => /\.(png|jpe?g|webp|gif|bmp|avif|tiff?)$/i.test(file.name);
export const isModelFile = (file: LocalModel) => /\.(obj|stl)$/i.test(file.name);
export const isColliderFile = (file: LocalModel) => /\.obj$/i.test(file.name);

function containerKindOf(value: unknown): ModelReference["containerKind"] | undefined {
  if (typeof value !== "string") return;
  if (/^Deck(?:Custom)?$/i.test(value)) return "deck";
  if (/(?:^|_)Bag$/i.test(value)) return "bag";
}

function ttsObjectKindOf(context: Record<string, any>): TtsObjectKind {
  if (/^Deck(?:Custom)?$/i.test(context.Name)) return "deck";
  const typeIndex = Number(context.CustomMesh?.TypeIndex);
  if (Number.isInteger(typeIndex) && typeIndex >= 0 && typeIndex <= 7) return (["generic", "figurine", "dice", "coin", "board", "chip", "bag", "infinite"] as const)[typeIndex];
  if (/(?:^|_)Bag$/i.test(context.Name)) return "bag";
  return context.CustomMesh ? "generic" : "object";
}

export function compareAssetSources<T extends Pick<ModelReference, "id" | "name" | "url"> & { file?: LocalModel }>(a: T, b: T) {
  const source = (entry: T) => entry.file?.webkitRelativePath || entry.file?.name || entry.url;
  return source(a).localeCompare(source(b), undefined, { sensitivity: "base" }) || a.url.localeCompare(b.url, undefined, { sensitivity: "base" }) || a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || a.id.localeCompare(b.id);
}

export function inspectFolder<T extends LocalModel>(files: T[]) {
  const pathOf = (file: T) => (file.webkitRelativePath || file.name).replace(/\\/g, "/");
  const jsonFiles = files.filter(file => {
    const parts = pathOf(file).split("/");
    return parts.length === 3 && parts[1].toLowerCase() === "workshop" && /\.json$/i.test(file.name);
  }).sort((a, b) => pathOf(a).localeCompare(pathOf(b)));
  return {
    name: files.length ? pathOf(files[0]).split("/")[0] : "",
    mode: jsonFiles.length ? "mod" as const : "folder" as const,
    jsonFiles,
    models: files.filter(isModelFile).sort((a, b) => pathOf(a).localeCompare(pathOf(b))),
    images: files.filter(isImageFile).sort((a, b) => pathOf(a).localeCompare(pathOf(b))),
    rawTextures: files.filter(file => /\.rawt$/i.test(file.name))
  };
}

// GUIDs survive loading a TTS save and are consequently a reliable way to
// distinguish the currently running mod from another open mod.  This must not
// be derived from asset URLs: unrelated mods often reuse Workshop assets.
export function extractObjectGuids(value: unknown) {
  const guids = new Set<string>();
  const visited = new WeakSet<object>();
  function visit(item: unknown) {
    if (!item || typeof item !== "object" || visited.has(item)) return;
    visited.add(item);
    if (Array.isArray(item)) { item.forEach(visit); return; }
    const record = item as Record<string, unknown>;
    if (typeof record.GUID === "string" && record.GUID) guids.add(record.GUID);
    Object.values(record).forEach(visit);
  }
  visit(value);
  return [...guids];
}

export function extractReferences(json: unknown): ModelReference[] {
  const found = new Map<string, ModelReference>();
  function visit(value: unknown, owner: Record<string, any> = {}, contained = false) {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) { value.forEach(item => visit(item, owner, contained)); return; }
    const node = value as Record<string, any>;
    const context = node.Transform || node.Nickname || node.GUID || node.Name ? node : owner;
    const containerKind = containerKindOf(context.Name);
    const ttsObjectKind = ttsObjectKindOf(context);
    for (const [key, item] of Object.entries(node)) {
      if (typeof item === "string" && item.trim() && (/^(MeshURL|ColliderURL)$/i.test(key) || /\.(obj|stl)(?:[?#].*)?$/i.test(item))) {
        // Diffuse/normal images and scripts are never treated as model references.
        if (/^(DiffuseURL|NormalURL|LuaScript|LuaScriptState|XmlUI)$/i.test(key)) continue;
        const role = /collider/i.test(key) ? "collider" : "mesh";
        const scale = ["X", "Y", "Z"].map(axis => {
          const number = Number(context.Transform?.[`scale${axis}`] ?? 1);
          return Number.isFinite(number) ? Math.abs(number) : 1;
        }) as Axes;
        const url = item.trim();
        const objectGuid = typeof context.GUID === "string" ? context.GUID : undefined;
        const id = JSON.stringify([url, scale, role, ttsObjectKind, containerKind ?? null, contained, ...(objectGuid ? [objectGuid] : [])]);
        const existing = found.get(id);
        if (existing) { existing.count++; if (typeof context.GUID === "string" && !existing.guids?.includes(context.GUID)) existing.guids?.push(context.GUID); }
        else found.set(id, { id, url, role, scale, count: 1, guids: typeof context.GUID === "string" ? [context.GUID] : [], sourceKey: key, sourceName: context.Name, name: context.Nickname?.trim() || context.Name || context.GUID || url.split("/").filter(Boolean).pop() || key, containerKind, ttsObjectKind, contained });
      } else if (typeof item === "object") visit(item, context, contained || key === "ContainedObjects");
    }
  }
  visit(json);
  return [...found.values()];
}

export function normalizeModelName(value: string) {
  try { value = decodeURIComponent(value); } catch { /* Retain malformed URL text. */ }
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function extractImageReferences(json: unknown): ModelReference[] {
  const found = new Map<string, ModelReference>();
  function visit(value: unknown, owner: Record<string, any> = {}, inheritedScale: Axes = [1, 1, 1], inheritScale = false, deckScale?: Axes, contained = false) {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) { value.forEach(item => visit(item, owner, inheritedScale, inheritScale, deckScale, contained)); return; }
    const node = value as Record<string, any>;
    const context = node.Transform || node.Nickname || node.GUID || node.Name ? node : owner;
    const containerKind = containerKindOf(context.Name);
    const ttsObjectKind = ttsObjectKindOf(context);
    // Extracted cards take the deck's scale, replacing their stale saved scale.
    // Bag contents retain their own scale; attachment children still multiply it.
    const scale = deckScale && /^Card(?:Custom)?$/.test(node.Name) ? deckScale : context !== owner
      ? ["X", "Y", "Z"].map((axis, index) => {
        const value = Number(context.Transform?.[`scale${axis}`] ?? 1);
        return (inheritScale ? inheritedScale[index] : 1) * (Number.isFinite(value) ? Math.abs(value) : 1);
      }) as Axes
      : inheritedScale;
    for (const [key, item] of Object.entries(node)) {
      if (/^(LuaScript|LuaScriptState|XmlUI|GMNotes|Description)$/i.test(key)) continue;
      if (typeof item === "object") {
        if (key === "ChildObjects") visit(item, context, scale, true, undefined, contained);
        else if (key === "ContainedObjects") visit(item, context, [1, 1, 1], false, /^Deck(?:Custom)?$/.test(context.Name) ? scale : undefined, true);
        else visit(item, context, scale, false, undefined, contained);
        continue;
      }
      if (typeof item !== "string" || !item.trim()) continue;
      const url = item.trim();
      const imageKey = /^(DiffuseURL|NormalURL|FaceURL|BackURL|ImageURL|ImageSecondaryURL|SkyURL|TableURL)$/i.test(key);
      if (!imageKey && !(/url$/i.test(key) && /\.(png|jpe?g|webp|gif|bmp|avif|tiff?)(?:[?#].*)?$/i.test(url))) continue;
      const cardImage = key === "FaceURL" || key === "BackURL";
      const atlas = key === "FaceURL" || (key === "BackURL" && node.UniqueBack === true);
      const grid = (n: unknown) => Number.isInteger(n) && Number(n) > 0 ? Number(n) : 1;
      const columns = atlas ? grid(node.NumWidth) : 1, rows = atlas ? grid(node.NumHeight) : 1;
      // Token images generate a mesh; textures and card sheets stay ordinary images.
      const imageType = /^Image(?:Secondary)?URL$/i.test(key) && (node.CustomToken || context.CustomToken || context.Name === "Custom_Token") ? "token" as const : undefined;
      const rawThickness = (node.CustomToken || context.CustomToken || context.CustomImage?.CustomToken)?.Thickness;
      const tokenSettings = node.CustomToken || context.CustomToken || context.CustomImage?.CustomToken;
      const tokenStandUp = imageType ? tokenSettings?.StandUp === true : undefined;
      const tokenMergeDistance = imageType && typeof tokenSettings?.MergeDistancePixels === "number" ? tokenSettings.MergeDistancePixels : undefined;
      const tokenShapeUrl = imageType ? node.ImageURL || context.CustomImage?.ImageURL || url : undefined;
      const tokenThickness = imageType && typeof rawThickness === "number" && Number.isFinite(rawThickness) && rawThickness >= 0 ? rawThickness : undefined;
      // Shared card backs are single images, but still inherit the card's scale.
      const meshUrl = node.MeshURL || context.CustomMesh?.MeshURL;
      const measurementKind = cardImage ? "card" as const : /^(DiffuseURL|NormalURL)$/i.test(key) && meshUrl ? "mesh" as const : !imageType && /^Image(?:Secondary)?URL$/i.test(key) ? "image" as const : undefined;
      const measurementUrl = measurementKind === "mesh" ? meshUrl : measurementKind === "image" ? node.ImageURL || context.CustomImage?.ImageURL || url : undefined;
      const imageScale = (imageType || measurementKind ? scale : [1, 1, 1]) as Axes;
      // The same asset on separate TTS objects must remain separately selectable.
      // A deck and one of its contained cards, for example, can have an identical
      // shared back and scale but are still two independently measurable objects.
      const objectGuid = typeof context.GUID === "string" ? context.GUID : undefined;
      const id = JSON.stringify(["image", url, columns, rows, imageType || "image", ...(imageType ? [tokenThickness ?? null, imageScale, tokenStandUp, tokenMergeDistance, tokenShapeUrl] : measurementKind ? [imageScale, measurementKind, measurementUrl] : []), ttsObjectKind, containerKind ?? null, contained, ...(objectGuid ? [objectGuid] : [])]);
      const existing = found.get(id);
      if (existing) { existing.count++; if (typeof context.GUID === "string" && !existing.guids?.includes(context.GUID)) existing.guids?.push(context.GUID); }
      else found.set(id, { id, guids: typeof context.GUID === "string" ? [context.GUID] : [], sourceKey: key, name: context.Nickname?.trim() || context.Name || url.split(/[\\/]/).filter(Boolean).pop() || key, sourceName: context.Name, url, role: "image", scale: imageScale, count: 1, containerKind, ttsObjectKind, contained, columns, rows, cardSheet: atlas, measurementKind, measurementUrl, imageType, tokenThickness, tokenStandUp, tokenMergeDistance, tokenShapeUrl });
    }
  }
  visit(json);
  return [...found.values()];
}

export function matchModels<T extends LocalModel>(url: string, files: T[]): T[] {
  return matchAssets(url, files.filter(isModelFile));
}

export function matchColliders<T extends LocalModel>(url: string, files: T[]): T[] {
  return matchAssets(url, files.filter(isColliderFile));
}

export function matchImages<T extends LocalModel>(url: string, files: T[]): T[] {
  return matchAssets(url, files.filter(isImageFile));
}

export function matchRawTextures<T extends LocalModel>(url: string, files: T[]): T[] {
  return matchAssets(url, files.filter(file => /\.rawt$/i.test(file.name)));
}

function matchAssets<T extends LocalModel>(url: string, candidates: T[]): T[] {
  const clean = url.split(/[?#]/)[0];
  const full = normalizeModelName(clean.replace(/\.(obj|stl|rawt|png|jpe?g|webp|gif|bmp|avif|tiff?)$/i, ""));
  let path = clean;
  try { path = new URL(clean).pathname; } catch { /* Also support local paths. */ }
  const tail = normalizeModelName((path.split(/[\\/]/).filter(Boolean).pop() || "").replace(/\.(obj|stl|rawt|png|jpe?g|webp|gif|bmp|avif|tiff?)$/i, ""));
  const strip = (name: string) => normalizeModelName(name.replace(/\.(obj|stl|rawt|png|jpe?g|webp|gif|bmp|avif|tiff?)$/i, ""));
  const exact = candidates.filter(file => strip(file.name) === full || normalizeModelName(file.name.replace(/\.[^.]+$/, "")) === normalizeModelName(clean));
  if (exact.length) return exact;
  return candidates.filter(file => {
    const name = strip(file.name);
    return (full.length > 3 && name.includes(full)) || (tail.length >= 6 && name.includes(tail));
  });
}

export const MOD_PREVIEW_PRINT_DPI = 300;

export function imagePrintSize(width: number, height: number, columns = 1, rows = 1) {
  return { width: width / columns / MOD_PREVIEW_PRINT_DPI * 25.4, height: height / rows / MOD_PREVIEW_PRINT_DPI * 25.4 };
}

export function tokenThicknessMm(thickness: number | undefined, scaleY: number, mmPerUnit: number) {
  return typeof thickness === "number" && Number.isFinite(thickness) && thickness >= 0 && Number.isFinite(scaleY) && Number.isFinite(mmPerUnit) && mmPerUnit > 0 ? thickness * Math.abs(scaleY) * mmPerUnit : null;
}

export function tokenDimensions(thickness: number | undefined, scale: Axes, mmPerUnit: number, measuredXZ: [number | null, number | null]) {
  const measurement = (value: number | null) => value !== null && Number.isFinite(value) && value >= 0 ? value : null;
  const height = tokenThicknessMm(thickness, scale[1], 1);
  // Print axes map the mesh's X/Y/Z dimensions to width/depth/thickness.
  const units = [measurement(measuredXZ[0]), measurement(measuredXZ[1]), height];
  return { units, mm: units.map(value => value === null ? null : value * mmPerUnit) };
}

export function printMetrics(raw: Axes, scale: Axes, mmPerUnit: number, multiplier: number, slicerMmPerUnit: number) {
  const units = raw.map((size, i) => size * scale[i]) as Axes;
  return {
    units,
    mm: units.map(size => size * mmPerUnit * multiplier) as Axes,
    percent: scale.map(size => size * mmPerUnit * multiplier / slicerMmPerUnit * 100) as Axes
  };
}

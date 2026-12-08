import { objectGeometryOf, type ObjectGeometry } from "./assembly-bounds";
import { Euler, Matrix4, Quaternion, Vector3 } from "three";

export type Axes = [number, number, number];
export type TtsObjectKind = "object" | "deck" | "generic" | "figurine" | "dice" | "coin" | "board" | "chip" | "bag" | "infinite";
export type CustomObjectKind = "assetbundle" | "board" | "card" | "deck" | "dice" | "figurine" | "model" | "tile" | "token" | "other";
export const customObjectKinds: CustomObjectKind[] = ["assetbundle", "board", "card", "deck", "dice", "figurine", "model", "tile", "token", "other"];
export type AttachedObject = { guid: string; name: string; sourceName?: string };
export function attachedObjectsOf(context: Record<string, any>): AttachedObject[] {
  return Array.isArray(context.ChildObjects) ? context.ChildObjects.filter((child: any) => child && typeof child === "object").map((child: any) => ({
    guid: typeof child.GUID === "string" ? child.GUID : "",
    name: typeof child.Nickname === "string" && child.Nickname.trim() ? child.Nickname.trim() : child.Name || child.GUID || "",
    sourceName: typeof child.Name === "string" ? child.Name : undefined,
  })) : [];
}
export type ModelReference = { id: string; name: string; guids?: string[]; sourceKey?: string; sourceName?: string; url: string; textureUrl?: string; role: "mesh" | "collider" | "image"; scale: Axes; count: number; containerKind?: "deck" | "bag"; ttsObjectKind?: TtsObjectKind; customObjectKind: CustomObjectKind; contained?: boolean; hasAttachments?: boolean; attachedObjects?: AttachedObject[]; attachedTo?: AttachedObject; geometry?: ObjectGeometry; columns?: number; rows?: number; cardSheet?: boolean; measurementKind?: "mesh" | "image" | "card"; measurementUrl?: string; imageType?: "token"; tokenThickness?: number; tokenStandUp?: boolean; tokenMergeDistance?: number; tokenShapeUrl?: string; surfaceKind?: "tile" | "board"; tileThickness?: number; tileStretch?: boolean; tileType?: number; tableKind?: string };
export const assetType = (entry: ModelReference) => entry.role !== "image" ? "models" : entry.imageType === "token" ? "tokens" : "images";
export type LocalModel = { name: string; webkitRelativePath?: string };
export const isImageFile = (file: LocalModel) => /\.(png|jpe?g|webp|gif|bmp|avif|tiff?)$/i.test(file.name);
export const isModelFile = (file: LocalModel) => /\.(obj|stl)$/i.test(file.name);
export const isColliderFile = (file: LocalModel) => /\.obj$/i.test(file.name);

export function modTitle(json: unknown) {
  if (!json || typeof json !== "object" || Array.isArray(json)) return;
  const title = (json as Record<string, unknown>).SaveName;
  return typeof title === "string" && title.trim() ? title.trim() : undefined;
}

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

// These are the Custom Game Objects documented by TTS.  A Custom Model's
// TypeIndex (for example, 4 = Board) is deliberately not used here: it is a
// model subtype, not a Custom_Board object.
export function customObjectKindOf(context: Record<string, any>): CustomObjectKind {
  const name = typeof context.Name === "string" ? context.Name : "";
  if (/^Custom_Assetbundle$/i.test(name)) return "assetbundle";
  if (/^Custom_Board$/i.test(name)) return "board";
  if (/^(?:Card|CardCustom)$/i.test(name)) return "card";
  if (/^(?:Deck|DeckCustom)$/i.test(name)) return "deck";
  if (/^Custom_Dice$/i.test(name)) return "dice";
  if (/^Figurine_Custom$/i.test(name)) return "figurine";
  if (/^Custom_Model(?:_|$)/i.test(name) || context.CustomMesh) return "model";
  if (/^Custom_Tile$/i.test(name)) return "tile";
  if (/^Custom_Token$/i.test(name)) return "token";
  return "other";
}

export function compareAssetSources<T extends Pick<ModelReference, "id" | "name" | "url"> & { file?: LocalModel }>(a: T, b: T) {
  const source = (entry: T) => entry.file?.webkitRelativePath || entry.file?.name || entry.url;
  return source(a).localeCompare(source(b), undefined, { sensitivity: "base" }) || a.url.localeCompare(b.url, undefined, { sensitivity: "base" }) || a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || a.id.localeCompare(b.id);
}

export function inspectFolder<T extends LocalModel>(files: T[]) {
  const pathOf = (file: T) => (file.webkitRelativePath || file.name).replace(/\\/g, "/");
  const partsOf = (file: T) => pathOf(file).split("/");
  const jsonFiles = files.filter(file => {
    const parts = partsOf(file);
    return parts.slice(0, -1).some(part => part.toLowerCase() === "workshop") && /\.json$/i.test(file.name);
  }).sort((a, b) => pathOf(a).localeCompare(pathOf(b)));
  const inTtsFolder = (file: T, folder: string) => {
    const parts = partsOf(file);
    return parts.slice(0, -1).some(part => part.toLowerCase() === folder.toLowerCase());
  };
  const isModFolder = jsonFiles.length > 0;
  return {
    name: files.length ? pathOf(files[0]).split("/")[0] : "",
    mode: isModFolder ? "mod" as const : "folder" as const,
    jsonFiles,
    models: files.filter(file => isModelFile(file) && (!isModFolder || inTtsFolder(file, "Models"))).sort((a, b) => pathOf(a).localeCompare(pathOf(b))),
    images: files.filter(file => isImageFile(file) && (!isModFolder || inTtsFolder(file, "Images"))).sort((a, b) => pathOf(a).localeCompare(pathOf(b))),
    rawTextures: files.filter(file => /\.rawt$/i.test(file.name) && (!isModFolder || inTtsFolder(file, "Images Raw")))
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
  function visit(value: unknown, owner: Record<string, any> = {}, contained = false, attachedTo?: AttachedObject) {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) { value.forEach(item => visit(item, owner, contained, attachedTo)); return; }
    const node = value as Record<string, any>;
    const context = node.Transform || node.Nickname || node.GUID || node.Name ? node : owner;
    const containerKind = containerKindOf(context.Name);
    const ttsObjectKind = ttsObjectKindOf(context);
    const customObjectKind = customObjectKindOf(context);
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
        const textureUrl = role === "mesh" && typeof context.CustomMesh?.DiffuseURL === "string" ? context.CustomMesh.DiffuseURL : undefined;
        const id = JSON.stringify([url, scale, role, customObjectKind, ttsObjectKind, containerKind ?? null, contained, ...(objectGuid ? [objectGuid] : []), ...(textureUrl ? [textureUrl] : []), ...(attachedTo ? [attachedTo.guid, attachedTo.name] : [])]);
        const existing = found.get(id);
        if (existing) { existing.count++; if (typeof context.GUID === "string" && !existing.guids?.includes(context.GUID)) existing.guids?.push(context.GUID); }
        else found.set(id, { id, attachedTo, url, role, scale, textureUrl, count: 1, guids: typeof context.GUID === "string" ? [context.GUID] : [], sourceKey: key, sourceName: context.Name, name: context.Nickname?.trim() || context.Name || context.GUID || url.split("/").filter(Boolean).pop() || key, containerKind, ttsObjectKind, customObjectKind, contained, hasAttachments: !!context.ChildObjects?.length, attachedObjects: attachedObjectsOf(context), geometry: context.ChildObjects?.length ? objectGeometryOf(context) : undefined });
      } else if (typeof item === "object") visit(item, context, contained || key === "ContainedObjects", key === "ChildObjects" ? { guid: context.GUID || "", name: context.Nickname?.trim() || context.Name || context.GUID || "", sourceName: context.Name } : key === "ContainedObjects" ? undefined : attachedTo);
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
  const tableKind = json && typeof json === "object" && typeof (json as Record<string, unknown>).Table === "string" ? (json as Record<string, string>).Table : undefined;
  function visit(value: unknown, owner: Record<string, any> = {}, inheritedScale: Axes = [1, 1, 1], inheritScale = false, deckScale?: Axes, contained = false, parentMatrix = new Matrix4(), attachedTo?: AttachedObject) {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) { value.forEach(item => visit(item, owner, inheritedScale, inheritScale, deckScale, contained, parentMatrix, attachedTo)); return; }
    const node = value as Record<string, any>;
    const context = node.Transform || node.Nickname || node.GUID || node.Name ? node : owner;
    const containerKind = containerKindOf(context.Name);
    const ttsObjectKind = ttsObjectKindOf(context);
    const customObjectKind = customObjectKindOf(context);
    // Extracted cards take the deck's scale, replacing their stale saved scale.
    // Bag contents retain their own scale; attachment children still multiply it.
    const localScale = ["X", "Y", "Z"].map(axis => {
        const value = Number(context.Transform?.[`scale${axis}`] ?? 1);
        return Number.isFinite(value) ? Math.abs(value) : 1;
      }) as Axes;
    let matrix = parentMatrix;
    if (context !== owner) {
      const angles = ["X", "Y", "Z"].map(axis => {
        const value = Number(context.Transform?.[`rot${axis}`] ?? 0);
        return Number.isFinite(value) ? value * Math.PI / 180 : 0;
      }) as Axes;
      const rotation = inheritScale ? new Quaternion().setFromEuler(new Euler(...angles, "YXZ")) : new Quaternion();
      const local = new Matrix4().compose(new Vector3(), rotation, new Vector3(...localScale));
      matrix = inheritScale ? parentMatrix.clone().multiply(local) : local;
    }
    const matrixScale = new Vector3().setFromMatrixScale(matrix).toArray() as Axes;
    const scale = deckScale && /^Card(?:Custom)?$/.test(node.Name) ? deckScale : context !== owner ? matrixScale : inheritedScale;
    for (const [key, item] of Object.entries(node)) {
      if (/^(LuaScript|LuaScriptState|XmlUI|GMNotes|Description)$/i.test(key)) continue;
      if (typeof item === "object") {
        if (key === "ChildObjects") visit(item, context, scale, true, undefined, contained, matrix, { guid: context.GUID || "", name: context.Nickname?.trim() || context.Name || context.GUID || "", sourceName: context.Name });
        else if (key === "ContainedObjects") visit(item, context, [1, 1, 1], false, /^Deck(?:Custom)?$/.test(context.Name) ? scale : undefined, true);
        else visit(item, context, scale, false, undefined, contained, matrix, attachedTo);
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
      const surfaceKind = /^Image(?:Secondary)?URL$/i.test(key) && context.Name === "Custom_Tile" ? "tile" as const : /^Image(?:Secondary)?URL$/i.test(key) && context.Name === "Custom_Board" ? "board" as const : undefined;
      const tileSettings = node.CustomTile || context.CustomImage?.CustomTile;
      const tileThickness = surfaceKind === "tile" && typeof tileSettings?.Thickness === "number" && Number.isFinite(tileSettings.Thickness) ? tileSettings.Thickness : undefined;
      const tileStretch = surfaceKind === "tile" && typeof tileSettings?.Stretch === "boolean" ? tileSettings.Stretch : undefined;
      const tileType = surfaceKind === "tile" && Number.isInteger(tileSettings?.Type) ? tileSettings.Type : undefined;
      // Shared card backs are single images, but still inherit the card's scale.
      const meshUrl = node.MeshURL || context.CustomMesh?.MeshURL;
      const measurementKind = cardImage ? "card" as const : /^(DiffuseURL|NormalURL)$/i.test(key) && meshUrl ? "mesh" as const : !imageType && /^Image(?:Secondary)?URL$/i.test(key) ? "image" as const : undefined;
      const measurementUrl = measurementKind === "mesh" ? meshUrl : measurementKind === "image" ? node.ImageURL || context.CustomImage?.ImageURL || url : undefined;
      const imageScale = (imageType || measurementKind ? scale : [1, 1, 1]) as Axes;
      // The same asset on separate TTS objects must remain separately selectable.
      // A deck and one of its contained cards, for example, can have an identical
      // shared back and scale but are still two independently measurable objects.
      const objectGuid = typeof context.GUID === "string" ? context.GUID : undefined;
      // One URL can serve different roles on the same object (front/back,
      // color/normal). Keep those references distinct so labels stay accurate.
      const id = JSON.stringify(["image", key.toLowerCase(), url, columns, rows, imageType || "image", ...(imageType ? [tokenThickness ?? null, imageScale, tokenStandUp, tokenMergeDistance, tokenShapeUrl] : measurementKind ? [imageScale, measurementKind, measurementUrl] : []), surfaceKind, tileThickness, tileStretch, tileType, tableKind, customObjectKind, ttsObjectKind, containerKind ?? null, contained, ...(objectGuid ? [objectGuid] : []), ...(attachedTo ? [attachedTo.guid, attachedTo.name] : [])]);
      const existing = found.get(id);
      if (existing) { existing.count++; if (typeof context.GUID === "string" && !existing.guids?.includes(context.GUID)) existing.guids?.push(context.GUID); }
      else found.set(id, { id, attachedTo, guids: typeof context.GUID === "string" ? [context.GUID] : [], sourceKey: key, name: context.Nickname?.trim() || context.Name || url.split(/[\\/]/).filter(Boolean).pop() || key, sourceName: context.Name, url, role: "image", scale: imageScale, count: 1, containerKind, ttsObjectKind, customObjectKind, contained, hasAttachments: !!context.ChildObjects?.length, attachedObjects: attachedObjectsOf(context), geometry: context.ChildObjects?.length ? objectGeometryOf(context) : undefined, columns, rows, cardSheet: atlas, measurementKind, measurementUrl, imageType, tokenThickness, tokenStandUp, tokenMergeDistance, tokenShapeUrl, surfaceKind, tileThickness, tileStretch, tileType, tableKind: surfaceKind === "board" ? tableKind : undefined });
    }
  }
  visit(json);
  return [...found.values()];
}

export function matchModels<T extends LocalModel>(url: string, files: T[]): T | undefined {
  return matchAssets(url, files.filter(isModelFile));
}

export function matchColliders<T extends LocalModel>(url: string, files: T[]): T | undefined {
  return matchAssets(url, files.filter(isColliderFile));
}

export function matchImages<T extends LocalModel>(url: string, files: T[]): T | undefined {
  return matchAssets(url, files.filter(isImageFile));
}

export function matchRawTextures<T extends LocalModel>(url: string, files: T[]): T | undefined {
  return matchAssets(url, files.filter(file => /\.rawt$/i.test(file.name)));
}

function matchAssets<T extends LocalModel>(url: string, candidates: T[]): T | undefined {
  const clean = url.split(/[?#]/)[0];
  const full = normalizeModelName(clean.replace(/\.(obj|stl|rawt|png|jpe?g|webp|gif|bmp|avif|tiff?)$/i, ""));
  let path = clean;
  try { path = new URL(clean).pathname; } catch { /* Also support local paths. */ }
  const tail = normalizeModelName((path.split(/[\\/]/).filter(Boolean).pop() || "").replace(/\.(obj|stl|rawt|png|jpe?g|webp|gif|bmp|avif|tiff?)$/i, ""));
  const strip = (name: string) => normalizeModelName(name.replace(/\.(obj|stl|rawt|png|jpe?g|webp|gif|bmp|avif|tiff?)$/i, ""));
  const exact = candidates.find(file => strip(file.name) === full || normalizeModelName(file.name.replace(/\.[^.]+$/, "")) === normalizeModelName(clean));
  if (exact) return exact;
  const exactTail = candidates.find(file => strip(file.name) === tail);
  if (exactTail) return exactTail;
  return candidates.find(file => {
    const name = strip(file.name);
    return (full.length > 3 && name.includes(full)) || (tail.length >= 6 && name.includes(tail));
  });
}

export const MOD_PREVIEW_PRINT_DPI = 300;

export function imagePrintSize(width: number, height: number, columns = 1, rows = 1, dpi = MOD_PREVIEW_PRINT_DPI) {
  return { width: width / columns / dpi * 25.4, height: height / rows / dpi * 25.4 };
}

export function tokenThicknessMm(thickness: number | undefined, scaleY: number, mmPerUnit: number) {
  return typeof thickness === "number" && Number.isFinite(thickness) && thickness >= 0 && Number.isFinite(scaleY) && Number.isFinite(mmPerUnit) && mmPerUnit > 0 ? thickness * Math.abs(scaleY) * mmPerUnit : null;
}

export function tokenDimensions(thickness: number | undefined, scale: Axes, mmPerUnit: number, measuredXZ: [number | null, number | null], standUp = false) {
  const measurement = (value: number | null) => value !== null && Number.isFinite(value) && value >= 0 ? value : null;
  const height = tokenThicknessMm(thickness, scale[standUp ? 2 : 1], 1);
  // Print axes map the mesh's X/Y/Z dimensions to width/depth/thickness.
  const units = standUp ? [measurement(measuredXZ[0]), height, measurement(measuredXZ[1])] : [measurement(measuredXZ[0]), measurement(measuredXZ[1]), height];
  return { units, mm: units.map(value => value === null ? null : value * mmPerUnit) };
}

export function printMetrics(raw: Axes, scale: Axes, mmPerUnit: number, slicerMmPerUnit: number) {
  const units = raw.map((size, i) => size * scale[i]) as Axes;
  return {
    units,
    mm: units.map(size => size * mmPerUnit) as Axes,
    percent: scale.map(size => size * mmPerUnit / slicerMmPerUnit * 100) as Axes
  };
}

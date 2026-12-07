import { normalizeModelName, type AttachedObject, type Axes, type ModelReference } from "./model";

type Vector = { x: number; y: number; z: number };
export type TtsMeasurement = { guid: string; name: string; imageUrl: string; kind?: "card" | "mesh" | "image"; container?: boolean; columns?: number; rows?: number; thickness?: number; scale: Vector; size: Vector; standUp?: boolean; mergeDistance?: number; secondaryUrl?: string; quantity?: number; attachments?: number; attachedObjects?: AttachedObject[]; renderers?: number };
export type TtsMeasurements = { source: "pnp-trickster-tts-bounds-v1"; capturedAt: string; objects: TtsMeasurement[]; observed?: TtsMeasurement[]; contained?: { guid: string; name: string; containerGuid: string }[]; errors?: { guid: string; reason: string; detail?: string }[]; runtimeObjects?: unknown[]; events?: Record<string, number> };

// The runtime observer includes a compact object-data snapshot.  A shared
// object GUID proves it is the selected save, while matching URLs would not:
// Workshop assets are routinely reused between unrelated mods.
export function matchesRunningMod(selectedGuids: readonly string[], runtimeObjects: unknown[] | undefined) {
  if (!selectedGuids.length || !runtimeObjects?.length) return false;
  const selected = new Set(selectedGuids);
  const visited = new WeakSet<object>();
  let matched = false;
  function visit(value: unknown) {
    if (matched || !value || typeof value !== "object" || visited.has(value)) return;
    visited.add(value);
    if (Array.isArray(value)) { value.forEach(visit); return; }
    const record = value as Record<string, unknown>;
    if (typeof record.GUID === "string" && selected.has(record.GUID)) { matched = true; return; }
    Object.values(record).forEach(visit);
  }
  runtimeObjects.forEach(visit);
  return matched;
}

export function parseMeasurements(value: unknown): TtsMeasurements {
  const data = value as TtsMeasurements;
  if (!data || data.source !== "pnp-trickster-tts-bounds-v1" || !Array.isArray(data.objects)) throw new Error("mpInvalidMeasurements");
  const vector = (v: Vector) => v && [v.x, v.y, v.z].every(n => typeof n === "number" && Number.isFinite(n));
  const valid = (items: TtsMeasurement[]) => items.filter(item => item && typeof item.imageUrl === "string" && vector(item.scale) && vector(item.size)
    && [item.size.x, item.size.y, item.size.z].every(n => n >= 0) && [item.size.x, item.size.y, item.size.z].some(n => n > 0));
  return { source: data.source, capturedAt: typeof data.capturedAt === "string" ? data.capturedAt : "", objects: valid(data.objects),
    ...(Array.isArray(data.observed) ? { observed: valid(data.observed) } : {}),
    ...(Array.isArray(data.contained) ? { contained: data.contained.filter(item => item && typeof item.guid === "string" && typeof item.containerGuid === "string") } : {}),
    ...(Array.isArray(data.errors) ? { errors: data.errors.filter(item => item && typeof item.guid === "string" && typeof item.reason === "string") } : {}),
    ...(Array.isArray(data.runtimeObjects) ? { runtimeObjects: data.runtimeObjects } : {}),
    ...(data.events && typeof data.events === "object" ? { events: Object.fromEntries(Object.entries(data.events).filter(([, count]) => Number.isFinite(count) && count >= 0)) } : {}) };
}

const close = (a: number, b: number) => Math.abs(a - b) <= 1e-4 * Math.max(1, Math.abs(a), Math.abs(b));
// Direct captures include attached parts. Stack bounds describe multiple copies;
// a custom model bag's quantity counts its contents, not its visible mesh.
const singleObject = (item: TtsMeasurement) => (item.kind === "mesh" && item.container === true) || !(item.quantity !== undefined && item.quantity > 1);
const sameSettings = (item: TtsMeasurement, ref: ModelReference) => (item.standUp === undefined || item.standUp === !!ref.tokenStandUp)
  && (item.mergeDistance === undefined || ref.tokenMergeDistance === undefined || close(item.mergeDistance, ref.tokenMergeDistance));
export function mergeMeasurements(previous: TtsMeasurements | null, next: TtsMeasurements): TtsMeasurements {
  if (!previous) return next;
  const nextIndex = measurementIndex(next);
  const sameVariant = (a: TtsMeasurement, b: TtsMeasurement) => normalizeModelName(a.imageUrl) === normalizeModelName(b.imageUrl)
    && a.kind === b.kind && a.columns === b.columns && a.rows === b.rows
    && !!(a.quantity && a.quantity > 1 && !a.container) === !!(b.quantity && b.quantity > 1 && !b.container)
    && !!a.attachments === !!b.attachments
    && (!(a.quantity && a.quantity > 1 && !a.container) && !a.attachments || a.guid === b.guid)
    && (["x", "y", "z"] as const).every(axis => close(a.scale[axis], b.scale[axis]))
    && (a.standUp === undefined || b.standUp === undefined || a.standUp === b.standUp)
    && (a.mergeDistance === undefined || b.mergeDistance === undefined || close(a.mergeDistance, b.mergeDistance))
    && (a.thickness === b.thickness || (typeof a.thickness === "number" && typeof b.thickness === "number" && close(a.thickness, b.thickness)));
  // Retain previously measured tokens after they return to a bag, but replace all
  // historical copies of a variant when fresh bounds for that variant arrive.
  return { ...next, capturedAt: next.objects.length ? next.capturedAt : previous.capturedAt,
    objects: [...previous.objects.filter(old => !(nextIndex.get(JSON.stringify([old.kind ?? null, normalizeModelName(old.imageUrl)])) || []).some(item => sameVariant(old, item))), ...next.objects] };
}

export function measurementIndex(measurements: TtsMeasurements) {
  const index = new Map<string, TtsMeasurement[]>();
  for (const item of measurements.objects) {
    const key = JSON.stringify([item.kind ?? null, normalizeModelName(item.imageUrl)]);
    const bucket = index.get(key);
    if (bucket) bucket.push(item); else index.set(key, [item]);
  }
  return index;
}

export function findMeasurement(ref: ModelReference, measurements: TtsMeasurements | null, index?: Map<string, TtsMeasurement[]>): TtsMeasurement | undefined {
  const kind = ref.imageType === "token" ? undefined : ref.measurementKind || (ref.cardSheet ? "card" : ref.role === "mesh" ? "mesh" : undefined);
  if ((!kind && ref.imageType !== "token") || !measurements || ref.role === "collider") return;
  const source = index ? index.get(JSON.stringify([kind ?? null, normalizeModelName(ref.measurementUrl || ref.tokenShapeUrl || ref.url)])) || [] : measurements.objects;
  const candidates = source.filter(item => item.kind === kind && (kind !== "card" || (item.columns === ref.columns && item.rows === ref.rows))
    && (singleObject(item) || (ref.containerKind === "deck" && kind === "card" && !!ref.guids?.includes(item.guid)))
    && ((!ref.hasAttachments && !item.attachments) || !!ref.guids?.includes(item.guid))
    && (ref.containerKind !== "deck" || !!ref.guids?.includes(item.guid))
    && sameSettings(item, ref) && normalizeModelName(item.imageUrl) === normalizeModelName(ref.measurementUrl || ref.tokenShapeUrl || ref.url)
    && [item.scale.x, item.scale.y, item.scale.z].every((n, i) => close(Math.abs(n), ref.scale[i]))
    && (ref.tokenThickness === undefined || (typeof item.thickness === "number" && close(item.thickness, ref.tokenThickness))));
  const first = candidates[0];
  // Never silently choose between different measured bounds for the same grouped reference.
  if (!first || candidates.some(item => !(["x", "y", "z"] as const).every(axis => close(item.size[axis], first.size[axis])))) return;
  return first;
}

// A validated isolated token capture supplies the generated mesh's unscaled bounds.
// Reuse only the same source image, thickness, orientation and simplification;
// never derive calibration from legacy captures, stacks or attached renderers.
export function findCalibratedMeasurement(ref: ModelReference, measurements: TtsMeasurements | null): TtsMeasurement | undefined {
  if (ref.imageType !== "token" || !measurements || ref.tokenThickness === undefined || ref.tokenMergeDistance === undefined) return;
  const candidates = measurements.objects.filter(item => item.kind === undefined && singleObject(item) && typeof item.quantity === "number" && item.attachments === 0 && item.renderers === 1
    && typeof item.standUp === "boolean" && typeof item.mergeDistance === "number" && sameSettings(item, ref)
    && normalizeModelName(item.imageUrl) === normalizeModelName(ref.tokenShapeUrl || ref.url)
    && typeof item.thickness === "number" && close(item.thickness, ref.tokenThickness!)
    && [item.scale.x, item.scale.y, item.scale.z].every(n => Number.isFinite(n) && n !== 0)
    && close(item.size[item.standUp ? "z" : "y"] / Math.abs(item.scale[item.standUp ? "z" : "y"]), item.thickness));
  const scaled = candidates.map(item => ({ ...item, scale: { x: ref.scale[0], y: ref.scale[1], z: ref.scale[2] }, size: {
    x: item.size.x / Math.abs(item.scale.x) * ref.scale[0],
    y: item.size.y / Math.abs(item.scale.y) * ref.scale[1],
    z: item.size.z / Math.abs(item.scale.z) * ref.scale[2],
  } }));
  const first = scaled[0];
  if (!first || scaled.some(item => !(["x", "y", "z"] as const).every(axis => close(item.size[axis], first.size[axis])))) return;
  return first;
}

export function measuredPrintDimensions(measurement: TtsMeasurement, mmPerUnit: number) {
  const units = [measurement.size.x, measurement.size.z, measurement.size.y];
  return { units, mm: units.map(value => value * mmPerUnit) };
}

// Runtime bounds already include the object's scale. Slicer percentages refer
// to the original file, so derive each axis from the measured/file size ratio.
export function measuredModelMetrics(raw: Axes, measurement: TtsMeasurement, mmPerUnit: number, slicerMmPerUnit: number) {
  const units = [measurement.size.x, measurement.size.y, measurement.size.z] as Axes;
  const mm = units.map(size => size * mmPerUnit) as Axes;
  return { units, mm, percent: mm.map((size, i) => raw[i] > 0 ? size / raw[i] / slicerMmPerUnit * 100 : 0) as Axes };
}

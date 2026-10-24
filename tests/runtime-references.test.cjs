const assert = require("node:assert/strict");
const test = require("node:test");
const { importTypeScript } = require("./load-typescript.cjs");

test("container snapshots reuse exact cached bounds without inventing direct measurements", async () => {
  const { parseMeasurements, mergeMeasurements, findMeasurement } = await importTypeScript("../src/tricks/ModPreview/measurements.ts");
  const reading = { guid: "pawn", kind: "mesh", imageUrl: "pawn.obj", scale: { x: 1, y: 1, z: 1 }, size: { x: 2, y: 3, z: 4 } };
  const next = parseMeasurements({ source: "pnp-trickster-tts-bounds-v1", objects: [], observed: [reading],
    contained: [{ guid: "pawn", containerGuid: "bag" }], errors: [{ guid: "new", reason: "loading" }] });
  const cached = mergeMeasurements(null, { ...next, objects: next.observed });
  const merged = mergeMeasurements(cached, next);
  const ref = { role: "mesh", url: "pawn.obj", scale: [1, 1, 1] };
  assert.equal(findMeasurement(ref, next), undefined, "no current geometry inside the bag");
  assert.equal(findMeasurement(ref, merged).size.x, 2);
  assert.equal(findMeasurement({ ...ref, scale: [2, 1, 1] }, merged), undefined);
  assert.equal(merged.contained[0].guid, "pawn");
  assert.equal(merged.errors[0].reason, "loading");
  const plane = parseMeasurements({ ...next, objects: [{ ...reading, size: { x: 2, y: 0, z: 3 } }, { ...reading, size: { x: 0, y: 0, z: 0 } }] });
  assert.equal(plane.objects.length, 1, "flat meshes are measurable; empty geometry is not");
});

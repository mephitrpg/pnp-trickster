const assert = require("node:assert/strict");
const test = require("node:test");
const net = require("node:net");
const { importTypeScript } = require("./load-typescript.cjs");

test("indexed measurement lookup keeps the same results, including ambiguous matches", async () => {
  const { findMeasurement, measurementIndex } = await importTypeScript("../src/tricks/ModPreview/measurements.ts");
  const item = { guid: "one", name: "Token", imageUrl: "https://host/token", thickness: .2, scale: { x: 1, y: 1, z: 1 }, size: { x: 1, y: .2, z: 1 } };
  const ref = { imageType: "token", role: "image", url: item.imageUrl, scale: [1, 1, 1], tokenThickness: .2 };
  const data = { objects: [item] };
  assert.equal(findMeasurement(ref, data, measurementIndex(data)), findMeasurement(ref, data));
  data.objects.push({ ...item, guid: "two", size: { ...item.size, x: 2 } });
  assert.equal(findMeasurement(ref, data, measurementIndex(data)), undefined);
});

test("ordinary measurements stay read-only and geometry refresh is explicit with fresh observer history", async () => {
  const {measurementScript} = await import('../scripts/tts-measure.mjs');
  const normal = measurementScript('normal');
  assert.equal(normal.includes('obj.setScale('), false);
  assert.equal(normal.includes('__REFRESH_BOUNDS__'), false);
  assert.throws(() => measurementScript('refresh', {refreshBounds: true}), /Invalid bounds refresh scope/);
  const explicit = measurementScript('refresh', {refreshBounds: ['token']});
  assert.ok(explicit.includes('obj.setScale(scale)'));
  assert.ok(explicit.includes('if true and observer then observer.stop()'));
  assert.equal(explicit.includes('transform.set('), false);
  assert.ok(explicit.includes('if not boundsRefreshGuids[guid] then return end'));
  assert.ok(explicit.includes('body.set("mass", mass)'));
});

test("attached model export applies full runtime bounds and identifies the attached token", async () => {
  const { extractReferences } = await importTypeScript("../src/tricks/ModPreview/model.ts");
  const { parseMeasurements, findMeasurement, measuredModelMetrics } = await importTypeScript("../src/tricks/ModPreview/measurements.ts");
  const attached = { GUID: "token", Name: "Custom_Token", Nickname: "Solar System" };
  const [ref] = extractReferences({ Name: "Custom_Model_Bag", GUID: "bag", Nickname: "Solar Systems", Transform: { scaleX: 7, scaleY: .1, scaleZ: 4 }, CustomMesh: { MeshURL: "https://host/model" }, ChildObjects: [attached] });
  assert.deepEqual(ref.attachedObjects, [{ guid: "token", name: "Solar System", sourceName: "Custom_Token" }]);
  const capture = parseMeasurements({ source: "pnp-trickster-tts-bounds-v1", objects: [{ guid: "bag", name: ref.name, kind: "mesh", imageUrl: ref.url, scale: { x: 7, y: .1, z: 4 }, size: { x: 7, y: .15, z: 4.2 }, attachments: 1, attachedObjects: ref.attachedObjects, container: true, quantity: 16 }] });
  const reading = findMeasurement(ref, capture);
  assert.deepEqual(reading.attachedObjects, ref.attachedObjects);
  const result = measuredModelMetrics([1, 1, 1], reading, 25.4, 1);
  assert.deepEqual(result.units, [7, .15, 4.2]);
  assert.ok(Math.abs(result.mm[1] - 3.81) < 1e-9, "runtime bounds already include the attached token and JSON scale");
  assert.ok(Math.abs(result.percent[1] - 381) < 1e-9);
  assert.equal(findMeasurement({ ...ref, guids: ["other"] }, capture), undefined);
});

test("runtime measurements match URL, scale and thickness and map mesh bounds to print axes", async () => {
  const { parseMeasurements, findMeasurement, measuredPrintDimensions } = await importTypeScript("../src/tricks/ModPreview/measurements.ts");
  const object = { guid: "123456", name: "Token", imageUrl: "https://host/token", thickness: .2, scale: { x: .3, y: 1, z: .3 }, size: { x: 1, y: .4, z: 2 } };
  const data = parseMeasurements({ source: "pnp-trickster-tts-bounds-v1", objects: [object, { ...object, size: { x: 0, y: 0, z: 0 } }] });
  assert.equal(data.objects.length, 1);
  const ref = { role: "image", imageType: "token", url: "https://host/token", tokenThickness: .2, scale: [.30000001, 1, .3] };
  assert.equal(findMeasurement(ref, data).guid, "123456");
  assert.deepEqual(measuredPrintDimensions(object, 25.4), { units: [1, 2, .4], mm: [25.4, 50.8, 10.16] });
  assert.equal(findMeasurement({ ...ref, scale: [2, 1, 2] }, data), undefined);
  assert.equal(findMeasurement({ ...ref, tokenThickness: .4 }, data), undefined);
  assert.equal(findMeasurement({ ...ref, url: "https://other/token" }, data), undefined);
  assert.equal(findMeasurement(ref, { ...data, objects: [object, { ...object, size: { x: 9, y: .4, z: 2 } }] }), undefined);
  assert.equal(findMeasurement(ref, { ...data, objects: [{ ...object, attachments: 1, renderers: 2 }] }), undefined, "attached geometry requires the same GUID");
  assert.equal(findMeasurement({ ...ref, guids: [object.guid], hasAttachments: true }, { ...data, objects: [{ ...object, attachments: 1, renderers: 2 }] }).guid, object.guid);
  assert.equal(findMeasurement(ref, { ...data, objects: [{ ...object, quantity: 4 }] }), undefined);
  assert.throws(() => parseMeasurements({ source: "other", objects: [] }));
});

test("running-mod detection requires a GUID from the selected JSON, not merely a live TTS response", async () => {
  const { matchesRunningMod } = await importTypeScript("../src/tricks/ModPreview/measurements.ts");
  const selected = ["selected-root", "selected-contained"];
  assert.equal(matchesRunningMod(selected, [{ GUID: "other-mod", ChildObjects: [{ GUID: "other-child" }] }]), false);
  assert.equal(matchesRunningMod(selected, [{ GUID: "other-mod", ContainedObjects: [{ GUID: "selected-contained" }] }]), true);
  assert.equal(matchesRunningMod(selected, []), false);
  assert.equal(matchesRunningMod([], [{ GUID: "selected-root" }]), false);
});

test("card measurements match sheet, grid and scale without applying scale twice", async () => {
  const { findMeasurement, measuredPrintDimensions } = await importTypeScript("../src/tricks/ModPreview/measurements.ts");
  const { tokenImageScalePercent } = await importTypeScript("../src/tricks/ModPreview/token-image-scale.ts");
  const item = { kind: "card", guid: "card", imageUrl: "https://host/cards", columns: 5, rows: 7, scale: { x: 2, y: 1, z: 2 }, size: { x: 4.68, y: .01, z: 6.55 }, quantity: -1, attachments: 0 };
  const ref = { cardSheet: true, url: item.imageUrl, columns: 5, rows: 7, scale: [2, 1, 2] };
  const data = { objects: [item] };
  const match = findMeasurement(ref, data);
  assert.equal(match, item);
  const mm = measuredPrintDimensions(match, 25.4).mm;
  assert.ok(Math.abs(tokenImageScalePercent({ width: 63, height: 88 }, { width: mm[0], height: mm[1] }) - 53) < .01);
  for (const change of [{ columns: 4 }, { scale: [1, 1, 1] }, { url: "other" }]) assert.equal(findMeasurement({ ...ref, ...change }, data), undefined);
  assert.equal(findMeasurement(ref, { objects: [{ ...item, kind: undefined }] }), undefined);
  assert.equal(findMeasurement(ref, { objects: [item, { ...item, size: { ...item.size, x: 9 } }] }), undefined);
});

test("OBJ models and their textures match runtime geometry independently of tokens", async () => {
  const { extractReferences, extractImageReferences } = await importTypeScript("../src/tricks/ModPreview/model.ts");
  const { findMeasurement, mergeMeasurements, measuredModelMetrics } = await importTypeScript("../src/tricks/ModPreview/measurements.ts");
  const mesh = { MeshURL: "https://host/pawn.obj", ColliderURL: "https://host/collider.obj", DiffuseURL: "https://host/shared.png" };
  const object = { Name: "Custom_Model", Transform: { scaleX: 2, scaleY: 3, scaleZ: 4 }, CustomMesh: mesh };
  const models = extractReferences({ ObjectStates: [object] });
  const textures = extractImageReferences({ ObjectStates: [object, { ...object, Transform: { scaleX: 1 } }, { ...object, CustomMesh: { ...mesh, MeshURL: "other.obj" } }] });
  assert.equal(textures.length, 3, "shared textures retain different model and scale associations");
  const reading = { kind: "mesh", guid: "pawn", imageUrl: mesh.MeshURL, scale: { x: 2, y: 3, z: 4 }, size: { x: 8, y: 9, z: 12 } };
  const capture = { source: "pnp-trickster-tts-bounds-v1", objects: [reading] };
  assert.equal(findMeasurement(models[0], capture), reading);
  assert.equal(findMeasurement(models[1], capture), undefined, "visual bounds cannot measure a collider");
  assert.equal(findMeasurement(textures[0], capture), reading);
  assert.equal(findMeasurement(textures[1], capture), undefined);
  assert.equal(findMeasurement(textures[2], capture), undefined);
  assert.equal(findMeasurement(models[0], { objects: [{ ...reading, quantity: 50, container: true }] }).guid, "pawn", "bag quantity counts contents, not stacked meshes");
  assert.equal(findMeasurement(models[0], { objects: [{ ...reading, quantity: 50 }] }), undefined, "actual stacks remain excluded");
  assert.equal(findMeasurement(models[0], { objects: [{ ...reading, kind: undefined }] }), undefined, "token readings cannot masquerade as mesh bounds");
  assert.equal(findMeasurement({ imageType: "token", url: mesh.MeshURL, scale: [2, 3, 4] }, capture), undefined);
  assert.equal(findMeasurement(models[0], { objects: [reading, { ...reading, size: { ...reading.size, x: 10 } }] }), undefined);
  const refreshed = mergeMeasurements(capture, { ...capture, objects: [{ ...reading, size: { x: 10, y: 12, z: 16 } }] });
  assert.equal(findMeasurement(textures[0], refreshed).size.x, 10);
  assert.deepEqual(measuredModelMetrics([2, 3, 4], reading, 10, 2), { units: [8, 9, 12], mm: [80, 90, 120], percent: [2000, 1500, 1500] });
});

test("custom images and shared card backs use object bounds while unrelated images stay unmatched", async () => {
  const { extractImageReferences } = await importTypeScript("../src/tricks/ModPreview/model.ts");
  const { findMeasurement } = await importTypeScript("../src/tricks/ModPreview/measurements.ts");
  const refs = extractImageReferences({ ObjectStates: [
    { Name: "Custom_Board", Transform: { scaleX: 2 }, CustomImage: { ImageURL: "board.png", ImageSecondaryURL: "reverse.png" } },
    { Name: "Card", CustomDeck: { 1: { FaceURL: "faces.png", BackURL: "back.png", NumWidth: 5, NumHeight: 7, UniqueBack: false } } },
    { SkyURL: "sky.png" }
  ] });
  const image = { kind: "image", imageUrl: "board.png", scale: { x: 2, y: 1, z: 1 }, size: { x: 8, y: .2, z: 6 } };
  const back = { kind: "card", imageUrl: "back.png", columns: 1, rows: 1, scale: { x: 1, y: 1, z: 1 }, size: { x: 2, y: .01, z: 3 } };
  const capture = { objects: [image, back] };
  assert.equal(findMeasurement(refs.find(ref => ref.url === "board.png"), capture), image);
  assert.equal(findMeasurement(refs.find(ref => ref.url === "reverse.png"), capture), image);
  assert.equal(findMeasurement(refs.find(ref => ref.url === "back.png"), capture), back);
  assert.equal(findMeasurement(refs.find(ref => ref.url === "faces.png"), capture), undefined);
  assert.equal(findMeasurement(refs.find(ref => ref.url === "sky.png"), capture), undefined);
});

test("spread cards retain separate entries while matching the deck scale", async () => {
  const { extractImageReferences } = await importTypeScript("../src/tricks/ModPreview/model.ts");
  const { findMeasurement } = await importTypeScript("../src/tricks/ModPreview/measurements.ts");
  const customDeck = { 61: { FaceURL: "missions.png", BackURL: "back.png", NumWidth: 7, NumHeight: 2, UniqueBack: false } };
  const card = { Name: "Card", GUID: "1527cf", Transform: { scaleX: 1.43204689, scaleY: 1, scaleZ: 1.43204689 }, CustomDeck: customDeck };
  const deck = { Name: "Deck", GUID: "2c3e3d", Transform: { scaleX: 1.47006345, scaleY: 1, scaleZ: 1.47006345 }, CustomDeck: customDeck, ContainedObjects: [card] };
  const refs = extractImageReferences({ ObjectStates: [deck] });
  const back = refs.filter(ref => ref.url === "back.png");
  assert.equal(back.length, 2, "the deck and its cards remain individually selectable");
  assert.ok(back.every(ref => ref.count === 1));
  assert.ok(back.every(ref => ref.guids?.length === 1));
  assert.ok(back.every(ref => JSON.stringify(ref.scale) === JSON.stringify([1.47006345, 1, 1.47006345])));
  const reading = { kind: "card", guid: card.GUID, imageUrl: "back.png", columns: 1, rows: 1, quantity: -1, scale: { x: 1.47006344795227, y: 1, z: 1.47006344795227 }, size: { x: 2.92879867553711, y: .0272097978740931, z: 4.50203037261963 } };
  assert.equal(findMeasurement(back.find(ref => ref.containerKind === "deck"), { objects: [reading] }), undefined, "a card cannot supply a deck's bounds");
  assert.equal(findMeasurement(back.find(ref => ref.guids.includes(card.GUID)), { objects: [reading] }), reading);
  const stack = { ...reading, guid: deck.GUID, quantity: 12, size: { ...reading.size, y: .157398223876953 } };
  assert.equal(findMeasurement(back.find(ref => ref.containerKind === "deck"), { objects: [stack] }), stack, "a measured deck keeps its pile height");
  const { mergeMeasurements } = await importTypeScript("../src/tricks/ModPreview/measurements.ts");
  const merged = mergeMeasurements({ objects: [stack] }, { objects: [reading] });
  assert.equal(merged.objects.length, 2, "a drawn card must not erase the saved deck bounds");
  const bagRefs = extractImageReferences({ Name: "Bag", GUID: "bag", Transform: deck.Transform, ContainedObjects: [card] });
  assert.deepEqual(bagRefs[0].scale, [1.43204689, 1, 1.43204689], "bags preserve contained objects' scales");
  const separate = extractImageReferences({ ObjectStates: [deck, card] }).filter(ref => ref.url === "back.png");
  assert.equal(separate.length, 3, "the deck, its spread card, and a separate card each retain an entry");
});

async function fakeTts(t, handler) {
  const sockets = new Set();
  const server = net.createServer(socket => {
    sockets.add(socket);
    let buffer = "";
    socket.on("data", chunk => { buffer += chunk; let message; try { message = JSON.parse(buffer); } catch { return; } buffer = ""; handler(message, socket); });
    socket.on("error", () => {});
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => { sockets.forEach(socket => socket.destroy()); server.close(); });
  return server.address().port;
}

test("calibration reuses isolated token geometry across scales and rejects stacks, attachments and changed contour settings", async () => {
  const { findMeasurement, findCalibratedMeasurement, mergeMeasurements } = await importTypeScript("../src/tricks/ModPreview/measurements.ts");
  const measured = { guid: "lightning", imageUrl: "https://host/front", thickness: .2, scale: { x: .3, y: 1, z: .3 }, size: { x: .6, y: .2, z: 1 }, standUp: false, mergeDistance: 15, quantity: -1, attachments: 0, renderers: 1 };
  const capture = { source: "pnp-trickster-tts-bounds-v1", objects: [measured] };
  const ref = { imageType: "token", url: "https://host/back", tokenShapeUrl: measured.imageUrl, scale: [.6, 2, .9], tokenThickness: .2, tokenMergeDistance: 15, tokenStandUp: false };
  const calibrated = findCalibratedMeasurement(ref, capture);
  assert.deepEqual(calibrated.size, { x: 1.2, y: .4, z: 3 });
  assert.equal(findMeasurement(ref, capture), undefined);
  assert.equal(findCalibratedMeasurement({ ...ref, tokenStandUp: true }, capture), undefined);
  assert.equal(findCalibratedMeasurement({ ...ref, tokenMergeDistance: 30 }, capture), undefined);
  for (const change of [{ quantity: 5 }, { attachments: 1 }, { renderers: 2 }, { quantity: undefined }, { size: { x: .6, y: .4, z: 1 } }]) {
    assert.equal(findCalibratedMeasurement(ref, { ...capture, objects: [{ ...measured, ...change }] }), undefined);
  }
  const sameScale = { ...ref, scale: [.3, 1, .3] };
  assert.equal(findMeasurement(sameScale, capture).guid, "lightning");
  assert.equal(findMeasurement(sameScale, { ...capture, objects: [{ ...measured, quantity: 4 }] }), undefined);
  const legacy = { ...measured }; delete legacy.standUp; delete legacy.mergeDistance;
  assert.equal(mergeMeasurements({ ...capture, objects: [legacy] }, capture).objects.length, 1);
});

test("automatic capture cache retains absent tokens and replaces outdated variants with fresh measurements", async () => {
  const { mergeMeasurements, findMeasurement } = await importTypeScript("../src/tricks/ModPreview/measurements.ts");
  const object = { guid: "old", imageUrl: "https://host/token", thickness: .2, scale: { x: .3, y: 1, z: .3 }, size: { x: 1, y: .4, z: 2 } };
  const previous = { source: "pnp-trickster-tts-bounds-v1", capturedAt: "old", objects: [object, { ...object, guid: "other", imageUrl: "https://host/other" }] };
  const updated = { ...object, guid: "new", size: { x: 3, y: .4, z: 4 } };
  const merged = mergeMeasurements(previous, { ...previous, capturedAt: "new", objects: [updated] });
  assert.equal(merged.objects.length, 2);
  assert.equal(merged.objects.find(item => item.imageUrl === object.imageUrl).guid, "new");
  assert.ok(merged.objects.some(item => item.guid === "other"));
  const ref = { role: "image", imageType: "token", url: object.imageUrl, scale: [.3, 1, .3], tokenThickness: .2 };
  assert.equal(findMeasurement(ref, merged).size.x, 3);
  const absent = mergeMeasurements(merged, { ...previous, capturedAt: "empty", objects: [] });
  assert.deepEqual(absent, merged);
  const conflicting = { ...updated, guid: "conflict", size: { x: 9, y: .4, z: 4 } };
  const ambiguous = mergeMeasurements(merged, { ...previous, objects: [updated, conflicting] });
  assert.equal(findMeasurement(ref, ambiguous), undefined);
});

test("measurement collector selects an existing script when the default context is empty and reads chunked JSON payloads", async t => {
  const { collectMeasurements } = await import("../scripts/tts-measure.mjs");
  let executed = false;
  const port = await fakeTts(t, (message, socket) => {
    if (message.messageID === 0) socket.write(JSON.stringify({ messageID: 1, scriptStates: [{ guid: "-1", script: "--" }, { guid: "abc123", script: "function onLoad() end" }] }));
    else {
      assert.equal(message.messageID, 3);
      assert.equal(message.guid, "abc123");
      executed = true;
      const requestId = message.script.match(/requestId = "([^"]+)"/)[1];
      const payload = JSON.stringify({ source: "pnp-trickster-tts-bounds-v1", requestId, objects: [{ guid: "measured" }],
        observed: [{ guid: "returned-to-bag" }], contained: [{ guid: "inside", containerGuid: "bag" }],
        errors: [{ guid: "loading", reason: "loading" }], events: { onObjectLeaveContainer: 1 },
        runtimeObjects: [{ GUID: "measured", Transform: { scaleX: 2 } }] });
      const reply = JSON.stringify({ messageID: 4, customMessage: { payload } });
      socket.write(reply.slice(0, 40));
      setTimeout(() => socket.write(reply.slice(40)), 5);
    }
  });
  const data = await collectMeasurements({ ttsPort: port, editorPort: 0, timeoutMs: 1500 });
  assert.ok(executed);
  assert.equal(data.objects[0].guid, "measured");
  assert.equal(data.observed[0].guid, "returned-to-bag");
  assert.equal(data.contained[0].containerGuid, "bag");
  assert.equal(data.errors[0].reason, "loading");
  assert.equal(data.events.onObjectLeaveContainer, 1);
  assert.equal(data.runtimeObjects[0].Transform.scaleX, 2);
});

test("measurement collector reports missing script contexts without installing scripts", async t => {
  const { collectMeasurements } = await import("../scripts/tts-measure.mjs");
  const port = await fakeTts(t, (message, socket) => {
    assert.equal(message.messageID, 0);
    socket.write(JSON.stringify({ messageID: 1, scriptStates: [{ guid: "-1", script: "--" }] }));
  });
  await assert.rejects(collectMeasurements({ ttsPort: port, editorPort: 0, timeoutMs: 1500 }), /TTS_NO_SCRIPT_CONTEXT/);
});

test("measurement collector handles a busy port and times out cleanly", async t => {
  const { collectMeasurements } = await import("../scripts/tts-measure.mjs");
  const port = await fakeTts(t, () => {});
  await assert.rejects(collectMeasurements({ ttsPort: port, editorPort: port, timeoutMs: 1500 }), /TTS_EDITOR_BUSY/);
  await assert.rejects(collectMeasurements({ ttsPort: port, editorPort: 0, timeoutMs: 50 }), /TTS_TIMEOUT/);
});

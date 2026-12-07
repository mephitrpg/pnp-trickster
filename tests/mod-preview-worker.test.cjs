const assert = require("node:assert/strict");
const test = require("node:test");
const { importTypeScript } = require("./load-typescript.cjs");

test("image thumbnails are downscaled and decoded one at a time", async () => {
  const { operations } = await importTypeScript("../src/tricks/ModPreview/workers/operations.ts");
  const oldBitmap = global.createImageBitmap, oldCanvas = global.OffscreenCanvas;
  let active = 0, peak = 0, closed = 0;
  const sizes = [];
  global.createImageBitmap = async () => {
    peak = Math.max(peak, ++active);
    return { width: 4000, height: 2000, close() { active--; closed++; } };
  };
  global.OffscreenCanvas = class {
    constructor(width, height) { this.width = width; this.height = height; sizes.push([width, height]); }
    getContext() { return { drawImage() {} }; }
    async convertToBlob() { return new Blob(["thumbnail"], { type: "image/png" }); }
  };
  try {
    await Promise.all([operations.imageThumbnail(new File([], "one.png")), operations.imageThumbnail(new File([], "two.png"))]);
    assert.deepEqual(sizes, [[320, 160], [320, 160]]);
    assert.equal(peak, 1);
    assert.equal(closed, 2);
  } finally { global.createImageBitmap = oldBitmap; global.OffscreenCanvas = oldCanvas; }
});

test("worker mesh buffers transfer and reconstruct without losing normals or bounds", async () => {
  const { operations } = await importTypeScript("../src/tricks/ModPreview/workers/operations.ts");
  const { modelTransfers, unpackModel } = await importTypeScript("../src/tricks/ModPreview/mesh-transfer.ts");
  const packed = await operations.model(new File(["v 0 0 0\nv 10 0 0\nv 0 20 30\nf 1 2 3\n"], "triangle.obj"));
  const transfer = modelTransfers(packed);
  const received = structuredClone(packed, { transfer });
  assert.ok(transfer.every(buffer => buffer.byteLength === 0));
  const { object, size } = unpackModel(received);
  assert.deepEqual(size, [10, 20, 30]);
  assert.deepEqual(await operations.modelSize(new File(["v 0 0 0\nv 10 0 0\nv 0 20 30\nf 1 2 3\n"], "triangle.obj")), [10, 20, 30]);
  assert.equal(object.children.length, 1);
  const geometry = object.children[0].geometry;
  assert.equal(geometry.getAttribute("position").count, 3);
  assert.equal(geometry.getAttribute("normal").count, 3);
  assert.deepEqual(geometry.boundingBox.max.toArray(), [10, 20, 30]);
  assert.ok(geometry.boundingSphere.radius > 0);
  await assert.rejects(() => operations.model(new File(["invalid"], "empty.obj")));
});

test("custom model keeps authored UVs and vertex normals on inclined faces", async () => {
  const { operations } = await importTypeScript("../src/tricks/ModPreview/workers/operations.ts");
  const obj = ["v 0 0 0", "v 1 0 0", "v 0 1 1", "vt 0 0", "vt 2 0", "vt 0 1", "vn 0 0 1", "f 1/1/1 2/2/1 3/3/1"].join("\n");
  const packed = await operations.model(new File([obj], "inclined.obj"));
  assert.deepEqual([...packed.parts[0].attributes.uv.array], [0, 0, 2, 0, 0, 1]);
  assert.deepEqual([...packed.parts[0].attributes.normal.array], [0, 0, 1, 0, 0, 1, 0, 0, 1]);
});

test("worker save extraction and matching select a single file index", async () => {
  const { operations } = await importTypeScript("../src/tricks/ModPreview/workers/operations.ts");
  const saved = await operations.save(new File([JSON.stringify({ SaveName: "Example", ObjectStates: [
    { Nickname: "Mesh", CustomMesh: { MeshURL: "https://host/mesh.obj" } },
    { CustomImage: { ImageURL: "https://host/cards.png" } }
  ] })], "save.json"));
  assert.equal(saved.title, "Example");
  assert.equal(saved.references.length, 2);
  assert.equal(await operations.saveTitle(new File([JSON.stringify({ SaveName: "Example" })], "save.json")), "Example");
  assert.equal(await operations.saveTitle(new File([JSON.stringify({})], "save.json")), undefined);
  assert.deepEqual(operations.match({ references: saved.references, files: [
    { name: "httpshostmesh.obj" }, { name: "httpshostcardspng.png" }, { name: "httpshostmesh.stl" }
  ] }), [0, 1]);
  await assert.rejects(() => operations.save(new File(["[]"], "invalid.json")), /Invalid save/);
  await assert.rejects(() => operations.save(new File(["{"], "invalid.json")));
});

test("JSON inventory includes every card sheet, state and contained card even without local assets", async () => {
  const { operations } = await importTypeScript("../src/tricks/ModPreview/workers/operations.ts");
  const card = (GUID, name) => ({ GUID, Name: "Card", CustomDeck: { 1: { FaceURL: `${name}.png` } } });
  const saved = await operations.save(new File([JSON.stringify({ ObjectStates: [
    { ...card("card", "front"), CustomDeck: { 1: { FaceURL: "front.png" }, 2: { FaceURL: "other-sheet.png" } }, States: { 2: card("state", "alternate") } },
    { Name: "Bag", GUID: "bag", ContainedObjects: [card("inside", "contained")] }
  ] })], "save.json"));
  assert.deepEqual(saved.references.map(ref => ref.url).sort(), ["alternate.png", "contained.png", "front.png", "other-sheet.png"]);
  assert.deepEqual(operations.match({ references: saved.references, files: [] }), [null, null, null, null]);
  assert.deepEqual(operations.match({ references: saved.references, files: [{ name: "unrelated.png" }] }), [null, null, null, null]);
});

test("worker client routes concurrent results, rejects errors and restarts after disposal", async () => {
  const { createProcessingClient } = await importTypeScript("../src/tricks/ModPreview/workers/client.ts");
  const workers = [];
  const client = createProcessingClient(() => {
    const handlers = {};
    const worker = { messages: [], terminated: false,
      addEventListener: (type, handler) => { handlers[type] = handler; },
      postMessage(message) { this.messages.push(message); },
      terminate() { this.terminated = true; },
      emit: (type, data) => handlers[type](type === "message" ? { data } : data)
    };
    workers.push(worker);
    return worker;
  });
  assert.equal(workers.length, 0);
  const first = client.request("save", new File([], "one.json"));
  const second = client.request("save", new File([], "two.json"));
  workers[0].emit("message", { id: 2, result: "second" });
  workers[0].emit("message", { id: 1, error: "Invalid save" });
  assert.equal(await second, "second");
  await assert.rejects(first, /Invalid save/);
  const pending = client.request("save", new File([], "three.json"));
  client.dispose();
  await assert.rejects(pending, /disposed/);
  assert.equal(workers[0].terminated, true);
  const restarted = client.request("save", new File([], "four.json"));
  assert.equal(workers.length, 2);
  workers[0].emit("error", { message: "Stale worker error" });
  workers[1].emit("error", { message: "Worker crashed" });
  await assert.rejects(restarted, /Worker crashed/);
  const unreadable = client.request("save", new File([], "five.json"));
  workers[2].emit("messageerror", {});
  await assert.rejects(unreadable, /Invalid Mod Preview worker response/);
  client.dispose();
});

const assert = require("node:assert/strict");
const test = require("node:test");
const { importTypeScript } = require("./load-typescript.cjs");

const source = new Blob(["grid"]);
const sprite = { id: "grid", source, columns: 2, rows: 1, detectedRects: null, detectedTiles: null };

test("card preview rendering only reads prepared URLs and shares sprite backs", async () => {
  const { createPreviewCache } = await importTypeScript("../src/tricks/CardPrinter/logic/preview-cache.ts");
  const calls = [];
  const cache = createPreviewCache(async payload => {
    calls.push(payload);
    return [new Blob(["front"]), new Blob(["reverse"])];
  });
  assert.equal(cache.tile(sprite, 0), "");
  assert.equal(calls.length, 0, "Reading during React rendering must never start work");
  await cache.prepareSprite(sprite);
  const back = { id: "back", kind: "sprite-grid-card", spriteId: sprite.id };
  const state = { sprites: [{ ...sprite, backIndex: 1 }] };
  assert.equal(cache.back(state, back), cache.tile(sprite, 1));
  assert.equal(await (await fetch(cache.tile(sprite, 0))).text(), "front");
  assert.equal(await (await fetch(cache.back(state, back))).text(), "reverse");
  assert.equal(calls.length, 1);
  const urls = [cache.tile(sprite, 0), cache.tile(sprite, 1)];
  cache.clearSprite(sprite.id);
  assert.equal(cache.tile(sprite, 0), "");
  for (const url of urls) await assert.rejects(fetch(url), /fetch failed/);
});

test("late thumbnail batches cannot restore an invalidated or removed grid", async () => {
  const { createPreviewCache } = await importTypeScript("../src/tricks/CardPrinter/logic/preview-cache.ts");
  const requests = [];
  const cache = createPreviewCache(() => new Promise((resolve, reject) => requests.push({ resolve, reject })));
  const first = cache.prepareSprite(sprite);
  const second = cache.prepareSprite({ ...sprite, columns: 1 });
  requests[1].resolve([new Blob(["new grid"])]);
  await second;
  const current = cache.tile(sprite, 0);
  requests[0].resolve([new Blob(["stale grid"]), new Blob(["stale tile"])]);
  await first;
  assert.equal(cache.tile(sprite, 0), current);
  assert.equal(cache.tile(sprite, 1), "");
  const third = cache.prepareSprite(sprite);
  cache.clear();
  requests[2].resolve([new Blob(["removed grid"])]);
  await third;
  assert.equal(cache.tile(sprite, 0), "");
  await assert.rejects(fetch(current), /fetch failed/);
});

test("file backs release their URLs and thumbnail failures can be retried", async () => {
  const { createPreviewCache } = await importTypeScript("../src/tricks/CardPrinter/logic/preview-cache.ts");
  let fail = true;
  const cache = createPreviewCache(async () => {
    if (fail) throw new Error("decode failed");
    return [new Blob(["back file"])];
  });
  const back = { id: "file", kind: "file", source };
  await assert.rejects(cache.prepareBack(back), /decode failed/);
  assert.equal(cache.back({ sprites: [] }, back), "");
  fail = false;
  await cache.prepareBack(back);
  const url = cache.back({ sprites: [] }, back);
  assert.equal(await (await fetch(url)).text(), "back file");
  cache.clearBack(back.id);
  await assert.rejects(fetch(url), /fetch failed/);
});

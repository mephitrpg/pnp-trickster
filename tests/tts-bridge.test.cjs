const assert = require("node:assert/strict");
const test = require("node:test");

test("a geometry refresh waits for an older browser-cache reset and shares one fresh capture", async () => {
  const { ttsMeasurementBridge } = await import("../scripts/tts-bridge.mjs");
  const calls = [];
  let middleware;
  ttsMeasurementBridge(options => new Promise(resolve => calls.push({options, resolve})))
    .configureServer({middlewares: {use: fn => {middleware = fn;}}});
  const request = query => new Promise(resolve => middleware(
    {url: `/api/tts-measurements${query}`, method: 'POST', socket: {remoteAddress: '127.0.0.1'}, headers: {host: 'localhost'}},
    {setHeader() {}, end(body) {resolve(JSON.parse(body));}}, () => assert.fail('unexpected fallback')));
  const old = request('?reset=1');
  const fresh = request('?refreshBounds=token');
  const alsoFresh = request('?refreshBounds=token');
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].options, {reset: true});
  calls[0].resolve({objects: ['stale-bounds']});
  await old;
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1].options, {reset: true, refreshBounds: ['token']});
  const normal = request('');
  calls[1].resolve({objects: ['refreshed-bounds']});
  for (const response of await Promise.all([fresh, alsoFresh, normal])) assert.deepEqual(response.objects, ['refreshed-bounds']);
  assert.equal(calls.length, 2);
});

test("recalculate waits for old captures and shares the fresh reset with concurrent requests", async () => {
  const { ttsMeasurementBridge } = await import("../scripts/tts-bridge.mjs");
  const calls = [];
  const collect = options => new Promise((resolve, reject) => calls.push({ options, resolve, reject }));
  let middleware;
  ttsMeasurementBridge(collect).configureServer({ middlewares: { use: handler => { middleware = handler; } } });
  const request = (query = "") => new Promise(resolve => {
    const req = { url: `/pnp-trickster/api/tts-measurements${query}`, method: "POST", socket: { remoteAddress: "127.0.0.1" }, headers: { host: "localhost" } };
    const res = { statusCode: 200, setHeader() {}, end(body) { resolve({ status: this.statusCode, body: JSON.parse(body) }); } };
    middleware(req, res, () => assert.fail("unexpected route fallback"));
  });
  const old = request();
  const reset = request("?reset=1");
  const secondReset = request("?reset=1");
  assert.equal(calls.length, 1);
  calls[0].resolve({ objects: ["old"] });
  assert.deepEqual((await old).body.objects, ["old"]);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls.length, 2);
  assert.equal(calls[1].options.reset, true);
  const concurrent = request();
  calls[1].resolve({ objects: ["fresh"] });
  for (const result of await Promise.all([reset, secondReset, concurrent])) assert.deepEqual(result.body.objects, ["fresh"]);
  assert.equal(calls.length, 2);
});

test("a failed existing capture does not prevent a reset from retrying", async () => {
  const { ttsMeasurementBridge } = await import("../scripts/tts-bridge.mjs");
  let rejectOld;
  const options = [];
  let middleware;
  ttsMeasurementBridge(option => {
    options.push(option);
    return options.length === 1 ? new Promise((resolve, reject) => { rejectOld = reject; }) : Promise.resolve({ objects: [] });
  }).configureServer({ middlewares: { use: handler => { middleware = handler; } } });
  const request = reset => new Promise(resolve => middleware(
    { url: `/api/tts-measurements${reset ? "?reset=1" : ""}`, method: "POST", socket: { remoteAddress: "::1" }, headers: { host: "localhost" } },
    { statusCode: 200, setHeader() {}, end(body) { resolve({ status: this.statusCode, body: JSON.parse(body) }); } }, () => assert.fail("unexpected fallback")));
  const old = request(false);
  const reset = request(true);
  rejectOld(new Error("TTS_NOT_RUNNING"));
  assert.equal((await old).status, 503);
  assert.deepEqual(await reset, { status: 200, body: { objects: [] } });
  assert.deepEqual(options, [{ reset: false }, { reset: true }]);
});

const assert = require("node:assert/strict");
const test = require("node:test");
const { importTypeScript } = require("./load-typescript.cjs");

test("DPI input removes floating-point noise around whole metadata values", async () => {
  const { normalizeDpi } = await importTypeScript("../src/utils/number.ts");
  assert.equal(normalizeDpi(299.99999999999994), 300);
  assert.equal(normalizeDpi(299.9994), 300);
  assert.equal(normalizeDpi(299.99), 299.99);
  assert.equal(normalizeDpi(300.25), 300.25);
});

const assert = require("node:assert/strict");
const test = require("node:test");
const { importTypeScript } = require("./load-typescript.cjs");

test("dimension formulas support precedence, parentheses, signed values and decimal commas", async () => {
  const { evaluateDimension } = await importTypeScript("../src/tricks/ModPreview/arithmetic.ts");
  for (const [expression, expected] of [["25 + 5 * 2", 35], ["(25 + 5) / 2", 15], ["2,54 * 10", 25.4], ["10 - -2", 12], [".5 * 30", 15], ["-(2 - 5)", 3]]) {
    assert.equal(evaluateDimension(expression), expected, expression);
  }
});

test("dimension formulas reject invalid, unsafe and nonpositive results", async () => {
  const { evaluateDimension } = await importTypeScript("../src/tricks/ModPreview/arithmetic.ts");
  for (const expression of ["", " ", "0", "-1", "1 / 0", "1 / (1 / 0)", "1 +", "(1 + 2", "2 ** 3", "Math.max(1, 2)", "globalThis.process.exit()", "1;2", "2(3)", "1.2.3", "9".repeat(201)]) {
    assert.equal(evaluateDimension(expression), null, expression);
  }
});

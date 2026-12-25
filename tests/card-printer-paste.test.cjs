const assert = require("node:assert/strict");
const test = require("node:test");
const { importTypeScript } = require("./load-typescript.cjs");

test("pasting images adds sprites without intercepting text editing or unrelated clipboard data", async () => {
  const { pasteSpriteImages } = await importTypeScript("../src/tricks/CardPrinter/utils/pasteSpriteImages.ts");
  const image = { name: "image.png", type: "image/png" };
  const other = { name: "notes.txt", type: "text/plain" };
  const added = [];
  const event = (files, target = null, defaultPrevented = false) => ({
    clipboardData: { files }, target, defaultPrevented, prevented: false,
    preventDefault() { this.prevented = true; },
  });
  const paste = event([image, other]);
  pasteSpriteImages(paste, files => added.push(files));
  assert.deepEqual(added, [[image]]);
  assert.equal(paste.prevented, true);

  for (const ignored of [
    event([other]), event([]), event([image], { isContentEditable: true }),
    event([image], { closest: () => ({}) }), event([image], null, true),
  ]) {
    pasteSpriteImages(ignored, files => added.push(files));
    assert.equal(ignored.prevented, false);
  }
  assert.equal(added.length, 1);
});

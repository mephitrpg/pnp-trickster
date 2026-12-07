const assert = require("node:assert/strict");
const test = require("node:test");
const { importTypeScript } = require("./load-typescript.cjs");

test("tile and board factors follow TTS importer formulas without inventing mesh bounds", async () => {
  const { extractImageReferences } = await importTypeScript("../src/tricks/ModPreview/model.ts");
  const { surfaceMeshFactors } = await importTypeScript("../src/tricks/ModPreview/surface-scale.ts");
  const transform = { scaleX: 2, scaleY: 3, scaleZ: 4 };
  const tile = stretch => ({ Name: "Custom_Tile", Transform: transform, CustomImage: { ImageURL: "tile.png", CustomTile: { Type: 3, Thickness: .2, Stretch: stretch } } });
  const board = { Name: "Custom_Board", Transform: transform, CustomImage: { ImageURL: "board.png", WidthScale: 2 } };
  const refs = extractImageReferences({ Table: "Table_Custom", ObjectStates: [tile(true), tile(false), board] });
  const stretched = refs.find(ref => ref.surfaceKind === "tile" && ref.tileStretch);
  const plain = refs.find(ref => ref.surfaceKind === "tile" && !ref.tileStretch);
  const boardRef = refs.find(ref => ref.surfaceKind === "board");
  assert.deepEqual(surfaceMeshFactors(stretched, 1000, 500), [4, 3, 4]);
  assert.deepEqual(surfaceMeshFactors(plain, 1000, 500), [2, 3, 4]);
  assert.deepEqual(surfaceMeshFactors(boardRef, 1000, 500), [6.4, 4.800000000000001, 6.4]);
  assert.equal(surfaceMeshFactors({ ...stretched, tileThickness: undefined }, 1000, 500), null);
  assert.equal(surfaceMeshFactors(stretched, 0, 500), null);
});

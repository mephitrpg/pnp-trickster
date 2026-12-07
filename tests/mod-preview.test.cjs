const assert = require("node:assert/strict");
const test = require("node:test");
const { importTypeScript } = require("./load-typescript.cjs");

test("folder detection finds JSONs inside Workshop folders at any depth", async () => {
  const { inspectFolder } = await importTypeScript("../src/tricks/ModPreview/model.ts");
  const file = (webkitRelativePath) => ({ name: webkitRelativePath.split(/[\\/]/).pop(), webkitRelativePath });
  const model = file("Entropy/Models/pawn.obj");
  const first = file("Entropy/Workshop/123.json");
  const second = file("Entropy/workshop/456.JSON");
  const nested = file("Entropy/Other/Workshop/nested/789.json");
  const nestedModel = file("Entropy/Other/Models/pawn.obj");
  const mod = inspectFolder([file("Entropy/config.json"), second, model, first, nested, nestedModel]);
  assert.equal(mod.mode, "mod");
  assert.equal(mod.name, "Entropy");
  assert.deepEqual(new Set(mod.jsonFiles), new Set([first, second, nested]));
  assert.deepEqual(new Set(mod.models), new Set([model, nestedModel]));
  assert.equal(inspectFolder([file("Workshop/123.json")]).mode, "mod");
  for (const files of [[file("Models/pawn.STL"), file("Models/save.json")], [file("Root/NotWorkshop/123.json"), model], [file("Root/Workshop/readme.txt")]]) {
    assert.equal(inspectFolder(files).mode, "folder");
    assert.deepEqual(inspectFolder(files).jsonFiles, []);
  }
  assert.equal(inspectFolder([]).mode, "folder");
});

test("mod object GUID extraction includes nested objects and ignores non-object values", async () => {
  const { extractObjectGuids } = await importTypeScript("../src/tricks/ModPreview/model.ts");
  assert.deepEqual(extractObjectGuids({ ObjectStates: [{ GUID: "root", ContainedObjects: [{ GUID: "inside" }] }], metadata: { GUID: 12 } }).sort(), ["inside", "root"]);
});

test("entries with the same matched source stay adjacent", async () => {
  const { compareAssetSources } = await importTypeScript("../src/tricks/ModPreview/model.ts");
  const entry = (id, url, file) => ({ id, name: id, url, file });
  const related = [entry("deck", "https://host/deck-back", { name: "cache-back.png" }), entry("card", "https://host/card-back", { name: "cache-back.png" })];
  const ordered = [entry("other", "https://host/other", { name: "other.png" }), ...related, entry("unmatched", "https://host/unmatched")].sort(compareAssetSources);
  assert.equal(Math.abs(ordered.indexOf(related[0]) - ordered.indexOf(related[1])), 1);
});

test("references identify deck, bag and contained object context", async () => {
  const { extractImageReferences, extractReferences } = await importTypeScript("../src/tricks/ModPreview/model.ts");
  const card = { Name: "Card", GUID: "card", CustomDeck: { 1: { FaceURL: "card.png" } }, CustomMesh: { MeshURL: "card.obj" } };
  const bag = { Name: "Custom_Model_Bag", GUID: "bag", CustomImage: { ImageURL: "bag.png" }, CustomMesh: { MeshURL: "bag.obj" }, ContainedObjects: [card] };
  const deck = { Name: "Deck", GUID: "deck", CustomDeck: { 1: { FaceURL: "deck.png" } } };
  const imageRefs = extractImageReferences({ ObjectStates: [deck, bag] });
  assert.deepEqual(imageRefs.find(ref => ref.url === "deck.png").containerKind, "deck");
  assert.deepEqual(imageRefs.find(ref => ref.url === "bag.png").containerKind, "bag");
  assert.equal(imageRefs.find(ref => ref.url === "card.png").contained, true);
  const modelRefs = extractReferences({ ObjectStates: [bag] });
  assert.deepEqual(modelRefs.find(ref => ref.url === "bag.obj").containerKind, "bag");
  assert.equal(modelRefs.find(ref => ref.url === "card.obj").contained, true);
});

test("mod references include contained objects, states and colliders, grouping repeated meshes by scale", async () => {
  const { extractReferences, matchColliders } = await importTypeScript("../src/tricks/ModPreview/model.ts");
  const mesh = { MeshURL: "https://host/asset", ColliderURL: "https://host/collider", DiffuseURL: "https://host/image.png" };
  const object = { Nickname: "Pawn", Transform: { scaleX: 2, scaleY: 3, scaleZ: 4 }, CustomMesh: mesh };
  const refs = extractReferences({ ObjectStates: [object, object, { ContainedObjects: [{ ...object, Transform: { scaleX: .5 } }], States: { 2: { ...object, Nickname: "Other" } } }] });
  assert.equal(refs.length, 4);
  assert.equal(refs[0].count, 3);
  assert.equal(refs[0].textureUrl, "https://host/image.png");
  assert.equal(refs[1].textureUrl, undefined);
  assert.deepEqual(refs[0].scale, [2, 3, 4]);
  assert.equal(refs[1].role, "collider");
  assert.equal(refs[1].ttsObjectKind, "generic");
  assert.deepEqual(refs[2].scale, [.5, 1, 1]);
  assert.equal(matchColliders("https://host/collider.obj", [{ name: "collider.obj" }, { name: "collider.stl" }]).name, "collider.obj");
  assert.deepEqual(extractReferences({ LuaScript: "print('asset.obj')", DiffuseURL: "bad.obj" }), []);
});

test("references expose documented TTS custom model types and an object fallback", async () => {
  const { extractReferences, extractImageReferences } = await importTypeScript("../src/tricks/ModPreview/model.ts");
  const kinds = ["generic", "figurine", "dice", "coin", "board", "chip", "bag", "infinite"];
  const objects = kinds.map((kind, TypeIndex) => ({ Name: "Custom_Model", Nickname: kind, CustomMesh: { TypeIndex, MeshURL: `${kind}.obj` } }));
  const refs = extractReferences({ ObjectStates: [{ Name: "Deck", CustomMesh: { MeshURL: "deck.obj" } }, ...objects] });
  assert.equal(refs.find(ref => ref.url === "deck.obj").ttsObjectKind, "deck");
  assert.deepEqual(kinds.map(kind => refs.find(ref => ref.url === `${kind}.obj`).ttsObjectKind), kinds);
  assert.equal(extractImageReferences({ ObjectStates: [{ Name: "Card", CustomDeck: { 1: { FaceURL: "card.png" } } }] }).at(0).ttsObjectKind, "object");
});

test("custom object categories follow TTS object names, not Custom Model TypeIndex", async () => {
  const { customObjectKindOf, extractReferences, extractImageReferences } = await importTypeScript("../src/tricks/ModPreview/model.ts");
  const cases = [
    ["Custom_Assetbundle", "assetbundle"], ["Custom_Board", "board"], ["Card", "card"], ["Deck", "deck"], ["Custom_Dice", "dice"],
    ["Figurine_Custom", "figurine"], ["Custom_Model", "model"], ["Custom_Tile", "tile"], ["Custom_Token", "token"], ["Chip", "other"]
  ];
  for (const [Name, kind] of cases) assert.equal(customObjectKindOf({ Name }), kind, Name);
  const model = extractReferences({ ObjectStates: [{ Name: "Custom_Model", CustomMesh: { TypeIndex: 4, MeshURL: "table.obj" } }] })[0];
  assert.equal(model.customObjectKind, "model");
  assert.equal(model.ttsObjectKind, "board");
  const tile = extractImageReferences({ ObjectStates: [{ Name: "Custom_Tile", CustomImage: { ImageURL: "tile.png" } }] })[0];
  assert.equal(tile.customObjectKind, "tile");
});

test("model matching handles sanitized URLs, encoded names and selects one matching file", async () => {
  const { matchModels } = await importTypeScript("../src/tricks/ModPreview/model.ts");
  const url = "https://steamusercontent-a.akamaihd.net/ugc/10432594511424492404/FC5EB7A5ECBE17028E021B53026E2B192C704E2A/";
  const exact = { name: "httpssteamusercontentaakamaihdnetugc10432594511424492404FC5EB7A5ECBE17028E021B53026E2B192C704E2A.obj" };
  const suffix = { name: "prefix-httpssteamusercontentaakamaihdnetugc10432594511424492404FC5EB7A5ECBE17028E021B53026E2B192C704E2A-copy.stl" };
  assert.equal(matchModels(url, [suffix, exact]), exact);
  assert.equal(matchModels(url, [suffix]), suffix);
  const encoded = { name: "cache-modelpawn.stl" };
  assert.equal(matchModels("https://host/model%20pawn.obj?version=1", [encoded]), encoded);
  assert.equal(matchModels("https://host/abc.obj", [{ name: "somethingabc.obj" }]), undefined);
  const tailMatch = { name: "FC5EB7A5ECBE17028E021B53026E2B192C704E2A.obj" };
  assert.equal(matchModels(url, [suffix, tailMatch]), tailMatch);
});

test("card sheets retain separate JSON scales for measurement matching", async () => {
  const { extractImageReferences } = await importTypeScript("../src/tricks/ModPreview/model.ts");
  const card = { Name: "CardCustom", Transform: { scaleX: 2, scaleY: 1, scaleZ: 3 }, CustomDeck: { 1: { FaceURL: "https://host/cards", NumWidth: 5, NumHeight: 7 } } };
  const refs = extractImageReferences({ ObjectStates: [card, { ...card, Transform: { scaleX: 1, scaleY: 1, scaleZ: 1 } }] });
  assert.equal(refs.length, 2);
  assert.equal(refs[0].cardSheet, true);
  assert.deepEqual(refs[0].scale, [2, 1, 3]);
  assert.notEqual(refs[0].id, refs[1].id);
});

test("shared card backs retain object scales and estimate ENTROPY TTS dimensions", async () => {
  const { extractImageReferences } = await importTypeScript("../src/tricks/ModPreview/model.ts");
  const { offlineCardReference } = await importTypeScript("../src/tricks/ModPreview/card-image-scale.ts");
  const url = "https://steamusercontent-a.akamaihd.net/ugc/10781265112550411375/5C2D801A9D30962EAE4BC63B960B92C962FEBF06/";
  const card = scale => ({ Name: "Card", Transform: { scaleX: scale, scaleY: 1, scaleZ: scale }, CustomDeck: { 1: { BackURL: url, NumWidth: 7, NumHeight: 2, UniqueBack: false } } });
  const refs = extractImageReferences({ ObjectStates: [card(1.47006345), card(1.43204689), card(1.43204689), { CustomMesh: { DiffuseURL: url } }] });
  assert.equal(refs.length, 3, "different card scales and ordinary textures stay separate");
  const pixels = { width: 484, height: 744 };
  for (const [index, expected] of [[2.92879867553711, 4.50203037261963], [2.85305881500244, 4.38560581207275]].entries()) {
    const ref = refs[index];
    assert.deepEqual([ref.columns, ref.rows], [1, 1], "a shared back is not an atlas");
    const reference = offlineCardReference(pixels, ref.columns, ref.rows, ref.scale, 25.4);
    assert.ok(Math.abs(reference.width / 25.4 - expected[0]) < .00001);
    assert.ok(Math.abs(reference.height / 25.4 - expected[1]) < .00001);
  }
  assert.equal(refs[1].count, 2);
  assert.deepEqual(refs[2].scale, [1, 1, 1]);
  const unique = card(1.43204689);
  unique.CustomDeck[1].UniqueBack = true;
  assert.deepEqual(extractImageReferences(unique).map(ref => [ref.columns, ref.rows]), [[7, 2]]);
});

test("identical images on distinct TTS objects remain separate entries", async () => {
  const { extractImageReferences } = await importTypeScript("../src/tricks/ModPreview/model.ts");
  const url = "https://steamusercontent-a.akamaihd.net/ugc/10781265112550411375/5C2D801A9D30962EAE4BC63B960B92C962FEBF06/";
  const card = (GUID, Name) => ({ GUID, Name, Transform: { scaleX: 1.47006345, scaleY: 1, scaleZ: 1.47006345 }, CustomDeck: { 61: { BackURL: url, NumWidth: 7, NumHeight: 2, UniqueBack: false } } });
  const refs = extractImageReferences({ ObjectStates: [card("2c3e3d", "Deck"), card("1527cf", "Card")] });
  assert.equal(refs.length, 2);
  assert.deepEqual(refs.map(ref => ref.guids), [["2c3e3d"], ["1527cf"]]);
  assert.ok(refs.every(ref => ref.count === 1));
});

test("print conversion uses TTS dimensions and slicer import units", async () => {
  const { printMetrics } = await importTypeScript("../src/tricks/ModPreview/model.ts");
  const metrics = printMetrics([10, 20, 30], [1, 2, .5], 25.4, 1);
  assert.deepEqual(metrics.units, [10, 40, 15]);
  assert.deepEqual(metrics.mm, [254, 1016, 381]);
  assert.deepEqual(metrics.percent, [2540, 5080, 1270]);
  assert.deepEqual(printMetrics([1, 2, 3], [1, 1, 1], 25.4, 25.4).percent, [100, 100, 100]);
});

test("Mod Preview has a localized route and matching English and Italian messages", async () => {
  const { normalizeLocation, translate } = await importTypeScript("../src/localization.ts");
  assert.deepEqual(normalizeLocation("#it-IT/mod-preview"), { locale: "it-IT", route: "mod-preview" });
  assert.equal(translate("it-IT", "mod-preview", "mpPreview"), "Anteprima");
  const en = (await importTypeScript("../src/tricks/ModPreview/lang/en.ts")).default;
  const it = (await importTypeScript("../src/tricks/ModPreview/lang/it.ts")).default;
  assert.deepEqual(Object.keys(en).sort(), Object.keys(it).sort());
  assert.equal(en.mpCardPrintFormula, "X inches = (pixel width ÷ columns) ÷ dpi; Y inches = (pixel height ÷ rows) ÷ dpi;");
  assert.equal(it.mpCardPrintFormula, "pollici X = (pixel larghezza ÷ colonne) ÷ dpi; pollici Y = (pixel altezza ÷ righe) ÷ dpi;");
});

test("image references include textures and deck grids without treating scripts or models as images", async () => {
  const { extractImageReferences, matchImages, inspectFolder } = await importTypeScript("../src/tricks/ModPreview/model.ts");
  const refs = extractImageReferences({ ObjectStates: [{ Nickname: "Cards", CustomDeck: { 1: { FaceURL: "https://host/cards", BackURL: "https://host/back", NumWidth: 5, NumHeight: 7 } }, CustomMesh: { MeshURL: "https://host/mesh", DiffuseURL: "https://host/texture" }, LuaScript: "https://host/bad.jpg" }] });
  assert.equal(refs.length, 3);
  assert.deepEqual([refs[0].columns, refs[0].rows], [5, 7]);
  assert.deepEqual([refs[1].columns, refs[1].rows], [1, 1]);
  assert.equal(refs[2].measurementKind, "mesh");
  assert.equal(refs[2].measurementUrl, "https://host/mesh");
  assert.ok(refs.every(ref => ref.role === "image"));
  const image = { name: "httpshostcards.jpg" };
  const texture = { name: "httpshosttexturepng.png" };
  assert.equal(matchImages("https://host/cards", [image, { name: "httpshostcards.obj" }]), image);
  assert.equal(matchImages("https://host/texture.png?v=1", [texture]), texture);
  const images = [{ name: "a.PNG" }, { name: "b.tiff" }, { name: "c.avif" }];
  assert.deepEqual(inspectFolder([...images, { name: "mesh.obj" }, { name: "text.txt" }]).images, images);
});

test("one image used in multiple roles retains each role on the same TTS object", async () => {
  const { extractImageReferences } = await importTypeScript("../src/tricks/ModPreview/model.ts");
  const url = "https://host/shared.png";
  const objects = [
    { Name: "CardCustom", GUID: "card01", CustomDeck: { 1: { FaceURL: url, BackURL: url, NumWidth: 1, NumHeight: 1 } } },
    { Name: "Custom_Model", GUID: "model1", CustomMesh: { MeshURL: "https://host/mesh.obj", DiffuseURL: url, NormalURL: url } },
    { Name: "Custom_Token", GUID: "token1", CustomImage: { ImageURL: url, ImageSecondaryURL: url, CustomToken: { Thickness: .2 } } },
  ];
  const refs = extractImageReferences({ ObjectStates: objects });
  assert.equal(refs.length, 6);
  assert.equal(new Set(refs.map(ref => ref.id)).size, 6);
  assert.deepEqual(refs.map(ref => ref.sourceKey), ["FaceURL", "BackURL", "DiffuseURL", "NormalURL", "ImageURL", "ImageSecondaryURL"]);
  assert.ok(refs.every(ref => ref.count === 1));
});

test("custom token images have a distinct type and do not merge with ordinary images using the same URL", async () => {
  const { extractImageReferences, assetType } = await importTypeScript("../src/tricks/ModPreview/model.ts");
  const url = "https://host/lightning";
  const token = { Name: "Custom_Token", Nickname: "Energy", CustomImage: { ImageURL: url, ImageSecondaryURL: "https://host/back", CustomToken: { Thickness: .2 } } };
  const refs = extractImageReferences({ ObjectStates: [token, { ContainedObjects: [token] }, { Name: "Card", CustomDeck: { 1: { FaceURL: url } } }, { Name: "Custom_Model", CustomMesh: { DiffuseURL: url } }] });
  const tokens = refs.filter(ref => assetType(ref) === "tokens");
  const images = refs.filter(ref => assetType(ref) === "images");
  assert.equal(tokens.length, 4, "contained tokens remain distinct so their context can be shown");
  assert.ok(tokens.every(ref => ref.name === "Energy" && ref.count === 1));
  assert.equal(tokens.filter(ref => ref.contained).length, 2);
  assert.ok(tokens.filter(ref => ref.url === "https://host/back").every(ref => ref.tokenShapeUrl === url), "back images use the front image contour");
  const variants = extractImageReferences({ ObjectStates: [token, { ...token, CustomImage: { ...token.CustomImage, CustomToken: { Thickness: .2, StandUp: true } } }] });
  assert.equal(variants.length, 4, "standing and flat tokens retain separate geometry");
  assert.equal(images.length, 2, "card sheets and model textures retain separate measurement references");
  assert.ok(images.every(ref => ref.count === 1));
  assert.notEqual(tokens[0].id, images[0].id);
  assert.equal(assetType({ role: "mesh" }), "models");
  assert.equal(assetType({ role: "image" }), "images");
  const tile = extractImageReferences({ Name: "Custom_Tile", CustomImage: { ImageURL: url } });
  assert.equal(assetType(tile[0]), "images");
});

test("custom token child objects inherit parent scale, but bag contents do not", async () => {
  const { extractImageReferences } = await importTypeScript("../src/tricks/ModPreview/model.ts");
  const image = "https://host/rectangle";
  const parent = {
    Name: "Custom_Model_Bag",
    Transform: { scaleX: 1.97783387, scaleY: .218534335, scaleZ: 1.34100854 },
    ChildObjects: [{
      Name: "Custom_Token",
      Transform: { scaleX: .2209829, scaleY: 4.9999814, scaleZ: .325924456 },
      CustomImage: { ImageURL: image, CustomToken: { Thickness: .2 } },
    }],
    ContainedObjects: [{
      Name: "Custom_Token",
      Transform: { scaleX: .4, scaleY: 1, scaleZ: .4 },
      CustomImage: { ImageURL: "https://host/contained", CustomToken: { Thickness: .2 } },
    }],
  };
  const refs = extractImageReferences({ ObjectStates: [parent] });
  assert.ok(Math.abs(refs[0].scale[0] - 1.97783387 * .2209829) < 1e-12);
  assert.ok(Math.abs(refs[0].scale[1] - .218534335 * 4.9999814) < 1e-12);
  assert.ok(Math.abs(refs[0].scale[2] - 1.34100854 * .325924456) < 1e-12);
  assert.deepEqual(refs[1].scale, [.4, 1, .4]);

  const { estimateTokenBounds } = await importTypeScript("../src/tricks/ModPreview/offline-token.ts");
  const data = new Uint8ClampedArray(296 * 201 * 4).fill(255);
  const bounds = estimateTokenBounds(data, 296, 201, 296 / 201, { scale: refs[0].scale, thickness: .2 });
  assert.ok(Math.abs(bounds.units[0] / bounds.units[1] - 296 / 201) < .001);
});

test("rotated token attachments inherit parent scale along their local axes", async () => {
  const { extractImageReferences } = await importTypeScript("../src/tricks/ModPreview/model.ts");
  const [token] = extractImageReferences({ Name: "Custom_Token", Transform: { scaleX: .25, scaleY: 1, scaleZ: .25 }, ChildObjects: [{
    Name: "Custom_Token", GUID: "fbcd5f", Transform: { rotX: 90, rotZ: 270, scaleX: 1.12, scaleY: .7, scaleZ: .28 },
    CustomImage: { ImageURL: "https://host/token", CustomToken: { Thickness: .1 } },
  }] });
  assert.ok(Math.abs(token.scale[0] - .28) < 1e-10);
  assert.ok(Math.abs(token.scale[1] - .175) < 1e-10);
  assert.ok(Math.abs(token.scale[2] - .28) < 1e-10);
});

test("token thickness retains distinct scales and values and does not invent missing measurements", async () => {
  const { extractImageReferences, tokenThicknessMm } = await importTypeScript("../src/tricks/ModPreview/model.ts");
  const token = (thickness, scaleY) => ({ Name: "Custom_Token", Transform: { scaleY }, CustomImage: { ImageURL: "https://host/token", CustomToken: { Thickness: thickness } } });
  const refs = extractImageReferences({ ObjectStates: [token(.2, 1), token(.2, 1), token(.2, 2), token(.4, 1), token(undefined, 1), token(-1, 1)] });
  assert.equal(refs.length, 4);
  assert.equal(refs[0].count, 2);
  assert.equal(refs[0].tokenThickness, .2);
  assert.deepEqual(refs[1].scale, [1, 2, 1]);
  assert.equal(tokenThicknessMm(refs[0].tokenThickness, 1, 25.4), 5.08);
  assert.equal(tokenThicknessMm(refs[1].tokenThickness, 2, 25.4), 10.16);
  assert.equal(tokenThicknessMm(.2, 1, 10), 2);
  assert.equal(tokenThicknessMm(0, 1, 25.4), 0);
  assert.equal(tokenThicknessMm(undefined, 1, 25.4), null);
  assert.equal(tokenThicknessMm(-1, 1, 25.4), null);
});

test("token dimension tables never infer mesh bounds from DPI or apply scale twice to measured bounds", async () => {
  const { tokenDimensions } = await importTypeScript("../src/tricks/ModPreview/model.ts");
  const scale = [.3057981, 1, .3057981];
  assert.deepEqual(tokenDimensions(.2, scale, 25.4, [null, null]), { units: [null, null, .2], mm: [null, null, 5.08] });
  const measured = tokenDimensions(.2, scale, 25.4, [1, 2]);
  assert.deepEqual(measured, { units: [1, 2, .2], mm: [25.4, 50.8, 5.08] });
  assert.deepEqual(tokenDimensions(undefined, scale, 10, [1, null]), { units: [1, null, null], mm: [10, null, null] });
  const standing = tokenDimensions(.2, [1, 2, 3], 25.4, [null, null], true);
  assert.equal(standing.units[0], null);
  assert.ok(Math.abs(standing.units[1] - .6) < 1e-12);
  assert.equal(standing.units[2], null);
  assert.ok(Math.abs(standing.mm[1] - 15.24) < 1e-12);
});

test("image print sizes consistently use 300 pixels per inch and respect card grids", async () => {
  const { imagePrintSize, MOD_PREVIEW_PRINT_DPI } = await importTypeScript("../src/tricks/ModPreview/model.ts");
  assert.equal(MOD_PREVIEW_PRINT_DPI, 300);
  assert.deepEqual(imagePrintSize(3000, 6000), { width: 254, height: 508 });
  assert.deepEqual(imagePrintSize(3000, 6000, 5, 2), { width: 50.8, height: 254 });
  assert.deepEqual(imagePrintSize(3000, 6000, 5, 2, 96), { width: 158.75, height: 793.75 });
});

test("format dimensions use whole millimeters and stable thirty-second-inch fractions", async () => {
  const { formatRoundedInteger, formatRoundedMillimeters, formatInchDecimal, formatInchFraction } = await importTypeScript("../src/tricks/ModPreview/display-units.ts");
  assert.equal(formatRoundedMillimeters(25.500000000000004, "en-GB"), "26");
  assert.equal(formatRoundedMillimeters(25.499999999999996, "it-IT"), "26");
  assert.equal(formatRoundedInteger(299.99999999999994, "en-GB"), "300");
  assert.equal(formatRoundedInteger(300.00000000000006, "it-IT"), "300");
  assert.equal(formatInchFraction(.49999999999999994, "en-GB"), "1/2");
  assert.equal(formatInchFraction(1.2499999999999998, "en-GB"), "1 1/4");
  assert.equal(formatInchFraction(1.0000000000000002, "en-GB"), "1");
  assert.equal(formatInchDecimal(1.2499999999999998, "en-GB"), "1.25");
  assert.equal(formatInchDecimal(.031249999999999997, "en-GB"), "0.0313");
});

test("geometry loaders measure OBJ and both STL formats and reject empty meshes", async () => {
  const { loadModel, disposeModel } = await importTypeScript("../src/tricks/ModPreview/mesh.ts");
  const obj = new File(["v 0 0 0\nv 10 0 0\nv 0 20 30\nf 1 2 3\n"], "triangle.obj");
  const ascii = new File(["solid triangle\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 10 0 0\nvertex 0 20 30\nendloop\nendfacet\nendsolid triangle\n"], "triangle.stl");
  const binary = new ArrayBuffer(134);
  const data = new DataView(binary);
  data.setUint32(80, 1, true);
  data.setFloat32(108, 10, true);
  data.setFloat32(124, 20, true);
  data.setFloat32(128, 30, true);
  for (const file of [obj, ascii, new File([binary], "binary.stl")]) {
    const { object, size } = await loadModel(file);
    assert.deepEqual(size, [10, 20, 30], file.name);
    disposeModel(object);
  }
  await assert.rejects(() => loadModel(new File(["not a model"], "empty.obj")));
});

test("attached image references retain their parent and distinguish repeated child GUIDs", async () => {
  const { extractImageReferences } = await importTypeScript("../src/tricks/ModPreview/model.ts");
  const child = { GUID: "child1", Name: "Custom_Token", CustomImage: { ImageURL: "https://host/child", CustomToken: { Thickness: .1 } } };
  const parent = guid => ({ GUID: guid, Name: "Custom_Token", Nickname: guid, CustomImage: { ImageURL: `https://host/${guid}`, CustomToken: { Thickness: .1 } }, ChildObjects: [child] });
  const refs = extractImageReferences({ ObjectStates: [parent("first"), parent("second"), { Name: "Bag", ContainedObjects: [child] }] });
  const children = refs.filter(ref => ref.guids?.includes("child1"));
  assert.equal(children.length, 3);
  assert.deepEqual(children.map(ref => ref.attachedTo?.guid), ["first", "second", undefined]);
  assert.equal(new Set(children.map(ref => ref.id)).size, 3);
  assert.deepEqual(refs.find(ref => ref.guids?.includes("first")).attachedObjects.map(item => item.guid), ["child1"]);
});

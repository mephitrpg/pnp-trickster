const assert = require('node:assert/strict');
const test = require('node:test');
const { importTypeScript } = require('./load-typescript.cjs');

test('assembly retains transparent container and attached token visibility separately', async () => {
  const { objectGeometryOf, assemblyGroupKey } = await importTypeScript('../src/tricks/ModPreview/assembly-bounds.ts');
  const base = { GUID: 'a63421', Name: 'Custom_Model_Bag', ColorDiffuse: { r: 1, g: 1, b: 1, a: 0 }, CustomMesh: { MeshURL: 'bag.obj' }, ChildObjects: [{ GUID: '6c69d0', Name: 'Custom_Token', CustomImage: { ImageURL: 'token.png', CustomToken: { Thickness: .2 } } }] };
  const geometry = objectGeometryOf(base);
  assert.equal(geometry.opacity, 0);
  assert.equal(geometry.children[0].opacity, undefined);
  assert.notEqual(assemblyGroupKey(geometry), assemblyGroupKey(objectGeometryOf({ ...base, ColorDiffuse: { a: 1 } })));
});

const part = (properties = {}) => ({ kind: 'token', scale: [1,1,1], position: [0,0,0], rotation: [0,0,0], children: [], ...properties });
const box = { min: [-1,-.05,-2], max: [1,.05,2], source: 'rawt' };
const near = (actual, expected) => actual.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) < 1e-10, `${actual} != ${expected}`));

test('assembly bounds combine child translation, Euler rotation and inherited nonuniform scale', async () => {
  const { composeAssemblyBounds } = await importTypeScript('../src/tricks/ModPreview/assembly-bounds.ts');
  const root = part({ scale: [2,3,4], position: [500,600,700], rotation: [35,90,20], children: [part({ position: [3,0,0], rotation: [0,90,0] })] });
  const result = await composeAssemblyBounds(root, async () => box);
  // Root: x [-2,2], z [-8,8]; rotated child: x [2,10], z [-4,4].
  near(result.units, [12,.3,16]);
  assert.equal(result.complete, true);
  assert.equal(result.parts, 2);
});

test('assembly bounds preserve mesh offsets, nested children and reflected scales', async () => {
  const { composeAssemblyBounds } = await importTypeScript('../src/tricks/ModPreview/assembly-bounds.ts');
  const root = part({ children: [part({ position: [2,0,0], scale: [-2,1,1], children: [part({ position: [3,0,0] })] })] });
  const result = await composeAssemblyBounds(root, async () => ({min:[0,0,0],max:[1,1,1],source:'mesh'}));
  near(result.units, [8,1,1]);
  assert.equal(result.parts,3);
});

test('unknown child geometry does not silently claim complete bounds', async () => {
  const { composeAssemblyBounds } = await importTypeScript('../src/tricks/ModPreview/assembly-bounds.ts');
  const result = await composeAssemblyBounds(part({children:[part({guid:'missing',kind:'unsupported'})]}), async child => {
    if (child.kind === 'unsupported') throw Error('unknown');
    return box;
  });
  assert.equal(result.complete,false);
  assert.deepEqual(result.missing,['missing']);
  near(result.units,[2,.1,4]);
});

test('attachment Euler angles use Unity Z then X then Y order', async () => {
  const { composeAssemblyBounds } = await importTypeScript('../src/tricks/ModPreview/assembly-bounds.ts');
  const root = part({guid:'root',children:[part({rotation:[90,90,90]})]});
  const result = await composeAssemblyBounds(root, async child => child.guid === 'root'
    ? {min:[0,0,0],max:[0,0,0],source:'mesh'} : {min:[0,0,0],max:[1,2,3],source:'mesh'});
  near(result.units,[1,3,2]);
});

test('save extraction retains attachment transforms and excludes contained objects and alternate states from bounds', async () => {
  const { extractImageReferences } = await importTypeScript('../src/tricks/ModPreview/model.ts');
  const token = (GUID, extra = {}) => ({GUID,Name:'Custom_Token',CustomImage:{ImageURL:`https://host/${GUID}`,CustomToken:{Thickness:.1}},...extra});
  const refs = extractImageReferences({ObjectStates:[token('root', {ChildObjects:[token('child',{Transform:{posX:3,rotZ:180,scaleY:2}})],ContainedObjects:[token('inside')],States:{2:token('alternate')}})]});
  const root = refs.find(r=>r.guids.includes('root'));
  assert.equal(root.geometry.children.length,1);
  assert.equal(root.geometry.children[0].guid,'child');
  assert.equal(root.geometry.textureUrl,'https://host/root');
  assert.equal(root.geometry.children[0].textureUrl,'https://host/child');
  assert.deepEqual(root.geometry.children[0].position,[3,0,0]);
  assert.deepEqual(root.geometry.children[0].rotation,[0,0,180]);
  assert.deepEqual(root.geometry.children[0].scale,[1,2,1]);
  assert.equal(JSON.stringify(root.geometry).includes('inside'),false);
});

test('worker assembly bounds calculate cached textures independently of runtime readings', async () => {
  const { operations } = await importTypeScript('../src/tricks/ModPreview/workers/operations.ts');
  const meta = Buffer.from(JSON.stringify({format:3,width_original:4,height_original:4,width_new:4,height_new:4,mip_maps:false}));
  const bytes = Buffer.alloc(8 + meta.length + 48); bytes.write('rawt'); bytes.writeUInt32LE(meta.length,4); meta.copy(bytes,8);
  const raw = new File([bytes],'httpshosttoken.rawt');
  const geometry = part({url:'https://host/token',thickness:.1,children:[part({url:'https://host/token',thickness:.1,position:[0,-.1,0],rotation:[0,0,180]})]});
  const result = await operations.assembly({geometry,files:[],rawTextures:[raw],scale:[2,1,2]});
  near(result.units,[Math.sqrt(14)*2,.2,Math.sqrt(14)*2]);
  assert.equal(result.complete,true);
  assert.deepEqual(result.sources,['rawt']);
});

test('assembly grouping compares attachment geometry rather than GUID or world position', async () => {
  const { assemblyGroupKey, objectGeometryOf } = await importTypeScript('../src/tricks/ModPreview/assembly-bounds.ts');
  const child = { GUID: 'child', Name: 'Custom_Token', Transform: { posY: -.1, rotZ: 180 }, CustomImage: { ImageURL: 'https://host/back', CustomToken: { Thickness: .1 } } };
  const root = (guid, part) => objectGeometryOf({ GUID: guid, Name: 'Custom_Token', Transform: { posX: guid === 'one' ? 1 : 20 }, CustomImage: { ImageURL: 'https://host/front', CustomToken: { Thickness: .1 } }, ChildObjects: [part] });
  const first = root('one', child);
  assert.equal(assemblyGroupKey(first), assemblyGroupKey(root('two', { ...child, GUID: 'another' })));
  assert.notEqual(assemblyGroupKey(first), assemblyGroupKey(root('two', { ...child, Transform: { ...child.Transform, posY: -.2 } })));
  assert.notEqual(assemblyGroupKey(first), assemblyGroupKey(root('two', { ...child, CustomImage: { ...child.CustomImage, ImageURL: 'https://host/other' } })));
});

test('attachment face direction follows saved rotations, nesting and standing tokens', async () => {
  const { attachmentFaceDirection, objectGeometryOf } = await importTypeScript('../src/tricks/ModPreview/assembly-bounds.ts');
  const token = (guid, transform, children = [], standUp = false) => ({ GUID: guid, Name: 'Custom_Token', Transform: transform, CustomImage: { ImageURL: `https://host/${guid}`, CustomToken: { Thickness: .1, StandUp: standUp } }, ChildObjects: children });
  const root = objectGeometryOf(token('root', {}, [token('back', { rotZ: 180 }, [token('nested', { rotY: 90 }, [], true)])]));
  const back = attachmentFaceDirection(root, [1, 1, 1], 'back');
  assert.ok(Math.abs(back[0]) < 1e-10 && back[1] < -.99999 && Math.abs(back[2]) < 1e-10);
  const nested = attachmentFaceDirection(root, [1, 1, 1], 'nested');
  assert.ok(nested[0] < -.99999 && Math.abs(nested[1]) < 1e-10 && Math.abs(nested[2]) < 1e-10);
  assert.equal(attachmentFaceDirection(root, [1, 1, 1], 'missing'), undefined);
});

test('linked token camera keeps the main view angle in the selected face frame', async () => {
  const { attachmentCameraFrame, objectGeometryOf } = await importTypeScript('../src/tricks/ModPreview/assembly-bounds.ts');
  const token = (guid, transform, children = []) => ({ GUID: guid, Name: 'Custom_Token', Transform: transform, CustomImage: { ImageURL: guid, CustomToken: { Thickness: .1 } }, ChildObjects: children });
  const root = objectGeometryOf(token('root', {}, [token('back', { rotZ: 180 })]));
  const front = attachmentCameraFrame(root, [1, 1, 1], 'root');
  const back = attachmentCameraFrame(root, [1, 1, 1], 'back');
  assert.ok(Math.abs(front.direction[0] + back.direction[0]) < 1e-10);
  assert.ok(Math.abs(front.direction[1] + back.direction[1]) < 1e-10);
  assert.ok(Math.abs(front.direction[2] - back.direction[2]) < 1e-10);
  assert.ok(front.up[1] > .999 && back.up[1] < -.999);
});

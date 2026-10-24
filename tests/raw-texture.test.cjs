const assert=require('node:assert/strict');
const test=require('node:test');
const {importTypeScript}=require('./load-typescript.cjs');
function rawt(meta,payload){
 const header=Buffer.from(JSON.stringify({format:12,width_original:4,height_original:4,width_new:4,height_new:4,mip_maps:true,...meta}));
 const bytes=Buffer.alloc(8+header.length+payload.length);bytes.write('rawt');bytes.writeUInt32LE(header.length,4);header.copy(bytes,8);payload.copy(bytes,8+header.length);
 return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
}
function block(a,b){
 const bytes=Buffer.alloc(16);bytes[0]=a;bytes[1]=b;
 let indices=0n;for(let i=0;i<16;i++)indices|=BigInt(i%8)<<BigInt(i*3);
 for(let i=0;i<6;i++)bytes[2+i]=Number(indices>>BigInt(i*8)&255n);
 return bytes;
}
test('RAWT decodes BC3 alpha and texture row orientation without browser resampling',async()=>{
 const {readRawTexture}=await importTypeScript('../src/tricks/ModPreview/raw-texture.ts');
 for(const [a,b,palette] of [[255,0,[255,0,219,182,146,109,73,36]],[0,255,[0,255,51,102,153,204,0,255]]]){
  const texture=readRawTexture(rawt({},block(a,b)));
  assert.equal(texture.aspect,1);
  for(let y=0;y<4;y++)for(let x=0;x<4;x++)assert.equal(texture.data[(y*4+x)*4+3],palette[((3-y)*4+x)%8]);
 }
});
test('RAWT selects the stored outline mipmap and rejects invalid, truncated and unsupported files',async()=>{
 const {readRawTexture}=await importTypeScript('../src/tricks/ModPreview/raw-texture.ts');
 const baseLength=512*512*16,mipLength=256*256*16;
 const bytes=Buffer.alloc(baseLength+mipLength);for(let offset=baseLength;offset<bytes.length;offset+=16){bytes[offset]=255;bytes[offset+1]=255;}
 const texture=readRawTexture(rawt({width_new:2048,height_new:2048,width_original:3000,height_original:2000},bytes));
 assert.equal(texture.width,1024);assert.equal(texture.height,1024);assert.equal(texture.aspect,1.5);
 assert.equal(texture.data[3],255);
 for(const buffer of [new ArrayBuffer(3),rawt({format:999},block(0,0)),rawt({width_new:-1},block(0,0)),rawt({},Buffer.alloc(3)),rawt({width_new:2048,height_new:2048,mip_maps:false},Buffer.alloc(16))])assert.throws(()=>readRawTexture(buffer),/mpRawTextureUnsupported/);
});
test('RAWT reads uncompressed ARGB alpha and opaque RGB images',async()=>{
 const {readRawTexture}=await importTypeScript('../src/tricks/ModPreview/raw-texture.ts');
 const texture=readRawTexture(rawt({format:5,width_new:2,height_new:2},Buffer.from([10,0,0,0,20,0,0,0,30,0,0,0,40,0,0,0])));
 assert.deepEqual([texture.data[3],texture.data[7],texture.data[11],texture.data[15]],[30,40,10,20]);
 const rgb=readRawTexture(rawt({format:3,width_new:2,height_new:2},Buffer.alloc(12)));
 assert.equal(rgb.data[3],255);
});

test('RAWT is matched separately from preview images and reconstructs without PNG decoding or calibration',async()=>{
 const {matchRawTextures,inspectFolder}=await importTypeScript('../src/tricks/ModPreview/model.ts');
 const {loadOfflineToken}=await importTypeScript('../src/tricks/ModPreview/offline-token.ts');
 const raw={name:'httpshostlightning.rawt',webkitRelativePath:'Mod/Images Raw/httpshostlightning.rawt'};
 assert.deepEqual(matchRawTextures('https://host/lightning',[raw]),[raw]);
 const folder=inspectFolder([raw,{name:'1.json',webkitRelativePath:'Mod/Workshop/1.json'}]);
 assert.deepEqual(folder.rawTextures,[raw]);assert.equal(folder.images.length,0);assert.equal(folder.models.length,0);
 const opaque=Buffer.alloc(16);opaque[0]=opaque[1]=255;
 const buffer=rawt({},opaque);
 const bounds=await loadOfflineToken(undefined,{scale:[2,1,3],thickness:.2,mergeDistance:15},{arrayBuffer:async()=>buffer});
 assert.equal(bounds.source,'rawt');
 assert.deepEqual(bounds.units,[Math.sqrt(14)*2,Math.sqrt(14)*3,.2]);
});


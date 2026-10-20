import {readFileSync} from 'node:fs';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
const root='/workspace/phasercraft-697',before='/workspace/ascended697-art/before';
const require=createRequire(root+'/package.json'),sharp=require('sharp');
const dir=root+'/public/graphics/atlas';
const a=JSON.parse(readFileSync(before+'/atlas-icons.json')),b=JSON.parse(readFileSync(dir+'/atlas-icons.json'));
assert.deepEqual(b.frames.slice(0,a.frames.length),a.frames);
assert.equal(b.frames.length,59);assert.equal(new Set(b.frames.map(f=>f.filename)).size,59);assert.deepEqual(b.meta.size,{w:1876,h:32});
const old=await sharp(before+'/atlas-icons.png').ensureAlpha().raw().toBuffer();
const decoded=await sharp(dir+'/atlas-icons.png').ensureAlpha().raw().toBuffer({resolveWithObject:true});assert.equal(decoded.info.width,1876);assert.equal(decoded.info.height,32);
const data=decoded.data;
for(let y=0;y<32;y++)assert.deepEqual(data.subarray(y*1876*4,y*1876*4+1204*4),old.subarray(y*1204*4,(y+1)*1204*4));
const tps=readFileSync(root+'/assets/atlas/icons.tps','utf8');
for(const [i,f]of b.frames.slice(a.frames.length).entries()){
 assert.deepEqual(f.frame,{x:1204+i*32,y:0,w:32,h:32});
 const icon=await sharp(root+'/assets/atlas/icons/'+f.filename+'.png').ensureAlpha().raw().toBuffer({resolveWithObject:true});assert.equal(icon.info.width,32);assert.equal(icon.info.height,32);
 for(let y=0;y<32;y++)assert.deepEqual(data.subarray((y*1876+f.frame.x)*4,(y*1876+f.frame.x+32)*4),icon.data.subarray(y*32*4,(y+1)*32*4));
 assert.ok(tps.includes('<key type="filename">icons/'+f.filename+'.png</key>'));assert.ok(tps.includes('<filename>icons/'+f.filename+'.png</filename>'));
}
for(const file of ['scrolls.png','scrolls.json'])assert.deepEqual(readFileSync(before+'/'+file),readFileSync(dir+'/'+file));
assert.deepEqual(readFileSync(before+'/scroll-drop.png'),readFileSync(root+'/public/graphics/images/scroll-drop.png'));
console.log('PASS:38 legacy frameobjects and all1204x32 RGBA pixels preserved;21new32x32 sources equal frames;59unique bounded frames;both TPS lists;scroll assets byte-identical.');

const sharp=require('/workspace/phasercraft-697/node_modules/sharp');
const fs=require('node:fs');const cp=require('node:child_process');const assert=require('node:assert/strict');
const root='/workspace/phasercraft-697';const art='/workspace/ascended697-art';
(async()=>{
 const meta=JSON.parse(fs.readFileSync(art+'/base-atlas.json'));const f=meta.frames.find(f=>f.filename==='icon_0036_blood-furnace').frame;
 const template=await sharp(art+'/base-atlas.png').extract({left:f.x,top:f.y,width:f.w,height:f.h}).resize(16,16,{kernel:'nearest'}).ensureAlpha().raw().toBuffer();
 const opaque=(x,y)=>x>=0&&x<16&&y>=0&&y<16&&template[(y*16+x)*4+3]===255;
 const files=fs.readdirSync(root+'/assets/atlas/icons').filter(f=>/^icon_00(3[7-9]|[45]\d)_/.test(f));
 for(const file of files){
  const data=await sharp(root+'/assets/atlas/icons/'+file).resize(16,16,{kernel:'nearest'}).ensureAlpha().raw().toBuffer();
  const originalPng=cp.execFileSync('git',['show','340a050:assets/atlas/icons/'+file],{cwd:root});
  const original=await sharp(originalPng).resize(16,16,{kernel:'nearest'}).ensureAlpha().raw().toBuffer();
  for(let y=0;y<16;y++)for(let x=0;x<16;x++){
   const p=(y*16+x)*4;assert.equal(data[p+3],template[p+3]);
   if(opaque(x,y)&&[[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dy])=>!opaque(x+dx,y+dy)))assert.deepEqual(data.subarray(p,p+4),Buffer.from([20,12,28,255]));
   if(x>=2&&x<=13&&y>=2&&y<=12)assert.deepEqual(data.subarray(p,p+4),original.subarray(p,p+4));
  }
 }
 console.log('PASS: all 21 icons match legacy corner alpha mask, continuous near-black outline; central motifs byte-identical to 340a050.');
})();

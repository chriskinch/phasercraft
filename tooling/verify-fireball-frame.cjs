const sharp=require('/workspace/phasercraft-697/node_modules/sharp');const fs=require('node:fs');const assert=require('node:assert/strict');
const root='/workspace/phasercraft-697';
(async()=>{
 const json=JSON.parse(fs.readFileSync(root+'/public/graphics/atlas/atlas-icons.json'));const f=json.frames.find(f=>f.filename==='icon_0017_fire-ball').frame;
 const template=await sharp(root+'/public/graphics/atlas/atlas-icons.png').extract({left:f.x,top:f.y,width:f.w,height:f.h}).ensureAlpha().raw().toBuffer();
 const frames=json.frames.slice(38);assert.equal(frames.length,21);
 for(const frame of frames){
  assert.equal(frame.frame.w,30);assert.equal(frame.frame.h,32);assert.deepEqual(frame.sourceSize,{w:30,h:32});
  const {data,info}=await sharp(root+'/assets/atlas/icons/'+frame.filename+'.png').ensureAlpha().raw().toBuffer({resolveWithObject:true});assert.equal(info.width,30);assert.equal(info.height,32);
  for(let y=0;y<32;y++)for(let x=0;x<30;x++){
   // 12×12 logical face occupies physical x2..25/y2..25. Everything outside is the original Fireball frame, pixel-for-pixel.
   if(x>=2&&x<26&&y>=2&&y<26)continue;
   const p=(y*30+x)*4;assert.deepEqual(data.subarray(p,p+4),template.subarray(p,p+4),frame.filename+` (${x},${y})`);
  }
 }
 console.log('PASS: all 21 30×32 frames exactly match Fireball outside the 12×12 face: one-pixel top/left, right shadow, full three-row dark/white-red/dark bottom strip, clipped corners.');
})();

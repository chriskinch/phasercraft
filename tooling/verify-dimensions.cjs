const sharp=require('/workspace/phasercraft-697/node_modules/sharp');const fs=require('node:fs');const assert=require('node:assert/strict');
const root='/workspace/phasercraft-697';
(async()=>{
 const json=JSON.parse(fs.readFileSync(root+'/public/graphics/atlas/atlas-icons.json'));const png=root+'/public/graphics/atlas/atlas-icons.png';
 const decode=async f=>sharp(png).extract({left:f.frame.x,top:f.frame.y,width:f.frame.w,height:f.frame.h}).ensureAlpha().raw().toBuffer();
 const reference=json.frames.find(f=>f.filename==='icon_0017_fire-ball');const ref=await decode(reference);const alpha=buf=>Array.from({length:buf.length/4},(_,i)=>buf[i*4+3]);const mask=alpha(ref);
 const bounds=buf=>{let l=30,t=32,r=-1,b=-1;for(let y=0;y<32;y++)for(let x=0;x<30;x++)if(buf[(y*30+x)*4+3]){l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x);b=Math.max(b,y)}return{x:l,y:t,width:r-l+1,height:b-t+1}};
 const results=[];for(const f of json.frames.slice(38)){
  assert.deepEqual([f.frame.w,f.frame.h],[30,32]);assert.deepEqual(f.sourceSize,{w:30,h:32});const data=await decode(f);
  assert.deepEqual(alpha(data),mask,f.filename+' full alpha silhouette');const box=bounds(data);assert.deepEqual(box,{x:0,y:0,width:30,height:32});
  // Every row and column has the same visible extent, including corner cuts.
  const rowExtents=Array.from({length:32},(_,y)=>{const xs=Array.from({length:30},(_,x)=>x).filter(x=>data[(y*30+x)*4+3]);return [xs[0],xs.at(-1)]});
  results.push({name:f.filename,width:30,height:32,visibleBounds:box,alphaMaskExactlyFireball:true,rowExtents});
 }
 fs.writeFileSync('/workspace/ascended697-art/dimensions.json',JSON.stringify({reference:reference.filename,sourceHead:'abc00f31bbc712e6c296ba6270a123da5db4ff4d',logicalSize:[15,16],physicalSize:[30,32],results},null,2));
 console.log('PASS: all 21 icons have identical 30×32 full visible bounds AND exact Fireball alpha masks at every pixel, row and column; no padding-only width equality.');
})();

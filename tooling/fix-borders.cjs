const sharp=require('/workspace/phasercraft-697/node_modules/sharp');
const fs=require('node:fs');const assert=require('node:assert/strict');
const root='/workspace/ascended697-art';
(async()=>{
 const atlas=JSON.parse(fs.readFileSync(root+'/base-atlas.json'));
 const ref=atlas.frames.find(f=>f.filename==='icon_0036_blood-furnace').frame;
 const template=await sharp(root+'/base-atlas.png').extract({left:ref.x,top:ref.y,width:ref.w,height:ref.h}).resize(16,16,{kernel:'nearest'}).ensureAlpha().raw().toBuffer();
 const opaque=(x,y)=>x>=0&&x<16&&y>=0&&y<16&&template[(y*16+x)*4+3]===255;
 const files=fs.readdirSync(root+'/approved-interiors').filter(f=>f.endsWith('.png')).sort();const tiles=[];
 for(const [i,file] of files.entries()){
  const original=await sharp(root+'/approved-interiors/'+file).resize(16,16,{kernel:'nearest'}).ensureAlpha().raw().toBuffer();
  const data=Buffer.from(original);let changed=0;
  for(let y=0;y<16;y++)for(let x=0;x<16;x++){
   const p=(y*16+x)*4;
   const edge=opaque(x,y)&&[[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dy])=>!opaque(x+dx,y+dy));
   if(!opaque(x,y))data.fill(0,p,p+4);
   else if(edge)Buffer.from([20,12,28,255]).copy(data,p);
   else if(!data[p+3])template.copy(data,p,p,p+4);
   if(!data.subarray(p,p+4).equals(original.subarray(p,p+4)))changed++;
   if(x>=2&&x<=13&&y>=2&&y<=12)assert.deepEqual(data.subarray(p,p+4),original.subarray(p,p+4));
   assert.equal(data[p+3],template[p+3]);
  }
  await sharp(data,{raw:{width:16,height:16,channels:4}}).resize(32,32,{kernel:'nearest'}).png().toFile(root+'/icons/'+file);
  tiles.push({input:await sharp(root+'/icons/'+file).resize(128,128,{kernel:'nearest'}).png().toBuffer(),left:i%7*128,top:Math.floor(i/7)*128});
  console.log(file,changed,'logical border pixels corrected; motif unchanged');
 }
 await sharp({create:{width:896,height:384,channels:4,background:'#00000000'}}).composite(tiles).png().toFile(root+'/normalized-sheet.png');
})();

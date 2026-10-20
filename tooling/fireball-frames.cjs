const sharp=require('/workspace/phasercraft-697/node_modules/sharp');
const fs=require('node:fs');const path=require('node:path');
const root='/workspace/ascended697-art';
const distance=(a,b)=>{let n=0;for(let k=0;k<3;k++)n+=(a[k]-b[k])**2;return n};
(async()=>{
 const atlas=JSON.parse(fs.readFileSync(root+'/base-atlas.json'));const f=atlas.frames.find(f=>f.filename==='icon_0017_fire-ball').frame;
 const template=await sharp(root+'/base-atlas.png').extract({left:f.x,top:f.y,width:f.w,height:f.h}).resize(15,16,{kernel:'nearest'}).ensureAlpha().raw().toBuffer();
 const files=fs.readdirSync(root+'/approved-interiors').filter(f=>f.endsWith('.png')).sort();const tiles=[];const report=[];
 for(const [i,file] of files.entries()){
  const source=await sharp(root+'/approved-interiors/'+file).resize(16,16,{kernel:'nearest'}).ensureAlpha().raw().toBuffer();
  // Generated faces vary in width: locate the actual bright right rim, excluding its shadow.
  const matches=x=>Array.from({length:11},(_,y)=>{const l=((y+2)*16+2)*4,r=((y+2)*16+x)*4;return source.subarray(l,l+4).equals(source.subarray(r,r+4))?1:0}).reduce((a,b)=>a+b,0);
  const right=matches(13)>matches(14)?13:14;
  const width=right-1;
  const panel=await sharp(source,{raw:{width:16,height:16,channels:4}}).extract({left:2,top:1,width,height:13}).raw().toBuffer();
  // Remove one low-contrast padding lane near each rim instead of dropping the central motif pixel during 13→12 nearest-neighbour reduction.
  const at=(x,y)=>panel.subarray((y*width+x)*4,(y*width+x)*4+4);
  const candidates=[1,2,10,11];
  const column=width===12?null:candidates.map(x=>({x,score:Array.from({length:13},(_,y)=>Math.min(distance(at(x,y),at(x-1,y)),distance(at(x,y),at(x+1,y)))).reduce((a,b)=>a+b,0)})).sort((a,b)=>a.score-b.score)[0].x;
  const row=candidates.map(y=>({y,score:Array.from({length:width},(_,x)=>Math.min(distance(at(x,y),at(x,y-1)),distance(at(x,y),at(x,y+1)))).reduce((a,b)=>a+b,0)})).sort((a,b)=>a.score-b.score)[0].y;
  const xs=Array.from({length:width},(_,x)=>x).filter(x=>x!==column),ys=Array.from({length:13},(_,y)=>y).filter(y=>y!==row);
  const data=Buffer.from(template);
  for(let y=0;y<12;y++)for(let x=0;x<12;x++)at(xs[x],ys[y]).copy(data,((y+1)*15+x+1)*4);
  await sharp(data,{raw:{width:15,height:16,channels:4}}).resize(30,32,{kernel:'nearest'}).png().toFile(root+'/icons/'+file);
  tiles.push({input:await sharp(root+'/icons/'+file).resize(120,128,{kernel:'nearest'}).png().toBuffer(),left:i%7*128+4,top:Math.floor(i/7)*128});
  report.push({file,sourceFace:{left:2,top:1,width,height:13},rightRim:right,removedPanelColumn:column,removedPanelRow:row});
 }
 await sharp({create:{width:896,height:384,channels:4,background:'#00000000'}}).composite(tiles).png().toFile(root+'/normalized-sheet.png');
 fs.writeFileSync(root+'/fireball-frame-report.json',JSON.stringify(report,null,2));
 console.log('21 icons: exact Fireball 15×16 frame, 12×12 face at (1,1), preserved shadow and bottom strip');
})();

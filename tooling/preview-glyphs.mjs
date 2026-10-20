import {readFileSync,writeFileSync,readdirSync} from 'node:fs';import {createRequire} from 'node:module';
const root='/workspace/phasercraft-697';const require=createRequire(root+'/package.json');const sharp=require('sharp');
const {extractGlyph,prepareGlyph,composeScrollCells,blitCells,SCROLL_LEVELS}=await import(root+'/src/helpers/scrollSprites.ts');
const {encodePng}=await import(root+'/scripts/png.ts');
const source='/workspace/ascended697-art/icons';const files=readdirSync(source).filter(f=>f.endsWith('.png')).sort();const manifest=[];
const contact={width:7*145,height:3*51,data:new Uint8Array(7*145*3*51*4)};
for(const [i,file]of files.entries()){
 const entry={filename:file.slice(0,-4)};const {data,info}=await sharp(source+'/'+file).ensureAlpha().raw().toBuffer({resolveWithObject:true});const icons={width:info.width,height:info.height,data};const glyph=prepareGlyph(extractGlyph(icons,{x:0,y:0,w:info.width,h:info.height}));const levels=[];
 for(const [j,level]of SCROLL_LEVELS.entries()){
  const image={width:45,height:45,data:new Uint8Array(45*45*4)};
  const cells=composeScrollCells(glyph,level);blitCells(image,cells,0,0,3);
  const filename=entry.filename+'_l'+level+'.png';writeFileSync('/workspace/ascended697-art/preview/'+filename,encodePng(image));
  blitCells(contact,cells,(i%7)*145+j*47,Math.floor(i/7)*51,3);levels.push(filename);
 }
 manifest.push({icon:entry.filename,glyphWidth:glyph[0]?.length??0,glyphHeight:glyph.length,levels});
}
writeFileSync('/workspace/ascended697-art/preview/glyph-contact.png',encodePng(contact));
writeFileSync('/workspace/ascended697-art/preview/manifest.json',JSON.stringify(manifest,null,2)+'\n');console.log('Wrote',manifest.length*3,'scroll previews and contact sheet');

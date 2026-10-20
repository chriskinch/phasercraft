import {readFileSync,writeFileSync,copyFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const root='/workspace/phasercraft-697';
const require=createRequire(root+'/package.json');
const sharp=require('sharp');
const {encodePng}=await import(root+'/scripts/png.ts');
const names=['second-dawn','absolution','rime-aegis','verdict','entangle','harmony','immolate','undertow','searing-ray','eruption','sanguine-pact','shatter','rewind','petrify','raise-thrall','forked-bolt','granite-sigil','veilstep','glass-spire','miasma','doom'].map((s,i)=>`icon_${String(i+37).padStart(4,'0')}_${s}`);
const source=process.argv[2];if(!source)throw Error('source directory required');
const dir=root+'/public/graphics/atlas/';
let jsonText=readFileSync('/workspace/ascended697-art/before/atlas-icons.json','utf8');
const json=JSON.parse(jsonText);
const old=await sharp('/workspace/ascended697-art/before/atlas-icons.png').ensureAlpha().raw().toBuffer({resolveWithObject:true});
const width=old.info.width+names.length*32,height=old.info.height;
const data=Buffer.alloc(width*height*4);
for(let y=0;y<height;y++)old.data.copy(data,y*width*4,y*old.info.width*4,(y+1)*old.info.width*4);
const frames=[];
for(const [i,name]of names.entries()){
 const file=source+'/'+name+'.png';
 const icon=await sharp(file).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 if(icon.info.width!==32||icon.info.height!==32)throw Error(name+' must be32x32');
 const x=old.info.width+i*32;
 for(let y=0;y<32;y++)icon.data.copy(data,(y*width+x)*4,y*32*4,(y+1)*32*4);
 const frame={filename:name,frame:{x,y:0,w:32,h:32},rotated:false,trimmed:false,spriteSourceSize:{x:0,y:0,w:32,h:32},sourceSize:{w:32,h:32},pivot:{x:0.5,y:0.5}};
 frames.push(frame);
 copyFileSync(file,root+'/assets/atlas/icons/'+name+'.png');
}
const blocks=frames.map(f=>`{\n\t"filename": "${f.filename}",\n\t"frame": {"x":${f.frame.x},"y":0,"w":32,"h":32},\n\t"rotated": false,\n\t"trimmed": false,\n\t"spriteSourceSize": {"x":0,"y":0,"w":32,"h":32},\n\t"sourceSize": {"w":32,"h":32},\n\t"pivot": {"x":0.5,"y":0.5}\n}`).join(',\n');
jsonText=jsonText.replace('}],\n"meta"','},\n'+blocks+'],\n"meta"').replace('"size": {"w":1204,"h":32}',`"size": {"w":${width},"h":32}`);
if(JSON.parse(jsonText).frames.length!==59)throw Error('frame count');
writeFileSync(dir+'atlas-icons.json',jsonText);
writeFileSync(dir+'atlas-icons.png',encodePng({width,height,data}));
let tps=readFileSync('/workspace/ascended697-art/before/icons.tps','utf8');
for(const tag of ['key type="filename"','filename']){
 const close=tag.startsWith('key')?'key':'filename';
 const oldLine=`            <${tag}>icons/icon_0036_blood-furnace.png</${close}>`;
 const lines=names.map(name=>`            <${tag}>icons/${name}.png</${close}>`).join('\n');
 tps=tps.replace(oldLine,oldLine+'\n'+lines);
}
writeFileSync(root+'/assets/atlas/icons.tps',tps);
console.log('Integrated',names.length,'frames;',width+'x'+height);

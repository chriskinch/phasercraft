const {chromium,devices}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 const results={};
 for(const mode of ['before','after']){
  const context=await browser.newContext({...devices['Pixel 7 landscape']});
  const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:8117/preview.html?mode=${mode}`);
  results[mode]={views:{}};
  for(const kind of ['hud','l1','l2','l3']){
   if(kind!=='hud')await page.getByRole('button',{name:`Scroll ${kind.toUpperCase()}`,exact:true}).tap();
   await page.locator(`button[data-kind="${kind}"][aria-pressed="true"]`).waitFor();
   await page.waitForFunction(()=>window.sheetReady===true);
   const state=await page.evaluate(()=>({width:innerWidth,height:innerHeight,
    documentWidth:document.documentElement.scrollWidth,documentHeight:document.documentElement.scrollHeight,
    canvases:document.querySelectorAll('canvas').length,missing:document.querySelectorAll('.missing').length,
    tileLabels:[...document.querySelectorAll('.tile>div:last-child')].map(el=>el.textContent),
    canvasSizes:[...document.querySelectorAll('canvas')].map(c=>({width:c.width,height:c.height})),
    footerBottom:document.querySelector('footer').getBoundingClientRect().bottom}));
   assert.equal(state.width,863);assert.equal(state.height,360);
   assert.equal(state.documentWidth,863);assert.ok(state.documentHeight<=360);assert.ok(state.footerBottom<=360);
   assert.equal(state.tileLabels.length,28);assert.equal(state.canvases,mode==='before'?7:28);
   assert.equal(state.missing,mode==='before'?21:0);
   assert.ok(state.canvasSizes.every(c=>c.width===(kind==='hud'?48:45)&&c.height===c.width));
   await page.screenshot({path:path.join(__dirname, `${mode}-${kind}.png`),scale:'css'});
   results[mode].views[kind]=state;
  }
  assert.equal(errors.length,0);results[mode].errors=errors;await context.close();
 }
 fs.writeFileSync(path.join(__dirname, 'results.json'),JSON.stringify(results,null,2));
 await browser.close();console.log('MOBILE ICON SHEET ASSERTIONS PASSED: HUD48px + scrollL1/L2/L3, all21labels, nooverflow/errors');
})().catch(e=>{console.error(e);process.exit(1)});

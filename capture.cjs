const { chromium, devices }=require('/workspace/phasercraft-81/node_modules/@playwright/test');
const fs=require('fs');
const root='/workspace/pet81-evidence';
(async()=>{
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox','--enable-unsafe-swiftshader']});const results={};
for(const [label,port] of [['before',8081],['after',8082]]){
const dir=`${root}/${label}`;fs.mkdirSync(dir,{recursive:true});const ctx=await browser.newContext({...devices['Pixel 7 landscape']});const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.addInitScript(()=>localStorage.setItem('settings',JSON.stringify({godMode:true,startLocation:'combat',sfxVolume:0})));
await page.goto(`http://127.0.0.1:${port}`);await page.getByRole('button',{name:'New Game',exact:true}).click();await page.getByRole('button',{name:'Select',exact:true}).first().click();await page.getByRole('button',{name:'Ranger',exact:true}).click();
await page.waitForFunction(()=>{const el=document.getElementById('phaser-game');let f=el?.[Object.keys(el).find(k=>k.startsWith('__reactFiber'))];for(;f;f=f.return){for(let h=f.memoizedState;h;h=h.next){const g=h.memoizedState?.current;if(g?.scene?.isActive('BiomeScene')){window.petScene=g.scene.getScene('BiomeScene');return !!window.petScene.player}}}return false},null,{timeout:60000,polling:100});
await page.evaluate(async()=>{const {installPerfHarness}=await import('/src/perf/harness.ts');installPerfHarness(window.petScene.sys.game);window.__perf.prepare({scenario:'chase',enemies:0,seed:81});window.__perf.advance(30)});
console.log(label,'ready');
const shot=async(name)=>page.screenshot({path:`${dir}/${name}.png`,scale:'css'});let i=0;
const frames=async(n)=>{for(let k=0;k<n;k++){await page.evaluate(()=>window.__perf.advance(6));await shot(`frame-${String(i++).padStart(3,'0')}`)}};
const tap=async()=>{const p=await page.evaluate(()=>{const s=window.petScene.player.spells.find(s=>s.spellType==='SummonBeast');return s?{x:s.button.sprite.x,y:s.button.sprite.y}:null});if(p)await page.touchscreen.tap(p.x,p.y)};
const state=async()=>page.evaluate(()=>{const s=window.petScene.player.spells.find(s=>s.spellType==='SummonBeast');const m=s?.pet?.minion;return {state:s?.slotState,pet:m?{alive:m.alive,stats:m.stats,mode:m.mode,target:m.target?.key}:null,timer:!!s?.pet?.timer,cooldownElapsed:s?.cooldownTimer?.getValue()}});
await shot('starter');await tap();await frames(6);await shot('summoned');results[label]={summoned:await state()};
await page.evaluate(()=>{const p=window.petScene.player;p.moveToWorldPoint({x:p.x,y:p.y+90})});await frames(15);await shot('following');
await page.evaluate(()=>{const sc=window.petScene;sc.spawnEnemy('baby-ghoul',{x:sc.player.x+100,y:sc.player.y+20});const e=sc.enemies.getChildren().find(e=>e.alive);e.stats.speed=0;e.health.setValue(2000);e.select()});await tap();await frames(8);await shot('command');results[label].command=await state();await frames(27);results[label].expired=await state();
await page.evaluate(()=>window.petScene.player.spells.find(s=>s.spellType==='SummonBeast')?.pet?.minion.hit(10000));await frames(6);await shot('death');results[label].death=await state();
await page.evaluate(async()=>{const {default:store}=await import('/src/store/index.ts');const {toggleUi}=await import('/src/store/gameReducer.ts');store.dispatch(toggleUi('abilities'))});
await page.getByRole('button',{name:label==='after'?'Slot 5: Summon Beast':'Slot 5: empty',exact:true}).click();await shot('ability');
await page.evaluate(async()=>{const {default:store}=await import('/src/store/index.ts');const {switchUi,addScroll}=await import('/src/store/gameReducer.ts');if(window.petScene.player.spells.some(s=>s.spellType==='SummonBeast'))store.dispatch(addScroll('SummonBeast',1));store.dispatch(switchUi('equipment'))});
await page.getByRole('button',{name:'Scrolls',exact:true}).click();await shot('scrolls');results[label].errors=errors;fs.writeFileSync(`${root}/results.json`,JSON.stringify(results,null,2));await ctx.close();console.log(label,'done');
}
await browser.close();console.log(JSON.stringify(results,null,2));
})().catch(e=>{console.error(e);process.exit(1)});

const {chromium,devices}=require('/workspace/phasercraft-81/node_modules/playwright');const fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox','--enable-unsafe-swiftshader']});const page=await browser.newPage({...devices['Pixel 7 landscape']});page.on('pageerror',e=>console.log('PAGEERROR',e.message));
 await page.goto('http://127.0.0.1:8111');
 await page.evaluate(async()=>{const {readSettings,writeSettings}=await import('/src/services/settingsStorage.ts');writeSettings({...readSettings(),godMode:true,startLocation:'combat',sfxVolume:0});});await page.reload();
 await page.getByRole('button',{name:'New Game',exact:true}).tap();await page.getByRole('button',{name:'Select',exact:true}).first().tap();await page.getByRole('button',{name:'Warrior',exact:true}).tap();
 await page.waitForFunction(()=>{const el=document.getElementById('phaser-game');let f=el?.[Object.keys(el).find(k=>k.startsWith('__reactFiber'))];for(;f;f=f.return)for(let h=f.memoizedState;h;h=h.next){const g=h.memoizedState?.current;if(g?.scene?.isActive('BiomeScene')){window.sc=g.scene.getScene('BiomeScene');return !!window.sc.player;}}return false;},null,{timeout:60000});
 console.log(await page.evaluate(async()=>{
  const {installPerfHarness}=await import('/src/perf/harness.ts');installPerfHarness(sc.sys.game);window.__perf.prepare({scenario:'chase',enemies:0,seed:710});window.__perf.advance(30);
  const {default:store}=await import('/src/store/index.ts');const a=await import('/src/store/gameReducer.ts');store.dispatch(a.godModeAscend('Cleric'));store.dispatch(a.setCurrentArea('town'));for(let i=0;i<6;i++)store.dispatch(a.equipAbility(i,null));store.dispatch(a.addScroll('Verdict',1));store.dispatch(a.readScroll('Verdict',1));store.dispatch(a.setCurrentArea('combat'));store.dispatch(a.updateStats({magic_power:100,critical_chance:0}));
  const p=sc.player;p.body.reset(336,176);p.idle();p.attack=()=>{};p.resource.setValue(p.resource.stats.max);p.resource.tick.paused=true;
  const e=sc.spawnEnemy('baby-ghoul',{x:p.x+145,y:p.y});window.target=e;e.health.stats.max=10000;e.health.setValue(10000);e.base_stats.speed=0;e.stats.speed=0;e.base_stats.damage=0;e.stats.damage=0;e.aggro_radius=0;e.base_stats.range=0;e.stats.range=0;
  const s=p.spells.find(s=>s.spellType==='Verdict');window.v=s;const baseHit=e.hit.bind(e);window.hits=[];e.hit=params=>{hits.push(params);baseHit(params)};sc.selected=null;window.__perf.advance(1);
  const r=document.querySelector('canvas').getBoundingClientRect();window.point=o=>({x:r.left+o.x/sc.scale.width*r.width,y:r.top+o.y/sc.scale.height*r.height});
  return {class:store.getState().game.ascension,loadout:store.getState().game.abilityLoadout,resource:p.resource.getValue(),s:s&&{duration:s.duration,castTime:s.castTime,cooldown:s.cooldown,button:{x:s.button.sprite.x,y:s.button.sprite.y},ready:s.checkReady()},canvas:{x:r.x,y:r.y,w:r.width,h:r.height},scale:{w:sc.scale.width,h:sc.scale.height},position:point(s.button.sprite)};
 }));
 const pos=await page.evaluate(()=>point(v.button.sprite));await page.touchscreen.tap(pos.x,pos.y);console.log('tap',await page.evaluate(()=>{__perf.advance(1);return {state:sc.player.casting.isCasting(),hits,health:target.health.getValue()}}));
 await page.evaluate(()=>__perf.advance(47));console.log('impact',await page.evaluate(()=>({state:sc.player.casting.isCasting(),hits,health:target.health.getValue(),stunned:target.banes.stunned,graphic:!!v.impactGraphic,resource:sc.player.resource.getValue()})));await page.screenshot({path:'/workspace/verdict710-evidence/smoke.png',scale:'css'});
 await page.evaluate(()=>__perf.advance(30));console.log('cleanup',await page.evaluate(()=>({graphic:!!v.impactGraphic,tween:!!v.impactTween})));await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});

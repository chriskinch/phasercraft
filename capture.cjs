const {chromium,devices}=require('/workspace/phasercraft-712/node_modules/playwright');
const fs=require('node:fs'),assert=require('node:assert/strict');
const label=process.argv[2]||'after',after=label==='after',dir='/workspace/owned-slows763-evidence/'+label;
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox','--enable-unsafe-swiftshader']});const page=await browser.newPage({...devices['Pixel 7 landscape']});page.setDefaultTimeout(60000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:'+(after?8116:8114));await page.evaluate(async()=>{const {readSettings,writeSettings}=await import('/src/services/settingsStorage.ts');writeSettings({...readSettings(),godMode:true,startLocation:'combat',sfxVolume:0});});await page.reload();
 await page.getByRole('button',{name:'Start',exact:true}).tap();await page.getByRole('button',{name:'Select',exact:true}).first().tap();await page.getByRole('button',{name:'Mage',exact:true}).tap();
 await page.waitForFunction(()=>{const el=document.getElementById('phaser-game');let f=el?.[Object.keys(el).find(k=>k.startsWith('__reactFiber'))];for(;f;f=f.return)for(let h=f.memoizedState;h;h=h.next){const g=h.memoizedState?.current;if(g?.scene?.isActive('BiomeScene')){window.sc=g.scene.getScene('BiomeScene');return !!window.sc.player;}}return false;},null,{timeout:60000});
 const initial=await page.evaluate(async after=>{
  const {installPerfHarness}=await import('/src/perf/harness.ts');installPerfHarness(sc.sys.game);window.__perf.prepare({scenario:'chase',enemies:0,seed:763});__perf.advance(30);
  const {default:store}=await import('/src/store/index.ts');window.store=store;window.actions=await import('/src/store/gameReducer.ts');window.baneStats=await import('/src/lib/playerBaneStats.ts');
  window.p=sc.player;p.body.reset(336,176);p.idle();p.attack=()=>{};p.goToRange=()=>{};p.resource.tick.paused=true;
  const caption=document.createElement('div');caption.id='test-caption';Object.assign(caption.style,{position:'fixed',top:'48px',left:'8px',background:'#000c',color:'#fff',font:'12px monospace',padding:'4px',pointerEvents:'none',zIndex:99999});document.body.append(caption);
  window.caption=text=>document.getElementById('test-caption').textContent='Test overlay · '+text;
  window.screenPoint=(x,y)=>{const r=document.querySelector('canvas').getBoundingClientRect(),cam=sc.cameras.main;return{x:r.left+((x-cam.worldView.x)*cam.zoom+cam.x)/sc.scale.width*r.width,y:r.top+((y-cam.worldView.y)*cam.zoom+cam.y)/sc.scale.height*r.height}};
  window.read=()=>({speed:p.effectiveStats.speed,previewSpeed:baneStats.modifyBaneStats(store.getState().game.stats,baneStats.currentPlayerBaneModifiers()).speed,defence:store.getState().game.stats.defence,rawSpeed:store.getState().game.stats.speed,hud:store.getState().game.playerBanes.map(x=>({...x,remaining:x.expiresAt-sc.time.now})),velocity:p.body.speed,position:[p.x,p.y],hasSlow:p.banes.has('slow')});
  window.owner={};window.otherOwner={};
  window.addOwned=(source=owner,durationMs=8000,amount=.15)=>p.banes.applyOwnedSlow(source,{durationMs,speed:speed=>-speed*amount});
  const boon=sc.add.zone(0,0,1,1);Object.assign(boon,{name:'fixture-defence',duration:8,value:{defence:100}});p.boons.addEffect(boon);window.boon=boon;
  if(after)addOwned();p.banes.apply({kind:'slow',durationMs:3000,stats:{speed:speed=>-speed*.4}});__perf.advance(1);
  return{character:store.getState().game.character,profile:{width:innerWidth,height:innerHeight},state:read(),ownsAPI:typeof p.banes.applyOwnedSlow==='function'};
 },after);
 assert.equal(initial.character,'Mage');assert.equal(initial.ownsAPI,after);assert.equal(initial.state.speed,60);assert.equal(initial.state.previewSpeed,60);assert.equal(initial.state.defence,120);assert.equal(initial.state.hud.length,1);
 const advance=async frames=>{for(let i=0;i<frames;i+=10)await page.evaluate(n=>__perf.advance(n),Math.min(10,frames-i));};
 const capture=async(name,text)=>{await page.evaluate(t=>caption(t),text);await page.screenshot({path:dir+'/'+name+'.png',scale:'css'});};
 const move=async()=>{const point=await page.evaluate(()=>{p.body.reset(336,176);p.idle();return screenPoint(336,270)});await page.touchscreen.tap(point.x,point.y);await advance(2);};
 const results={initial};await move();results.legacy=await page.evaluate(()=>read());assert.ok(Math.abs(results.legacy.velocity-60)<.01);await capture('legacy','Legacy 40% slow · speed60 · one SLOW indicator · defence120');
 await page.evaluate(()=>p.idle());await advance(195);results.fallback=await page.evaluate(()=>read());assert.equal(results.fallback.speed,after?85:100);assert.equal(results.fallback.previewSpeed,after?85:100);assert.equal(results.fallback.hud.length,after?1:0);assert.equal(results.fallback.defence,120);
 await move();results.fallbackMovement=await page.evaluate(()=>read());assert.ok(Math.abs(results.fallbackMovement.velocity-(after?85:100))<.01);await capture('fallback',after?'Owned15% survives hostile expiry · speed85 · defence120':'Legacy slow expired · speed100 · defence120');
 await page.evaluate(()=>{p.idle();p.banes.expire('slow')});results.cleanse=await page.evaluate(()=>read());assert.equal(results.cleanse.speed,100);assert.equal(results.cleanse.previewSpeed,100);assert.equal(results.cleanse.defence,120);assert.equal(results.cleanse.hasSlow,false);assert.equal(results.cleanse.hud.length,0);await capture('cleanse','Slow cleanse · speed100 · defence120 retained');
 if(after){
  await page.evaluate(()=>{addOwned(owner,1000);addOwned(otherOwner,4000,.25);addOwned(owner,5000);});await advance(80);results.refresh=await page.evaluate(()=>read());assert.equal(results.refresh.speed,75);assert.equal(results.refresh.hud.length,1);
  await page.evaluate(()=>p.banes.removeOwnedSlow(otherOwner));results.removeOwner=await page.evaluate(()=>read());assert.equal(results.removeOwner.speed,85);assert.equal(results.removeOwner.hud.length,1);
  await page.evaluate(()=>{p.banes.apply({kind:'slow',durationMs:1000,stats:{speed:s=>-s*.4}});});results.reverse=await page.evaluate(()=>read());assert.equal(results.reverse.speed,60);assert.equal(results.reverse.hud.length,1);await advance(70);results.reverseExpiry=await page.evaluate(()=>read());assert.equal(results.reverseExpiry.speed,85);
  await page.evaluate(()=>p.banes.expire('slow'));await advance(330);results.noResurrection=await page.evaluate(()=>read());assert.equal(results.noResurrection.speed,100);assert.equal(results.noResurrection.hasSlow,false);assert.equal(results.noResurrection.hud.length,0);
  await page.evaluate(()=>{addOwned();p.banes.apply({kind:'slow'});sc.scene.stop();sc.sys.game.step(0,16.6667);});results.shutdown=await page.evaluate(()=>({active:sc.sys.isActive(),hasSlow:p.banes.has('slow'),hud:store.getState().game.playerBanes,modifiers:baneStats.currentPlayerBaneModifiers()}));assert.equal(results.shutdown.active,false);assert.equal(results.shutdown.hasSlow,false);assert.equal(results.shutdown.hud.length,0);assert.equal(results.shutdown.modifiers.length,0);
 }
 results.errors=errors;assert.deepEqual(errors,[]);fs.writeFileSync(dir+'/results.json',JSON.stringify(results,null,2));await browser.close();console.log('PASS',label,JSON.stringify({legacy:results.legacy.speed,fallback:results.fallback.speed,cleanse:results.cleanse.speed,defence:results.cleanse.defence,errors}));
})().catch(e=>{console.error(e);process.exit(1)});

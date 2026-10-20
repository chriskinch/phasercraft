const {chromium,devices}=require('/workspace/phasercraft-81/node_modules/playwright');
const fs=require('node:fs'),assert=require('node:assert/strict');
const label=process.argv[2]||'after',after=label==='after',dir='/workspace/shatter711-evidence/'+label;
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox','--enable-unsafe-swiftshader']});const context=await browser.newContext({...devices['Pixel 7 landscape']});const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:'+(after?8113:8112));await page.evaluate(async()=>{const {readSettings,writeSettings}=await import('/src/services/settingsStorage.ts');writeSettings({...readSettings(),godMode:true,startLocation:'combat',sfxVolume:0});});await page.reload();
 await page.getByRole('button',{name:'New Game',exact:true}).tap();await page.getByRole('button',{name:'Select',exact:true}).first().tap();await page.getByRole('button',{name:'Mage',exact:true}).tap();
 await page.waitForFunction(()=>{const el=document.getElementById('phaser-game');let f=el?.[Object.keys(el).find(k=>k.startsWith('__reactFiber'))];for(;f;f=f.return)for(let h=f.memoizedState;h;h=h.next){const g=h.memoizedState?.current;if(g?.scene?.isActive('BiomeScene')){window.sc=g.scene.getScene('BiomeScene');return !!window.sc.player;}}return false;},null,{timeout:60000});
 const initial=await page.evaluate(async after=>{
  const {installPerfHarness}=await import('/src/perf/harness.ts');installPerfHarness(sc.sys.game);window.__perf.prepare({scenario:'chase',enemies:0,seed:711});window.__perf.advance(30);
  const {default:store}=await import('/src/store/index.ts');window.store=store;window.actions=await import('/src/store/gameReducer.ts');const a=actions;
  store.dispatch(a.godModeAscend('Mage'));store.dispatch(a.setCurrentArea('town'));for(let i=0;i<5;i++)store.dispatch(a.equipAbility(i,null));
  if(after){store.dispatch(a.addScroll('Shatter',1));store.dispatch(a.readScroll('Shatter',1));}
  store.dispatch(a.setCurrentArea('combat'));store.dispatch(a.setStats({...store.getState().game.stats,magic_power:100,critical_chance:0}));
  const p=sc.player;p.body.reset(336,176);p.idle();p.attack=()=>{};p.goToRange=()=>{};p.resource.tick.paused=true;window.v=p.spells.find(s=>s.spellType==='Shatter');
  const caption=document.createElement('div');caption.id='test-caption';Object.assign(caption.style,{position:'fixed',top:'48px',left:'8px',background:'#000c',color:'#fff',font:'12px monospace',padding:'4px',pointerEvents:'none',zIndex:99999});document.body.append(caption);
  window.setup=({slow=false,stun=false,empty=false,preservePrime=false,slowDuration=10,kindSlow=false}={})=>{
   if(!preservePrime)p.casting.cancelAll();sc.enemies.getChildren().forEach(e=>e.despawn());sc.selected=null;p.body.reset(336,176);p.idle();p.resource.setValue(p.resource.stats.max);window.hits=[];
   if(empty){window.target=null;return;}
   const e=sc.spawnEnemy('baby-ghoul',{x:521,y:176});window.target=e;
   e.health.stats.max=10000;e.health.setValue(10000);e.base_stats.speed=100;e.stats.speed=100;e.base_stats.damage=0;e.stats.damage=0;e.aggro_radius=0;e.base_stats.range=0;e.stats.range=0;e.update=()=>{};e.body.setVelocity(0,0);
   const adjust=e.health.adjustValue.bind(e.health);e.health.adjustValue=(amount,type,crit)=>{if(amount<0)hits.push({power:-amount,type,crit});return adjust(amount,type,crit)};
   const fixture=(name,props)=>{const z=sc.add.zone(0,0,1,1);Object.assign(z,{name,duration:10,value:{},...props});e.banes.addEffect(z);return z};window.fixture=fixture;
   if(slow)fixture('fixture-slow',{cc:'slow',duration:slowDuration,value:{speed:base=>base*-.5}});
   if(kindSlow)fixture('fixture-kind-slow',{kind:'slow',value:{speed:base=>base*-.25}});
   if(stun)fixture('fixture-stun',{stun:true,cc:'stun'});
   __perf.advance(1);
  };
  window.readState=()=>({resource:p.resource.getValue(),resourceType:p.resource.name,casting:p.casting.isCasting(),primed:p.casting.isPrimed(),hits:JSON.parse(JSON.stringify(hits)),health:target?.health.getValue(),stunned:target?.banes.stunned,slow:target?.banes.hasSlow?.(),speed:target?.stats.speed,level:v?.level,cooldown:v?.cooldown,ready:v?.checkReady(),projectiles:sc.children.list.filter(x=>x.constructor.name==='Projectile').length,tint:target?.monster.tintTopLeft});
  window.caption=text=>{document.getElementById('test-caption').textContent='Test overlay · '+text;};
  window.screenPoint=(x,y,world=false)=>{const r=document.querySelector('canvas').getBoundingClientRect(),cam=sc.cameras.main;return {x:r.left+((world?(x-cam.worldView.x)*cam.zoom+cam.x:x)/sc.scale.width)*r.width,y:r.top+((world?(y-cam.worldView.y)*cam.zoom+cam.y:y)/sc.scale.height)*r.height};};
  setup({slow:true});return {ascension:store.getState().game.ascension,stats:store.getState().game.stats,hasShatter:!!v,dimensions:{width:innerWidth,height:innerHeight},resourceType:p.resource.name,resourceMax:p.resource.stats.max};
 },after);
 const tapSpell=async()=>{if(after){const p=await page.evaluate(()=>screenPoint(v.button.sprite.x,v.button.sprite.y));await page.touchscreen.tap(p.x,p.y);}await page.evaluate(()=>__perf.advance(1));};
 const advance=async frames=>{for(let i=0;i<frames;i+=10)await page.evaluate(n=>__perf.advance(n),Math.min(10,frames-i));};
 const capture=async(name,text)=>{await page.evaluate(t=>caption(t),text);await page.screenshot({path:dir+'/'+name+'.png',scale:'css'});};
 console.log('initialized');const results={initial};
 await page.evaluate(()=>{setup();window.frost=sc.player.createSpell('Frostbolt',1,1);frost.target=target;frost.effect(target);frost.effect(target);hits.length=0;});
 console.log('frost applied');results.frostBefore=await page.evaluate(()=>readState());assert.equal(results.frostBefore.slow,true);assert.equal(results.frostBefore.speed,50);assert.equal(results.frostBefore.tint,0x9999ff);
 await tapSpell();await advance(40);console.log('impact');results.frostAfter=await page.evaluate(()=>readState());assert.equal(results.frostAfter.hits[0].power,135);assert.equal(results.frostAfter.slow,false);assert.equal(results.frostAfter.speed,100);assert.equal(results.frostAfter.tint,0xffffff);
 await page.evaluate(()=>target.monster.setTint(0xaa66cc));await advance(400);console.log('old expiry passed');results.frostDelayed=await page.evaluate(()=>readState());assert.equal(results.frostDelayed.tint,0xaa66cc);assert.equal(results.frostDelayed.speed,100);
 await page.evaluate(()=>setup());await tapSpell();await advance(5);await page.evaluate(()=>{target.body.reset(521,230);fixture('late-slow',{cc:'slow',value:{speed:b=>b*-.5}});});await advance(45);console.log('moving/late slow passed');results.homingLateSlow=await page.evaluate(()=>readState());assert.equal(results.homingLateSlow.hits[0].power,135);assert.equal(results.homingLateSlow.slow,false);assert.equal(results.homingLateSlow.projectiles,0);
 await advance(100);await page.evaluate(()=>setup());await tapSpell();await advance(3);console.log('shutdown prepare');results.inFlight=await page.evaluate(()=>readState());assert.equal(results.inFlight.projectiles,1);await page.evaluate(()=>{sc.scene.stop();sc.sys.game.step(0,16.6667);});console.log('scene stopped');results.shutdown=await page.evaluate(()=>({active:sc.sys.isActive(),projectiles:sc.children.list.filter(x=>x.constructor.name==='Projectile').length}));assert.equal(results.shutdown.active,false);assert.equal(results.shutdown.projectiles,0);assert.deepEqual(errors,[]);
 fs.writeFileSync(dir+'/runtime-extra.json',JSON.stringify({...results,errors},null,2));await browser.close();console.log('PASS real Frostbolt recast consumption, no delayed tint wipe, moving homing target, late slow, scene shutdown');
})().catch(e=>{console.error(e);process.exit(1)});

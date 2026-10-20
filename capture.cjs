const {chromium,devices}=require('/workspace/phasercraft-81/node_modules/playwright');
const fs=require('node:fs'),assert=require('node:assert/strict');
const label=process.argv[2]||'after',after=label==='after',dir='/workspace/verdict710-evidence/'+label;
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox','--enable-unsafe-swiftshader']});const context=await browser.newContext({...devices['Pixel 7 landscape']});const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:'+(after?8111:8110));await page.evaluate(async()=>{const {readSettings,writeSettings}=await import('/src/services/settingsStorage.ts');writeSettings({...readSettings(),godMode:true,startLocation:'combat',sfxVolume:0});});await page.reload();
 await page.getByRole('button',{name:'New Game',exact:true}).tap();await page.getByRole('button',{name:'Select',exact:true}).first().tap();await page.getByRole('button',{name:'Warrior',exact:true}).tap();
 await page.waitForFunction(()=>{const el=document.getElementById('phaser-game');let f=el?.[Object.keys(el).find(k=>k.startsWith('__reactFiber'))];for(;f;f=f.return)for(let h=f.memoizedState;h;h=h.next){const g=h.memoizedState?.current;if(g?.scene?.isActive('BiomeScene')){window.sc=g.scene.getScene('BiomeScene');return !!window.sc.player;}}return false;},null,{timeout:60000});
 const initial=await page.evaluate(async after=>{
  const {installPerfHarness}=await import('/src/perf/harness.ts');installPerfHarness(sc.sys.game);window.__perf.prepare({scenario:'chase',enemies:0,seed:710});window.__perf.advance(30);
  const {default:store}=await import('/src/store/index.ts');window.store=store;window.actions=await import('/src/store/gameReducer.ts');const a=actions;
  store.dispatch(a.godModeAscend('Cleric'));store.dispatch(a.setCurrentArea('town'));for(let i=0;i<5;i++)store.dispatch(a.equipAbility(i,null));
  if(after){store.dispatch(a.addScroll('Verdict',1));store.dispatch(a.readScroll('Verdict',1));}
  store.dispatch(a.setCurrentArea('combat'));store.dispatch(a.setStats({...store.getState().game.stats,magic_power:100,critical_chance:0}));
  const p=sc.player;p.body.reset(336,176);p.idle();p.attack=()=>{};p.resource.tick.paused=true;window.v=p.spells.find(s=>s.spellType==='Verdict');
  const caption=document.createElement('div');caption.id='verdict-test-caption';Object.assign(caption.style,{position:'fixed',top:'48px',left:'8px',background:'#000c',color:'#fff',font:'12px monospace',padding:'4px',pointerEvents:'none',zIndex:99999});document.body.append(caption);
  window.setup=({boss=false,weak=false,empty=false,preservePrime=false}={})=>{
   if(!preservePrime)p.casting.cancelAll();sc.enemies.getChildren().forEach(e=>e.despawn());sc.selected=null;p.body.reset(336,176);p.idle();p.resource.setValue(p.resource.stats.max);window.hits=[];
   if(empty){window.target=null;return;}
   const e=boss?sc.spawnMiniboss('baby-ghoul',{x:481,y:176}):sc.spawnEnemy('baby-ghoul',{x:481,y:176});window.target=e;
   e.health.stats.max=10000;e.health.setValue(10000);e.base_stats.speed=0;e.stats.speed=0;e.base_stats.damage=0;e.stats.damage=0;e.aggro_radius=0;e.base_stats.range=0;e.stats.range=0;
   const hit=e.hit.bind(e);e.hit=params=>{hits.push(params);hit(params)};
   if(weak){const effect=sc.add.zone(0,0,1,1);Object.assign(effect,{name:'fixture-weaken',kind:'weaken',duration:10,value:{}});e.banes.addEffect(effect);e.monster.setTint(0xaa66cc);}
   __perf.advance(1);
  };
  window.readState=()=>({resource:p.resource.getValue(),resourceType:p.resource.name,casting:p.casting.isCasting(),primed:p.casting.isPrimed(),hits:JSON.parse(JSON.stringify(hits)),health:target?.health.getValue(),stunned:target?.banes.stunned,weak:target?.banes.hasKind?.('weaken'),duration:v?.duration,level:v?.level,cooldown:v?.cooldown,ready:v?.checkReady(),graphic:!!v?.impactGraphic,tween:!!v?.impactTween});
  window.caption=text=>{document.getElementById('verdict-test-caption').textContent='Test overlay · '+text;};
  window.screenPoint=(x,y,world=false)=>{const r=document.querySelector('canvas').getBoundingClientRect(),cam=sc.cameras.main;return {x:r.left+((world?(x-cam.worldView.x)*cam.zoom+cam.x:x)/sc.scale.width)*r.width,y:r.top+((world?(y-cam.worldView.y)*cam.zoom+cam.y:y)/sc.scale.height)*r.height};};
  setup();return {ascension:store.getState().game.ascension,stats:store.getState().game.stats,hasVerdict:!!v,dimensions:{width:innerWidth,height:innerHeight},resourceType:p.resource.name,resourceMax:p.resource.stats.max};
 },after);
 const tapSpell=async()=>{if(after){const p=await page.evaluate(()=>screenPoint(v.button.sprite.x,v.button.sprite.y));await page.touchscreen.tap(p.x,p.y);}await page.evaluate(()=>__perf.advance(1));};
 const advance=frames=>page.evaluate(n=>__perf.advance(n),frames);
 const capture=async(name,text)=>{await page.evaluate(t=>caption(t),text);await page.screenshot({path:dir+'/'+name+'.png',scale:'css'});};
 const results={initial,cast:[]};await tapSpell();
 for(let i=0;i<=40;i++){
  if(i)await advance(3);const state=await page.evaluate(()=>readState());results.cast.push(state);await capture('cast-frame-'+String(i).padStart(3,'0'),after?`Verdict · ${(i*.05).toFixed(2)}s · ${state.hits.length?'impact landed':'wind-up'}`:`Verdict · ${(i*.05).toFixed(2)}s · unavailable on base`);
  if(i===8)await capture('windup',after?'Verdict L1 · wind-up · no damage or cost yet':'Verdict unavailable · same Paladin fixture');
  if(i===16)await capture('impact',after?'Verdict L1 · 250 magic damage · 1s stun':'Verdict unavailable · same Paladin fixture');
 }
 if(after){assert.equal(results.cast[8].casting,true);assert.equal(results.cast[8].hits.length,0);assert.equal(results.cast[8].resource,initial.resourceMax);assert.deepEqual(results.cast[16].hits,[{power:250,type:'magic',crit:false}]);assert.equal(results.cast[16].resource,initial.resourceMax-60);assert.equal(results.cast[16].stunned,true);assert.equal(results.cast.at(-1).stunned,false);assert.equal(results.cast.at(-1).graphic,false);assert.equal(results.cast.at(-1).tween,false);}
 if(after){
  await advance(400);await page.evaluate(()=>setup({boss:true}));await tapSpell();await advance(46);results.bossImpact=await page.evaluate(()=>readState());await advance(26);results.bossAfterHalf=await page.evaluate(()=>readState());assert.equal(results.bossImpact.stunned,true);assert.equal(results.bossAfterHalf.stunned,true);await advance(8);results.bossExpired=await page.evaluate(()=>readState());assert.equal(results.bossExpired.stunned,false);
  await advance(400);await page.evaluate(()=>setup({weak:true}));await tapSpell();await advance(47);results.weaken=await page.evaluate(()=>readState());assert.equal(results.weaken.weak,true);assert.equal(results.weaken.hits[0].power,325);await capture('weaken','Verdict L1 · weaken tag · 325 damage (+30%)');
  await advance(400);await page.evaluate(()=>{store.dispatch(actions.addScroll('Verdict',3));store.dispatch(actions.readScroll('Verdict',3));setup();});await tapSpell();await advance(47);results.level3=await page.evaluate(()=>readState());assert.equal(results.level3.hits[0].power,450);assert.equal(results.level3.duration,1.5);assert.equal(results.level3.cooldown,6);
  await advance(400);await page.evaluate(()=>setup());await tapSpell();await advance(20);const floor=await page.evaluate(()=>screenPoint(285,235));await page.touchscreen.tap(floor.x,floor.y);await advance(60);results.interrupt=await page.evaluate(()=>readState());assert.equal(results.interrupt.hits.length,0);assert.equal(results.interrupt.resource,initial.resourceMax);assert.equal(results.interrupt.ready,true);
  await page.evaluate(()=>setup({empty:true}));await tapSpell();results.primed=await page.evaluate(()=>readState());assert.equal(results.primed.primed,true);await page.evaluate(()=>setup({preservePrime:true}));const enemyPoint=await page.evaluate(()=>screenPoint(target.x,target.y-10,true));await page.touchscreen.tap(enemyPoint.x,enemyPoint.y);await advance(48);results.targetTap=await page.evaluate(()=>readState());assert.equal(results.targetTap.hits.length,1);assert.equal(results.targetTap.primed,false);
 }
 await page.evaluate(async()=>{sc.player.casting.cancelAll();if(v){store.dispatch(actions.addScroll('Verdict',1));}store.dispatch(actions.toggleUi('abilities'));document.getElementById('verdict-test-caption').style.display='none';});
 await page.getByTestId('ability-card').waitFor();
 if(after){const card=page.getByTestId('ability-card');await card.getByRole('heading',{name:'Verdict',exact:true}).waitFor();results.abilityCard=await card.innerText();assert.ok(results.abilityCard.includes('1.5'));assert.ok(results.abilityCard.includes('60'));assert.ok(results.abilityCard.includes('300'));}
 await page.screenshot({path:dir+'/abilities.png',scale:'css'});results.errors=errors;assert.deepEqual(errors,[]);fs.writeFileSync(dir+'/results.json',JSON.stringify(results,null,2));await browser.close();console.log('PASS',label,JSON.stringify({hasVerdict:initial.hasVerdict,resource:initial.resourceType,castFrames:results.cast.length,abilityCard:results.abilityCard,errors}));
})().catch(e=>{console.error(e);process.exit(1)});

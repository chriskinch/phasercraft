const {chromium,devices}=require('/workspace/phasercraft-81/node_modules/playwright');
const fs=require('node:fs'),assert=require('node:assert/strict');
const label=process.argv[2]||'after',after=label==='after',dir='/workspace/shatter711-instant-evidence/'+label;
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
 assert.equal(initial.ascension?.class,'wizard');assert.equal(initial.hasShatter,after);const results={initial,cast:[]};await tapSpell();
 for(let i=0;i<=30;i++){
  if(i)await advance(2);const state=await page.evaluate(()=>readState());results.cast.push(state);await capture('cast-frame-'+String(i).padStart(3,'0'),after?`Shatter L1 · ${(i/30).toFixed(2)}s · ${state.hits.length?'135 damage / slow consumed':'ready'}`:`Shatter · ${(i/30).toFixed(2)}s · unavailable on base`);
  if(i===0)await capture('instant',after?'Shatter L1 · immediate 135 damage · no projectile':'Shatter unavailable · same Wizard fixture');
  if(i===16)await capture('impact',after?'Shatter L1 · 135 magic damage · slow consumed':'Shatter unavailable · same slowed enemy');
 }
 fs.writeFileSync(dir+'/cast-debug.json',JSON.stringify(results,null,2));
 if(after){assert.equal(results.cast[0].hits.length,1);assert.equal(results.cast[0].projectiles,0);assert.equal(results.cast[0].slow,false);assert.equal(results.cast[0].resource,initial.resourceMax-45);assert.deepEqual(results.cast[16].hits,[{power:135,type:'magic',crit:false}]);assert.equal(results.cast[16].resource,initial.resourceMax-45);assert.equal(results.cast[16].slow,false);assert.equal(results.cast[16].speed,100);assert.equal(results.cast.at(-1).projectiles,0);
  results.scenarios={};const scenario=async(name,opts,expected,stunned=false)=>{await advance(100);await page.evaluate(opts=>setup(opts),opts);await tapSpell();await advance(40);const state=await page.evaluate(()=>readState());results.scenarios[name]=state;assert.equal(state.hits.length,1);assert.ok(Math.abs(state.hits[0].power-expected)<1e-8,name);assert.equal(state.slow,false,name);assert.equal(state.stunned,stunned,name);return state;};
  await scenario('plain',{},90);await scenario('stun',{stun:true},135,true);await scenario('both',{slow:true,kindSlow:true,stun:true},135,true);await advance(100);await page.evaluate(()=>setup({slow:true,slowDuration:.15}));await advance(20);await tapSpell();results.scenarios.expiredBeforeCast=await page.evaluate(()=>readState());assert.equal(results.scenarios.expiredBeforeCast.hits[0].power,90);
  await advance(100);await page.evaluate(()=>{setup({slow:true});fixture('fixture-root',{cc:'root'});});await tapSpell();await advance(40);results.scenarios.root=await page.evaluate(()=>({state:readState(),preserved:target.banes.getChildren().some(x=>x.cc==='root')}));assert.equal(results.scenarios.root.preserved,true);
  await advance(100);await page.evaluate(()=>{store.dispatch(actions.addScroll('Shatter',2));store.dispatch(actions.readScroll('Shatter',2));});await scenario('level2',{slow:true},194.4);
  await advance(100);await page.evaluate(()=>{store.dispatch(actions.addScroll('Shatter',3));store.dispatch(actions.readScroll('Shatter',3));});await scenario('level3',{slow:true},275.4);assert.equal(results.scenarios.level3.cooldown,1);
  await advance(100);await page.evaluate(()=>setup({empty:true}));await tapSpell();results.primed=await page.evaluate(()=>readState());assert.equal(results.primed.primed,true);await page.evaluate(()=>setup({preservePrime:true}));const point=await page.evaluate(()=>screenPoint(target.x,target.y-10,true));await page.touchscreen.tap(point.x,point.y);results.targetTap=await page.evaluate(()=>({...readState(),effectPosition:[v.x,v.y],targetPosition:[target.x,target.y]}));assert.equal(results.targetTap.hits.length,1);assert.deepEqual(results.targetTap.effectPosition,results.targetTap.targetPosition);assert.equal(results.targetTap.projectiles,0);
 }
 await page.evaluate(()=>{sc.player.casting.cancelAll();store.dispatch(actions.toggleUi('abilities'));document.getElementById('test-caption').style.display='none';});if(after)await page.getByTestId('ability-card').waitFor();else await page.getByRole('button',{name:'Abilities',exact:true}).waitFor();
 if(after){const card=page.getByTestId('ability-card');await card.getByRole('heading',{name:'Shatter',exact:true}).waitFor();results.abilityCard=await card.innerText();assert.ok(results.abilityCard.includes('45'));assert.ok(results.abilityCard.includes('250'));}
 await page.screenshot({path:dir+'/abilities.png',scale:'css'});results.errors=errors;assert.deepEqual(errors,[]);fs.writeFileSync(dir+'/results.json',JSON.stringify(results,null,2));await browser.close();console.log('PASS',label,JSON.stringify({hasShatter:initial.hasShatter,resource:initial.resourceType,castFrames:results.cast.length,abilityCard:results.abilityCard,errors}));
})().catch(e=>{console.error(e);process.exit(1)});

const {chromium,devices}=require('/workspace/phasercraft-81/node_modules/playwright');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const label=process.argv[2]||'before', after=label==='after';
const phaseFilter=process.argv[3];
const dir=`/workspace/cc108-evidence/${label}`;
(async()=>{
  const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox','--enable-unsafe-swiftshader']});
  const context=await browser.newContext({...devices['Pixel 7 landscape']});
  const page=await context.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${after?8109:8108}`);
  await page.evaluate(async()=>{
    const {readSettings,writeSettings}=await import('/src/services/settingsStorage.ts');
    writeSettings({...readSettings(),godMode:true,startLocation:'combat',sfxVolume:0});
  });
  await page.reload();
  await page.getByRole('button',{name:'New Game',exact:true}).tap();
  await page.getByRole('button',{name:'Select',exact:true}).first().tap();
  await page.getByRole('button',{name:'Ranger',exact:true}).tap();
  await page.waitForFunction(()=>{
    const el=document.getElementById('phaser-game');
    let f=el?.[Object.keys(el).find(k=>k.startsWith('__reactFiber'))];
    for(;f;f=f.return)for(let h=f.memoizedState;h;h=h.next){
      const g=h.memoizedState?.current;
      if(g?.scene?.isActive('BiomeScene')){window.ccScene=g.scene.getScene('BiomeScene');return !!window.ccScene.player;}
    }
    return false;
  },null,{timeout:60000});
  await page.evaluate(async()=>{
    const {installPerfHarness}=await import('/src/perf/harness.ts');
    installPerfHarness(window.ccScene.sys.game);
    window.__perf.prepare({scenario:'chase',enemies:0,seed:108});window.__perf.advance(30);
    const caption=document.createElement('div');caption.id='cc-test-caption';
    Object.assign(caption.style,{position:'fixed',top:'52px',left:'8px',background:'#000c',color:'white',font:'12px monospace',padding:'5px',zIndex:'99999',pointerEvents:'none'});
    document.body.append(caption);
    window.extraSpells=[];
    window.setupCC=(kind)=>{
      const sc=window.ccScene,p=sc.player;
      window.extraSpells.forEach(s=>p.removeSpell(s));window.extraSpells=[];
      sc.enemies.getChildren().forEach(e=>e.despawn());
      p.body.reset(336,176);p.idle();
      const normal=sc.spawnEnemy('baby-ghoul',{x:p.x-150,y:p.y});
      const boss=sc.spawnMiniboss('baby-ghoul',{x:p.x+190,y:p.y});
      for(const e of[normal,boss]){
        e.health.stats.max=20000;e.health.setValue(20000);
        e.aggro_radius=1000;e.base_stats.damage=0;e.stats.damage=0;
        e.base_stats.range=0;e.stats.range=0;
      }
      const make=(type,slot=1)=>{const s=p.createSpell(type,slot,1);window.extraSpells.push(s);return s;};
      window.ccTargets={normal,boss};window.ccKind=kind;window.ccSpell=null;
      if(kind==='slow')for(const e of[normal,boss]){const s=make('Frostbolt');s.target=e;s.effect(e);}
      if(kind==='stun'){
        const s=make('BattleStomp');window.ccSpell=s;
        normal.banes.addEffect(s);boss.banes.addEffect(s);
      }
      if(kind==='root'){
        const s=p.spells.find(s=>s.spellType==='SnareTrap');window.ccSpell=s;
        s.triggerTrap(normal);s.triggerTrap(boss);
      }
      if(kind==='siphon'){
        const s=make('SiphonSoul',3);window.ccSpell=s;s.castSpell(boss);
      }
    };
    window.readCC=(seconds)=>{
      const sc=window.ccScene;
      const entity=e=>({x:e.x,y:e.y,speed:e.stats.speed,baseSpeed:e.base_stats.speed,stunned:e.banes.stunned,rooted:e.body.maxVelocity.x===0,tint:e.monster.tintTopLeft,health:e.health.getValue()});
      const normal=entity(window.ccTargets.normal),boss=entity(window.ccTargets.boss),s=window.ccSpell;
      const state={seconds,normal,boss,playerRooted:sc.player.body.maxVelocity.x===0,
        channel:s?.channelDuration,channelTimer:s?.durationAnimationTimer?.delay,emitting:s?.emitter?.emitting,
        sharedDuration:s?.duration};
      if(s?.emitter&&s.gravityWell){
        const em=s.emitter,well=s.gravityWell,centre=sc.player.centre();
        state.particles={followsBoss:em.follow===window.ccTargets.boss,
          sourceX:em.x+(em.follow?em.follow.x+em.followOffset.x:0),
          sourceY:em.y+(em.follow?em.follow.y+em.followOffset.y:0),
          destinationX:em.x+well.x,destinationY:em.y+well.y,
          playerX:centre.x,playerY:centre.y};
      }
      const describe=e=>window.ccKind==='slow'?`${Math.round(e.speed/e.baseSpeed*100)}% speed`:(window.ccKind==='stun'?(e.stunned?'stunned':'free'):(e.rooted?'rooted':'free'));
      caption.textContent=`Test overlay: ${window.ccKind} · ${seconds.toFixed(1)}s | enemy ${describe(normal)} | miniboss ${describe(boss)}`;
      return state;
    };
  });
  const results=phaseFilter&&fs.existsSync(`${dir}/results.json`)?JSON.parse(fs.readFileSync(`${dir}/results.json`)):{};
  for(const [kind,steps,checkpoint] of [['slow',75,36],['stun',20,10],['root',65,32],['siphon',55,27]]){
    if(phaseFilter&&kind!==phaseFilter)continue;
    await page.evaluate(kind=>window.setupCC(kind),kind);
    const samples=[];
    for(let i=0;i<=steps;i++){
      if(i)await page.evaluate(()=>window.__perf.advance(6));
      if(kind==='siphon'&&i===26)await page.evaluate(()=>{
        const boss=window.ccTargets.boss;
        if(boss.body.maxVelocity.x!==0)boss.body.reset(boss.x-40,boss.y+15);
      });
      const state=await page.evaluate(t=>window.readCC(t),i/10);samples.push(state);
      await page.screenshot({path:`${dir}/${kind}-frame-${String(i).padStart(3,'0')}.png`,scale:'css'});
      if(i===checkpoint)await page.screenshot({path:`${dir}/${kind}.png`,scale:'css'});
    }
    results[kind]={initial:samples[0],checkpoint:samples[checkpoint],final:samples.at(-1),samples};
  }
  results.errors=errors;fs.writeFileSync(`${dir}/results.json`,JSON.stringify(results,null,2));
  console.log(JSON.stringify(Object.fromEntries(Object.entries(results).map(([k,v])=>[k,v.samples?{checkpoint:v.checkpoint,final:v.final}:v])),null,2));
  const {slow,stun,root,siphon}=results;
  assert.equal(slow.initial.normal.speed/slow.initial.normal.baseSpeed,.5);
  assert.equal(slow.initial.boss.speed/slow.initial.boss.baseSpeed,.5);
  assert.equal(slow.checkpoint.normal.speed/slow.checkpoint.normal.baseSpeed,.5);
  assert.equal(slow.checkpoint.boss.speed/slow.checkpoint.boss.baseSpeed,after?1:.5);
  assert.equal(slow.checkpoint.boss.tint,after?0xffffff:0x9999ff);
  assert.equal(stun.checkpoint.normal.stunned,true);assert.equal(stun.checkpoint.boss.stunned,!after);
  assert.equal(root.checkpoint.normal.rooted,true);assert.equal(root.checkpoint.boss.rooted,!after);
  assert.equal(siphon.checkpoint.boss.rooted,!after);assert.equal(siphon.checkpoint.playerRooted,true);
  assert.equal(siphon.checkpoint.channel,5);assert.equal(siphon.checkpoint.channelTimer,5000);
  assert.equal(siphon.checkpoint.emitting,true);
  if(after){
    const q=siphon.checkpoint.particles;
    assert.equal(q.followsBoss,true);
    assert.ok(Math.abs(q.sourceX-siphon.checkpoint.boss.x)<.01);
    assert.ok(Math.abs(q.sourceY-siphon.checkpoint.boss.y)<.01);
    assert.ok(Math.abs(q.destinationX-q.playerX)<.01);
    assert.ok(Math.abs(q.destinationY-q.playerY)<.01);
  }
  assert.ok(siphon.final.boss.health<siphon.checkpoint.boss.health);
  assert.equal(siphon.final.playerRooted,false);assert.equal(siphon.final.boss.rooted,false);
  assert.equal(errors.length,0);
  await browser.close();console.log('MOBILE CC ASSERTIONS PASSED');
})().catch(e=>{console.error(e);process.exit(1)});

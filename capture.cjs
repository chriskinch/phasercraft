// PR #698 evidence: overlapping roots. Run: node capture.cjs before|after
const {chromium,devices}=require('/home/user/phasercraft/node_modules/playwright');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const label=process.argv[2]||'before', after=label==='after';
const dir=`${__dirname}/${label}`;fs.mkdirSync(dir,{recursive:true});
(async()=>{
  const browser=await chromium.launch({executablePath:'/opt/pw-browsers/chromium-1194/chrome-linux/chrome',args:['--no-sandbox','--enable-unsafe-swiftshader']});
  const context=await browser.newContext({...devices['Pixel 7 landscape']});
  const page=await context.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${after?8699:8698}`);
  await page.evaluate(async()=>{
    const {readSettings,writeSettings}=await import('/src/services/settingsStorage.ts');
    writeSettings({...readSettings(),godMode:true,startLocation:'combat',sfxVolume:0});
  });
  await page.reload();
  await page.getByRole('button',{name:'Start',exact:true}).tap();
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
    window.__perf.prepare({scenario:'chase',enemies:0,seed:698});window.__perf.advance(30);
    const caption=document.createElement('div');
    Object.assign(caption.style,{position:'fixed',top:'52px',left:'8px',background:'#000c',color:'white',font:'12px monospace',padding:'5px',zIndex:'99999',pointerEvents:'none'});
    document.body.append(caption);
    const sc=window.ccScene,p=sc.player;
    sc.enemies.getChildren().forEach(e=>e.despawn());
    p.body.reset(336,176);p.idle();
    const both=sc.spawnEnemy('baby-ghoul',{x:p.x-150,y:p.y});
    const snareOnly=sc.spawnEnemy('baby-ghoul',{x:p.x+150,y:p.y});
    for(const e of[both,snareOnly]){
      e.health.stats.max=20000;e.health.setValue(20000);
      e.aggro_radius=1000;e.base_stats.damage=0;e.stats.damage=0;e.base_stats.range=0;e.stats.range=0;
    }
    const siphon=p.createSpell('SiphonSoul',3,1);
    window.snare=p.spells.find(s=>s.spellType==='SnareTrap');
    window.targets={both,snareOnly};
    siphon.castSpell(both); // t=0: Siphon roots the left enemy for 5 s
    window.readState=(seconds)=>{
      const st=e=>({x:e.x,y:e.y,rooted:e.body.maxVelocity.x===0,paused:e.monster.anims.isPaused});
      const s={seconds,both:st(both),snareOnly:st(snareOnly)};
      const d=e=>e.rooted?'rooted':'free';
      caption.textContent=`Test overlay · ${seconds.toFixed(1)}s | left: Siphon 0s + Snare 2s → ${d(s.both)} | right: Snare 2s → ${d(s.snareOnly)}`;
      return s;
    };
  });
  const samples=[];const steps=90,checkpoint=60;
  for(let i=0;i<=steps;i++){
    if(i)await page.evaluate(()=>window.__perf.advance(6));
    if(i===20)await page.evaluate(()=>{window.snare.triggerTrap(window.targets.both);window.snare.triggerTrap(window.targets.snareOnly);});
    const state=await page.evaluate(t=>window.readState(t),i/10);samples.push(state);
    await page.screenshot({path:`${dir}/frame-${String(i).padStart(3,'0')}.png`,scale:'css'});
    if(i===checkpoint)await page.screenshot({path:`${dir}/${label}-overlap.png`,scale:'css'});
  }
  const results={checkpoint:samples[checkpoint],final:samples.at(-1),samples,errors};
  fs.writeFileSync(`${dir}/${label}-results.json`,JSON.stringify(results,null,2));
  console.log(JSON.stringify({c:results.checkpoint,f:results.final,errors},null,1));
  // 6.0 s: Siphon's root (5 s) is over; Snare (2 s + 6 s) still holds both.
  assert.equal(samples[checkpoint].snareOnly.rooted,true);
  assert.equal(samples[checkpoint].both.rooted,after);
  assert.equal(samples[45].both.rooted,true);
  assert.equal(results.final.both.rooted,false);assert.equal(results.final.snareOnly.rooted,false);
  assert.equal(errors.length,0);
  await browser.close();console.log('ASSERTIONS PASSED',label);
})().catch(e=>{console.error(e);process.exit(1)});

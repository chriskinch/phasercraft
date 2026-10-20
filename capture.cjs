const {chromium,devices}=require('/workspace/phasercraft-81/node_modules/playwright');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const label=process.argv[2]||'before';
const after=label==='after';
const dir=`/workspace/arcanum696-evidence/${label}`;
(async()=>{
  const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
  const context=await browser.newContext({...devices['Pixel 7 landscape']});
  const page=await context.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${after?8097:8096}`);
  await page.getByRole('button',{name:'New Game',exact:true}).tap();
  await page.getByRole('button',{name:'Select',exact:true}).first().tap();
  await page.getByRole('button',{name:'Warrior',exact:true}).tap();
  await page.locator('[data-testid="menu-container"]').waitFor({state:'hidden'});
  await page.evaluate(async()=>{
    const {default:store}=await import('/src/store/index.ts');
    const {loadGame,toggleUi,setArcanumTab}=await import('/src/store/gameReducer.ts');
    const {SPELL_DEFS,SPELL_RECIPES}=await import('/src/types/game.ts');
    SPELL_DEFS.Fireball.school='flare';
    const initial=store.getState().game;
    const recipe=SPELL_RECIPES.Fireball;
    window.seedArcanum=(ascended,known)=>{
      store.dispatch(loadGame({...initial,character:'Warrior',ascension:ascended?{class:'warden',second:'Ranger'}:null,
        coins:1000,components:Object.entries(recipe.materials).map(([type,quantity])=>({id:`capture-${type}`,type,quantity:quantity*3})),
        specials:{[recipe.special]:3},scrolls:{Fireball:{1:4}},spellRecipes:known?['Fireball']:[],currentArea:'town',showUi:false}));
      store.dispatch(toggleUi('arcanum'));
    };
    window.setCraftTab=()=>store.dispatch(setArcanumTab('craft'));
    window.captureState=()=>{
      const s=store.getState().game;
      return {coins:s.coins,components:s.components,specials:s.specials,scrolls:s.scrolls,recipes:s.spellRecipes};
    };
    window.seedArcanum(false,false);
  });
  const shot=async(name)=>page.screenshot({path:`${dir}/${name}.png`,scale:'css'});
  await page.getByRole('button',{name:/Fireball Scroll L1/}).tap();
  await page.getByTestId('arcanum-hints').tap();
  const results={trade:{enabled:await page.getByRole('button',{name:'Trade',exact:true}).isEnabled(),hint:await page.getByTestId('arcanum-hints').innerText()}};
  await shot('trade');
  await page.evaluate(()=>{window.seedArcanum(false,true);window.setCraftTab()});
  await page.getByTestId('spell-recipe-card').tap();
  await page.getByRole('option').filter({hasText:'Fireball'}).tap();
  results.picker=await page.getByRole('option').filter({hasText:'Fireball'}).innerText();
  await shot('picker');
  await page.getByRole('button',{name:'Use recipe',exact:true}).tap();
  await page.getByRole('button',{name:/^(Can't craft|Craft) ·/}).waitFor();
  await page.getByTestId('spell-will-craft').evaluate(el=>el.scrollTop=el.scrollHeight);
  results.craft={enabled:await page.getByRole('button',{name:/^(Can't craft|Craft) ·/}).isEnabled(),hint:await page.getByTestId('spell-shortfall').count()?await page.getByTestId('spell-shortfall').innerText():null};
  await shot('craft');
  await page.evaluate(()=>window.seedArcanum(true,false));
  await page.getByRole('button',{name:/Fireball Scroll L1/}).tap();
  await page.getByTestId('arcanum-hints').tap();
  results.ascendedTrade={enabled:await page.getByRole('button',{name:'Trade',exact:true}).isEnabled(),before:await page.evaluate(()=>window.captureState())};
  await page.getByRole('button',{name:'Trade',exact:true}).tap();
  results.ascendedTrade.after=await page.evaluate(()=>window.captureState());
  await page.evaluate(()=>window.setCraftTab());
  await page.getByTestId('spell-recipe-card').tap();
  await page.getByRole('option').filter({hasText:'Fireball'}).tap();
  await page.getByRole('button',{name:'Use recipe',exact:true}).tap();
  results.ascendedCraft={enabled:await page.getByRole('button',{name:/^Craft ·/}).isEnabled(),before:await page.evaluate(()=>window.captureState())};
  await page.getByTestId('spell-will-craft').evaluate(el=>el.scrollTop=el.scrollHeight);
  await shot('ascended-craft');
  await page.getByRole('button',{name:/^Craft ·/}).tap();
  results.ascendedCraft.after=await page.evaluate(()=>window.captureState());
  results.errors=errors;
  fs.writeFileSync(`${dir}/results.json`,JSON.stringify(results,null,2));
  console.log(JSON.stringify(results,null,2));
  if(after){
    assert.equal(results.trade.enabled,false);
    assert.match(results.trade.hint,/Ascend/);
    assert.match(results.picker,/Ascend/);
    assert.equal(results.craft.enabled,false);
    assert.match(results.craft.hint,/Ascend/);
  }else{
    assert.equal(results.trade.enabled,true);
    assert.equal(results.craft.enabled,true);
  }
  assert.equal(results.ascendedTrade.enabled,true);
  assert.equal(results.ascendedTrade.after.scrolls.Fireball[1],3);
  assert.ok(results.ascendedTrade.after.recipes.includes('Fireball'));
  assert.equal(results.ascendedCraft.enabled,true);
  assert.equal(results.ascendedCraft.after.scrolls.Fireball[1],4);
  assert.ok(results.ascendedCraft.after.coins<results.ascendedCraft.before.coins);
  assert.equal(errors.length,0);
  await browser.close();
  console.log('ARCANUM TOUCH ASSERTIONS PASSED');
})().catch(e=>{console.error(e);process.exit(1)});

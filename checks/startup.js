async page=>{
  const home=page.url().split(/[?#]/)[0];
  const check=(ok,message)=>{ if (!ok) throw Error(message); };
  check(/^https?:/.test(home),'Open the served game first');
  const results=[];
  for (const [width,height,board] of [[1366,768,false],[390,844,true]]) {
    const context=await page.context().browser().newContext({
      viewport:{width,height},isMobile:board,hasTouch:board,deviceScaleFactor:1,
    });
    let unblock;
    const held=new Promise(resolve=>{ unblock=resolve; });
    try {
      const t=await context.newPage();
      const errors=[];
      t.on('pageerror',err=>errors.push(String(err).slice(0,200)));
      await t.route('**/sunset.bin.gz',async route=>{
        await held;
        await route.abort().catch(()=>{});
      });
      const limit={timeout:6000};
      await t.goto(home+(board ? '?mode=compare' : ''));
      if (board) {
        check(await t.locator('#opening').isHidden(),'Loader blocking the board');
        await t.locator('#open-run').click(limit);
      }
      await t.locator('#opening #use-map').waitFor(limit);
      check(await t.locator('.opening-cover').evaluate(el=>el.naturalWidth>0),'Missing cover');
      await t.locator('#use-map').click(limit);
      await t.locator('#arena[data-court=map][data-state=ready] #shoot').waitFor(limit);
      unblock();
      check(await t.locator('#game-camera').isHidden(),'3D camera button over map');
      check(await t.locator('#open-roster').isHidden(),'3D roster button over map');
      await t.keyboard.press('q');
      await t.locator('#arena[data-state=playing][data-owner="11"][data-phase=live]').waitFor(limit);
      await t.keyboard.press('p');
      await t.locator('#stats-tab').click(limit);
      check(await t.locator('#shot-chart').isVisible(),'No chart on map');
      await t.locator('#back-to-board').click(limit);
      await t.locator('.board .court').waitFor(limit);
      check(!errors.length,errors.join(', '));
      results.push({width,board,errors});
    } finally { unblock(); await context.close(); }
  }
  // Losing WebGL mid-practice should leave the same live ball on the
  // overhead court. On supported test browsers force a loss and recovery.
  const context=await page.context().browser().newContext({viewport:{width:812,height:375}});
  try {
    const t=await context.newPage();
    const errors=[];
    t.on('pageerror',err=>errors.push(String(err).slice(0,200)));
    await t.goto(home);
    const wait=selector=>t.locator(selector).waitFor({timeout:8000});
    await wait('#arena[data-court="3d"][data-state="ready"] #shoot');
    await t.keyboard.press('e');
    await wait('#arena[data-owner="22"][data-phase=live] #shoot');
    const supported=await t.locator('#park').evaluate(canvas=>{
      const control=canvas.getContext('webgl2').getExtension('WEBGL_lose_context');
      if (!control) return false;
      window.restoreCourt=()=>control.restoreContext();
      control.loseContext();
      return true;
    });
    if (supported) {
      await wait('#arena[data-court=map][data-owner="22"][data-state=playing] #shoot');
      await t.keyboard.press('Space');
      await wait('#arena[data-court=map][data-phase=shot] #made');
      await wait('#arena[data-court=map][data-owner="22"][data-phase=live] #shoot');
      check(await t.locator('#made').textContent()==='0 / 1','Lost the overhead shot');
      await t.evaluate(()=>window.restoreCourt());
      await wait('#arena[data-court="3d"][data-owner="22"][data-state=playing] #park');
      check(await t.locator('#made').textContent()==='0 / 1','Lost the run on restore');
      await t.locator('#run-score').click();
      check(await t.locator('#shot-marks use').count()===1,'Missing spot on restore');
      check(!errors.length,errors.join(', '));
    }
    results.push({contextRecovery:supported ? 'passed' : 'unsupported',errors});
  } finally { await context.close(); }
  return results;
}

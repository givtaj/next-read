async page=>{
  // Start the CLI at a site root or at a local copy of Next Read.html.
  const home=page.url().split(/[?#]/)[0];
  const offline=home.startsWith('file:');
  const check=(ok,message)=>{ if (!ok) throw Error(message); };
  check(offline || /^https?:/.test(home),'Open a game URL before testing');
  const errors=[], external=[];
  const context=await page.context().browser().newContext({
    viewport:{width:1366,height:768},deviceScaleFactor:1,offline,
  });
  const result={offline};
  try {
    const t=await context.newPage();
    const limit={timeout:7500};
    t.on('pageerror',err=>errors.push(String(err).slice(0,200)));
    t.on('websocket',()=>external.push('unexpected socket during solo play'));
    t.on('request',req=>{
      const url=req.url();
      if (/^https?:/.test(url) && (offline || !url.startsWith(home.replace(/index\.html$/,'')))) {
        external.push(url.slice(0,100));
      }
    });
    t.on('response',res=>{if (res.status()>=400) errors.push(res.url().slice(0,100));});
    await t.addInitScript(()=>{ window.AudioContext=undefined; });
    const start=new Date('2026-02-02T18:19:00Z');
    await t.clock.install({time:start});
    await t.clock.pauseAt(new Date(start.getTime()+200));
    const tick=n=>t.clock.runFor(n*16);
    const key=k=>t.keyboard.press(k);
    const click=sel=>t.locator(sel).click(limit);
    const text=sel=>t.locator(sel).textContent();
    const visible=sel=>t.locator(sel).isVisible();
    const state=async entries=>{
      const got=await t.locator('#arena').evaluate(el=>({
        ...el.dataset,open:el.open,tally:el.querySelector('#made').textContent,
        menu:!el.querySelector('#game-menu').hidden,
      }));
      for (const [k,v] of Object.entries(entries)) {
        check(got[k]===v,'Expected '+k+'='+v+' in '+JSON.stringify(got));
      }
    };
    await t.goto(home);
    await t.locator('#arena[open][data-state="ready"] #shoot').waitFor(limit);
    await state({mode:'3x3',court:'3d',owner:'7',menu:false,tally:'0 / 0'});
    check(!await visible('#opening'),'Loading screen did not clear');
    check(await visible('#quick-friends')===!offline,'Invite shortcut in wrong version');
    result.version=await t.locator('meta[name=application-version]').getAttribute('content');
    result.build=await t.locator('meta[name=next-read-build]').first().evaluateAll(a=>a[0]?.content);
    if (offline) check(result.build?.length===64,'Missing offline build ID');
    await key('p');
    check(await visible('#run-controls'),'Missing first-run controls');
    check(await visible('#invite-friend')===!offline,'Invite menu in wrong version');
    await click('#stats-tab');
    check(await text('#shot-total')==='0 / 0','Initial shot count');
    await click('#resume');
    await click('#run-score');
    check(await visible('#run-stats'),'No chart from the practice counter');
    await key('p');

    // Shoot a three, drift left after the release, then miss a quick jumper.
    await t.keyboard.down('Space');
    await tick(31);
    await t.keyboard.up('Space');
    await tick(250);
    await state({state:'playing',phase:'live',tally:'1 / 1',menu:false});
    await t.keyboard.down('a');
    await tick(34);
    await t.keyboard.up('a');
    await key('Space');
    await tick(245);
    await state({state:'playing',phase:'live',tally:'1 / 2',menu:false});
    await key('p');
    check(await visible('#run-stats'),'No shot chart on request');
    const chart=()=>t.locator('#shot-marks use').evaluateAll(nodes=>nodes.map(el=>
      ['href','x','y'].map(key=>el.getAttribute(key))));
    const marks=await chart();
    check(marks.length===2 && marks[0][0]==='#make' && marks[1][0]==='#miss','Make and miss markers');
    check(Number(marks[1][1])<Number(marks[0][1])-1,'Wrong shot locations');
    check(await text('#three-total')==='1 / 2' && await text('#shooting-rate')==='50%' &&
      await text('#best-run')==='1' && (await text('#last-shot')).endsWith('Early'),'Shooting splits');
    await click('#controls-tab');
    check(await visible('#run-controls') && !await visible('#run-stats'),'Controls tab');
    await key('p');

    // Leave while the ball is in flight. Play a complete timed attempt
    // and make sure no time was consumed by the suspended pass.
    await key('e');
    await tick(6);
    await key('p');
    await state({state:'paused',phase:'pass'});
    await click('#change-run');
    await state({mode:'play',state:'ready'});
    check((await text('#quick-run span')).includes('Resume'),'Missing quick return');
    await key('w');
    await tick(12);
    await key('p');
    check(!await visible('#run-panel'),'Practice numbers shown in challenge');
    await key('p');
    await tick(409);
    await state({mode:'play',state:'over'});
    check(!await visible('#open-roster'),'Players button at final buzzer');
    await click('#change-run');
    await state({state:'playing',mode:'3x3',phase:'pass',menu:false,tally:'1 / 2'});
    await tick(84);
    await state({owner:'22',phase:'live'});
    await key('p');
    check(JSON.stringify(marks)===JSON.stringify(await chart()),'Chart changed during challenge');

    // The demonstration and each matchup have independent state.
    await click('#back-to-board');
    await t.locator('.board #park').waitFor(limit);
    check((await text('#open-run span')).includes('Resume'),'Missing board return');
    await click('#math');
    check(await visible('#explanation[open]'),'Math dialog');
    await key('Escape');
    await click('[name=trait][value=weak]+span');
    check(!(await text('#open-run span')).includes('Resume'),'Matchup leaked');
    await click('#open-run');
    await state({state:'ready',tally:'0 / 0'});
    await key('q');
    await tick(72);
    await state({owner:'11'});
    await click('#leave-game');
    await t.locator('.board #park').waitFor(limit);
    await click('#reset');
    await click('#open-run');
    await state({state:'playing',owner:'22',phase:'live',tally:'1 / 2'});
    await key('r');
    await state({state:'ready',owner:'7',tally:'0 / 0'});
    await click('#quick-board');
    await t.locator('.board #park').waitFor(limit);
    await click('[name=trait][value=weak]+span');
    await click('#open-run');
    await state({state:'playing',owner:'11',phase:'live',tally:'0 / 0'});
    await key('p');
    await click('#change-run');
    await click('#quick-run');
    await state({state:'playing',owner:'11',menu:false});
    // Close and re-enter in the same browser task, ahead of the native
    // dialog close event. The old session must not tear down the new one.
    await t.evaluate(()=>{
      document.querySelector('#leave-game').click();
      document.querySelector('#open-run').click();
    });
    await tick(8);
    await state({open:true,state:'playing',owner:'11',menu:false});
    check(await visible('#arena #park'),'Court lost during fast return');
    await t.reload();
    await t.locator('#arena[data-state="ready"] #shoot').waitFor(limit);
    await state({state:'ready',mode:'3x3',owner:'7',tally:'0 / 0'});
    check(!errors.length,'Game errors '+errors.join(', '));
    check(!external.length,'External requests '+external.join(', '));
    return {...result,marks,errors,external};
  } finally { await context.close(); }
}

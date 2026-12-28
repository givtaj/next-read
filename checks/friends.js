// Start on the game origin. Use ?bots=0, 1 or 2 to exercise each lineup.
// The third profile never sees the personal seat ticket. No invite is logged.
async page=>{
  const root=new URL(page.url());
  const bots=Number(root.searchParams.get('bots')??2);
  const full=root.searchParams.get('full')==='1';
  root.search=root.hash='';
  const contexts=[],errors=[];
  const ok=(v,label)=>{if (!v) throw Error(label);};
  const device=async(width,height,touch=false)=>{
    const ctx=await page.context().browser().newContext({
      isMobile:touch,hasTouch:touch,viewport:{width,height},deviceScaleFactor:1,
    });
    contexts.push(ctx);
    const p=await ctx.newPage();
    p.setDefaultTimeout(15500);
    p.on('pageerror',e=>errors.push(String(e).slice(0,125)));
    p.on('response',r=>{if (r.status()>=400) errors.push(r.status());});
    // Exercise Copy without changing the computer's clipboard.
    await p.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{
      value:{async writeText(value){window.copiedInvite=value;}},
    }));
    return p;
  };
  const at=(p,phase)=>p.locator('#friends[open][data-phase="'+phase+'"]').waitFor();
  const live=(p,jersey)=>p.locator('#arena[data-state="playing"][data-online="'+jersey+'"] #room-live:not([hidden])').waitFor({state:'attached'});
  const scores=p=>p.locator('#match-score [data-player] b').allTextContents();
  const owner=p=>p.locator('#arena').getAttribute('data-owner');
  const role=(p,name)=>p.locator('#arena[data-role="'+name+'"]').waitFor();
  const snap=(p,label)=>p.screenshot({path:'output/playwright/friend-'+bots+'-'+label+'.jpg',quality:92});
  const fits=async p=>{
    const report=await p.evaluate(()=>{
      const view=document.querySelector('#friends[open]')??document.querySelector('#game-overlay');
      const nodes=Array.from(view.querySelectorAll('button,input')).filter(b=>b.offsetWidth && b.offsetHeight);
      const issues=[];
      for (const [i,b] of nodes.entries()) {
        const r=b.getBoundingClientRect();
        if (r.x<-.5 || r.y<-.5 || r.right>innerWidth+.5 || r.bottom>innerHeight+.5 ||
            !b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))) issues.push(b.id||b.textContent);
        for (const a of nodes.slice(i+1)) {
          const s=a.getBoundingClientRect();
          if (Math.min(s.right,r.right)-Math.max(s.x,r.x)>2 && Math.min(s.bottom,r.bottom)-Math.max(s.y,r.y)>2) {
            issues.push(b.id+' on '+a.id);
          }
        }
      }
      return issues;
    });
    ok(!report.length,'Unreachable controls '+report.join(','));
  };
  try {
    const host=await device(1366,768), guest=await device(390,844,true);
    let before;
    if (full) {
      await host.goto(root.href+'?view=friends&bots='+bots);
      await at(host,'choose');
      ok(await host.locator('[data-bots="'+bots+'"]').getAttribute('aria-pressed')==='true','Unselected matchup');
    } else {
      await host.goto(root.href);
      await host.locator('#arena[data-state="ready"] #quick-friends').waitFor();
      await host.keyboard.press('x');
      await host.locator('#arena[data-hand="left"][data-phase="live"]').waitFor();
      await host.keyboard.press('p');
      before=await host.locator('#arena').getAttribute('data-hand');
      await host.locator('#invite-friend').click();
      await at(host,'choose');
      await host.locator('[data-bots="'+bots+'"]').click();
    }
    await snap(host,'lineup');
    await fits(host);
    await host.locator('#room-main').click();
    await at(host,'waiting');
    await host.locator('#copy-invite').click();
    const url=await host.evaluate(()=>window.copiedInvite);
    ok(url===host.url() && url.startsWith(root.href+'?view=friends&bots='+bots+'#room=') &&
      /^#room=[a-f0-9]{64}$/.test(new URL(url).hash),'Unexpected invitation');
    await fits(host);
    await guest.goto(url);
    await at(guest,'guest');
    ok(guest.url()===url,'Lost invite before joining');
    await guest.reload();
    await at(guest,'guest');
    await fits(guest);
    await snap(guest,'guest');
    await guest.locator('#room-main').tap();
    await at(guest,'countdown');
    await guest.keyboard.press('Space');
    await Promise.all([live(host,7),live(guest,4)]);
    await Promise.all([role(host,'offense'),role(guest,'defense')]);
    ok((await scores(host)).length===bots+2,'Roster size');
    await fits(host);
    await fits(guest);
    await snap(guest,'mobile');
    await guest.keyboard.down('Space');
    try {
      await guest.locator('#shoot.winding').waitFor();
      await guest.waitForTimeout(1975);
      ok(await guest.locator('#shoot.winding').count()===1,'Lost held contest while stationary');
    } finally {await guest.keyboard.up('Space');}
    await guest.locator('#shoot.winding').waitFor({state:'detached'});
    // Optional longer checks exercise a live rebound and a full rematch.
    if (full && bots) {
      await host.keyboard.press('Space',{delay:74});
      await guest.locator('#arena[data-phase="shot"]').waitFor();
      await guest.locator('#arena[data-role="rebound"]').waitFor();
      await host.keyboard.down('b');
      await host.waitForTimeout(170);
      await host.keyboard.up('b');
      const botSel=phase=>[15,22].map(id=>'#arena[data-owner="'+id+'"][data-phase="'+phase+'"]').join(',');
      await Promise.all([host.locator(botSel('live')).waitFor(),guest.locator(botSel('live')).waitFor()]);
      const bot=await owner(host);
      ok(bot===await owner(guest),'Different rebounders');
      await snap(host,'bot-board');
      await host.locator(botSel('gather')).waitFor();
      await guest.locator(botSel('shot')).waitFor();
      await snap(host,'bot-release');
      const shot=await owner(guest);
      await host.locator('#arena:not([data-phase="shot"]),#arena[data-role="check"]').first().waitFor();
      await host.keyboard.press('p');
      await Promise.all([at(host,'paused'),at(guest,'paused')]);
      const points=await scores(host);
      ok(String(points)===String(await scores(guest)),'Different scores after bot shot');
      await host.locator('#room-return').click();
      await at(guest,'error');
      ok(!errors.length,JSON.stringify(errors));
      return {bots,bot,shot,points,errors};
    }
    if (full) {
      // Deliberately miss once. A loose ball is live until a player
      // actually goes to get it, including on an unexpected late miss.
      let boards=0;
      const shot=async()=>{
        await host.locator('#arena[data-phase="live"],#friends[open][data-phase="over"]').first().waitFor();
        if (await host.locator('#friends').getAttribute('data-phase')==='over') return false;
        const shooter=await owner(host)==='7'?host:guest;
        await role(shooter,'offense');
        if (await shooter.locator('#arena[data-clear="true"]').count()) {
          await shooter.keyboard.down('s');
          try {await shooter.locator('#arena[data-clear="false"]').waitFor();}
          finally {await shooter.keyboard.up('s');}
        }
        await shooter.keyboard.press('Space',{delay:shots===0?78:498});
        await host.locator('#arena[data-phase="shot"]').waitFor();
        await host.locator('#arena[data-role="rebound"],#arena[data-role="check"],#arena[data-phase="live"],#friends[open]').first().waitFor();
        if (await host.locator('#arena[data-role="rebound"]').count()) {
          const defender=shooter===host ? guest : host;
          await defender.keyboard.down('x');
          try {await host.locator('#arena[data-phase="live"]').waitFor();}
          finally {await defender.keyboard.up('x');}
          boards++;
        }
        return true;
      };
      let shots=0;
      while (shots<36 && await shot()) shots++;
      await Promise.all([at(host,'over'),at(guest,'over')]);
      const final=await host.locator('#room-lineup b').allTextContents();
      ok(boards>0,'Expected at least one contested rebound');
      ok(Math.max(...final.map(Number))>=11,'No winner');
      ok(String(final)===String(await guest.locator('#room-lineup b').allTextContents()),'Unequal final scores');
      await snap(host,'winner');
      await snap(guest,'final');
      await fits(guest);
      await host.locator('#room-main').click();
      await guest.locator('#room-main').filter({hasText:'Accept rematch'}).waitFor();
      await snap(guest,'rematch');
      await guest.locator('#room-main').tap();
      await Promise.all([live(host,7),live(guest,4)]);
      ok(String(await scores(host))==='0,0'&&String(await scores(guest))==='0,0','Rematch scores');
      await host.keyboard.press('p');
      await Promise.all([at(host,'paused'),at(guest,'paused')]);
      await guest.locator('#room-return').tap();
      await at(host,'error');
      ok(!errors.length,JSON.stringify(errors));
      return {final,shots,boards,errors,rematch:true};
    }
    await host.keyboard.press('x');
    await guest.locator('#arena[data-hand="left"]').waitFor();
    await host.keyboard.press('Space',{delay:495});
    await guest.locator('#arena[data-phase="shot"]').waitFor();
    await snap(host,'shot');
    await guest.locator('#pause-game').tap();
    await Promise.all([at(host,'paused'),at(guest,'paused')]);
    const frozen=await scores(host);
    ok(String(frozen)===String(await scores(guest)),'Different scores at pause');
    await fits(guest);
    await guest.reload();
    await at(guest,'paused');
    ok(await guest.locator('#arena').getAttribute('data-online')==='4','Lost seat on reload');
    ok(String(frozen)===String(await scores(guest)),'Lost score on reload');
    const stranger=await device(568,320,true);
    await stranger.goto(url);
    await at(stranger,'guest');
    await stranger.locator('#room-main').tap();
    await at(stranger,'error');
    ok((await stranger.locator('#room-heading').textContent()).includes('full'),'Third player was allowed in');
    await stranger.close();
    await host.locator('#room-main').click();
    await Promise.all([live(host,7),live(guest,4)]);
    if (!bots) {
      await role(guest,'offense');
      ok(await owner(host)==='4','Host did not switch to defense');
      await guest.locator('#cross').tap();
      await host.locator('#arena[data-hand="left"][data-role="defense"]').waitFor();
      await snap(guest,'attack');
      await guest.locator('#shoot').tap();
      await host.locator('#arena[data-phase="shot"]').waitFor();
    }
    await host.keyboard.press('p');
    await Promise.all([at(host,'paused'),at(guest,'paused')]);
    await snap(guest,'paused');
    const points=await scores(host);
    ok(String(points)===String(await scores(guest)),'Resume mismatch');
    await guest.locator('#room-return').tap();
    await at(host,'error');
    await host.locator('#room-return').click();
    await host.locator('#arena[data-mode="3x3"][data-state="paused"] #resume').waitFor();
    ok(!host.url().includes('room=') && !guest.url().includes('room='),'Invite URL leaked into solo play');
    await host.locator('#resume').click();
    await host.locator('#arena[data-mode="3x3"][data-state="playing"]').waitFor();
    ok(await host.locator('#arena').getAttribute('data-hand')===before,'Solo possession changed');
    ok(!errors.length,JSON.stringify(errors));
    return {bots,points,joined:true,reconnected:true,thirdRejected:true,practiceResumed:true};
  } finally {for (const ctx of contexts) await ctx.close();}
}

// Run with Playwright CLI in Chrome. This uses actual browser touch events,
// including a second finger tapping a moving outlet while the stick is held.
async page => {
  const context = await page.context().browser().newContext({
    isMobile:true, hasTouch:true, viewport:{width:390,height:844}, deviceScaleFactor:2,
  });
  const errors = [];
  try {
    const phone = await context.newPage();
    phone.on('pageerror',e=>errors.push(e.message));
    const input = await context.newCDPSession(phone);
    const touch = (type,touchPoints) => input.send('Input.dispatchTouchEvent',{type,touchPoints});
    const visible = selector => phone.locator(selector).waitFor({timeout:8000});
    const tap = selector => phone.locator(selector).tap({timeout:4000});
    const phase = value => phone.waitForFunction(p=>document.querySelector('#arena').dataset.phase===p,
      value,{timeout:6000});
    const center = async (selector,id) => {
      const box = await phone.locator(selector).boundingBox();
      if (!box) throw Error('Missing touch target '+selector);
      return {id,x:box.x+box.width/2,y:box.y+box.height/2};
    };
    await phone.goto('http://127.0.0.1:4173/?mode=practice');
    await tap('#open-run');
    await visible('#arena[data-mode="3x3"][data-state="ready"] #game-camera');
    await tap('#open-roster');
    await tap('#next-player');
    await tap('#zoom-in');
    await tap('#back-to-game');
    const stick = await center('#stick',1);
    // Keep the stick held while the other thumb taps the running finish.
    // Catch the rebound and dribble back out for the pass in the same run.
    const drive = {...stick,y:stick.y-52};
    await touch('touchStart',[stick]);
    await touch('touchMove',[drive]);
    await visible('#arena[data-state="playing"]');
    await phone.waitForFunction(()=>document.querySelector('#shoot strong').textContent==='Layup',
      null,{timeout:6000});
    await touch('touchStart',[drive,await center('#shoot',2)]);
    await phone.waitForTimeout(70);
    await touch('touchEnd',[]);
    await phase('shot');
    if (await phone.locator('#charge').isVisible()) throw Error('Meter on a running layup');
    await phase('live');
    await visible('#arena[data-state="playing"][data-owner="7"]');
    if (await phone.locator('#made').innerText()!=='1 / 1') throw Error('Lost the touch layup');
    await touch('touchStart',[stick]);
    stick.y+=39;
    await touch('touchMove',[stick]);
    await phone.waitForTimeout(250);
    await touch('touchStart',[stick,await center('.dish:first-child',2)]);
    await phase('pass');
    await touch('touchEnd',[]);
    await phase('live');
    await visible('#arena[data-owner="11"]');
    await tap('#cross');
    await visible('#arena[data-hand="left"]');
    for(let i=1;i<=2;i++) {
      await touch('touchStart',[await center('#shoot',3)]);
      await phone.waitForTimeout(i===1 ? 489 : 185);
      await touch('touchEnd',[]);
      await phase('shot');
      await phase('return');
      await phase('live');
      const tally=await phone.locator('#made').innerText();
      if (!tally.endsWith('/ '+(i+1))) throw Error('Unexpected tally '+tally);
      await visible('#arena[data-state="playing"][data-owner="11"]');
      if (i===1) {
        await tap('#pause-game');
        await tap('#photo-mode');
        await visible('#arena[data-state="photo"] #save-photo');
        await tap('#next-player');
        await tap('#back-to-game');
        await visible('#arena[data-state="paused"][data-owner="11"] #resume');
        await tap('#court-only');
        if (await phone.locator('#run-score').isVisible()) throw Error('Controls stayed up');
        await phone.touchscreen.tap(188,310);
        await visible('#run-score');
        await phone.setViewportSize({width:844,height:390});
        await visible('#game-camera');
      }
    }
    // Drive into range again. The stick stays down as a second
    // finger catches the dunk button before the baseline.
    await tap('#pause-game');
    await tap('#replay');
    await visible('#arena[data-state="ready"][data-owner="7"] #stick');
    const start=await center('#stick',1);
    const sprint={...start,y:start.y-52};
    await touch('touchStart',[start]);
    await touch('touchMove',[sprint]);
    await visible('#tomahawk');
    await touch('touchStart',[sprint,await center('#tomahawk',2)]);
    await touch('touchEnd',[]);
    await visible('#arena[data-dunk="Tomahawk"][data-phase="gather"]');
    await phase('shot');
    await phase('live');
    if (await phone.locator('#made').innerText()!=='1 / 1') throw Error('Lost the touch dunk');
    await tap('#leave-game');
    await phone.waitForURL(/mode=practice/,{timeout:4000});
    if (errors.length) throw Error(errors.join(', '));
    return 'Passed touch drive, running layup, pass, crossover, three shot returns, rotation and a two-thumb dunk';
  } finally { await context.close(); }
}

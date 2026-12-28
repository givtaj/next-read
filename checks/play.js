// Run with playwright-cli run-code --filename=checks/play.js after npm start.
async page => {
  const limit = { timeout: 15000 };
  const check = (condition, message) => {
    if (!condition) throw new Error(message + ' at ' + page.viewportSize().width + 'px');
  };
  const visible = selector => page.locator(selector).waitFor(limit);
  // An incoming pass can be shorter than the locator's retry interval.
  const incoming = phase => page.waitForFunction(p => {
    const court = document.querySelector('#arena');
    return court.dataset.phase===p && !court.querySelector('#shoot').hidden;
  },phase,limit);
  const text = selector => page.locator(selector).innerText(limit);
  const radar = () => page.locator('#radar').evaluate(canvas => canvas.toDataURL());
  const caught = id => visible(`#arena[data-state="playing"][data-phase="live"][data-owner="${id}"]`);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    if (response.status() >= 400) errors.push(response.url());
  });

  async function ready() {
    await visible('#arena[open][data-state="ready"][data-owner="7"][data-phase="live"] #park');
    await visible('#arena #game-camera');
    check(await text('#seconds') === '6.4' && await text('#home') === '18' &&
      await text('#away') === '18', 'Fresh possession');
    check(await page.locator('#arena').getAttribute('data-hand')==='right', 'Reset the dribble hand');
  }

  // Sprint past the primary guard, finish off the dribble and stay
  // in the same practice session for a left-handed putback.
  await page.setViewportSize({width:1366,height:768});
  await page.goto('http://127.0.0.1:4173/?mode=3x3',limit);
  await visible('#arena[data-mode="3x3"][data-state="ready"] #game-camera');
  await page.keyboard.down('Shift');
  await page.keyboard.down('w');
  try {
    await page.waitForFunction(()=>document.querySelector('#shoot strong').textContent==='Layup',null,limit);
  } finally {
    await page.keyboard.up('w');
    await page.keyboard.up('Shift');
  }
  for (let n=1;n<=2;n++) {
    if (n===2) {
      await page.keyboard.press('x');
      await visible('#arena[data-hand="left"][data-phase="live"]');
    }
    check(await text('#shoot strong')==='Layup','Finish within tap range');
    await page.keyboard.press('Space',{delay:78});
    await visible('#arena[data-phase="shot"]');
    check(await page.locator('#charge').isHidden(),'Unexpected meter on a layup');
    await caught(7);
    check(await text('#made')===n+' / '+n,'Lost a layup or restarted practice');
    check(await page.locator('#game-menu').isHidden(),'Practice interrupted after a drive');
  }

  // Pull the defense back out, attack off the other hand and pass to
  // the wing. Neither the closeout nor the miss should end the session.
  await page.keyboard.down('Shift');
  try {
    await page.keyboard.down('s');
    await page.waitForFunction(()=>document.querySelector('#shoot strong').textContent==='Shoot',null,limit);
    await page.waitForTimeout(540);
    await page.keyboard.up('s');
    await page.keyboard.press('x');
    await visible('#arena[data-hand="right"][data-phase="live"]');
    await page.keyboard.down('w');
    await page.waitForTimeout(420);
  } finally {
    await page.keyboard.up('s');
    await page.keyboard.up('w');
    await page.keyboard.up('Shift');
  }
  await page.keyboard.press('q');
  await incoming('pass');
  await page.keyboard.down('Space');
  try {
    await visible('#arena[data-owner="11"][data-phase="gather"] #charge');
  } finally { await page.keyboard.up('Space'); }
  await caught(11);
  check((await text('#made')).endsWith('/ 3'),'Counter lost after the kick-out');
  check(await page.locator('#game-menu').isHidden(),'Practice interrupted by a closeout');

  await page.goto('http://127.0.0.1:4173/?mode=3x3&view=players',limit);
  await visible('#roster');
  await page.setViewportSize({width:390,height:844});
  await page.locator('#zoom-in').click(limit);
  await page.setViewportSize({width:1280,height:720});
  await page.keyboard.press('v');
  await visible('#arena[data-mode="3x3"][data-state="ready"] #game-camera');
  await page.keyboard.press('q');
  await incoming('pass');
  await page.keyboard.down('Space');
  try {
    await visible('#arena[data-owner="11"][data-phase="gather"] #charge');
  } finally { await page.keyboard.up('Space'); }
  await incoming('return');
  await page.keyboard.down('Space');
  try {
    await visible('#arena[data-owner="11"][data-phase="gather"] #charge');
    await page.keyboard.press('h');
    await visible('#arena.clean #charge');
  } finally { await page.keyboard.up('Space'); }
  await caught(11);
  await page.keyboard.press('h');
  check((await text('#made')).endsWith('/ 2'),'Catch and shoot on consecutive passes');
  await page.keyboard.press('f');
  await visible('#arena[data-state="photo"] #save-photo');
  check(await text('#player-index')==='#11 Lin','Focus on the current ball handler');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowUp');
  check(await text('#player-index')==='#22 Ellis','Choose a different photo subject');
  const saving=page.waitForEvent('download',limit);
  await page.locator('#save-photo').click(limit);
  const photo=await saving;
  check(photo.suggestedFilename()==='sunset-park-22.png','Saved the wrong player');
  let bytes=0;
  for await (const chunk of await photo.createReadStream()) bytes+=chunk.length;
  check(bytes>50000,'The saved court image looks empty');
  await page.keyboard.press('Escape');
  await caught(11);
  check((await text('#made')).endsWith('/ 2'),'Photo mode changed the possession');
  await page.locator('#leave-game').click(limit);
  await visible('.board #park');

  for (const [width, height] of [[1366, 768], [390, 844], [320, 657]]) {
    await page.setViewportSize({ width, height });
    await page.goto('http://127.0.0.1:4173/?mode=play', limit);
    await ready();
    const timer = await page.locator('.game-score').boundingBox();
    const tools = await page.locator('.game-tools').boundingBox();
    check(timer.x+timer.width<tools.x, 'Score and controls overlap');
    if (width>940) await page.keyboard.press('v');
    else await page.locator('#open-roster').click(limit);
    await visible('#arena[data-state="roster"] #roster');
    check(page.url().includes('view=players') && await text('#player-number')==='#7','Open roster');
    await page.keyboard.press('ArrowLeft');
    check(await text('#player-number')==='#32','Previous player');
    await page.locator('#next-player').click(limit);
    await page.locator('#zoom-in').click(limit);
    await page.locator('#zoom-out').click(limit);
    await page.mouse.move(width*.65,height*.4);
    await page.mouse.down();
    await page.mouse.move(width*.37,height*.48,{steps:5});
    await page.mouse.up();
    check(await text('#player-number')==='#7','Rotate without switching players');
    if (width>940) await page.keyboard.press('Escape');
    else await page.locator('#back-to-game').click(limit);
    await ready();
    if (width>940) await page.keyboard.press('x');
    else await page.locator('#cross').click(limit);
    await visible('#arena[data-state="playing"][data-hand="left"]');
    await page.keyboard.press('p');
    const frozen=await text('#seconds');
    const summary=await page.locator('#play-summary').textContent();
    check(summary.endsWith(frozen+'s left'),'Pause and HUD clocks disagree, '+summary+' vs '+frozen);
    check(await page.locator('#photo-mode').isHidden(),'Photo mode is for untimed practice');
    await page.locator('#open-roster').click(limit);
    await page.locator('#back-to-game').click(limit);
    await visible('#arena[data-state="paused"] #resume');
    check(await text('#seconds')===frozen,'Player view changed the paused clock');
    await page.keyboard.press('r');
    await ready();
    if (width > 940) {
      await page.keyboard.press('c');
      const camera = page.locator('#game-camera');
      const angle = await camera.getAttribute('aria-label');
      await page.keyboard.press('c');
      check(await camera.getAttribute('aria-label') !== angle, 'Toggle the camera with C');
      const start = await radar();
      await page.keyboard.down('Shift');
      await page.keyboard.down('ArrowLeft');
      try {
        await page.waitForFunction(() => Number(document.querySelector('#seconds').textContent) < 6,
          null, limit);
      } finally {
        await page.keyboard.up('ArrowLeft');
        await page.keyboard.up('Shift');
      }
      check(await radar() !== start, 'Live court map should move with the players');
      await page.keyboard.press('p');
      await visible('#arena[data-state="paused"] #resume');
      const clock = await text('#seconds');
      const paused = await radar();
      await page.waitForTimeout(300);
      check(await text('#seconds') === clock && await radar() === paused, 'Pause freezes play');
      await page.keyboard.press('p');
      await visible('#arena[data-state="playing"]');
      await page.keyboard.press('r');
      await ready();
      await page.keyboard.press('q');
      await caught(11);
      await page.keyboard.press('e');
      await caught(22);
      await page.keyboard.press('Space', { delay: 496 });
    } else {
      const stick = await page.locator('#stick').boundingBox();
      const x = stick.x + stick.width/2, y = stick.y + stick.height/2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x-40, y-15);
      await visible('#arena[data-state="playing"]');
      await page.mouse.up();
      await page.locator('#pause-game').click(limit);
      await page.locator('#replay').click(limit);
      await ready();
      await page.getByRole('button', { name: 'Pass to Lin' }).click(limit);
      await caught(11);
      await page.locator('#shoot').click({ ...limit, delay: 496 });
    }

    // Both receivers are behind the arc. Frame timing can change the release.
    await visible('#arena[data-state="over"][data-phase="over"] #replay');
    const result = await text('#play-result');
    const score = await text('#home');
    check((result === 'Three-pointer' && score === '21') ||
      (result === 'Off the rim' && score === '18'), 'Shot result and score disagree: ' + result);
    await page.locator('#watch').click(limit);
    await visible('#arena[data-state="replay"] #playback');
    await page.locator('#scrub').fill('0.4');
    check(await text('#freeze') === 'Play', 'Scrubbing should freeze the replay');
    await page.locator('#freeze').click(limit);
    await page.waitForFunction(() => Number(document.querySelector('#scrub').value) > .42, null, limit);
    if (width > 940) await page.keyboard.press('Escape');
    else await page.locator('#end-watch').click(limit);
    await visible('#arena[data-state="over"] #replay');
    check(await text('#home') === score && await text('#play-result') === result, 'Replay changed the result');
    await page.locator('#replay').click(limit);
    await ready();
    await page.locator('#leave-game').click(limit);
    await visible('.board #park');
    check(await page.locator('#arena').isHidden() && await text('#clock') === '6.4' &&
      await text('#our-score') === '18', 'Exit restores the frozen solver');
    await page.locator('.reads [data-action="kick"]').click(limit);
    check((await text('#reason')).includes('higher-value'), 'Solver controls work after exit');
    await page.locator('#open-run').click(limit);
    await visible('#arena[data-mode="3x3"] #run-score');
    check(page.url().includes('mode=3x3') && await page.locator('.game-score').isHidden(),
      'Untimed practice hides the scoreboard');
    const badge = await page.locator('#run-score').boundingBox();
    check(badge.x+badge.width<tools.x,'Practice overlaps camera controls');
    await page.keyboard.press('q');
    await caught(11);
    await page.keyboard.press('h');
    check(await page.locator('#run-score').isHidden() && await page.locator('#pass-options').isHidden(),
      'Court-only view hides the HUD');
    await page.keyboard.press('x');
    await visible('#arena[data-hand="left"][data-mode="3x3"]');
    await page.mouse.click(width*.5,height*.45);
    await visible('#run-score');
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await caught(11);
    for (let shot=1;shot<=2;shot++) {
      if(width>940) await page.keyboard.press('Space',{delay:shot===1 ? 496 : 275});
      else await page.locator('#shoot').click({...limit,delay:shot===1 ? 496 : 275});
      await visible('#arena[data-phase="shot"]');
      check(await page.locator('#timing').isHidden(),'Practice should stay clear of grading popups');
      await visible('#arena[data-phase="return"]');
      await caught(11);
      check((await text('#made')).endsWith('/ '+shot),'Return to shooter after attempt '+shot);
    }
    await page.waitForTimeout(2100);
    check(await page.locator('#game-menu').isHidden(), 'Practice stopped automatically');
    await page.keyboard.press('p');
    await visible('#resume');
    const total = await text('#made');
    await page.locator('#photo-mode').click(limit);
    await visible('#arena[data-state="photo"] #save-photo');
    check(!page.url().includes('view=players'),'Photo opened a different game');
    const save = await page.locator('#save-photo').boundingBox();
    const back = await page.locator('#back-to-game').boundingBox();
    check(save.x+save.width<back.x,'Photo controls overlap');
    await page.locator('#zoom-in').click(limit);
    await page.locator('#prev-player').click(limit);
    await page.locator('#back-to-game').click(limit);
    await visible('#arena[data-state="paused"][data-owner="11"] #resume');
    check(await text('#made')===total,'Changing photo subject changed the score');
    await page.locator('#court-only').click(limit);
    await caught(11);
    check(await page.locator('#run-score').isHidden(),'Court-only from pause');
    await page.keyboard.press('h');
    await visible('#run-score');
    await page.keyboard.press('p');
    await visible('#resume');
    await page.keyboard.press('p');
    await caught(11);
    await page.keyboard.press('r');
    check(await text('#made')==='0 / 0', 'Restart practice');
    await page.keyboard.press('p');
    await page.locator('#change-run').click(limit);
    await ready();
    check(await page.locator('#run-score').isHidden(),'Return to the clock');
    await page.locator('#leave-game').click(limit);
    await visible('.board #park');
    check((await text('#reason')).includes('higher-value'),'Practice changed solver feedback');
  }
  await page.route('**/sunset.bin.gz', route => route.fulfill({ body: 'incomplete' }));
  try {
    await page.goto('http://127.0.0.1:4173/?mode=practice', limit);
    await page.locator('#launch').click(limit);
    await visible('#game-world > canvas');
    await page.locator('#quick-run').click(limit);
    await visible('#arena[data-mode="3x3"] #run-score');
    await page.keyboard.press('q');
    await caught(11);
    await page.keyboard.press('f');
    await caught(11);
    await page.keyboard.press('Escape');
    check(await page.locator('#photo-mode').isHidden(),'Photo control requires a 3D court');
    await page.locator('#back-to-board').click(limit);
    await visible('.board .court');
    check(page.url().includes('mode=practice'), 'Restore Practice after playing without WebGL');
  } finally {
    await page.unroute('**/sunset.bin.gz');
  }
  check(!errors.length, errors.join(', '));
  return 'Passed timed and continuous 3×3 checks with keyboard and pointer';
}

// Run with playwright-cli run-code --filename=checks/browser.js after npm start.
async page => {
  const check = (condition, message) => {
    if (!condition) throw new Error(message + ' at ' + page.viewportSize().width + 'px');
  };
  const url = 'http://127.0.0.1:4173/';
  const button = name => page.getByRole('button', { name });
  const radio = name => page.getByRole('radio', { name, exact: true });
  const result = page.getByRole('status');
  const finish = button(/^Finish at the rim/);
  const kick = button(/^Kick out/);
  const math = button('See the math');
  const dialog = page.getByRole('dialog');
  const court = page.locator('.court');
  const players = page.locator('#players > g');
  const park = page.locator('#park');
  const camera = page.getByRole('combobox', { name: 'Camera angle' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    if (response.status() >= 400) errors.push(response.url());
  });

  const spoiler = /\d%|\d\.\d{2}\b|leads by|it depends|higher-value|lower expected|defensible/i;
  async function checkFreshAttempt(trait) {
    check(await radio('Practice').isChecked() && await radio(trait).isChecked(), 'Practice ' + trait);
    check(page.url().includes('mode=practice'), 'Practice link reflects mode');
    check(await finish.isEnabled() && await kick.isEnabled(), 'Both reads available');
    check(await page.locator('[aria-pressed=true]').count() === 0 &&
      !(await court.getAttribute('data-choice')), 'Clear previous read and route');
    check(await math.isHidden() && !spoiler.test(await page.locator('body').innerText()) &&
      !spoiler.test(await page.locator('main').ariaSnapshot()), 'Answer exposed before a pick');
  }

  async function checkReveal(chance) {
    check((await finish.innerText()).includes(chance) && (await kick.innerText()).includes('10%'),
      'Reveal the finish probability and pass risk');
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'Page overflows');
    check(await result.evaluate(node => node.getBoundingClientRect().bottom <= innerHeight),
      'Feedback outside viewport');
    await math.click();
    check((await dialog.innerText()).includes('54%'), 'Missing break-even calculation');
    await page.keyboard.press('Escape');
    check(await dialog.isHidden(), 'Dialog should close');
  }

  async function checkCourt() {
    await park.waitFor();
    check(await court.isHidden(), 'Single view of the possession');
    await park.press('ArrowRight');
    check(await camera.inputValue() === 'custom', 'Orbit from keyboard');
    await park.press('Home');
    check(await camera.inputValue() === 'wide', 'Home restores wide angle');
    await camera.selectOption('drive');
    await button('Expand court').click();
    check(!spoiler.test(await dialog.innerText()), 'Expanded court reveals the answer');
    await dialog.getByRole('button', { name: 'Kick out', exact: true }).press('Enter');
    check((await dialog.innerText()).includes('Kick out leads by 0.08') &&
      await dialog.getByRole('button', { name: /^Finish/ }).isDisabled(), 'Expanded pick and lock');
    await button('Review').click();
    await math.waitFor({ state: 'visible' });
    check(await kick.getAttribute('aria-pressed') === 'true' &&
      !!(await page.locator('#pass-path').getAttribute('d')), '3D pass matches pick');
    await button('Diagram').click();
    check(await court.isVisible() && await court.getAttribute('data-choice') === 'kick',
      'Diagram keeps the pick');
    await button('3D court').click();
    await button('Try again').click();
    await checkFreshAttempt('Strong');
    check(!await page.locator('#pass-path').getAttribute('d'), 'Clear pass on retry');
    await camera.selectOption('corner');
    await button('Expand court').click();
    check(!spoiler.test(await dialog.innerText()), 'Retry clears expanded feedback');
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    await camera.selectOption('high');
    await button('Reset').click();
    check(await camera.inputValue() === 'wide', 'Reset camera');
  }

  for (const [width, height] of [[1366, 768], [390, 844], [320, 680]]) {
    await page.setViewportSize({ width, height });
    await page.goto(url + '?mode=compare');
    await finish.waitFor();
    check(await radio('Compare').isChecked(), 'Compare by default');
    check(await players.count() === 6, 'Expected six player markers');
    check((await result.innerText()).includes('Kick out leads by 0.08'), 'Strong matchup');
    await finish.click();
    check((await result.innerText()).includes('lower expected value'), 'Lower-value feedback');

    await page.getByText('Weak', { exact: true }).click();
    check((await result.innerText()).includes('Finish leads by 0.12'), 'Weak matchup');
    check((await result.innerText()).includes('higher-value'), 'Choice preserved');
    await page.keyboard.press('ArrowRight');
    await kick.click();
    check((await result.innerText()).includes('It depends'), 'Uncertain matchup');
    check((await finish.innerText()).includes('1.00–1.20'), 'Expected points range');
    check((await kick.innerText()).includes('1.08'), 'Kick value unchanged');
    check(await page.locator('#clock').innerText() === '6.4', 'Clock unchanged');
    await checkReveal('50%–60%');
    await button('Reset').click();
    check(await radio('Strong').isChecked(), 'Reset matchup');
    check(await page.locator('[aria-pressed=true]').count() === 0, 'Reset choice');

    await page.goto(url + '?mode=practice');
    await checkFreshAttempt('Strong');
    await checkCourt();
    await finish.press('Enter');
    check((await result.innerText()).includes('lower expected value'), 'Practice feedback');
    check(await finish.isDisabled() && await kick.isDisabled(), 'Lock the first pick');
    await kick.press('Space');
    check(await finish.getAttribute('aria-pressed') === 'true' &&
      await court.getAttribute('data-choice') === 'finish' &&
      !!(await page.locator('#shot-path').getAttribute('d')), 'Second input changed the pick');
    await checkReveal('50%');

    await radio('Strong').press('ArrowRight');
    await checkFreshAttempt('Weak');
    await button('How it works').click();
    check(!spoiler.test(await dialog.innerText()), 'Help gives away the previous answer');
    await page.keyboard.press('Escape');
    await finish.click();
    check((await result.innerText()).includes('Finish leads by 0.12'), 'Weak practice read');
    await button('Try again').click();
    await checkFreshAttempt('Weak');
    await kick.click();
    check((await result.innerText()).includes('lower expected value'), 'Retry with another pick');

    await radio('Weak').press('ArrowRight');
    await checkFreshAttempt('Uncertain');
    await kick.click();
    check((await result.innerText()).includes('defensible'), 'Both practice reads viable');
    check((await finish.innerText()).includes('1.00–1.20') &&
      (await kick.innerText()).includes('1.08'), 'Reveal both values');
    await checkReveal('50%–60%');
    await button('Reset').click();
    await checkFreshAttempt('Strong');

    await radio('Practice').press('ArrowLeft');
    check(await radio('Compare').isChecked() && !page.url().includes('mode=practice'),
      'Return to Compare and clear the Practice link');
    await radio('Strong').press('ArrowRight');
    await finish.click();
    check((await result.innerText()).includes('higher-value'), 'Return to Compare');
    await radio('Compare').press('ArrowRight');
    await checkFreshAttempt('Weak');
  }
  // A damaged download must still leave a playable two-dimensional possession.
  await page.route('**/sunset.bin.gz', route => route.fulfill({ body: 'incomplete' }));
  try {
    await page.goto(url + '?mode=practice');
    await page.waitForLoadState('networkidle');
    check(await park.isHidden() && await court.isVisible(), 'Diagram fallback');
    await checkFreshAttempt('Strong');
    await kick.click();
    check((await result.innerText()).includes('higher-value'), 'Practice works without the mesh');
  } finally {
    await page.unroute('**/sunset.bin.gz');
  }
  check(!errors.length, errors.join(', '));
  return 'Passed desktop, mobile and narrow mobile';
}

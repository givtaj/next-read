// Run with playwright-cli run-code --filename=checks/browser.js after npm start.
async page => {
  const check = (condition, message) => {
    if (!condition) throw new Error(message);
  };
  const button = name => page.getByRole('button', { name });
  const result = page.getByRole('status');
  const finish = button(/^Finish at the rim/);
  const kick = button(/^Kick out/);
  const players = page.locator('#players > g');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    if (response.status() >= 400) errors.push(response.url());
  });

  for (const [width, height] of [[1366, 768], [390, 844], [320, 680]]) {
    await page.setViewportSize({ width, height });
    await page.goto('http://127.0.0.1:4173/');
    await finish.waitFor();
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
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'Page overflows at ' + width);
    check(await result.evaluate(node => node.getBoundingClientRect().bottom <= innerHeight),
      'Feedback outside viewport at ' + width);

    await button('See the math').click();
    const dialog = page.getByRole('dialog');
    check((await dialog.innerText()).includes('54%'), 'Missing break-even calculation');
    await page.keyboard.press('Escape');
    check(await dialog.isHidden(), 'Dialog should close');
    await button('Reset').click();
    check(await page.getByRole('radio', { name: 'Strong' }).isChecked(), 'Reset matchup');
    check(await page.locator('[aria-pressed=true]').count() === 0, 'Reset choice');
  }
  check(!errors.length, errors.join(', '));
  return 'Passed desktop, mobile and narrow mobile';
}

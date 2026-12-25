import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.clear());
});

test('menu → countdown → pause → game over → replay', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await page.goto('/');
  await expect(page.locator('#shell')).toHaveAttribute('data-screen', 'main');
  await expect(page.locator('#hud')).toBeHidden();

  // Regression: gameplay WASD handlers must not swallow the "s" while typing a name.
  await page.locator('[data-menu="name"]').fill('Relish');
  await expect(page.locator('[data-menu="name"]')).toHaveValue('Relish');

  await page.locator('section[data-screen="main"] [data-action="play"]').click();
  await expect.poll(() => page.evaluate(() => window.hdd.stats().phase)).toBe('countdown');
  await expect
    .poll(() => page.evaluate(() => window.hdd.stats().phase), { timeout: 6_000 })
    .toBe('playing');
  await expect(page.locator('#hud')).toBeVisible();
  await expect(page.locator('[data-hud="onboarding"]')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.hdd.player?.name)).toBe('Relish');

  await page.locator('[data-hud="onboarding-skip"]').click();
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => window.hdd.stats().phase)).toBe('paused');
  await expect(page.locator('section[data-screen="pause"]')).toBeVisible();

  const pausedTick = await page.evaluate(() => window.hdd.stats().tick);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.hdd.stats().tick)).toBe(pausedTick);

  await page.locator('section[data-screen="pause"] [data-action="resume"]').click();
  await expect.poll(() => page.evaluate(() => window.hdd.stats().phase)).toBe('playing');

  await page.evaluate(() => {
    const player = window.hdd.player;
    if (player === undefined) throw new Error('player missing');
    player.x = 10_000;
    player.y = 0;
    player.invulnUntil = 0;
  });
  await expect.poll(() => page.evaluate(() => window.hdd.stats().phase)).toBe('gameOver');
  await expect(page.locator('[data-menu="summary-title"]')).toHaveText('Hit the fence');
  await expect(page.locator('[data-menu="summary-stats"]')).toContainText('Rank ');
  await expect(page.locator('[data-menu="summary-stats"]')).not.toContainText('Rank —');

  await page.locator('section[data-screen="gameOver"] [data-action="restart"]').click();
  await expect.poll(() => page.evaluate(() => window.hdd.stats().phase)).toBe('countdown');
  expect(errors).toEqual([]);
});

test('25-bot arena holds 60 FPS with explicit death causes', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await page.goto('/');
  await page.waitForFunction(() => window.hdd !== undefined);
  await page.evaluate(() => window.hdd.settings.update({ onboardingDone: true }));
  await page.locator('section[data-screen="main"] [data-action="play"]').click();
  await expect
    .poll(() => page.evaluate(() => window.hdd.stats().phase), { timeout: 6_000 })
    .toBe('playing');

  const samples: number[] = [];
  const deathTitles: string[] = [];
  let pressed = false;
  for (let sample = 0; sample < 12; sample += 1) {
    const angle = sample * 0.8;
    await page.mouse.move(720 + Math.cos(angle) * 480, 450 + Math.sin(angle) * 320);
    const shouldPress = sample % 3 === 0;
    if (shouldPress && !pressed) {
      await page.mouse.down();
      pressed = true;
    } else if (!shouldPress && pressed) {
      await page.mouse.up();
      pressed = false;
    }
    await page.waitForTimeout(5_000);
    samples.push(await page.evaluate(() => window.hdd.stats().fps));

    if ((await page.evaluate(() => window.hdd.stats().phase)) === 'gameOver') {
      if (pressed) {
        await page.mouse.up();
        pressed = false;
      }
      const title = await page.locator('[data-menu="summary-title"]').textContent();
      expect(title).toMatch(/^(Hit the fence|Ran into .+|Head-on with .+)$/);
      deathTitles.push(title ?? '');
      await page.locator('section[data-screen="gameOver"] [data-action="restart"]').click();
      await expect
        .poll(() => page.evaluate(() => window.hdd.stats().phase), { timeout: 6_000 })
        .toBe('playing');
    }
  }
  if (pressed) await page.mouse.up();

  expect(Math.min(...samples)).toBeGreaterThanOrEqual(55);
  expect(deathTitles).not.toContain('Wiped out');
  expect(await page.evaluate(() => window.hdd.stats().botRoster)).toBe(25);
  expect(errors).toEqual([]);
});

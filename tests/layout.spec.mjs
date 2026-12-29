// Generic layout rules, checked at every width from 320 to 1440 px and in unusual content states.
// Runs in Chromium, Firefox and WebKit (Safari's engine). See layout-checks.mjs for the rules.
import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { layoutProblems, pseudoLocalize, TEXT_SPACING_CSS } from './layout-checks.mjs';

const PAGES = ['/', '/ro/'];
const SWEEP = [...new Set([...Array.from({ length: 29 }, (_, i) => 320 + i * 40), 375, 390, 412, 721, 1040, 1041, 1239, 1240])].sort((a, b) => a - b);
const QUALITY = {
  commit: 'a'.repeat(40),
  generatedAt: '2026-12-19T20:00:00Z',
  runUrl: 'https://github.com/gdatcu/gdatcu-new-portfolio/actions/runs/1',
  playwright: { passed: 49, failed: 0 },
  axe: { violations: 0 },
  lighthouse: { mobile: { performance: 99, accessibility: 100, bestPractices: 100, seo: 100 } },
};
const LONG_QUALITY = {
  ...QUALITY,
  playwright: { passed: 99999, failed: 99999 },
  axe: { violations: 99999 },
  lighthouse: { mobile: { performance: 100, accessibility: 100, bestPractices: 100, seo: 100 } },
};

async function open(page, path, { width = 1280, height = 900, quality = 'normal' } = {}) {
  await page.setViewportSize({ width, height });
  await page.route('**/quality.json', (route) => (quality === 'missing'
    ? route.fulfill({ status: 404, body: 'not found' })
    : route.fulfill({ json: quality === 'long' ? LONG_QUALITY : QUALITY })));
  await page.goto(path, { waitUntil: 'networkidle' });
  if (quality !== 'missing') await expect(page.locator('#scores')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

async function problemsAt(page, widths, height = 900, opts = {}) {
  const found = [];
  for (const width of widths) {
    await page.setViewportSize({ width, height });
    const problems = await page.evaluate(layoutProblems, opts);
    found.push(...problems.map((p) => `${width}px: ${p}`));
  }
  return found;
}

for (const path of PAGES) {
  test.describe(`layout ${path}`, () => {
    test('every width from 320 to 1440 px', async ({ page }) => {
      test.setTimeout(180_000);
      await open(page, path);
      expect(await problemsAt(page, SWEEP)).toEqual([]);
    });

    test('open menu on phones and tablets', async ({ page }) => {
      await open(page, path, { width: 360 });
      const found = [];
      for (const width of [360, 768, 1000, 1239]) {
        await page.setViewportSize({ width, height: 900 });
        await page.locator('#menuBtn').click();
        await expect(page.locator('#siteNav')).toBeVisible();
        found.push(...(await page.evaluate(layoutProblems, {})).map((p) => `${width}px: ${p}`));
        await page.keyboard.press('Escape');
        await expect(page.locator('#siteNav')).toBeHidden();
      }
      expect(found).toEqual([]);
    });

    test('pipeline results missing', async ({ page }) => {
      await open(page, path, { quality: 'missing' });
      await expect(page.locator('#scores')).toBeHidden();
      await expect(page.locator('#results-meta a')).toHaveAttribute('href', /actions\/workflows\/deploy\.yml$/);
      expect(await problemsAt(page, [320, 360, 768, 1280])).toEqual([]);
    });

    test('very long values in the results', async ({ page }) => {
      await open(page, path, { quality: 'long' });
      await expect(page.locator('[data-q="tests"]')).toHaveText('99999/199998');
      expect(await problemsAt(page, [320, 360, 768, 1280])).toEqual([]);
    });

    test('text about 40% longer (pseudo-localization)', async ({ page }) => {
      test.setTimeout(90_000);
      await open(page, path);
      await page.evaluate(pseudoLocalize);
      expect(await problemsAt(page, [320, 360, 390, 768, 1024, 1041, 1240, 1280, 1440])).toEqual([]);
    });

    test('reflow at 200% and 400% zoom (WCAG 1.4.10)', async ({ page }) => {
      await open(page, path, { width: 640, height: 360 });
      const found = [...(await problemsAt(page, [640], 360)), ...(await problemsAt(page, [320], 256))];
      expect(found).toEqual([]);
    });

    test('user text spacing (WCAG 1.4.12)', async ({ page }) => {
      await open(page, path);
      await page.addStyleTag({ content: TEXT_SPACING_CSS });
      expect(await problemsAt(page, [320, 390, 768, 1041, 1240, 1280])).toEqual([]);
    });
  });
}

// Every other page in the sitemap (articles, privacy, quiz): no pipeline results, no phone menu, mostly long text and links
const SUBPAGES = [...fs.readFileSync('sitemap.xml', 'utf8').matchAll(/<loc>https:\/\/georgedatcu\.com(\/[^<]*)<\/loc>/g)]
  .map((m) => m[1]).filter((p) => p !== '/' && p !== '/ro/');
for (const path of SUBPAGES) {
  test.describe(`layout ${path}`, () => {
    test('every width from 320 to 1440 px', async ({ page }) => {
      test.setTimeout(180_000);
      await open(page, path, { quality: 'missing' });
      expect(await problemsAt(page, SWEEP)).toEqual([]);
    });

    test('text about 40% longer (pseudo-localization)', async ({ page }) => {
      test.setTimeout(90_000);
      await open(page, path, { quality: 'missing' });
      await page.evaluate(pseudoLocalize);
      expect(await problemsAt(page, [320, 390, 768, 1280])).toEqual([]);
    });

    test('reflow at 200% and 400% zoom, and user text spacing (WCAG 1.4.10, 1.4.12)', async ({ page }) => {
      await open(page, path, { width: 640, height: 360, quality: 'missing' });
      const found = [...(await problemsAt(page, [640], 360)), ...(await problemsAt(page, [320], 256))];
      await page.addStyleTag({ content: TEXT_SPACING_CSS });
      found.push(...(await problemsAt(page, [320, 768, 1280])));
      expect(found).toEqual([]);
    });
  });
}

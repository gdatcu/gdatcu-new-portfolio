// Screenshot comparison: every page at 7 widths is compared with the approved reference image in
// tests/__screenshots__/visual/. Any visible change fails the build until it is approved by pushing
// a commit whose message contains [update-snapshots] (the pipeline then saves the new images).
import { test, expect } from '@playwright/test';

const WIDTHS = [320, 360, 390, 768, 1024, 1280, 1440];
const PAGES = [{ path: '/', lang: 'en' }, { path: '/ro/', lang: 'ro' }];
const QUALITY = {
  commit: 'a'.repeat(40),
  generatedAt: '2026-12-19T20:00:00Z',
  runUrl: 'https://github.com/gdatcu/gdatcu-new-portfolio/actions/runs/1',
  playwright: { passed: 49, failed: 0 },
  axe: { violations: 0 },
  lighthouse: { mobile: { performance: 99, accessibility: 100, bestPractices: 100, seo: 100 } },
};

test.use({ reducedMotion: 'reduce' });

async function ready(page, path, width, height = 900) {
  await page.setViewportSize({ width, height });
  await page.route('**/quality.json', (route) => route.fulfill({ json: QUALITY }));
  await page.goto(path, { waitUntil: 'networkidle' });
  await expect(page.locator('#scores')).toBeVisible();
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((img) => (img.complete ? null : new Promise((r) => { img.onload = img.onerror = r; }))));
  });
}

for (const { path, lang } of PAGES) {
  for (const width of WIDTHS) {
    test(`${lang} full page at ${width}px`, async ({ page }) => {
      await ready(page, path, width);
      await expect(page).toHaveScreenshot(`${lang}-${width}.png`, { fullPage: true, mask: [page.locator('#year')] });
    });
  }

  test(`${lang} open menu on a phone`, async ({ page }) => {
    await ready(page, path, 390, 844);
    await page.locator('#menuBtn').click();
    await expect(page.locator('#siteNav')).toBeVisible();
    await expect(page).toHaveScreenshot(`${lang}-390-menu.png`);
  });
}

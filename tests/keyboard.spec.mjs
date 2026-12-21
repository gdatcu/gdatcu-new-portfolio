// Keyboard and screen-reader checks. axe-core finds missing labels and contrast problems;
// these tests use the page the way a keyboard or screen-reader user does.
import { test, expect } from '@playwright/test';

const PAGES = [
  { path: '/', lang: 'en', nav: 'Main', menu: 'Menu', close: 'Close' },
  { path: '/ro/', lang: 'ro', nav: 'Principal', menu: 'Meniu', close: 'Închide' },
];

// Smooth scrolling would move elements while we measure them
test.use({ reducedMotion: 'reduce' });

// What the browser has focused right now, and whether a sighted keyboard user can see it
function focusState() {
  const e = document.activeElement;
  if (!e || e === document.body || e === document.documentElement) return null;
  const r = e.getBoundingClientRect();
  const s = getComputedStyle(e);
  const header = document.querySelector('.site-header').getBoundingClientRect();
  const text = (e.getAttribute('aria-label') || e.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 40);
  return {
    kb: e.dataset.kb ?? null,
    label: `${e.tagName.toLowerCase()} "${text}"`,
    inHeader: !!e.closest('.site-header'),
    inMain: !!e.closest('main'),
    isSkip: e.classList.contains('skip'),
    ring: e.matches(':focus-visible') && s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2,
    onScreen: r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth,
    underHeader: r.top < header.bottom - 1,
  };
}

// Problems with one focus stop, as readable strings
function check(state, where) {
  const out = [];
  if (!state.ring) out.push(`${where}: no visible focus ring on ${state.label}`);
  if (!state.onScreen) out.push(`${where}: ${state.label} is focused but off screen`);
  if (!state.inHeader && !state.isSkip && state.underHeader) out.push(`${where}: ${state.label} is hidden under the sticky header`);
  return out;
}

for (const p of PAGES) {
  test.describe(`keyboard ${p.path}`, () => {
    test.beforeEach(({ browserName }) => {
      // WebKit only tabs to links when the macOS "keyboard navigation" setting is on
      test.skip(browserName === 'webkit', 'WebKit does not tab to links by default');
    });

    test('the first Tab shows the skip link, and it jumps to the content', async ({ page }) => {
      await page.goto(p.path);
      await page.keyboard.press('Tab');
      const first = await page.evaluate(focusState);
      expect(first?.isSkip, 'first Tab stop should be the skip link').toBe(true);
      expect(first.onScreen, 'skip link should slide into view when focused').toBe(true);
      expect(first.ring).toBe(true);
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/#main$/);
      await page.keyboard.press('Tab');
      expect((await page.evaluate(focusState))?.inMain, 'after the skip link, Tab should continue inside the main content').toBe(true);
    });

    test('Tab reaches every link and button in reading order, with a visible focus ring, both ways', async ({ page, isMobile }) => {
      test.skip(isMobile, 'on phones the menu links are behind the menu button (tested below)');
      await page.goto(p.path, { waitUntil: 'networkidle' });
      const total = await page.evaluate(() => {
        const visible = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[hidden]');
        // Links, buttons, and focusable regions (the apps table can scroll sideways, so it is a labelled tab stop)
        const items = [...document.querySelectorAll('a[href], button, [tabindex="0"]')].filter(visible);
        items.forEach((e, i) => { e.dataset.kb = String(i); });
        return items.length;
      });
      expect(total).toBeGreaterThan(20);

      const order = [];
      const problems = [];
      for (let i = 0; i < total; i++) {
        await page.keyboard.press('Tab');
        const s = await page.evaluate(focusState);
        if (!s) { problems.push(`Tab ${i + 1}: focus left the page`); break; }
        order.push(s.kb === null ? s.label : Number(s.kb));
        problems.push(...check(s, `Tab ${i + 1}`));
      }
      expect(order, 'Tab order should follow the reading order').toEqual([...Array(total).keys()]);
      for (let i = total - 2; i >= 0; i--) {
        await page.keyboard.press('Shift+Tab');
        const s = await page.evaluate(focusState);
        if (!s) { problems.push('Shift+Tab: focus left the page'); break; }
        if (Number(s.kb) !== i) problems.push(`Shift+Tab: expected stop ${i}, got ${s.label}`);
        problems.push(...check(s, `Shift+Tab ${total - i}`));
      }
      expect(problems).toEqual([]);
    });

    test('the phone menu opens, moves focus in, and closes with Escape', async ({ page, isMobile }) => {
      test.skip(!isMobile, 'the menu button only appears on small screens');
      await page.goto(p.path);
      const button = page.locator('#menuBtn');
      const nav = page.locator('#siteNav');
      await button.focus();
      await page.keyboard.press('Enter');
      await expect(nav).toBeVisible();
      await expect(button).toHaveAttribute('aria-expanded', 'true');
      await expect(button).toHaveText(p.close);
      await page.keyboard.press('Tab');
      await expect(nav.locator('a').first()).toBeFocused();
      expect(check(await page.evaluate(focusState), 'menu')).toEqual([]);
      await page.keyboard.press('Escape');
      await expect(nav).toBeHidden();
      await expect(button).toHaveAttribute('aria-expanded', 'false');
      await expect(button).toHaveText(p.menu);
      await expect(button, 'Escape should put focus back on the menu button').toBeFocused();
    });
  });

  test.describe(`screen readers ${p.path}`, () => {
    test('get landmarks, a heading outline without gaps, and a name for everything', async ({ page }) => {
      await page.goto(p.path, { waitUntil: 'networkidle' });
      await expect(page.locator('html')).toHaveAttribute('lang', p.lang);
      await expect(page.getByRole('banner')).toHaveCount(1);
      await expect(page.getByRole('main')).toHaveCount(1);
      await expect(page.getByRole('contentinfo')).toHaveCount(1);
      // On phones the closed menu is hidden from screen readers too, as it should be
      await expect(page.getByRole('navigation', { name: p.nav, includeHidden: true })).toHaveCount(1);
      await expect(page.locator('#menuBtn')).toHaveAttribute('aria-controls', 'siteNav');
      await expect(page.locator('#menuBtn')).toHaveAttribute('aria-expanded', 'false');

      const levels = await page.evaluate(() => [...document.querySelectorAll('h1, h2, h3, h4, h5, h6')]
        .filter((h) => h.getClientRects().length > 0).map((h) => Number(h.tagName[1])));
      expect(levels[0], 'the page should start with its h1').toBe(1);
      expect(levels.filter((l) => l === 1), 'exactly one h1').toHaveLength(1);
      const jumps = levels.flatMap((l, i) => (i > 0 && l > levels[i - 1] + 1 ? [`h${levels[i - 1]} -> h${l}`] : []));
      expect(jumps, 'heading levels should not skip').toEqual([]);

      const tree = await page.locator('body').ariaSnapshot();
      const unnamed = tree.split('\n').filter((l) => /^\s*- (link|button|img|region)(\s*:|\s*$|\s+\[)/.test(l));
      expect(unnamed, 'links, buttons, images and regions without an accessible name').toEqual([]);
      // The tick marks in the track record are decoration and must not be read out
      expect(tree).not.toContain('✓');
    });
  });
}

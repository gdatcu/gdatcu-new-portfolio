import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import * as axeModule from '@axe-core/playwright';

const AxeBuilder = axeModule.default?.default ?? axeModule.default ?? axeModule.AxeBuilder;
const LIVE = process.env.LIVE === '1';
const EXPECTED_SHA = process.env.EXPECTED_SHA || '';
const OWN_HOSTS = ['127.0.0.1', 'localhost', 'georgedatcu.com'];

// Fetch a file from inside the page, so the request carries whatever cookies the host's bot
// protection set when the browser loaded the home page (plain HTTP clients can get a challenge page).
async function fetchText(page, path) {
  if (!page.url().startsWith('http')) await page.goto('/');
  return page.evaluate(async (p) => {
    const r = await fetch(p, { cache: 'no-store' });
    return { status: r.status, text: await r.text() };
  }, path);
}

test.describe('home page', () => {
  test('has the title, description, canonical and share tags', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle(/^George Datcu/);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /QA automation/i);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://georgedatcu.com/');
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', 'https://georgedatcu.com/og-image.jpg');
  });

  test('describes George as a Person for search engines', async ({ page }) => {
    await page.goto('/');
    const data = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
    expect(data['@type']).toBe('Person');
    expect(data.name).toBe('George Datcu');
    expect(data.sameAs).toContain('https://qualiadept.eu/');
  });

  test('shows one headline and the main call to action', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('h1')).toBeVisible();
    const cta = page.getByRole('link', { name: 'Start a conversation' });
    await expect(cta).toBeVisible();
    await expect(cta).toHaveAttribute('href', /^mailto:me@georgedatcu\.com/);
  });

  test('every menu link points to a section on the page', async ({ page }) => {
    await page.goto('/');
    const hrefs = await page.locator('#siteNav a[href^="#"]').evaluateAll((links) => links.map((a) => a.getAttribute('href')));
    expect(hrefs.length).toBeGreaterThanOrEqual(5);
    for (const href of hrefs) {
      expect(href).toMatch(/^#[a-z]+$/);
      await expect(page.locator(href)).toHaveCount(1);
    }
  });

  test('every in-page link scrolls to its section, and #top goes to the very top', async ({ page }) => {
    const problems = [];
    for (const path of ['/', '/ro/']) {
      await page.goto(path);
      const hrefs = [...new Set(await page.locator('a[href^="#"]').evaluateAll((l) => l.map((a) => a.getAttribute('href'))))];
      expect(hrefs).toContain('#top');
      for (const href of hrefs) {
        if (href === '#main') continue; // the skip link is tested in keyboard.spec.mjs
        const result = await page.evaluate(async (h) => {
          document.documentElement.style.scrollBehavior = 'auto';
          window.scrollTo(0, 3000);
          await new Promise((r) => setTimeout(r, 50));
          const a = [...document.querySelectorAll(`a[href="${h}"]`)].find((x) => x.getClientRects().length);
          if (!a) return 'hidden'; // e.g. menu links behind the closed phone menu
          a.click();
          await new Promise((r) => setTimeout(r, 150));
          if (h === '#top') return scrollY === 0 ? 'ok' : `stayed at ${Math.round(scrollY)}px instead of going to the top`;
          const t = document.getElementById(h.slice(1));
          if (!t) return 'points to a section that does not exist';
          const top = t.getBoundingClientRect().top;
          const header = document.querySelector('.site-header').getBoundingClientRect().bottom;
          const atEnd = Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight - 1;
          const ok = (top >= header - 1 && top <= header + 40) || (atEnd && top >= header - 1 && top < innerHeight);
          return ok ? 'ok' : `section starts at ${Math.round(top)}px, header ends at ${Math.round(header)}px`;
        }, href);
        if (result !== 'ok' && result !== 'hidden') problems.push(`${path} ${href}: ${result}`);
      }
    }
    expect(problems).toEqual([]);
  });

  test('every external link opens a working page', async ({ page, request, isMobile }) => {
    test.skip(!LIVE || isMobile, 'checked against the live site (after each deploy and every morning), once per run');
    test.setTimeout(180_000);
    const urls = new Set();
    for (const path of ['/', '/ro/', ...SUBPAGES]) {
      await page.goto(path, { waitUntil: 'networkidle' });
      for (const u of await page.locator('a[href^="http"]').evaluateAll((l) => l.map((a) => a.href))) urls.add(u);
    }
    const broken = [];
    const unchecked = [];
    for (const url of urls) {
      if (new URL(url).hostname.endsWith('georgedatcu.com')) continue;
      const res = await request.get(url, {
        maxRedirects: 10, timeout: 30_000, failOnStatusCode: false,
        headers: { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 link-check' },
      }).catch((e) => e);
      if (res instanceof Error) {
        // Some sites (Yahoo Finance) send more header data than Node's HTTP client accepts
        // ("Header overflow"). Try the browser; if that is also turned away from a data-centre IP
        // (consent or bot page), report it as not checked, like 403/429/999 below.
        const viaBrowser = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 }).catch((e) => e);
        if (viaBrowser && !(viaBrowser instanceof Error) && viaBrowser.status() < 400) continue;
        const inBrowser = viaBrowser instanceof Error ? viaBrowser.message.split('\n')[0] : `HTTP ${viaBrowser ? viaBrowser.status() : 'no response'}`;
        if (/Header overflow/i.test(res.message)) {
          unchecked.push(`${url} (headers too large for the HTTP client; browser: ${inBrowser})`);
          continue;
        }
        broken.push(`${url}: no answer (${res.message.split('\n')[0]}; browser: ${inBrowser})`);
        continue;
      }
      // LinkedIn answers automated requests with 999, rate limits answer 429, and some sites (Skillab) block
      // data-centre IPs with 403. None of these says the link is broken for a visitor.
      if ([403, 429, 999].includes(res.status())) { unchecked.push(`${url} (HTTP ${res.status()})`); continue; }
      if (res.status() >= 400) broken.push(`${url}: HTTP ${res.status()}${res.url() !== url ? ` after redirect to ${res.url()}` : ''}`);
    }
    if (unchecked.length) test.info().annotations.push({ type: 'not checked', description: unchecked.join(', ') });
    expect(broken, 'external links that do not open a working page').toEqual([]);
  });

  test('the copy button copies the email address', async ({ page, context, browserName }) => {
    test.skip(browserName !== 'chromium', 'Playwright can grant clipboard access only in Chromium');
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    for (const [path, done] of [['/', 'Copied'], ['/ro/', 'Adresă copiată']]) {
      await page.goto(path);
      const button = page.locator('.copy-email');
      await expect(button).toBeVisible();
      await button.click();
      await expect(page.locator('.copy-status')).toHaveText(done);
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('me@georgedatcu.com');
    }
  });

  test('the booking button opens the Cal.com event, in both languages', async ({ page }) => {
    for (const [path, label] of [['/', 'Book a 30-minute call'], ['/ro/', 'Programează o discuție de 30 de minute']]) {
      await page.goto(path);
      const book = page.locator('#contact').getByRole('link', { name: label });
      await expect(book).toBeVisible();
      await expect(book).toHaveAttribute('href', 'https://cal.com/georgedatcu/30min');
      await expect(book).toHaveAttribute('data-track', 'book');
      await expect(page.locator('a[href*="cal.com"]'), 'one booking link only, in Contact').toHaveCount(1);
    }
  });

  test('the booking page is live and needs confirmation', async ({ page, isMobile }) => {
    test.skip(!LIVE || isMobile, 'checked against the live site (after each deploy and every morning), once per run');
    test.setTimeout(60_000);
    const res = await page.goto('https://cal.com/georgedatcu/30min', { waitUntil: 'domcontentloaded' });
    const title = page.getByText('30-minute call').first();
    const loaded = await title.waitFor({ timeout: 30_000 }).then(() => true, () => false);
    if (!loaded) {
      // Cal.com sometimes shows a bot check to CI machines; that is not a problem with the site
      test.info().annotations.push({ type: 'not checked', description: `cal.com answered ${res && res.status()} without the event page` });
      return;
    }
    await expect(page.getByText('Requires confirmation').first(), 'every booking must wait for approval').toBeVisible();
  });

  test('the visit counter never runs in automated browsers', async ({ page }) => {
    const counted = [];
    page.on('request', (r) => { if (r.url().includes('/stats/')) counted.push(r.url()); });
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.locator('.copy-email').click();
    await page.locator('#contact a[data-track="book"]').evaluate((a) => a.addEventListener('click', (e) => e.preventDefault(), { once: true }));
    await page.locator('#contact a[data-track="book"]').click();
    await page.goto('/ro/', { waitUntil: 'networkidle' });
    expect(counted, 'tests and Lighthouse must not inflate the visit numbers').toEqual([]);
  });

  test('loads the portrait', async ({ page }) => {
    await page.goto('/');
    const img = page.locator('.hero-photo img');
    await expect(img).toHaveAttribute('alt', /George Datcu/);
    await expect.poll(() => img.evaluate((i) => (i.complete ? i.naturalWidth : 0))).toBeGreaterThan(0);
    // Browsers get the small WebP version, not the JPEG fallback
    expect(await img.evaluate((i) => i.currentSrc)).toMatch(/portrait-\d+\.webp$/);
  });

  test('uses only self-hosted fonts and makes no third-party requests', async ({ page }) => {
    const external = [];
    page.on('request', (r) => {
      const host = new URL(r.url()).hostname;
      if (!OWN_HOSTS.includes(host)) external.push(r.url());
    });
    await page.goto('/', { waitUntil: 'networkidle' });
    expect(external).toEqual([]);
    const loaded = await page.evaluate(async () => {
      await document.fonts.ready;
      const families = [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, ''));
      return [...new Set(families)].sort();
    });
    expect(loaded).toEqual(expect.arrayContaining(['Archivo', 'JetBrains Mono']));
  });

  test('does not scroll sideways', async ({ page }) => {
    await page.goto('/');
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
  });

  test('has no broken requests or script errors', async ({ page }) => {
    const problems = [];
    page.on('pageerror', (e) => problems.push(`script error: ${e.message}`));
    page.on('response', (r) => { if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`); });
    page.on('requestfailed', (r) => problems.push(`failed: ${r.url()}`));
    await page.goto('/', { waitUntil: 'networkidle' });
    expect(problems).toEqual([]);
  });

  test('opens and closes the mobile menu', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'the menu button only appears on small screens');
    await page.goto('/');
    const button = page.locator('#menuBtn');
    const nav = page.locator('#siteNav');
    await expect(nav).toBeHidden();
    await button.click();
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expect(nav).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(nav).toBeHidden();
    await expect(button).toHaveAttribute('aria-expanded', 'false');
  });

  test('renders the pipeline results from quality.json', async ({ page }) => {
    const fakeSha = 'a'.repeat(40);
    if (!LIVE) {
      await page.route('**/quality.json', (route) => route.fulfill({
        json: {
          commit: fakeSha,
          generatedAt: '2026-12-19T20:00:00Z',
          runUrl: 'https://github.com/gdatcu/gdatcu-new-portfolio/actions/runs/1',
          playwright: { passed: 20, failed: 0 },
          axe: { violations: 0 },
          lighthouse: { mobile: { performance: 97, accessibility: 100, bestPractices: 100, seo: 100 } },
        },
      }));
    }
    await page.goto('/');
    await expect(page.locator('#scores')).toBeVisible();
    await expect(page.locator('[data-q="axe"]')).toHaveText('0');
    if (!LIVE) await expect(page.locator('[data-q="tests"]')).toHaveText('20/20');
    const sha = LIVE ? EXPECTED_SHA || '[0-9a-f]{40}' : fakeSha;
    await expect(page.locator('#results-meta a').first()).toHaveAttribute('href', new RegExp(`/commit/${sha}$`));
  });

  test('has no WCAG 2.1 AA accessibility violations', async ({ page }, testInfo) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    fs.mkdirSync('reports', { recursive: true });
    fs.writeFileSync(
      `reports/axe-${testInfo.project.name}${LIVE ? '-live' : ''}.json`,
      JSON.stringify({
        violations: results.violations.length,
        rulesPassed: results.passes.length,
        incomplete: results.incomplete.length,
        details: results.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.map((n) => n.target.join(' ')) })),
      }, null, 2),
    );
    expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} element(s))`)).toEqual([]);
  });
});

async function axeScan(page, testInfo, prefix) {
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  fs.mkdirSync('reports', { recursive: true });
  fs.writeFileSync(
    `reports/axe-${prefix}${testInfo.project.name}${LIVE ? '-live' : ''}.json`,
    JSON.stringify({
      violations: results.violations.length,
      rulesPassed: results.passes.length,
      incomplete: results.incomplete.length,
      details: results.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.map((n) => n.target.join(' ')) })),
    }, null, 2),
  );
  return results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} element(s))`);
}

const FAKE_QUALITY = {
  commit: 'a'.repeat(40),
  generatedAt: '2026-12-19T20:00:00Z',
  runUrl: 'https://github.com/gdatcu/gdatcu-new-portfolio/actions/runs/1',
  playwright: { passed: 20, failed: 0 },
  axe: { violations: 0 },
  lighthouse: { mobile: { performance: 97, accessibility: 100, bestPractices: 100, seo: 100 } },
};

test.describe('Romanian page', () => {
  test('is in Romanian, with canonical and hreflang links both ways', async ({ page }) => {
    await page.goto('/ro/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ro');
    await expect(page).toHaveTitle(/^George Datcu — Inginer QA Automation/);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://georgedatcu.com/ro/');
    await expect(page.locator('meta[property="og:locale"]')).toHaveAttribute('content', 'ro_RO');
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', 'https://georgedatcu.com/og-image-ro.jpg');
    for (const p of ['/', '/ro/']) {
      await page.goto(p);
      await expect(page.locator('link[rel="alternate"][hreflang="en"]')).toHaveAttribute('href', 'https://georgedatcu.com/');
      await expect(page.locator('link[rel="alternate"][hreflang="ro"]')).toHaveAttribute('href', 'https://georgedatcu.com/ro/');
      await expect(page.locator('link[rel="alternate"][hreflang="x-default"]')).toHaveAttribute('href', 'https://georgedatcu.com/');
    }
  });

  test('has the same sections and track record as the English page', async ({ page }) => {
    await page.goto('/ro/');
    for (const id of ['services', 'work', 'cases', 'tested', 'academy', 'about', 'recommendations', 'writing', 'learn', 'contact']) {
      await expect(page.locator(`#${id}`)).toHaveCount(1);
    }
    await expect(page.locator('.tests li')).toHaveCount(6);
    await expect(page.locator('h1')).toContainText('Teste automate stabile');
    await expect(page.getByRole('link', { name: 'Hai să vorbim' })).toHaveAttribute('href', /^mailto:me@georgedatcu\.com/);
    const text = await page.locator('main').innerText();
    for (const english of ['Start a conversation', 'Selected work', 'Tested on every deploy', 'Latest pipeline results', 'See the work', 'Case studies', 'What I did', 'How it works', 'Example:', 'Book a 30-minute call', 'I confirm each request', 'All articles on QualiAdept', 'I write about']) {
      expect(text, `English text left on the Romanian page: "${english}"`).not.toContain(english);
    }
  });

  test('the language switch goes to Romanian and back', async ({ page, isMobile }) => {
    await page.goto('/');
    if (isMobile) await page.locator('#menuBtn').click();
    await page.getByRole('link', { name: 'Română' }).click();
    await expect(page).toHaveURL(/\/ro\/$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'ro');
    if (isMobile) {
      await expect(page.locator('#menuBtn')).toHaveText('Meniu');
      await page.locator('#menuBtn').click();
      await expect(page.locator('#menuBtn')).toHaveText('Închide');
    }
    await page.getByRole('link', { name: 'English' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    expect(new URL(page.url()).pathname).toBe('/');
  });

  test('loads its styles, fonts and portrait, with no broken or third-party requests', async ({ page }) => {
    const problems = [];
    page.on('pageerror', (e) => problems.push(`script error: ${e.message}`));
    page.on('response', (r) => { if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`); });
    page.on('request', (r) => { if (!OWN_HOSTS.includes(new URL(r.url()).hostname)) problems.push(`third-party: ${r.url()}`); });
    await page.goto('/ro/', { waitUntil: 'networkidle' });
    expect(problems).toEqual([]);
    const styled = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
    expect(styled).toContain('Archivo');
    const img = page.locator('.hero-photo img');
    await expect.poll(() => img.evaluate((i) => (i.complete ? i.naturalWidth : 0))).toBeGreaterThan(0);
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
  });

  test('shows the pipeline results in Romanian', async ({ page }) => {
    if (!LIVE) await page.route('**/quality.json', (route) => route.fulfill({ json: FAKE_QUALITY }));
    await page.goto('/ro/');
    await expect(page.locator('#scores')).toBeVisible();
    await expect(page.locator('#results-meta')).toContainText('Măsurat pe commit-ul');
    await expect(page.locator('#results-meta a').last()).toHaveText('Vezi rularea din pipeline');
  });

  test('has no WCAG 2.1 AA accessibility violations', async ({ page }, testInfo) => {
    await page.goto('/ro/', { waitUntil: 'networkidle' });
    expect(await axeScan(page, testInfo, 'ro-')).toEqual([]);
  });
});

test.describe('layout in both languages', () => {
  for (const path of ['/', '/ro/']) {
    test(`hero fits the first screen and headings stay short (${path})`, async ({ page, isMobile }) => {
      test.skip(isMobile, 'measured on the desktop viewport');
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.goto(path);
      await page.evaluate(() => document.fonts.ready);
      const m = await page.evaluate(() => {
        const lines = (el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight));
        const cta = document.querySelector('.hero .btn').getBoundingClientRect();
        const photo = document.querySelector('.hero-photo').getBoundingClientRect();
        return { h1: lines(document.querySelector('h1')), contact: lines(document.querySelector('#contact-title')),
                 ctaBottom: cta.bottom, photoTop: photo.top, vh: innerHeight };
      });
      expect(m.h1, 'hero headline lines').toBeLessThanOrEqual(4);
      expect(m.contact, 'contact headline lines').toBeLessThanOrEqual(3);
      expect(m.ctaBottom, 'main button visible without scrolling').toBeLessThanOrEqual(m.vh);
      expect(m.photoTop, 'portrait starts near the top of the hero').toBeLessThan(m.vh / 2);
    });
  }
});

test.describe('case studies', () => {
  for (const path of ['/', '/ro/']) {
    test(`shows four case studies, each with situation, work and result (${path})`, async ({ page }) => {
      await page.goto(path);
      const cases = page.locator('#cases .case');
      await expect(cases).toHaveCount(4);
      for (let i = 0; i < 4; i++) {
        await expect(cases.nth(i).locator('h3')).toBeVisible();
        await expect(cases.nth(i).locator('dt')).toHaveCount(3);
        await expect(cases.nth(i).locator('.case-result')).not.toBeEmpty();
      }
    });
  }
});

test.describe('writing', () => {
  for (const [path, lang, more] of [['/', 'en', 'All articles on QualiAdept'], ['/ro/', 'ro', 'Toate articolele, pe QualiAdept']]) {
    test(`lists five articles that link out, in the page's language where one exists (${path})`, async ({ page }) => {
      await page.goto(path);
      const items = page.locator('#writing .articles li');
      await expect(items).toHaveCount(5);
      for (let i = 0; i < 5; i++) {
        await expect(items.nth(i).locator('h3 a')).toBeVisible();
        await expect(items.nth(i).locator('.art-desc')).not.toBeEmpty();
        await expect(items.nth(i).locator('.art-meta')).toContainText(/\d{4} · \d+ min · (QualiAdept|this site|pe acest site)/);
      }
      const hrefs = await items.locator('h3 a').evaluateAll((l) => l.map((a) => a.getAttribute('href')));
      for (const href of hrefs) {
        expect(href, 'articles live on this site or on QualiAdept').toMatch(/^((\/ro)?\/articles\/[a-z0-9-]+\/|https:\/\/qualiadept\.eu\/(en|ro)\/articles\/)/);
        if (href.includes('qualiadept.eu')) expect(href, 'QualiAdept article in the page language').toContain(`/${lang}/articles/`);
      }
      // the article on this site, in the page's language
      const own = items.locator(`a[href^="${lang === 'ro' ? '/ro' : ''}/articles/"]`);
      await expect(own).toHaveCount(1);
      await expect(own).toHaveAttribute('href', lang === 'ro' ? ARTICLE_RO_INTERVIEW : ARTICLE);
      await expect(own).not.toHaveAttribute('lang', /.+/);
      const moreLinks = page.locator('#writing .writing-more a');
      await expect(moreLinks).toHaveCount(2);
      await expect(moreLinks.nth(0)).toHaveText(more);
      await expect(moreLinks.nth(0)).toHaveAttribute('href', `https://qualiadept.eu/${lang}/articles/`);
      await expect(moreLinks.nth(1)).toHaveAttribute('href', lang === 'ro' ? '/ro/articles/' : '/articles/');
    });
  }
});

// Learn with me: built from the Career Radar & Lab list at deploy time (scripts/learn.mjs), so these
// tests check the shape and the rules, never a fixed number of labs: new labs appear by themselves.
const LESSON_URL = /^https:\/\/gdatcu\.github\.io\/career-radar-lab\/[A-Za-z0-9._~\/#%-]*$/;
const REPO_URL = /^https:\/\/github\.com\/gdatcu\/[A-Za-z0-9._-]+\/?$/;
const LEARN = [
  { path: '/learn/', home: '/', lang: 'en', h1: 'Learn with me', lesson: 'Lesson', repo: 'Starter repo', all: 'All labs' },
  { path: '/ro/learn/', home: '/ro/', lang: 'ro', h1: 'Învață cu mine', lesson: 'Lecția', repo: 'Repo de pornire', all: 'Toate laboratoarele' },
];
const labsOn = (page) => page.locator('main .labs > li').evaluateAll((items) => items.map((li) => ({
  id: li.id,
  title: li.querySelector('h2 a, h3 a')?.getAttribute('href'),
  date: li.querySelector('.art-meta time')?.getAttribute('datetime'),
})));

test.describe('learn with me', () => {
  for (const l of LEARN) {
    test(`lists the career labs newest first, each with a lesson and a starter repo on the allowed sites (${l.path})`, async ({ page }) => {
      await page.goto(l.path);
      await expect(page.locator('html')).toHaveAttribute('lang', l.lang);
      await expect(page.locator('h1')).toHaveText(l.h1);
      await expect(page.locator('.article-head .dek a')).toHaveAttribute('href', 'https://gdatcu.github.io/career-radar-lab/');
      await expect(page.locator(`.page-nav a[aria-current="page"]`)).toHaveAttribute('href', l.path);
      const items = page.locator('main .labs > li');
      const n = await items.count();
      expect(n, 'at least one lab').toBeGreaterThan(0);
      for (let i = 0; i < n; i++) {
        const item = items.nth(i);
        await expect(item).toHaveAttribute('id', /^[a-z0-9][a-z0-9-]*$/);
        const lesson = await item.locator('h2 a').getAttribute('href');
        expect(lesson).toMatch(LESSON_URL);
        await expect(item.locator('.art-desc')).not.toBeEmpty();
        await expect(item.locator('.art-meta')).toContainText(/\d{4} · (QA|Java|AI) · Lab #\d{2,} · /);
        const links = item.locator('.lab-links a');
        await expect(links.nth(0)).toHaveAttribute('href', lesson);
        await expect(links.nth(0)).toContainText(l.lesson);
        await expect(links.nth(1)).toHaveAttribute('href', REPO_URL);
        await expect(links.nth(1)).toContainText(l.repo);
        for (const href of await item.locator('a').evaluateAll((a) => a.map((x) => x.getAttribute('href')))) {
          expect(href, 'every lab link is a full https address on Career Radar & Lab or GitHub').toMatch(new RegExp(`${LESSON_URL.source}|${REPO_URL.source}`));
        }
        // lessons and repositories are in English: on the Romanian page every lab link says so
        if (l.lang === 'ro') await expect(item.locator('a:not([hreflang="en"])')).toHaveCount(0);
      }
      const dates = (await labsOn(page)).map((x) => x.date);
      expect(dates.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))).toBe(true);
      expect(dates, 'newest first').toEqual([...dates].sort().reverse());
    });

    test(`the home page shows the newest labs and links to all of them (${l.home})`, async ({ page }) => {
      await page.goto(l.path);
      const all = await labsOn(page);
      await page.goto(l.home);
      const teaser = await page.locator('#learn .labs > li').evaluateAll((items) => items.map((li) => li.querySelector('h3 a').getAttribute('href')));
      expect(teaser.length).toBe(Math.min(3, all.length));
      expect(teaser).toEqual(all.slice(0, 3).map((x) => x.title));
      await expect(page.locator('main .labs > li'), 'labs appear only in the Learn with me section').toHaveCount(teaser.length);
      await expect(page.locator('#learn .writing-more a').first()).toHaveText(l.all);
      await expect(page.locator('#learn .writing-more a').first()).toHaveAttribute('href', l.path);
      await expect(page.locator('#siteNav a[href="#learn"]')).toHaveCount(1);
    });
  }

  test('the English and Romanian pages list the same labs, in the same order', async ({ page }) => {
    await page.goto('/learn/');
    const en = await labsOn(page);
    await page.goto('/ro/learn/');
    expect(await labsOn(page)).toEqual(en);
  });

  test('the checked list of labs is published with the site, and matches the page', async ({ page }) => {
    const { status, text } = await fetchText(page, '/learn/labs.json');
    expect(status).toBe(200);
    const data = JSON.parse(text);
    expect(data.version).toBe(1);
    await page.goto('/learn/');
    expect((await labsOn(page)).map((x) => x.id)).toEqual(data.labs.map((x) => x.id));
  });
});

test.describe('recommendations', () => {
  const colleagues = ['Kseniia Zakharova', 'George Petre', 'Torben Ralfs', 'Olexandr Krykn', 'Sebastian Toader'];
  const students = ['Alin Tcaciuc', 'Alexandru Timofte', 'Gina Burcea', 'Cristian Trif', 'Marius Cimpianu', 'Tudor Itu', 'Denisa Hodișan'];
  const POST = 'https://www.linkedin.com/posts/georgedatcu_testareautomata-qaautomation-delamanuallaautomat-ugcPost-7377061489418989569-BFxs/';
  for (const [path, lang, more, post, student] of [
    ['/', 'en', 'All recommendations on LinkedIn', 'Student comments on LinkedIn', /^Former student · 20\d\d$/],
    ['/ro/', 'ro', 'Toate recomandările, pe LinkedIn', 'Comentariile cursanților, pe LinkedIn', /^Fost(ă)? cursant(ă)? · 20\d\d$/],
  ]) {
    test(`colleagues and former students, with who wrote each quote, between About and Writing (${path})`, async ({ page }) => {
      await page.goto(path);
      const ids = await page.locator('main > section[id]').evaluateAll((s) => s.map((e) => e.id));
      expect(ids.indexOf('recommendations'), 'right after About').toBe(ids.indexOf('about') + 1);
      expect(ids.indexOf('writing'), 'right before Writing').toBe(ids.indexOf('recommendations') + 1);
      const col = page.locator('#recommendations .quotes.colleagues li');
      await expect(col).toHaveCount(colleagues.length);
      for (let i = 0; i < colleagues.length; i++) {
        await expect(col.nth(i).locator('blockquote')).toContainText(/“.{40,}”/);
        await expect(col.nth(i).locator('figcaption strong')).toHaveText(colleagues[i]);
        await expect(col.nth(i).locator('.quote-meta')).toContainText(/ · 20\d\d$/);
        // quotes stay in the words they were written in, so the Romanian page marks them as English
        if (lang === 'ro') await expect(col.nth(i).locator('blockquote')).toHaveAttribute('lang', 'en');
      }
      // students wrote in Romanian: the English page shows the original, marked as Romanian, and a translation
      const stu = page.locator('#recommendations .quotes.students li');
      await expect(stu).toHaveCount(students.length);
      for (let i = 0; i < students.length; i++) {
        await expect(stu.nth(i).locator('blockquote')).toContainText(/“.{40,}”/);
        await expect(stu.nth(i).locator('figcaption strong')).toHaveText(students[i]);
        await expect(stu.nth(i).locator('.quote-meta')).toHaveText(student);
        if (lang === 'en') {
          await expect(stu.nth(i).locator('blockquote')).toHaveAttribute('lang', 'ro');
          await expect(stu.nth(i).locator('.quote-translation')).toHaveText(/^Translation: “.{40,}”$/);
        } else {
          await expect(stu.nth(i).locator('.quote-translation')).toHaveCount(0);
        }
      }
      // the case studies name no client, so neither do the quotes
      await expect(page.locator('#recommendations')).not.toContainText(/Deutsche|Bank/i);
      await expect(page.locator('#recommendations .quotes-note')).toContainText(lang === 'ro' ? 'în engleză' : 'my translation');
      const links = page.locator('#recommendations .quotes-more a');
      await expect(links).toHaveCount(2);
      await expect(links.nth(0)).toHaveText(more);
      await expect(links.nth(0)).toHaveAttribute('href', 'https://www.linkedin.com/in/georgedatcu/details/recommendations/');
      await expect(links.nth(1)).toHaveText(post);
      await expect(links.nth(1)).toHaveAttribute('href', POST);
    });
  }
});

const ARTICLE = '/articles/what-i-look-for-in-qa-and-java-candidates/';
const LINKEDIN_ORIGINAL = 'https://www.linkedin.com/pulse/what-i-look-qa-java-candidates-now-market-got-picky-george-datcu-kaigf/';
const ARTICLE_RO = '/ro/articles/plan-istqb-ctfl-30-zile/';
const LINKEDIN_ORIGINAL_RO = 'https://www.linkedin.com/pulse/cum-treci-examenul-istqb-ctfl-v40-din-prima-plan-de-studiu-datcu-cjuxe/';
// Translations: the interview article in Romanian, the ISTQB plan in English
const ARTICLE_RO_INTERVIEW = '/ro/articles/ce-caut-la-candidatii-qa-si-java/';
const ARTICLE_ISTQB_EN = '/articles/istqb-ctfl-30-day-plan/';
const PRIVACY = '/privacy/';
const PRIVACY_RO = '/ro/confidentialitate/';
const QUIZ = '/quiz/';
const QUIZ_RO = '/ro/quiz/';
// The sitemap is the one list of pages: every test below that loops over pages reads it, and a
// test checks that it lists every page in the repo, so a new page can't be left untested.
const SITEMAP_XML = fs.readFileSync('sitemap.xml', 'utf8');
const ALL_PAGES = [...SITEMAP_XML.matchAll(/<loc>https:\/\/georgedatcu\.com(\/[^<]*)<\/loc>/g)].map((m) => m[1]);
// Every page apart from the two home pages
const SUBPAGES = ALL_PAGES.filter((p) => p !== '/' && p !== '/ro/');
// [English page, Romanian page], from the hreflang pairs in the sitemap
const PAIRS = [...new Set([...SITEMAP_XML.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => {
  const href = (lang) => (m[1].match(new RegExp(`hreflang="${lang}" href="https://georgedatcu\\.com([^"]*)"`)) || [])[1];
  return href('en') && href('ro') ? `${href('en')} ${href('ro')}` : '';
}))].filter((pair) => pair && !pair.startsWith('/ ')).map((pair) => pair.split(' '));

test.describe('articles on this site', () => {
  test('the articles page lists both articles in English, newest first, and links to QualiAdept', async ({ page }) => {
    await page.goto('/articles/');
    await expect(page).toHaveTitle('Articles — George Datcu');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://georgedatcu.com/articles/');
    await expect(page.locator('link[hreflang="ro"]')).toHaveAttribute('href', 'https://georgedatcu.com/ro/articles/');
    await expect(page.locator('h1')).toHaveCount(1);
    const items = page.locator('.articles li');
    await expect(items).toHaveCount(2);
    expect(await items.locator('h2 a').evaluateAll((l) => l.map((a) => a.getAttribute('href')))).toEqual([ARTICLE, ARTICLE_ISTQB_EN]);
    await expect(items.first().locator('.art-meta')).toContainText('12 Dec 2026');
    await expect(items.nth(1).locator('.art-meta')).toContainText('5 Dec 2026 · 4 min · translated from Romanian');
    await expect(items.locator('h2 a[lang]')).toHaveCount(0);
    await expect(page.locator('.writing-more a').first()).toHaveAttribute('href', 'https://qualiadept.eu/en/articles/');
    await expect(page.locator('.writing-more a').nth(1)).toHaveAttribute('href', '/feed.xml');
    await expect(page.locator('.page-nav a[lang="ro"]')).toHaveAttribute('href', '/ro/articles/');
    await expect(page.getByRole('link', { name: 'George Datcu' }).first()).toHaveAttribute('href', '/');
  });

  test('the Romanian articles page lists both articles in Romanian, newest first', async ({ page }) => {
    await page.goto('/ro/articles/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ro');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://georgedatcu.com/ro/articles/');
    await expect(page.locator('h1')).toHaveCount(1);
    const items = page.locator('.articles li');
    await expect(items).toHaveCount(2);
    expect(await items.locator('h2 a').evaluateAll((l) => l.map((a) => a.getAttribute('href')))).toEqual([ARTICLE_RO_INTERVIEW, ARTICLE_RO]);
    await expect(items.first().locator('.art-meta')).toContainText('12 dec. 2026 · 5 min · tradus din engleză');
    await expect(items.locator('h2 a[lang]')).toHaveCount(0);
    await expect(page.locator('.writing-more a').first()).toHaveAttribute('href', 'https://qualiadept.eu/ro/articles/');
    await expect(page.locator('.writing-more a').nth(1)).toHaveAttribute('href', '/ro/feed.xml');
    await expect(page.getByRole('link', { name: 'George Datcu' }).first()).toHaveAttribute('href', '/ro/');
    await expect(page.getByRole('link', { name: 'Sari la conținut' })).toHaveAttribute('href', '#main');
  });

  for (const [en, ro] of PAIRS) {
    test(`${en} and ${ro} point to each other for search engines and readers`, async ({ page }) => {
      for (const [path, lang, other, otherLang] of [[en, 'en', ro, 'ro'], [ro, 'ro', en, 'en']]) {
        await page.goto(path);
        await expect(page.locator('html')).toHaveAttribute('lang', lang);
        await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `https://georgedatcu.com${path}`);
        await expect(page.locator(`link[rel="alternate"][hreflang="${lang}"]`)).toHaveAttribute('href', `https://georgedatcu.com${path}`);
        await expect(page.locator(`link[rel="alternate"][hreflang="${otherLang}"]`)).toHaveAttribute('href', `https://georgedatcu.com${other}`);
        const sw = page.locator(`.page-nav a[hreflang="${otherLang}"]`);
        await expect(sw).toHaveAttribute('href', other);
        await expect(sw).toHaveText(otherLang === 'ro' ? 'Română' : 'English');
      }
    });
  }

  for (const [original, translation, word] of [[ARTICLE, ARTICLE_RO_INTERVIEW, 'tradus'], [ARTICLE_RO, ARTICLE_ISTQB_EN, 'translated']]) {
    test(`the translation ${translation} keeps every section, list item and link of the original`, async ({ page }) => {
      const shape = async (path) => {
        await page.goto(path);
        return page.locator('.prose').evaluate((p) => ({
          h2: p.querySelectorAll('h2').length, li: p.querySelectorAll('li').length,
          links: p.querySelectorAll('a').length, paragraphs: p.querySelectorAll('p').length,
          hosts: [...p.querySelectorAll('a')].map((a) => new URL(a.href).hostname),
        }));
      };
      const a = await shape(original);
      const b = await shape(translation);
      expect(b).toEqual(a);
      await expect(page.locator('.article-meta')).toContainText(word);
      const ld = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
      expect(ld.translationOfWork.url).toBe(`https://georgedatcu.com${original}`);
      const hrefs = await page.locator('.prose a').evaluateAll((l) => l.map((x) => x.getAttribute('href')));
      for (const h of hrefs) expect(h, 'links in the article go to full https addresses').toMatch(/^https:\/\//);
      const qa = hrefs.filter((h) => h.startsWith('https://qualiadept.eu/'));
      const lang = translation.startsWith('/ro/') ? 'ro' : 'en';
      // QualiAdept links go to the version in the page's language (the one "English version" link aside)
      expect(qa.filter((h) => !h.includes(`/${lang}/`)).length, 'QualiAdept links in the page language').toBeLessThanOrEqual(1);
    });
  }

  test('the Romanian article has its own address, the full text and the LinkedIn original', async ({ page }) => {
    await page.goto(ARTICLE_RO);
    await expect(page.locator('html')).toHaveAttribute('lang', 'ro');
    await expect(page).toHaveTitle('Cum treci examenul ISTQB CTFL v4.0 din prima: plan de studiu pe 30 de zile — George Datcu');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `https://georgedatcu.com${ARTICLE_RO}`);
    await expect(page.locator('meta[property="og:locale"]')).toHaveAttribute('content', 'ro_RO');
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', `https://georgedatcu.com${ARTICLE_RO}og.jpg`);
    const ld = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
    expect(ld['@type']).toBe('Article');
    expect(ld.inLanguage).toBe('ro');
    expect(ld.datePublished).toBe('2026-12-05');
    await expect(page.locator('.article-meta a')).toHaveAttribute('href', LINKEDIN_ORIGINAL_RO);
    await expect(page.locator('.prose h2')).toHaveText(['1. Unde sunt punctele la ISTQB CTFL v4.0', '2. Planul în 4 sprinturi (60–90 min/zi)',
      '3. Tratează-ți greșelile ca pe niște bug-uri', 'Resurse 100% gratuite pe platforma QualiAdept LMS']);
    // the exam distribution adds up to 40 questions
    const counts = await page.locator('.prose h2:first-of-type ~ ul').first().locator('li').evaluateAll((l) => l.map((li) => Number(li.textContent.match(/(\d+) întrebări/)[1])));
    expect(counts.reduce((a, b) => a + b, 0)).toBe(40);
    const hrefs = await page.locator('.prose a').evaluateAll((l) => l.map((a) => a.getAttribute('href')));
    expect(hrefs.length).toBe(4);
    for (const h of hrefs) expect(h).toMatch(/^https:\/\//);
    expect(hrefs.filter((h) => h.includes('lms.qualiadept.eu')), 'QualiAdept links use the main domain').toEqual([]);
    await expect(page.locator('.article-back a')).toHaveText(['Toate articolele', 'Pagina principală']);
  });

  test('the article page has its own address, the full text and the LinkedIn original', async ({ page }) => {
    await page.goto(ARTICLE);
    await expect(page).toHaveTitle(/^What I Look for in QA and Java Candidates Now That the Market Got Picky — George Datcu$/);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `https://georgedatcu.com${ARTICLE}`);
    await expect(page.locator('meta[property="og:type"]')).toHaveAttribute('content', 'article');
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /.{80,}/);
    const ld = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
    expect(ld['@type']).toBe('Article');
    expect(ld.datePublished).toBe('2026-12-12');
    expect(ld.author.name).toBe('George Datcu');
    await expect(page.locator('h1')).toHaveText('What I Look for in QA and Java Candidates Now That the Market Got Picky');
    await expect(page.locator('.article-meta a')).toHaveAttribute('href', LINKEDIN_ORIGINAL);
    // every section of the original is here, in order
    await expect(page.locator('.prose h2')).toHaveText(['What the data says, in three lines', 'What doesn’t impress anymore', 'What I look for now',
      'The questions I ask', 'How to prepare in two hours', 'For hiring teams', 'Key takeaways', 'Conclusion', 'Sources']);
    await expect(page.locator('.prose .sources li')).toHaveCount(5);
    const hrefs = await page.locator('.prose a').evaluateAll((l) => l.map((a) => a.getAttribute('href')));
    expect(hrefs.length).toBeGreaterThanOrEqual(10);
    for (const h of hrefs) expect(h, 'links in the article go to full https addresses').toMatch(/^https:\/\//);
    expect(hrefs.filter((h) => h.includes('lms.qualiadept.eu')), 'QualiAdept links use the main domain').toEqual([]);
    await expect(page.locator('.article-back a')).toHaveText(['All articles', 'Home page']);
  });

  for (const path of SUBPAGES) {
    test(`loads cleanly, is styled and passes axe (${path})`, async ({ page }) => {
      const problems = [];
      page.on('pageerror', (e) => problems.push(`script error: ${e.message}`));
      page.on('response', (r) => { if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`); });
      page.on('requestfailed', (r) => problems.push(`failed: ${r.url()}`));
      await page.addInitScript(() => {
        window.__csp = [];
        document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
      });
      await page.goto(path, { waitUntil: 'networkidle' });
      expect(problems).toEqual([]);
      expect(await page.evaluate(() => window.__csp)).toEqual([]);
      expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toContain('Archivo');
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
      const third = await page.evaluate(() => performance.getEntriesByType('resource').map((r) => r.name).filter((u) => new URL(u).origin !== location.origin));
      expect(third, 'no third-party requests').toEqual([]);
    });
  }
});

test.describe('privacy', () => {
  for (const [path, lang, h1, words] of [[PRIVACY, 'en', 'What this site records', ['IP addresses', 'cookies', 'Hostico', 'Cal.com', '?nocount']],
    [PRIVACY_RO, 'ro', 'Ce înregistrează site-ul', ['adrese IP', 'cookie-uri', 'Hostico', 'Cal.com', '?nocount']]]) {
    test(`says what is counted, what is not, and who to ask (${path})`, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      await expect(page.locator('h1')).toHaveCount(1);
      await expect(page.locator('h1')).toContainText(h1);
      await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /.{80,}/);
      const text = await page.locator('main').innerText();
      for (const w of words) expect(text).toContain(w);
      await expect(page.locator('.prose a[href^="mailto:me@georgedatcu.com"]')).toHaveCount(1);
      await expect(page.locator('.prose a[href="https://cal.com/privacy"]')).toHaveCount(1);
      await expect(page.locator('.site-footer a[aria-current="page"]')).toHaveAttribute('href', path);
    });
  }

  test('every page links to the privacy page in its own language, in the footer', async ({ page }) => {
    for (const path of ['/', '/ro/', ...SUBPAGES]) {
      await page.goto(path);
      const ro = path.startsWith('/ro/');
      const link = page.locator('.site-footer .footer-links a').first();
      await expect(link, path).toHaveAttribute('href', ro ? PRIVACY_RO : PRIVACY);
      await expect(link, path).toHaveText(ro ? 'Confidențialitate' : 'Privacy');
      await expect(page.locator('.site-footer a[href="#top"]'), path).toHaveCount(1);
    }
  });

  test('the counter really stores no IP address or browser details (what the page promises)', async () => {
    const hit = fs.readFileSync('stats/hit.php', 'utf8');
    expect(hit).not.toMatch(/REMOTE_ADDR|X_FORWARDED_FOR/);
    expect(hit).not.toMatch(/setcookie/i);
    // the user agent is only read to skip robots, never written
    expect(hit.match(/\$ua\b/g).length).toBe(3);
  });
});

test.describe('pages and sitemap', () => {
  test('the sitemap lists every page in the repo, and nothing else', () => {
    const skip = new Set(['node_modules', 'tests', 'reports', 'test-results', 'scripts', 'fonts', 'stats', '.git', '.github']);
    const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const p = dir === '.' ? e.name : `${dir}/${e.name}`;
      if (e.isDirectory()) return skip.has(e.name) ? [] : walk(p);
      return e.name === 'index.html' ? [`/${p.replace(/index\.html$/, '')}`.replace(/^\/\.\//, '/')] : [];
    });
    expect(walk('.').sort()).toEqual([...ALL_PAGES].sort());
    expect(PAIRS.length, 'every page except the home pages has a translation pair').toBe(SUBPAGES.length / 2);
  });

  test('every page has a preview image of the right size, and articles and the quiz have their own', async ({ page }) => {
    await page.goto('/');
    for (const path of ALL_PAGES) {
      await page.goto(path);
      const og = await page.locator('meta[property="og:image"]').getAttribute('content');
      await expect(page.locator('meta[name="twitter:image"]'), path).toHaveAttribute('content', og);
      const own = /\/(articles\/[a-z0-9-]+|quiz)\/$/.test(path);
      if (own) expect(og, `${path} has its own preview image`).toBe(`https://georgedatcu.com${path}og.jpg`);
      const size = await page.evaluate((src) => new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve(`${img.naturalWidth}x${img.naturalHeight}`);
        img.onerror = () => resolve('not found');
        img.src = `${new URL(src).pathname}?nc=${Date.now()}`;
      }), og);
      expect(size, `${path}: ${og}`).toBe('1200x630');
    }
  });
});

test.describe('quiz', () => {
  for (const [path, lang, answerWord, pick, scoreAll] of [[QUIZ, 'en', 'Answer', 'Pick an answer first.', 'You got 6 of 6 right.'],
    [QUIZ_RO, 'ro', 'Răspuns', 'Alege mai întâi un răspuns.', 'Ai răspuns corect la 6 din 6.']]) {
    test(`has six questions with four choices, and each explanation names the right answer (${path})`, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      await expect(page.locator('h1')).toHaveCount(1);
      const qs = page.locator('.quiz .q');
      await expect(qs).toHaveCount(6);
      for (let i = 0; i < 6; i++) {
        const q = qs.nth(i);
        const answer = await q.getAttribute('data-answer');
        expect(answer).toMatch(/^[a-d]$/);
        await expect(q.locator('input[type="radio"]')).toHaveCount(4);
        expect(await q.locator('input[type="radio"]').evaluateAll((l) => l.map((x) => x.value))).toEqual(['a', 'b', 'c', 'd']);
        await expect(q.locator('.q-code')).not.toBeEmpty();
        await expect(q.locator('.q-answer strong')).toHaveText(`${answerWord}: ${answer.toUpperCase()}.`);
      }
      const answers = await qs.evaluateAll((l) => l.map((q) => q.dataset.answer));
      expect(new Set(answers).size, 'the right answers are not all the same letter').toBeGreaterThan(2);
    });

    test(`checks answers, explains them and keeps the score (${path})`, async ({ page }) => {
      await page.goto(path);
      const qs = page.locator('.quiz .q');
      const first = qs.first();
      await first.locator('.q-check').click();
      await expect(first.locator('.q-result')).toHaveText(pick);
      // A wrong answer shows which one was right and opens the explanation
      const answer = await first.getAttribute('data-answer');
      const wrong = ['a', 'b', 'c', 'd'].find((l) => l !== answer);
      await first.locator(`input[value="${wrong}"]`).check();
      await first.locator('.q-check').click();
      await expect(first.locator('.q-result')).toContainText(`${answer.toUpperCase()}.`);
      await expect(first.locator('.q-option.is-wrong input')).toHaveValue(wrong);
      await expect(first.locator('.q-option.is-right input')).toHaveValue(answer);
      await expect(first.locator('.q-answer')).toHaveAttribute('open', '');
      await expect(first.locator('input').first()).toBeDisabled();
      await expect(page.locator('#quizScore')).toBeVisible();
      // Start again, then answer everything correctly
      await page.locator('.q-reset').click();
      await expect(first.locator('.q-option.is-wrong')).toHaveCount(0);
      await expect(first.locator('input').first()).toBeEnabled();
      for (let i = 0; i < 6; i++) {
        const q = qs.nth(i);
        await q.locator(`input[value="${await q.getAttribute('data-answer')}"]`).check();
        await q.locator('.q-check').click();
      }
      await expect(page.locator('.quiz-score-text')).toHaveText(scoreAll);
    });
  }

  test.describe('without JavaScript', () => {
    test.use({ javaScriptEnabled: false });
    test('every answer is still there, under "Show the answer"', async ({ page }) => {
      await page.goto(QUIZ);
      await expect(page.locator('.q-check').first()).toBeHidden();
      await expect(page.locator('#quizScore')).toBeHidden();
      await page.locator('.q-answer summary').first().click();
      await expect(page.locator('.q-answer p').first()).toBeVisible();
    });
  });

  test('the home pages link to the quiz in their language', async ({ page }) => {
    for (const [home, quiz] of [['/', QUIZ], ['/ro/', QUIZ_RO]]) {
      await page.goto(home);
      await expect(page.locator(`#academy a[href="${quiz}"]`), home).toHaveCount(1);
    }
  });
});

test.describe('RSS feeds', () => {
  for (const [feed, list, lang] of [['/feed.xml', '/articles/', 'en'], ['/ro/feed.xml', '/ro/articles/', 'ro']]) {
    test(`${feed} lists the same articles as ${list}, newest first, with their real dates`, async ({ page }) => {
      const { status, text } = await fetchText(page, feed);
      expect(status).toBe(200);
      const parsed = await page.evaluate((xml) => {
        const doc = new DOMParser().parseFromString(xml, 'application/xml');
        if (doc.querySelector('parsererror')) return { error: doc.querySelector('parsererror').textContent };
        const items = [...doc.querySelectorAll('item')].map((i) => ({
          title: i.querySelector('title').textContent, link: i.querySelector('link').textContent,
          guid: i.querySelector('guid').textContent, date: new Date(i.querySelector('pubDate').textContent).toISOString().slice(0, 10),
        }));
        return { language: doc.querySelector('channel > language').textContent, self: doc.getElementsByTagName('atom:link')[0].getAttribute('href'), items };
      }, text);
      expect(parsed.error).toBeUndefined();
      expect(parsed.language.slice(0, 2)).toBe(lang);
      expect(parsed.self).toBe(`https://georgedatcu.com${feed}`);
      await page.goto(list);
      const listed = await page.locator('.articles h2 a').evaluateAll((l) => l.map((a) => a.getAttribute('href')));
      expect(parsed.items.map((i) => new URL(i.link).pathname)).toEqual(listed);
      for (const item of parsed.items) {
        expect(item.guid).toBe(item.link);
        await page.goto(new URL(item.link).pathname);
        const ld = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
        expect(item.date, item.link).toBe(ld.datePublished);
        await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', item.title);
        await expect(page.locator('link[rel="alternate"][type="application/rss+xml"]')).toHaveAttribute('href', `https://georgedatcu.com${feed}`);
      }
    });
  }
});

test.describe('security.txt', () => {
  test('says how to report a security problem, and has not expired', async ({ page }) => {
    const { status, text } = await fetchText(page, '/.well-known/security.txt');
    expect(status).toBe(200);
    expect(text).toMatch(/^Contact: mailto:me@georgedatcu\.com$/m);
    expect(text).toMatch(/^Canonical: https:\/\/georgedatcu\.com\/\.well-known\/security\.txt$/m);
    const expires = new Date(text.match(/^Expires: (.+)$/m)[1]);
    const days = (expires - Date.now()) / 86_400_000;
    // RFC 9116: less than a year ahead. The daily check fails a month before it runs out.
    expect(days, 'security.txt expires soon: move "Expires" one year ahead').toBeGreaterThan(30);
    expect(days).toBeLessThan(366);
  });
});

test.describe('not counting the owner’s visits', () => {
  test('?nocount turns counting off in this browser, ?count turns it back on', async ({ page }) => {
    await page.goto('/?nocount');
    await expect(page.locator('.nocount-note')).toHaveText('Visits from this browser are no longer counted. Open ?count to count them again.');
    expect(await page.evaluate(() => localStorage.getItem('gd-nocount'))).toBe('1');
    expect(new URL(page.url()).search, 'the switch is removed from the address bar').toBe('');
    await page.goto('/ro/');
    await expect(page.locator('.nocount-note')).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('gd-nocount')), 'the flag stays for the next visits').toBe('1');
    await page.goto('/ro/?count');
    await expect(page.locator('.nocount-note')).toHaveText('Vizitele din acest browser sunt numărate din nou.');
    expect(await page.evaluate(() => localStorage.getItem('gd-nocount'))).toBeNull();
  });
});

test.describe('services', () => {
  for (const [path, label] of [['/', 'How it works:'], ['/ro/', 'Cum lucrăm:']]) {
    test(`each service says how the work goes, and Engineering links to the reference framework (${path})`, async ({ page }) => {
      await page.goto(path);
      const rows = page.locator('#services .row');
      await expect(rows).toHaveCount(3);
      for (let i = 0; i < 3; i++) {
        await expect(rows.nth(i).locator('.how strong')).toHaveText(label);
        await expect(rows.nth(i).locator('.how')).toBeVisible();
      }
      const repo = rows.first().locator('.example a');
      await expect(repo).toHaveAttribute('href', 'https://github.com/gdatcu/qa-reference-framework');
      await expect(repo).toBeVisible();
    });
  }
});

test.describe('small phones (360 px)', () => {
  for (const path of ['/', '/ro/']) {
    test(`every block uses the full width and nothing overflows (${path})`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 800 });
      if (!LIVE) await page.route('**/quality.json', (route) => route.fulfill({ json: FAKE_QUALITY }));
      await page.goto(path);
      await expect(page.locator('#scores')).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      const r = await page.evaluate(() => {
        const cw = document.documentElement.clientWidth;
        const inner = cw - 2 * parseFloat(getComputedStyle(document.querySelector('.wrap')).paddingLeft);
        const visible = (e) => { const s = getComputedStyle(e); return s.visibility !== 'hidden' && s.display !== 'none' && !e.closest('thead, .sr'); };
        const outside = [...document.querySelectorAll('main *')].filter((e) => visible(e)).filter((e) => {
          const b = e.getBoundingClientRect();
          return b.width > 0 && (b.right > cw + 0.5 || b.left < -0.5);
        }).map((e) => `${e.tagName}.${e.className}`);
        const textOverflow = [...document.querySelectorAll('main *')].filter((e) => visible(e)).filter((e) =>
          e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX === 'visible',
        ).map((e) => `${e.tagName}.${e.className}: ${e.innerText.slice(0, 30)}`);
        const blocks = ['.results', '.tested-head', '.academy-facts', '.case dl', '.case-head', '.hero-text', '.about-text', '.rows .row p']
          .flatMap((s) => [...document.querySelectorAll(s)])
          .map((e) => ({ s: e.className || e.tagName, w: e.getBoundingClientRect().width }))
          .filter((x) => x.w < inner * 0.9);
        return { scrollWidth: document.documentElement.scrollWidth, cw, outside, textOverflow, narrow: blocks };
      });
      expect(r.scrollWidth, 'no horizontal scrolling').toBeLessThanOrEqual(r.cw);
      expect(r.outside, 'elements outside the screen').toEqual([]);
      expect(r.textOverflow, 'text spilling out of its box').toEqual([]);
      expect(r.narrow, 'blocks squeezed into a narrow column').toEqual([]);
    });
  }
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('all content is visible', async ({ page }) => {
    await page.goto('/');
    for (const id of ['services', 'work', 'cases', 'tested', 'academy', 'about', 'recommendations', 'writing', 'learn', 'contact']) {
      await expect(page.locator(`#${id}`)).toBeVisible();
    }
    await expect(page.locator('.tests li')).toHaveCount(6);
    const transparent = await page.locator('main h1, main h2, main h3, main p, main li').evaluateAll(
      (els) => els.filter((e) => parseFloat(getComputedStyle(e).opacity) < 1).length,
    );
    expect(transparent).toBe(0);
  });
});

test.describe('security', () => {
  test('sends the security headers', async ({ page }) => {
    const res = await page.goto('/');
    const h = res.headers();
    expect(h['x-content-type-options']).toBe('nosniff');
    expect(h['x-frame-options']).toBe('DENY');
    expect(h['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(h['permissions-policy']).toContain('camera=()');
    const csp = h['content-security-policy'] || '';
    for (const rule of ["default-src 'self'", "script-src 'self'", "object-src 'none'", "base-uri 'self'", "frame-ancestors 'none'"]) {
      expect(csp, 'Content-Security-Policy').toContain(rule);
    }
    expect(csp).not.toContain('unsafe-inline');
    if (LIVE) expect(h['strict-transport-security']).toMatch(/max-age=\d{8,}/);
  });

  test('nothing on the pages is blocked by the security policy', async ({ page, isMobile }) => {
    await page.addInitScript(() => {
      window.__csp = [];
      document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
    });
    for (const path of ['/', '/ro/', '/this-page-does-not-exist']) {
      await page.goto(path, { waitUntil: 'networkidle' });
      if (isMobile && path !== '/this-page-does-not-exist') {
        await page.locator('#menuBtn').click();
        await expect(page.locator('#siteNav')).toBeVisible();
      }
      expect(await page.evaluate(() => window.__csp), path).toEqual([]);
    }
  });

  test('pages are styled even though the stylesheet is inlined', async ({ page }) => {
    for (const path of ['/', '/ro/', '/this-page-does-not-exist']) {
      await page.goto(path);
      expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily), path).toContain('Archivo');
    }
  });

  test('caches fonts for a year, re-checks pages, and lists no folders', async ({ page }) => {
    test.skip(!LIVE, 'These are server rules from .htaccess, checked on the live site');
    const font = await page.request.get('/fonts/archivo-latin-400.woff2');
    expect(font.headers()['cache-control']).toContain('immutable');
    const html = await page.request.get('/');
    expect(html.headers()['cache-control']).toBe('no-cache');
    const folder = await page.request.get('/fonts/');
    expect(folder.status()).toBe(403);
    const ht = await page.request.get('/.htaccess');
    expect(ht.status()).toBe(403);
  });

  test('www.georgedatcu.com redirects to the same page on https://georgedatcu.com', async ({ request, isMobile }) => {
    test.skip(!LIVE || isMobile, 'a server rule from .htaccess, checked on the live site once per run');
    for (const path of ['/', '/ro/', '/quiz/?from=www&x=1', '/this-page-does-not-exist']) {
      const res = await request.get(`https://www.georgedatcu.com${path}`, { maxRedirects: 0, failOnStatusCode: false });
      expect(res.status(), path).toBe(301);
      expect(res.headers()['location'], path).toBe(`https://georgedatcu.com${path}`);
    }
    // Plain http on www ends on the same page over https on the apex
    const http = await request.get('http://www.georgedatcu.com/quiz/?from=http', { failOnStatusCode: false });
    expect(http.url()).toBe('https://georgedatcu.com/quiz/?from=http');
    expect(http.status()).toBe(200);
    // Certificate checks on www are not redirected: a missing one stays a plain 404 on www
    const acme = await request.get('https://www.georgedatcu.com/.well-known/acme-challenge/redirect-check', { maxRedirects: 0, failOnStatusCode: false });
    expect(acme.status()).toBe(404);
  });
});

test.describe('site files', () => {
  test('missing pages return 404, and the 404 page links home', async ({ page }) => {
    await page.goto('/');
    const missing = await page.goto('/this-page-does-not-exist');
    expect(missing.status()).toBe(404);
    const notFound = await page.goto('/404.html');
    expect(notFound.status()).toBe(200);
    await expect(page.getByRole('link', { name: 'Go to the home page' })).toHaveAttribute('href', '/');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
  });

  test('publishes robots.txt and a sitemap', async ({ page }) => {
    const robots = await fetchText(page, '/robots.txt');
    expect(robots.status).toBe(200);
    expect(robots.text).toContain('Sitemap: https://georgedatcu.com/sitemap.xml');
    const sitemap = await fetchText(page, '/sitemap.xml');
    expect(sitemap.status).toBe(200);
    expect(sitemap.text).toContain('<loc>https://georgedatcu.com/</loc>');
    expect(sitemap.text).toContain('<loc>https://georgedatcu.com/ro/</loc>');
    expect(sitemap.text).toContain(`<loc>https://georgedatcu.com${ARTICLE}</loc>`);
    for (const p of SUBPAGES) expect(sitemap.text).toContain(`<loc>https://georgedatcu.com${p}</loc>`);
    expect(sitemap.text).toContain('hreflang="ro"');
  });

  test('the live site serves this commit', async ({ page }) => {
    test.skip(!LIVE || !EXPECTED_SHA, 'only checked against the live site after a deploy');
    test.setTimeout(120_000);
    await expect.poll(async () => (await fetchText(page, `/version.txt?nc=${Date.now()}`)).text.trim(), {
      message: 'version.txt on the live site should match the deployed commit',
      timeout: 90_000,
      intervals: [2_000, 5_000, 10_000],
    }).toBe(EXPECTED_SHA);
  });
});

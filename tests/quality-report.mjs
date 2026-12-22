// Summarises Playwright, axe and Lighthouse results into quality.json (published with the site),
// writes a GitHub job summary, and fails the build if any threshold is missed.
import fs from 'node:fs';

const THRESHOLDS = { performance: 80, accessibility: 95, bestPractices: 95, seo: 95 };
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const pct = (s) => (typeof s === 'number' ? Math.round(s * 100) : NaN);

function lighthouse(file) {
  const r = read(file);
  const c = r.categories;
  const a = r.audits;
  return {
    path: new URL(r.requestedUrl || r.finalDisplayedUrl || 'http://x/').pathname,
    performance: pct(c.performance?.score),
    accessibility: pct(c.accessibility?.score),
    bestPractices: pct(c['best-practices']?.score),
    seo: pct(c.seo?.score),
    lcpMs: Math.round(a['largest-contentful-paint']?.numericValue ?? NaN),
    cls: Number((a['cumulative-layout-shift']?.numericValue ?? NaN).toFixed(3)),
    tbtMs: Math.round(a['total-blocking-time']?.numericValue ?? NaN),
  };
}

const failures = [];

// Playwright
const stats = read('reports/playwright.json').stats || {};
const playwright = {
  passed: stats.expected ?? 0,
  failed: (stats.unexpected ?? 0) + (stats.flaky ?? 0),
  skipped: stats.skipped ?? 0,
  projects: ['desktop Chromium', 'mobile Chromium (Pixel 7)'],
};
if (playwright.failed > 0) failures.push(`${playwright.failed} Playwright test(s) failed`);
if (playwright.passed === 0) failures.push('no Playwright tests passed');

// axe-core (written by the accessibility test, one file per project)
const axeFiles = fs.readdirSync('reports').filter((f) => /^axe-(ro-)?(desktop|mobile)\.json$/.test(f));
if (axeFiles.length === 0) failures.push('no axe results found');
const axeRuns = axeFiles.map((f) => read(`reports/${f}`));
const axe = {
  standard: 'WCAG 2.1 AA',
  pages: ['/', '/ro/'],
  violations: axeRuns.reduce((n, r) => n + r.violations, 0),
  rulesPassed: Math.min(...axeRuns.map((r) => r.rulesPassed)),
};
if (axe.violations > 0) failures.push(`${axe.violations} accessibility violation(s)`);

// Lighthouse: median mobile run by performance, plus one desktop run
const mobileRuns = fs.readdirSync('reports').filter((f) => /^lighthouse-mobile-\d+\.json$/.test(f))
  .map((f) => lighthouse(`reports/${f}`)).sort((x, y) => x.performance - y.performance);
const mobile = mobileRuns[Math.floor(mobileRuns.length / 2)];
const desktop = lighthouse('reports/lighthouse-desktop.json');
const roMobile = fs.existsSync('reports/lighthouse-ro-mobile.json') ? lighthouse('reports/lighthouse-ro-mobile.json') : null;
if (!roMobile) failures.push('no Lighthouse run for the Romanian page');
// Every other page (articles, privacy), measured once on mobile
const pages = fs.readdirSync('reports').filter((f) => /^lighthouse-page-.+\.json$/.test(f)).sort()
  .map((f) => lighthouse(`reports/${f}`));
// One run per sitemap page apart from the two home pages, which are measured above
const EXPECTED_PAGES = [...fs.readFileSync('sitemap.xml', 'utf8').matchAll(/<loc>https:\/\/georgedatcu\.com(\/[^<]*)<\/loc>/g)]
  .filter((m) => m[1] !== '/' && m[1] !== '/ro/').length;
if (pages.length !== EXPECTED_PAGES) failures.push(`Lighthouse measured ${pages.length} other pages, expected ${EXPECTED_PAGES}`);
for (const [name, res] of [['mobile', mobile], ['desktop', desktop], ...(roMobile ? [['Romanian page mobile', roMobile]] : []),
  ...pages.map((p) => [`${p.path} mobile`, p])]) {
  for (const [k, min] of Object.entries(THRESHOLDS)) {
    if (!(res[k] >= min)) failures.push(`Lighthouse ${name} ${k} is ${res[k]}, needs ${min}`);
  }
}

const server = process.env.GITHUB_SERVER_URL || 'https://github.com';
const repo = process.env.GITHUB_REPOSITORY || 'gdatcu/gdatcu-new-portfolio';
const quality = {
  commit: process.env.GITHUB_SHA || '',
  generatedAt: new Date().toISOString(),
  runUrl: process.env.GITHUB_RUN_ID ? `${server}/${repo}/actions/runs/${process.env.GITHUB_RUN_ID}` : '',
  playwright,
  axe,
  lighthouse: { mobile, desktop, roMobile, pages, mobileRuns: mobileRuns.length, note: 'Measured in CI on the built site before upload; canonical audit skipped because the page is served from localhost.' },
  thresholds: THRESHOLDS,
  passed: failures.length === 0,
};
fs.writeFileSync('quality.json', JSON.stringify(quality, null, 2) + '\n');

const row = (name, r) => `| ${name} | ${r.performance} | ${r.accessibility} | ${r.bestPractices} | ${r.seo} | ${r.lcpMs} ms | ${r.cls} | ${r.tbtMs} ms |`;
const summary = [
  `## Site quality ${failures.length ? '❌' : '✅'}`,
  '',
  `**Playwright:** ${playwright.passed} passed, ${playwright.failed} failed, ${playwright.skipped} skipped (desktop + mobile Chromium)`,
  `**axe-core (${axe.standard}):** ${axe.violations} violations, ${axe.rulesPassed} rules passed`,
  '',
  '| Lighthouse | Performance | Accessibility | Best practices | SEO | LCP | CLS | TBT |',
  '|---|---|---|---|---|---|---|---|',
  row(`Mobile (median of ${mobileRuns.length})`, mobile),
  row('Desktop', desktop),
  ...(roMobile ? [row('Romanian page (/ro/), mobile', roMobile)] : []),
  ...pages.map((p) => row(`${p.path}, mobile`, p)),
  '',
  failures.length ? `**Failed:**\n${failures.map((f) => `- ${f}`).join('\n')}` : 'All thresholds met.',
].join('\n');
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + '\n');
console.log(summary);

if (failures.length) {
  for (const f of failures) console.log(`::error::${f}`);
  process.exit(1);
}

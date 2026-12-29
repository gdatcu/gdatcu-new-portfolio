// Unit tests for scripts/learn.mjs (the "Learn with me" build step). No browser, no network:
//   node --test tests/learn.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  checkLab, checkList, esc, formatDate, duration, renderHome, renderPage, fillBlock, setLastmod,
  loadLabs, hashOf, canonical, TARGETS, SNAPSHOT,
} from '../scripts/learn.mjs';

const read = (p) => fs.readFileSync(p, 'utf8');
const SNAP = JSON.parse(read(SNAPSHOT));
const FIXTURE = JSON.parse(read('tests/fixtures/labs.json'));
const LAB = SNAP.labs[0];
const reason = (patch) => { try { checkLab({ ...LAB, ...patch }); return 'accepted'; } catch (e) { return e.message; } };

test('the committed snapshot and the screenshot fixture are valid lists', () => {
  for (const data of [SNAP, FIXTURE]) {
    const { labs, skipped } = checkList(data);
    assert.ok(labs.length >= 1);
    assert.deepEqual(skipped, []);
  }
  assert.ok(checkList(FIXTURE).labs.length > 3, 'the fixture has more labs than the home page shows');
});

test('labs come out newest first, by date and then by lab number', () => {
  const labs = checkList({ version: 1, labs: [
    { ...LAB, id: 'a', number: 1, date: '2026-12-01' },
    { ...LAB, id: 'b', number: 2, date: '2027-01-01' },
    { ...LAB, id: 'c', number: 3, date: '2027-01-01' },
  ] }).labs;
  assert.deepEqual(labs.map((l) => l.id), ['c', 'b', 'a']);
});

test('links may only go to the Career Radar & Lab site or a gdatcu repository, over https', () => {
  for (const url of ['javascript:alert(1)', 'data:text/html,x', 'http://gdatcu.github.io/career-radar-lab/x/',
    'https://evil.example/career-radar-lab/x/', 'https://gdatcu.github.io.evil.example/career-radar-lab/',
    'https://gdatcu.github.io/other-site/', 'https://user@gdatcu.github.io/career-radar-lab/',
    'https://gdatcu.github.io/career-radar-lab/x"onmouseover="alert(1)/', 'https://gdatcu.github.io/career-radar-lab/?q=1']) {
    assert.notEqual(reason({ lesson_url: url }), 'accepted', url);
    assert.notEqual(reason({ zip_url: url }), 'accepted', url);
  }
  for (const url of ['https://github.com/someone/repo', 'https://github.com/gdatcu/repo/tree/main', 'https://github.com/gdatcu/',
    'https://gitlab.com/gdatcu/repo', 'https://github.com/gdatcu/repo?tab=readme']) {
    assert.notEqual(reason({ repo_url: url }), 'accepted', url);
  }
  assert.equal(reason({ lesson_url: 'https://gdatcu.github.io/career-radar-lab/lessons/x/#challenge' }), 'accepted');
  assert.equal(reason({ repo_url: 'https://github.com/gdatcu/some.repo_name-2' }), 'accepted');
});

test('links with spaces or control characters are refused, even where the URL parser would drop them', () => {
  const ok = 'https://gdatcu.github.io/career-radar-lab/x/';
  for (const url of [` ${ok}`, `${ok} `, `\u0001${ok}`, 'https://gdatcu\n.github.io/career-radar-lab/x/', 'https://gdatcu.github.io/career-radar-lab/\tx/',
    'HTTPS://GDATCU.GITHUB.IO/career-radar-lab/x/', 'https://gdatcu.github.io:443/career-radar-lab/x/', 'https:gdatcu.github.io/career-radar-lab/x/']) {
    assert.notEqual(reason({ lesson_url: url }), 'accepted', JSON.stringify(url));
  }
  assert.notEqual(reason({ repo_url: ' https://github.com/gdatcu/repo' }), 'accepted');
});

test('text with markup, control characters or the wrong length is refused', () => {
  assert.match(reason({ title_en: '<script>alert(1)</script>' }), /angle bracket/);
  assert.match(reason({ summary_ro: 'Un rezumat destul de lung <img src=x onerror=alert(1)>' }), /angle bracket/);
  assert.match(reason({ title_ro: 'line\u0000break' }), /control character/);
  assert.match(reason({ title_en: 'ab' }), /3-120/);
  assert.match(reason({ summary_en: 'x'.repeat(321) }), /20-320/);
  assert.match(reason({ learn_en: ['one', 'two'], learn_ro: ['unu'] }), /same number/);
  assert.match(reason({ date: '2026-02-30' }), /real date/);
  assert.match(reason({ track: 'Rust' }), /track/);
  assert.match(reason({ id: 'Has Spaces' }), /id/);
  assert.match(reason({ lab_minutes: 0 }), /minutes/);
});

test('a bad lab is left out with a reason; a broken list is not used at all', () => {
  const { labs, skipped } = checkList({ version: 1, labs: [LAB, { ...LAB, id: 'bad', number: 99, repo_url: 'https://github.com/x/y' }, { ...LAB }] });
  assert.equal(labs.length, 1);
  assert.equal(skipped.length, 2);
  assert.match(skipped[0], /repo_url/);
  assert.match(skipped[1], /same id/);
  for (const data of [null, [], { version: 2, labs: [LAB] }, { version: 1, labs: [] }, { version: 1, labs: 'x' }, { version: 1, labs: [{ ...LAB, track: 'X' }] }]) {
    assert.throws(() => checkList(data), undefined, JSON.stringify(data));
  }
});

test('everything written into a page is HTML-escaped', () => {
  assert.equal(esc(`a & b "c" 'd'`), 'a &amp; b &quot;c&quot; &#39;d&#39;');
  const lab = checkLab({ ...LAB, title_en: 'Tests & "quotes" \'here\'' });
  const html = renderPage([lab], 'en');
  assert.ok(html.includes('Tests &amp; &quot;quotes&quot; &#39;here&#39;'));
  assert.ok(!html.includes('"quotes"'));
});

test('the home page shows the three newest labs; the full page shows all of them, in both languages', () => {
  const { labs } = checkList(FIXTURE);
  const home = renderHome(labs, 'en');
  assert.equal(home.match(/<li>/g).length, 3);
  assert.ok(home.indexOf(labs[0].title_en.slice(0, 20)) < home.indexOf(labs[1].title_en.slice(0, 20)));
  const page = renderPage(labs, 'en');
  assert.equal(page.match(/<li id=/g).length, labs.length);
  assert.ok(page.includes('Starter repo'));
  const ro = renderPage(labs, 'ro');
  assert.ok(ro.includes(esc(labs[0].title_ro)));
  assert.ok(ro.includes('Repo de pornire'));
  assert.ok(!ro.includes('Starter repo'));
  // lessons and repositories are in English, so the Romanian links say so
  assert.equal(ro.match(/<a /g).length, ro.match(/<a [^>]*hreflang="en"/g).length);
  assert.ok(!page.includes('hreflang'));
  assert.ok(renderHome(labs, 'ro').includes('hreflang="en"'));
});

test('dates and times are written the way the rest of the site writes them', () => {
  assert.equal(formatDate('2026-12-29', 'en'), '29 Dec 2026');
  assert.equal(formatDate('2026-12-29', 'ro'), '29 dec. 2026');
  assert.equal(formatDate('2027-05-01', 'ro'), '1 mai 2027');
  assert.equal(duration(45), '45 min');
  assert.equal(duration(60), '1 h');
  assert.equal(duration(75), '1 h 15 min');
});

test('each page has exactly one marked block, and filling it twice gives the same page', () => {
  for (const t of TARGETS) {
    const html = read(t.file);
    const inner = t.block === 'learn:home' ? renderHome(checkList(SNAP).labs, t.lang) : renderPage(checkList(SNAP).labs, t.lang);
    const once = fillBlock(html, t.block, inner);
    assert.equal(fillBlock(once, t.block, inner), once, t.file);
    assert.equal(once.slice(0, html.indexOf(`<!-- ${t.block} -->`)), html.slice(0, html.indexOf(`<!-- ${t.block} -->`)), `${t.file}: nothing before the block changes`);
  }
  assert.throws(() => fillBlock('<p>no block</p>', 'learn:page', 'x'));
  assert.throws(() => fillBlock('<!-- learn:page --><!-- /learn:page --><!-- learn:page --><!-- /learn:page -->', 'learn:page', 'x'));
});

test('the sitemap dates of the two learn pages follow the newest lab, and nothing else changes', () => {
  const xml = read('sitemap.xml');
  const out = setLastmod(xml, '2030-01-02');
  const before = xml.split('\n');
  const after = out.split('\n');
  assert.equal(after.length, before.length);
  const changed = after.map((l, i) => [before[i - 1], l]).filter(([, l], i) => l !== before[i]);
  assert.deepEqual(changed.map(([prev, l]) => [prev.trim(), l.trim()]), [
    ['<loc>https://georgedatcu.com/learn/</loc>', '<lastmod>2030-01-02</lastmod>'],
    ['<loc>https://georgedatcu.com/ro/learn/</loc>', '<lastmod>2030-01-02</lastmod>'],
  ]);
});

test('the list is read from GitHub Pages, then raw GitHub, then the snapshot; LABS_STRICT never falls back', async () => {
  const body = read('tests/fixtures/labs.json');
  const answer = (map) => async (url) => {
    const r = map(url);
    return { ok: r.status === 200, status: r.status, text: async () => r.body };
  };
  const quiet = () => {};
  let r = await loadLabs({ env: {}, fetchImpl: answer(() => ({ status: 200, body })), warn: quiet });
  assert.match(r.from, /gdatcu\.github\.io/);
  r = await loadLabs({ env: {}, fetchImpl: answer((u) => (u.includes('github.io') ? { status: 200, body: '<html>challenge</html>' } : { status: 200, body })), warn: quiet });
  assert.match(r.from, /raw\.githubusercontent\.com/);
  const warnings = [];
  r = await loadLabs({ env: {}, fetchImpl: answer(() => ({ status: 503, body: '' })), warn: (w) => warnings.push(w) });
  assert.equal(r.from, SNAPSHOT);
  assert.equal(warnings.length, 1);
  await assert.rejects(loadLabs({ env: { LABS_STRICT: '1' }, fetchImpl: answer(() => ({ status: 503, body: '' })), warn: quiet }), /could not read/);
  await assert.rejects(loadLabs({ env: { LABS_STRICT: '1' }, fetchImpl: async () => { throw new Error('offline'); }, warn: quiet }), /offline/);
  r = await loadLabs({ env: { LABS_FILE: 'tests/fixtures/labs.json' } });
  assert.equal(r.labs.length, checkList(FIXTURE).labs.length);
});

test('the hash depends only on the checked labs, so the published copy hashes the same as its source', () => {
  const { labs } = checkList(SNAP);
  const published = JSON.parse(canonical(labs));
  assert.equal(hashOf(checkList(published).labs), hashOf(labs));
  assert.notEqual(hashOf(checkList(FIXTURE).labs), hashOf(labs));
});

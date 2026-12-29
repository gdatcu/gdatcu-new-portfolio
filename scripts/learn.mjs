// Build step: fills the "Learn with me" lists from the Career Radar & Lab list of labs
// (https://gdatcu.github.io/career-radar-lab/labs.json). Run by the pipeline before
// scripts/build.mjs; never commit its output. The browser never fetches anything from another
// site: the lists are written into the pages as plain HTML, so the security policy stays 'self'.
//
//   node scripts/learn.mjs          fill the pages, write learn/labs.json, set the sitemap dates
//   node scripts/learn.mjs --hash   only print the SHA-256 of the checked list (daily deploy check)
//
// Where the list comes from:
//   LABS_FILE=<path>   read this file instead of the network (screenshots use a fixed fixture,
//                      the deploy job uses the exact list the test job tested)
//   otherwise          GitHub Pages, then raw.githubusercontent.com; if neither gives a valid
//                      list, the committed snapshot data/labs.json, so a deploy never breaks or
//                      empties the section. LABS_STRICT=1 (scheduled runs) fails instead, so an
//                      outage can never replace newer labs on the live site with the snapshot.
//
// Every value is checked (types, lengths, dates, https links to the two allowed places only, no
// angle brackets or control characters) and HTML-escaped before it goes into a page. A lab that
// fails a check is left out with a warning; a list that is broken as a whole is not used at all.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';

export const SOURCES = [
  'https://gdatcu.github.io/career-radar-lab/labs.json',
  'https://raw.githubusercontent.com/gdatcu/career-radar-lab/main/labs.json',
];
export const SNAPSHOT = 'data/labs.json';
export const SERIES_URL = 'https://gdatcu.github.io/career-radar-lab/';
const MAX_BYTES = 200_000;
const MAX_LABS = 200;
const HOME_COUNT = 3;

// Pages and the marked block each one gets
export const TARGETS = [
  { file: 'learn/index.html', block: 'learn:page', lang: 'en' },
  { file: 'ro/learn/index.html', block: 'learn:page', lang: 'ro' },
  { file: 'index.html', block: 'learn:home', lang: 'en' },
  { file: 'ro/index.html', block: 'learn:home', lang: 'ro' },
];
const LEARN_PAGES = ['https://georgedatcu.com/learn/', 'https://georgedatcu.com/ro/learn/'];

const TRACKS = ['QA', 'Java', 'AI'];
const MONTHS = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  ro: ['ian.', 'feb.', 'mar.', 'apr.', 'mai', 'iun.', 'iul.', 'aug.', 'sept.', 'oct.', 'nov.', 'dec.'],
};
const WORDS = {
  en: { lesson: 'Lesson', repo: 'Starter repo', zip: 'Starter ZIP', lessonTime: 'lesson', labTime: 'lab' },
  ro: { lesson: 'Lecția', repo: 'Repo de pornire', zip: 'ZIP de pornire', lessonTime: 'lecție', labTime: 'laborator' },
};

// ---------- checking ----------

const BAD_CHARS = /[\u0000-\u001f\u007f<>]/;

function text(v, name, min, max) {
  if (typeof v !== 'string') throw new Error(`${name} must be text`);
  const t = v.trim();
  if (t.length < min || t.length > max) throw new Error(`${name} must be ${min}-${max} characters (has ${t.length})`);
  if (BAD_CHARS.test(t)) throw new Error(`${name} contains a control character or an angle bracket`);
  return t;
}

function list(v, name, maxItems, min, max) {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > maxItems) throw new Error(`${name} must be a list of at most ${maxItems}`);
  return v.map((x, i) => text(x, `${name}[${i}]`, min, max));
}

function minutes(v, name) {
  if (!Number.isInteger(v) || v < 1 || v > 600) throw new Error(`${name} must be a whole number of minutes, 1-600`);
  return v;
}

// A link may only point into the Career Radar & Lab site or to a repository of gdatcu on GitHub
export function checkUrl(v, name, kind) {
  if (typeof v !== 'string' || v.length > 300) throw new Error(`${name} must be a link`);
  // new URL() silently drops leading spaces and control characters and any tab or newline inside,
  // so the raw text is checked first, and must already be in the exact form the parser gives back
  if (/[\u0000-\u0020\u007f]/.test(v)) throw new Error(`${name} contains a space or a control character`);
  let u;
  try { u = new URL(v); } catch { throw new Error(`${name} is not a valid link`); }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) throw new Error(`${name} must be a plain https link`);
  if (!v.startsWith(`${u.origin}/`)) throw new Error(`${name} must start with ${u.origin}/ exactly`);
  if (!/^[A-Za-z0-9._~/#%-]*$/.test(v.slice(u.origin.length))) throw new Error(`${name} has characters that are not allowed in a link`);
  if (kind === 'repo') {
    if (u.hostname !== 'github.com' || !/^\/gdatcu\/[A-Za-z0-9._-]+\/?$/.test(u.pathname) || u.search || u.hash) {
      throw new Error(`${name} must be a repository on https://github.com/gdatcu/`);
    }
  } else if (u.hostname !== 'gdatcu.github.io' || !u.pathname.startsWith('/career-radar-lab/') || u.search) {
    throw new Error(`${name} must be on ${SERIES_URL}`);
  }
  return v;
}

function date(v, name) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error(`${name} must be YYYY-MM-DD`);
  const d = new Date(`${v}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) throw new Error(`${name} is not a real date`);
  return v;
}

export function checkLab(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('is not an object');
  if (typeof raw.id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,59}$/.test(raw.id)) throw new Error('id must be lowercase letters, digits and dashes');
  if (!Number.isInteger(raw.number) || raw.number < 1 || raw.number > 999) throw new Error('number must be 1-999');
  if (!TRACKS.includes(raw.track)) throw new Error(`track must be one of ${TRACKS.join(', ')}`);
  const lab = {
    id: raw.id,
    number: raw.number,
    track: raw.track,
    date: date(raw.date, 'date'),
    title_en: text(raw.title_en, 'title_en', 3, 120),
    title_ro: text(raw.title_ro, 'title_ro', 3, 120),
    summary_en: text(raw.summary_en, 'summary_en', 20, 320),
    summary_ro: text(raw.summary_ro, 'summary_ro', 20, 320),
    learn_en: list(raw.learn_en, 'learn_en', 4, 3, 140),
    learn_ro: list(raw.learn_ro, 'learn_ro', 4, 3, 140),
    lesson_minutes: minutes(raw.lesson_minutes, 'lesson_minutes'),
    lab_minutes: minutes(raw.lab_minutes, 'lab_minutes'),
    lesson_url: checkUrl(raw.lesson_url, 'lesson_url', 'lesson'),
    repo_url: checkUrl(raw.repo_url, 'repo_url', 'repo'),
    tags: list(raw.tags, 'tags', 8, 1, 30),
  };
  if (lab.learn_en.length !== lab.learn_ro.length) throw new Error('learn_en and learn_ro must have the same number of items');
  if (raw.zip_url !== undefined) lab.zip_url = checkUrl(raw.zip_url, 'zip_url', 'lesson');
  return lab;
}

// Returns the labs that passed, newest first, and a note for each one left out.
// Throws when the list as a whole can't be used.
export function checkList(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('the list is not a JSON object');
  if (data.version !== 1) throw new Error(`unknown list version ${JSON.stringify(data.version)}`);
  if (!Array.isArray(data.labs) || data.labs.length === 0) throw new Error('"labs" must be a non-empty list');
  if (data.labs.length > MAX_LABS) throw new Error(`more than ${MAX_LABS} labs`);
  const labs = [];
  const skipped = [];
  const ids = new Set();
  const numbers = new Set();
  data.labs.forEach((raw, i) => {
    const where = `lab ${i + 1}${raw && typeof raw.id === 'string' ? ` (${raw.id.slice(0, 60)})` : ''}`;
    try {
      const lab = checkLab(raw);
      if (ids.has(lab.id)) throw new Error('the same id is used twice');
      if (numbers.has(lab.number)) throw new Error('the same lab number is used twice');
      ids.add(lab.id);
      numbers.add(lab.number);
      labs.push(lab);
    } catch (e) {
      skipped.push(`${where}: ${e.message}`);
    }
  });
  if (labs.length === 0) throw new Error(`no lab passed the checks (${skipped.join('; ')})`);
  labs.sort((a, b) => (a.date === b.date ? b.number - a.number : a.date < b.date ? 1 : -1));
  return { labs, skipped };
}

export const canonical = (labs) => `${JSON.stringify({ version: 1, labs }, null, 2)}\n`;
export const hashOf = (labs) => crypto.createHash('sha256').update(canonical(labs), 'utf8').digest('hex');

// ---------- rendering ----------

export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export function formatDate(iso, lang) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[lang][m - 1]} ${y}`;
}

export function duration(min) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

const labName = (lab) => `Lab #${String(lab.number).padStart(2, '0')}`;
const pick = (lab, field, lang) => lab[`${field}_${lang}`];
// Lessons and repositories are in English: on the Romanian pages the links say so
const linkLang = (lang) => (lang === 'ro' ? ' hreflang="en"' : '');
const meta = (lab, lang) => `<time datetime="${lab.date}">${formatDate(lab.date, lang)}</time> · ${esc(lab.track)} · ${labName(lab)}`;

export function renderHome(labs, lang, pad = '      ') {
  const items = labs.slice(0, HOME_COUNT).map((lab) => [
    `${pad}  <li>`,
    `${pad}    <h3><a href="${esc(lab.lesson_url)}"${linkLang(lang)}>${esc(pick(lab, 'title', lang))}</a></h3>`,
    `${pad}    <p class="art-desc">${esc(pick(lab, 'summary', lang))}</p>`,
    `${pad}    <p class="art-meta mono">${meta(lab, lang)}</p>`,
    `${pad}  </li>`,
  ].join('\n'));
  return [`${pad}<ol class="articles labs">`, ...items, `${pad}</ol>`].join('\n');
}

export function renderPage(labs, lang, pad = '    ') {
  const w = WORDS[lang];
  const items = labs.map((lab) => {
    const title = esc(pick(lab, 'title', lang));
    const learn = pick(lab, 'learn', lang);
    const links = [
      `<a href="${esc(lab.lesson_url)}"${linkLang(lang)}>${w.lesson}<span class="sr">: ${title}</span></a>`,
      `<a href="${esc(lab.repo_url)}"${linkLang(lang)}>${w.repo}<span class="sr">: ${title}</span></a>`,
      ...(lab.zip_url ? [`<a href="${esc(lab.zip_url)}"${linkLang(lang)}>${w.zip}<span class="sr">: ${title}</span></a>`] : []),
    ];
    return [
      `${pad}  <li id="${esc(lab.id)}">`,
      `${pad}    <h2><a href="${esc(lab.lesson_url)}"${linkLang(lang)}>${title}</a></h2>`,
      `${pad}    <p class="art-desc">${esc(pick(lab, 'summary', lang))}</p>`,
      `${pad}    <p class="art-meta mono">${meta(lab, lang)} · ${w.lessonTime} ${duration(lab.lesson_minutes)} · ${w.labTime} ${duration(lab.lab_minutes)}</p>`,
      ...(learn.length ? [
        `${pad}    <ul class="ticks lab-learn">`,
        ...learn.map((l) => `${pad}      <li>${esc(l)}</li>`),
        `${pad}    </ul>`,
      ] : []),
      `${pad}    <p class="lab-links">${links.join(' ')}</p>`,
      `${pad}  </li>`,
    ].join('\n');
  });
  return [`${pad}<ol class="articles labs">`, ...items, `${pad}</ol>`].join('\n');
}

// Replaces what is between <!-- name --> and <!-- /name --> (exactly one pair per page)
export function fillBlock(html, name, inner) {
  const open = `<!-- ${name} -->`;
  const close = `<!-- /${name} -->`;
  const a = html.indexOf(open);
  const b = html.indexOf(close);
  if (a < 0 || b < a || html.indexOf(open, a + 1) >= 0 || html.indexOf(close, b + 1) >= 0) {
    throw new Error(`expected exactly one ${open} ... ${close} block`);
  }
  return `${html.slice(0, a + open.length)}\n${inner}\n${indentOf(html, a)}${html.slice(b)}`;
}

function indentOf(html, i) {
  const lineStart = html.lastIndexOf('\n', i) + 1;
  return html.slice(lineStart, i).match(/^\s*/)[0];
}

// Sets <lastmod> of the two learn pages to the date of the newest lab
export function setLastmod(xml, newest) {
  return xml.replace(/<url>[\s\S]*?<\/url>/g, (block) => {
    const loc = (block.match(/<loc>([^<]*)<\/loc>/) || [])[1];
    return LEARN_PAGES.includes(loc) ? block.replace(/<lastmod>[^<]*<\/lastmod>/, `<lastmod>${newest}</lastmod>`) : block;
  });
}

// ---------- loading ----------

async function fetchList(url, fetchImpl) {
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(15_000), headers: { Accept: 'application/json', 'User-Agent': 'georgedatcu.com build' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = await res.text();
  if (body.length > MAX_BYTES) throw new Error(`larger than ${MAX_BYTES} bytes`);
  return JSON.parse(body);
}

export async function loadLabs({ env = process.env, fetchImpl = globalThis.fetch, readFile = (p) => fs.readFileSync(p, 'utf8'), warn = console.warn } = {}) {
  if (env.LABS_FILE) {
    const raw = readFile(env.LABS_FILE);
    if (raw.length > MAX_BYTES) throw new Error(`${env.LABS_FILE} is larger than ${MAX_BYTES} bytes`);
    return { ...checkList(JSON.parse(raw)), from: env.LABS_FILE };
  }
  const errors = [];
  for (const url of SOURCES) {
    try {
      return { ...checkList(await fetchList(url, fetchImpl)), from: url };
    } catch (e) {
      errors.push(`${url}: ${e.message}`);
    }
  }
  if (env.LABS_STRICT === '1') throw new Error(`could not read a valid list of labs (${errors.join('; ')})`);
  warn(`::warning title=Labs list not read::${errors.join('; ')}. Using the committed snapshot ${SNAPSHOT}.`);
  return { ...checkList(JSON.parse(readFile(SNAPSHOT))), from: SNAPSHOT };
}

async function main() {
  const { labs, skipped, from } = await loadLabs();
  for (const s of skipped) console.warn(`::warning title=Lab left out::${s}`);
  if (process.argv.includes('--hash')) {
    console.log(hashOf(labs));
    return;
  }
  for (const t of TARGETS) {
    const html = fs.readFileSync(t.file, 'utf8');
    const inner = t.block === 'learn:home' ? renderHome(labs, t.lang) : renderPage(labs, t.lang);
    fs.writeFileSync(t.file, fillBlock(html, t.block, inner));
  }
  fs.writeFileSync('learn/labs.json', canonical(labs));
  fs.writeFileSync('sitemap.xml', setLastmod(fs.readFileSync('sitemap.xml', 'utf8'), labs[0].date));
  console.log(`Learn with me: ${labs.length} lab(s) from ${from}${skipped.length ? `, ${skipped.length} left out` : ''}; newest ${labs[0].id} (${labs[0].date}); list ${hashOf(labs).slice(0, 12)}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main().catch((e) => {
    console.error(`::error title=Learn with me::${e.message}`);
    process.exit(1);
  });
}

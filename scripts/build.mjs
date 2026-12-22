// Build step, run by the pipeline before testing and before uploading (never commit its output).
// 1. Inlines styles.css into every page, so the first paint does not wait for a second request.
// 2. Writes the SHA-256 of that CSS into the Content-Security-Policy in .htaccess, so the inline
//    style is allowed without 'unsafe-inline'.
import fs from 'node:fs';
import crypto from 'node:crypto';

// Every HTML page of the site (folders that hold tooling or data are skipped)
const SKIP = new Set(['node_modules', 'tests', 'reports', 'test-results', 'scripts', 'fonts', 'stats', '.git', '.github']);
const findPages = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = dir === '.' ? e.name : `${dir}/${e.name}`;
  if (e.isDirectory()) return SKIP.has(e.name) ? [] : findPages(p);
  return e.name.endsWith('.html') ? [p] : [];
});
const PAGES = findPages('.').sort();
const LINK = /<link rel="stylesheet" href="\/?styles\.css(?:\?v=[^"]*)?">/;

// Font URLs are relative to the stylesheet; inside /ro/ and the 404 page they must be absolute
const css = fs.readFileSync('styles.css', 'utf8').replace(/url\("fonts\//g, 'url("/fonts/').trim();
if (css.includes('</style')) throw new Error('styles.css must not contain </style');
const hash = crypto.createHash('sha256').update(css, 'utf8').digest('base64');

for (const page of PAGES) {
  const html = fs.readFileSync(page, 'utf8');
  if (!LINK.test(html)) throw new Error(`${page}: no <link rel="stylesheet" href="styles.css"> to inline`);
  fs.writeFileSync(page, html.replace(LINK, () => `<style>${css}</style>`));
}

const ht = fs.readFileSync('.htaccess', 'utf8');
if ((ht.match(/'sha256-[^']*'/g) || []).length !== 1) throw new Error('.htaccess: expected exactly one sha256 source in the CSP');
fs.writeFileSync('.htaccess', ht.replace(/'sha256-[^']*'/, `'sha256-${hash}'`));

console.log(`Inlined ${css.length} characters of CSS into ${PAGES.join(', ')}; CSP style hash sha256-${hash}`);

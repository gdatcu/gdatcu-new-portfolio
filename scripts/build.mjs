// Build step, run by the pipeline before testing and before uploading (never commit its output).
// 1. Inlines styles.css into every page, so the first paint does not wait for a second request.
// 2. Writes the SHA-256 of that CSS into the Content-Security-Policy in .htaccess, so the inline
//    style is allowed without 'unsafe-inline'.
import fs from 'node:fs';
import crypto from 'node:crypto';

const PAGES = ['index.html', 'ro/index.html', '404.html', 'articles/index.html', 'articles/what-i-look-for-in-qa-and-java-candidates/index.html', 'ro/articles/index.html', 'ro/articles/plan-istqb-ctfl-30-zile/index.html',
  'articles/istqb-ctfl-30-day-plan/index.html', 'ro/articles/ce-caut-la-candidatii-qa-si-java/index.html', 'privacy/index.html', 'ro/confidentialitate/index.html'];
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

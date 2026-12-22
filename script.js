// George Datcu — portfolio (English at /, Romanian at /ro/)
// All content is visible without JavaScript. This script adds the mobile menu, the header
// state, the one-time test-run animation and the pipeline results published in quality.json.

(function () {
  var RO = (document.documentElement.lang || '').slice(0, 2) === 'ro';
  var T = RO
    ? { menu: 'Meniu', close: 'Închide', measured: 'Măsurat pe commit-ul ', run: 'Vezi rularea din pipeline', locale: 'ro-RO', copied: 'Adresă copiată', press: 'Selectează adresa și apasă Ctrl+C' }
    : { menu: 'Menu', close: 'Close', measured: 'Measured on commit ', run: 'See the pipeline run', locale: 'en-GB', copied: 'Copied', press: 'Select the address and press Ctrl+C' };

  var menuBtn = document.getElementById('menuBtn');
  var nav = document.getElementById('siteNav');
  var header = document.querySelector('.site-header');

  function closeMenu() {
    nav.classList.remove('open');
    menuBtn.setAttribute('aria-expanded', 'false');
    menuBtn.textContent = T.menu;
  }

  if (menuBtn && nav) {
    menuBtn.addEventListener('click', function () {
      var open = nav.classList.toggle('open');
      menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      menuBtn.textContent = open ? T.close : T.menu;
    });
    nav.addEventListener('click', function (e) {
      if (e.target.tagName === 'A' && nav.classList.contains('open')) closeMenu();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && nav.classList.contains('open')) { closeMenu(); menuBtn.focus(); }
    });
  }

  if (header) {
    var onScroll = function () { header.classList.toggle('scrolled', window.scrollY > 8); };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  // Play the track-record test run once (CSS skips it when reduced motion is requested)
  var run = document.querySelector('.run');
  if (run) run.classList.add('play');

  // Pipeline results, written to quality.json by the deploy workflow
  var scores = document.getElementById('scores');
  var meta = document.getElementById('results-meta');
  if (scores && meta && window.fetch) {
    fetch('/quality.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (q) {
        if (!q || !/^[0-9a-f]{40}$/.test(q.commit || '') || !q.lighthouse || !q.playwright) return;
        var lh = q.lighthouse.mobile || {};
        var pw = q.playwright;
        var values = {
          tests: Number(pw.passed) + '/' + (Number(pw.passed) + Number(pw.failed)),
          axe: String(Number(q.axe && q.axe.violations)),
          performance: String(Number(lh.performance)),
          accessibility: String(Number(lh.accessibility)),
          bestPractices: String(Number(lh.bestPractices)),
          seo: String(Number(lh.seo))
        };
        Object.keys(values).forEach(function (k) {
          var dd = scores.querySelector('[data-q="' + k + '"]');
          if (dd && values[k] !== 'NaN') dd.textContent = values[k];
        });
        scores.hidden = false;

        var when = '';
        try {
          when = new Date(q.generatedAt).toLocaleString(T.locale, {
            day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
            timeZone: 'Europe/Bucharest', timeZoneName: 'short'
          });
        } catch (e) { when = ''; }
        var repo = 'https://github.com/gdatcu/gdatcu-new-portfolio';
        var runUrl = /^https:\/\/github\.com\/gdatcu\/gdatcu-new-portfolio\/actions\/runs\/\d+$/.test(q.runUrl || '') ? q.runUrl : repo + '/actions/workflows/deploy.yml';
        meta.textContent = T.measured;
        var c = document.createElement('a');
        c.href = repo + '/commit/' + q.commit;
        c.textContent = q.commit.slice(0, 7);
        meta.appendChild(c);
        meta.appendChild(document.createTextNode((when ? ', ' + when : '') + '. '));
        var r = document.createElement('a');
        r.href = runUrl;
        r.textContent = T.run;
        meta.appendChild(r);
      })
      .catch(function () {});
  }

  // Cookie-free visit counter (stats/hit.php): one small request per page view and per contact
  // click. No cookies, no IP addresses. Skipped for automated browsers (tests, Lighthouse), anywhere
  // except the live HTTPS site, and in the owner's own browsers: opening the site once with ?nocount
  // stores one flag in that browser (localStorage, never sent anywhere); ?count removes it.
  var NOCOUNT = 'gd-nocount';
  var switched = /[?&]nocount(=|&|$)/.test(location.search) ? 'off' : /[?&]count(=|&|$)/.test(location.search) ? 'on' : '';
  var counted = true;
  try {
    if (switched === 'off') localStorage.setItem(NOCOUNT, '1');
    if (switched === 'on') localStorage.removeItem(NOCOUNT);
    counted = localStorage.getItem(NOCOUNT) !== '1';
  } catch (e) { counted = switched !== 'off'; }
  if (switched) {
    var note = document.createElement('p');
    note.className = 'nocount-note mono';
    note.setAttribute('role', 'status');
    note.textContent = switched === 'off'
      ? (RO ? 'Vizitele din acest browser nu mai sunt numărate. Deschide ?count ca să le numeri din nou.' : 'Visits from this browser are no longer counted. Open ?count to count them again.')
      : (RO ? 'Vizitele din acest browser sunt numărate din nou.' : 'Visits from this browser are counted again.');
    var main = document.getElementById('main');
    if (main) main.insertBefore(note, main.firstChild);
    if (history.replaceState) history.replaceState(null, '', location.pathname + location.hash);
  }
  function track(event, extra) {
    if (!counted || switched || navigator.webdriver || !navigator.sendBeacon || location.protocol !== 'https:') return;
    try {
      navigator.sendBeacon('/stats/hit.php', new Blob(['e=' + event + '&p=' + (RO ? 'ro' : 'en') + (extra || '')], { type: 'application/x-www-form-urlencoded' }));
    } catch (e) { /* counting must never break the page */ }
  }
  var from = '';
  try { from = document.referrer ? new URL(document.referrer).hostname : ''; } catch (e) { from = ''; }
  track('view', from && from !== location.hostname ? '&r=' + encodeURIComponent(from) : '');
  document.addEventListener('click', function (e) {
    var a = e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    if (/^mailto:/.test(a.getAttribute('href'))) track('contact');
    else if (a.dataset.track === 'book') track('book');
    else if (a.hostname && a.hostname !== location.hostname) track('out', '&t=' + encodeURIComponent(a.hostname));
  });

  // Copy-the-email button, for visitors without an email app (hidden when JavaScript is off)
  var copyRow = document.querySelector('.copy-row');
  if (copyRow) {
    var copyBtn = copyRow.querySelector('.copy-email');
    var copyStatus = copyRow.querySelector('.copy-status');
    copyRow.hidden = false;
    copyBtn.addEventListener('click', function () {
      var address = copyBtn.getAttribute('data-email');
      var fallback = function () {
        var link = document.querySelector('.contact .email');
        var range = document.createRange();
        range.selectNodeContents(link);
        var sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        copyStatus.textContent = T.press;
      };
      track('copy');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(address).then(function () { copyStatus.textContent = T.copied; }, fallback);
      } else {
        fallback();
      }
    });
  }

  var year = document.getElementById('year');
  if (year) year.textContent = new Date().getFullYear();
})();

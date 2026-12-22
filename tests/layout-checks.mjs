// Generic layout checks, run inside the page (page.evaluate). They don't know anything about
// specific sections, so they also catch problems in content that is added later.
// Returns a list of human-readable problems; an empty list means the layout is fine.
export function layoutProblems(opts = {}) {
  const { checkTargets = true, checkFonts = true, checkOverlap = true } = opts;
  const cw = document.documentElement.clientWidth;
  const problems = [];
  const name = (e) => {
    const id = e.id ? `#${e.id}` : '';
    const cls = typeof e.className === 'string' && e.className ? `.${e.className.trim().split(/\s+/).join('.')}` : '';
    const text = (e.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 30);
    return `${e.tagName.toLowerCase()}${id}${cls}${text ? ` "${text}"` : ''}`;
  };
  const style = (e) => getComputedStyle(e);
  const hidden = (e) => {
    if (e.closest('.sr, .skip, [hidden], script, style, template')) return true;
    // Content of a closed <details> keeps a layout box in some browsers, but nobody can see it
    const det = e.closest('details');
    if (det && !det.open && !e.closest('summary')) return true;
    for (let n = e; n && n !== document.body; n = n.parentElement) {
      const s = style(n);
      if (s.display === 'none' || s.visibility === 'hidden' || s.clipPath !== 'none' || s.clip !== 'auto') return true;
      if (n.tagName === 'THEAD' && n.getBoundingClientRect().height <= 1) return true;
    }
    const r = e.getBoundingClientRect();
    return r.width === 0 || r.height === 0;
  };
  // Elements inside an intentional scroll container (e.g. the wide apps table) may extend past the screen
  const inScroller = (e) => {
    for (let n = e.parentElement; n && n !== document.body; n = n.parentElement) {
      const ox = style(n).overflowX;
      if (ox === 'auto' || ox === 'scroll' || ox === 'hidden') return true;
    }
    return false;
  };
  const all = [...document.querySelectorAll('main *, header *, footer *')].filter((e) => !hidden(e));

  // 1. No sideways scrolling of the page
  if (document.documentElement.scrollWidth > cw) {
    problems.push(`page scrolls sideways: ${document.documentElement.scrollWidth}px content in a ${cw}px window`);
  }

  for (const e of all) {
    if (inScroller(e)) continue;
    const r = e.getBoundingClientRect();
    // 2. Nothing sticks out of the screen
    if (r.right > cw + 0.5 || r.left < -0.5) problems.push(`outside the screen: ${name(e)} [${Math.round(r.left)}..${Math.round(r.right)} of ${cw}]`);
    // 3. Text doesn't spill out of its own box
    const s = style(e);
    if (e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1 && s.overflowX === 'visible' && s.display !== 'inline') {
      problems.push(`content wider than its box: ${name(e)} (${e.scrollWidth} > ${e.clientWidth})`);
    }
  }

  // 4. Text blocks don't overlap each other
  if (checkOverlap) {
    const blocks = all.filter((e) => e.matches('h1, h2, h3, p, li, dt, dd, th, td, figcaption, .btn, .email, .menu-btn, .wordmark')
      && e.getBoundingClientRect().width * e.getBoundingClientRect().height > 4);
    for (let i = 0; i < blocks.length; i++) {
      const a = blocks[i].getBoundingClientRect();
      for (let j = i + 1; j < blocks.length; j++) {
        if (blocks[i].contains(blocks[j]) || blocks[j].contains(blocks[i])) continue;
        const b = blocks[j].getBoundingClientRect();
        const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (w > 1 && h > 1) problems.push(`overlap: ${name(blocks[i])} and ${name(blocks[j])}`);
      }
    }
  }

  // 5. Tap targets: at least 24x24 px, or far enough from other targets (WCAG 2.2, 2.5.8)
  if (checkTargets) {
    const targets = all.filter((e) => e.matches('button, .btn, .site-nav a, .page-nav a, .wordmark, .links a, .row-links a, .contact-links a, .email, .link, .footer-row a, .article-back a'));
    const boxes = targets.map((e) => ({ e, r: e.getBoundingClientRect() }));
    for (const { e, r } of boxes) {
      if (r.width >= 24 && r.height >= 24) continue;
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const close = boxes.find((o) => o.e !== e && Math.hypot(o.r.left + o.r.width / 2 - cx, o.r.top + o.r.height / 2 - cy) < 24);
      if (close) problems.push(`tap target too small and too close: ${name(e)} (${Math.round(r.width)}x${Math.round(r.height)}) near ${name(close.e)}`);
    }
  }

  // 6. No text smaller than 12 px
  if (checkFonts) {
    for (const e of all) {
      const hasText = [...e.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim());
      if (hasText && parseFloat(style(e).fontSize) < 11.95) problems.push(`text smaller than 12px: ${name(e)} (${style(e).fontSize})`);
    }
  }
  return [...new Set(problems)];
}

// Makes every visible text about 40% longer by doubling the vowels, to simulate a longer translation.
export function pseudoLocalize() {
  const nodes = [];
  for (const root of document.querySelectorAll('header, main, footer')) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) nodes.push(walker.currentNode);
  }
  for (const n of nodes) {
    if (n.parentElement.closest('script, style')) continue;
    n.nodeValue = n.nodeValue.replace(/[aeiouăâîAEIOU]/g, (m) => m + m);
  }
}

// WCAG 1.4.12 text spacing: users may override these values and nothing may be cut off or overlap.
export const TEXT_SPACING_CSS = `
  * { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }
  p { margin-bottom: 2em !important; }
`;

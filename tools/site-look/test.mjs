// Checks the site's color schemes (looks): every one has a light and a dark set that fills the same
// colors, and every pair of colors that sit on each other is readable (WCAG AA: 4.5:1 for words,
// 3:1 for icons, borders and other parts of controls). Also checks every page loads the look
// scripts and that the scheme lists in the CSS, look.js and site.js agree.
// Run:  node --test tools/site-look/test.mjs   (from the repo root)
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { baseTokens, contrast, gradientColors, loadCss, over, parseColor, SCHEME_SELECTORS, schemeTokens } from './colors.mjs';

const css = loadCss();
const SCHEMES = Object.keys(SCHEME_SELECTORS);

/** Every declaration the stylesheet gives a selector, without spaces ('position:static'), from all of its rules (media blocks too). */
function declarationsOf(selector) {
  const found = [];
  for (const chunk of css.replace(/\/\*[\s\S]*?\*\//g, '').split('}')) {
    const open = chunk.lastIndexOf('{');
    if (open < 0) continue;
    const selectors = chunk.slice(chunk.lastIndexOf('{', open - 1) + 1, open).split(',').map((s) => s.trim());
    if (selectors.includes(selector)) found.push(...chunk.slice(open + 1).split(';').map((d) => d.replace(/\s+/g, '')).filter(Boolean));
  }
  return found;
}
const WORDS = 4.5;
const PARTS = 3;

/** [color, what it sits on, minimum, where it is used] */
const PAIRS = [
  ['text', ['bg', 'surface', 'surface-strong', 'info-bg'], WORDS, 'body text'],
  ['text-2', ['bg', 'surface', 'surface-strong', 'info-bg'], WORDS, 'quiet text'],
  ['deal-text', ['bg', 'surface', 'surface-strong', 'info-bg'], WORDS, 'headlines in the deal color'],
  ['link', ['bg', 'surface', 'surface-strong', 'info-bg'], WORDS, 'links and buttons made of words'],
  ['link-hover', ['bg', 'surface'], WORDS, 'links under the mouse'],
  ['verified', ['verified-bg', 'surface', 'bg'], WORDS, '"Verified" text'],
  ['money', ['money-bg', 'surface', 'bg'], WORDS, 'money saved'],
  ['warn', ['warn-bg', 'surface', 'bg'], WORDS, 'warnings'],
  ['gold', ['bg', 'surface', 'gold-bg'], WORDS, 'gold words (Ending soon, dates)'],
  ['no', ['bg', 'surface'], WORDS, '"does not include you" text'],
  ['on-deal', ['deal'], WORDS, 'the discount on its block'],
  ['on-selected', ['selected'], WORDS, 'a picked filter'],
  ['on-gold', ['gold-fill'], WORDS, 'the open page in the menu'],
  ['black', ['gold-fill'], 7, 'the current page number: black on solid gold, so never dark on dark'],
  ['text', ['surface'], 7, 'page numbers (black in light, white in dark) on their buttons'],
  ['gold', ['surface'], WORDS, 'gold outline of the page numbers'],
  ['on-ending', ['ending'], WORDS, 'the ! on Ending soon'],
  ['on-header', ['header'], WORDS, 'header and footer words'],
  ['on-header-2', ['header'], WORDS, 'menu links'],
  ['on-hero', ['hero', 'hero-end'], WORDS, 'welcome card words'],
  ['on-hero-2', ['hero', 'hero-end'], WORDS, 'welcome card smaller words'],
  ['hero', ['white'], WORDS, 'the white button on the welcome card'],
  ['hero-end', ['on-hero-2'], WORDS, 'the white button under the mouse'],
  ['white', ['primary', 'primary-hover'], WORDS, 'words on blue buttons'],
  // Parts of controls, icons and the focus ring.
  ['border-strong', ['bg', 'surface'], PARTS, 'edges of boxes, tiles and buttons'],
  ['deal', ['bg', 'surface'], PARTS, 'the discount block against the page'],
  ['selected', ['bg', 'surface'], PARTS, 'a picked filter against the page'],
  ['ending', ['bg', 'surface'], PARTS, 'the ! mark against the page'],
  // The current page number is gold with a dark outline: either one has to stand out from the page.
  ['gold-fill|on-gold', ['bg', 'surface'], PARTS, 'the current page number against the page'],
];
const CATEGORY_KEYS = ['food', 'shopping', 'travel', 'fun', 'health', 'homeAuto', 'money', 'family'];

function resolve(tokens, mode, name) {
  if (name === 'white') return parseColor('#fff');
  if (name === 'black') return parseColor('#000');
  const value = tokens[`--${mode}-${name}`];
  assert.ok(value, `--${mode}-${name} is missing`);
  return parseColor(value);
}

for (const scheme of SCHEMES) {
  for (const mode of ['l', 'd']) {
    const label = `${scheme} ${mode === 'l' ? 'light' : 'dark'}`;
    test(`${label}: every pair of colors is readable`, () => {
      const tokens = schemeTokens(css, scheme);
      const bad = [];
      for (const [fgName, bgNames, min, use] of PAIRS) {
        for (const bgName of bgNames) {
          const bg = resolve(tokens, mode, bgName);
          // "a|b" means either color may carry it: the better one counts.
          const ratio = Math.max(...fgName.split('|').map((one) => contrast(over(resolve(tokens, mode, one), bg), bg)));
          if (ratio < min) bad.push(`${fgName} on ${bgName} (${use}): ${ratio.toFixed(2)}, needs ${min}`);
        }
      }
      // The page picture (a gradient) sits under the words too: check the words against every stop.
      const image = tokens[`--${mode}-bg-image`];
      if (image && image !== 'none') {
        for (const stop of gradientColors(image)) {
          for (const fgName of ['text', 'text-2', 'link', 'deal-text', 'gold']) {
            const ratio = contrast(resolve(tokens, mode, fgName), stop);
            if (ratio < WORDS) bad.push(`${fgName} on the page picture's ${stop.slice(0, 3)}: ${ratio.toFixed(2)}`);
          }
        }
      }
      // Category colors are icons (3:1), where the look has them.
      for (const key of CATEGORY_KEYS) {
        const value = tokens[`--${mode}-cat-${key}`];
        if (!value) continue;
        for (const bgName of ['bg', 'surface', 'surface-strong']) {
          const ratio = contrast(parseColor(value), resolve(tokens, mode, bgName));
          if (ratio < PARTS) bad.push(`category ${key} on ${bgName}: ${ratio.toFixed(2)}, needs ${PARTS}`);
        }
      }
      assert.deepEqual(bad, []);
    });
  }
}

test('every look has the same colors in light and in dark', () => {
  const base = baseTokens(css);
  const names = (prefix) => Object.keys(base).filter((k) => k.startsWith(`--${prefix}-`)).map((k) => k.slice(prefix.length + 3)).sort();
  assert.deepEqual(names('l'), names('d'));
  assert.ok(names('l').length >= 38, 'the base colors look incomplete');
});

test('the Colorful look gives all eight categories a light and a dark color, the others none', () => {
  const colorful = schemeTokens(css, 'colorful');
  for (const k of CATEGORY_KEYS) {
    assert.ok(colorful[`--l-cat-${k}`] && colorful[`--d-cat-${k}`], `Colorful needs a ${k} color`);
  }
  for (const scheme of SCHEMES.filter((s) => s !== 'colorful')) {
    const t = schemeTokens(css, scheme);
    for (const k of CATEGORY_KEYS) assert.equal(t[`--l-cat-${k}`], undefined, `${scheme} should not color ${k}`);
  }
});

test('the three color rules (light, device dark, forced dark) fill every color', () => {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const names = Object.keys(baseTokens(css)).filter((k) => k.startsWith('--l-')).map((k) => k.slice(4));
  const light = stripped.match(/:root\{color-scheme:light dark;([^}]*)\}/)?.[1] ?? '';
  const device = stripped.match(/prefers-color-scheme:dark\)\{\s*:root:not\(\[data-mode="light"\]\)\{([^}]*)\}/)?.[1] ?? '';
  const forced = stripped.match(/:root\[data-mode="dark"\]\{color-scheme:dark;([^}]*)\}/)?.[1] ?? '';
  for (const [label, block, prefix] of [['light', light, 'l'], ['device dark', device, 'd'], ['dark', forced, 'd']]) {
    assert.ok(block, `the ${label} rule is missing`);
    for (const name of names) {
      assert.ok(block.includes(`--${name}:var(--${prefix}-${name})`), `the ${label} rule is missing --${name}`);
    }
    for (const k of CATEGORY_KEYS) {
      assert.ok(block.includes(`--cat-${k}:var(--${prefix}-cat-${k},var(--${prefix}-deal-text))`), `the ${label} rule is missing --cat-${k}`);
    }
  }
});

test('look.js, site.js and the stylesheet name the same color schemes', () => {
  const site = readFileSync('assets/site.js', 'utf8');
  const look = readFileSync('assets/look.js', 'utf8');
  const listed = (src) => [...(/SCHEMES\s*=\s*\[([^\]]*)\]/.exec(src)?.[1] ?? '').matchAll(/'([a-z]+)'/g)].map((m) => m[1]);
  assert.deepEqual(listed(site).sort(), [...SCHEMES].sort(), 'site.js lists different schemes than style.css');
  assert.deepEqual(listed(look).sort(), [...SCHEMES].sort(), 'look.js lists different schemes than style.css');
  for (const s of SCHEMES) assert.ok(css.includes(`.sw-${s} `) || css.includes(`.sw-${s}{`) || css.includes(`.sw-${s} i`), `style.css has no .sw-${s} swatches`);
});

test('every page loads look.js first and site.js, and its menu-bar colors', () => {
  const pages = readdirSync('.').filter((f) => f.endsWith('.html'));
  assert.ok(pages.length >= 12);
  for (const page of pages) {
    const html = readFileSync(page, 'utf8');
    const head = html.slice(0, html.indexOf('</head>'));
    assert.match(head, /<script src="\/assets\/look\.js"><\/script>/, `${page} needs the look.js script in its head`);
    assert.match(head, /<script src="\/assets\/site\.js" defer><\/script>/, `${page} needs the site.js script in its head`);
    assert.ok(head.indexOf('look.js') < head.indexOf('site.js'), `${page}: look.js must come first`);
    assert.match(head, /Content-Security-Policy"[^>]*script-src 'self'/, `${page}'s policy needs script-src 'self'`);
    assert.match(head, /<meta name="theme-color" content="#0a1f4d" media="\(prefers-color-scheme: light\)">/, `${page}: light theme-color`);
    assert.match(head, /<meta name="theme-color" content="#060d1f" media="\(prefers-color-scheme: dark\)">/, `${page}: dark theme-color`);
  }
});

test('words with no spaces (a long web address) wrap inside a deal card instead of stretching the page', () => {
  // One unbreakable address in "How to get it" (1-800-Flowers has one) used to make the whole deal list wider than a
  // phone, so the page scrolled sideways. "anywhere", unlike "break-word", also lets the card shrink to fit around it.
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const wrapping = new Set();
  for (const chunk of stripped.split('}')) {
    const open = chunk.lastIndexOf('{');
    if (open < 0) continue;
    const declarations = chunk.slice(open + 1).split(';').map((d) => d.replace(/\s+/g, ''));
    if (!declarations.includes('overflow-wrap:anywhere')) continue;
    // The selectors sit between the rule before it (or the start of a media block) and this rule's opening brace.
    for (const selector of chunk.slice(chunk.lastIndexOf('{', open - 1) + 1, open).split(',')) wrapping.add(selector.trim());
  }
  for (const selector of ['.deal-name', '.deal-sum', '.deal-detail p', '.deal-detail li', '.btn-deal']) {
    assert.ok(wrapping.has(selector), `${selector} needs overflow-wrap:anywhere so a long address can't widen the page`);
  }
});

test('big text: nothing on a page may be wider than a phone, even at 150% to 300% text', () => {
  // The tester's big-text run: at 200% text every page scrolled sideways because the Appearance button was wider than the
  // screen, and the email address on the Contact page did not wrap at 150%. Words that cannot break, buttons that cannot
  // shrink and a grid column that grows to its widest card are what push a page wider than the screen. The real check
  // (tools/big-text-check) opens every page in Chrome; this one keeps the style rules it depends on from being removed.
  const needs = (selector, declaration, why) => assert.ok(declarationsOf(selector).includes(declaration), `${selector} needs ${declaration}: ${why}`);
  needs('.deal-list', 'grid-template-columns:minmax(0,1fr)', 'one wide card must not stretch every card');
  needs('.look-btn', 'max-width:100%', 'the Appearance button may not be wider than the screen');
  needs('.look-text', 'overflow-wrap:anywhere', 'its words wrap');
  needs('.btn', 'max-width:100%', 'a button may not be wider than its box');
  needs('.btn', 'overflow-wrap:anywhere', 'a long word on a button breaks instead of sticking out');
  needs('.tag', 'max-width:100%', 'a chip may not be wider than its row');
  needs('.tag', 'overflow-wrap:anywhere', 'a long word on a chip breaks instead of sticking out');
  needs('.tag-radio', 'max-width:100%', 'a sort chip may not be wider than its row');
  needs('.view-tabs', 'flex-wrap:wrap', 'the two Saved tabs stack when they do not fit side by side');
  needs('.nowrap', 'display:inline-block', 'a phrase stays whole while it fits and wraps inside when it cannot');
  needs('.nowrap', 'max-width:100%', 'and never grows past its line');
  for (const selector of ['.doc', '.card', '.fold-title', '.fold-body', '.row-title', '.row-detail', '.site-footer', '.sheet']) {
    needs(selector, 'overflow-wrap:anywhere', 'an address or a long word in running text breaks instead of widening the page');
  }
  needs('table', 'overflow-wrap:normal', 'table cells keep their words (a table scrolls inside its own box)');
  for (const selector of ['.nowrap', '.tag']) {
    assert.ok(!declarationsOf(selector).some((d) => d.startsWith('white-space:nowrap')), `${selector} must be able to wrap, or a big text size pushes the page wider`);
  }
  // The words of the Appearance button are one run of text (not two boxes side by side), so they wrap together.
  assert.match(readFileSync('assets/site.js', 'utf8'), /h\('span', \{ class: 'look-text' \}, 'Appearance: ', h\('span', \{ 'data-look-now': ''/);
});

test('big text: a menu bar that would cover more than a quarter of the window scrolls away instead of following', () => {
  // At 200% text the menu words wrap onto several rows and the bar that follows the visitor down the page covered over a
  // third of a small phone. site.js adds a class to the page once the bar passes a quarter of the window; the stylesheet
  // lets the bar go with the page then. Without scripts, and at normal text size, the bar follows as it always did.
  // The real check (tools/big-text-check) measures it in Chrome; this one keeps the two files in step.
  const script = readFileSync('assets/site.js', 'utf8');
  const toggled = /root\.classList\.toggle\('([a-z-]+)', windowHeight > 0 && staysOnScreen > windowHeight \* BAR_MAX_SHARE\)/.exec(script);
  assert.ok(toggled, 'site.js adds one class to the page when the bar is more than BAR_MAX_SHARE of the window');
  const share = /var BAR_MAX_SHARE = ([0-9.]+);/.exec(script);
  assert.ok(share && Number(share[1]) === 0.25, 'the bar may cover at most a quarter of the window');
  const cls = `html.${toggled[1]}`;
  assert.ok(declarationsOf(`${cls} .site-header`).includes('position:static'), `${cls} .site-header needs position:static so the bar scrolls away`);
  assert.ok(declarationsOf(cls).includes('scroll-padding-top:0'), `${cls} needs scroll-padding-top:0: nothing is covering the top of the window`);
  assert.ok(declarationsOf(`${cls} .near-map-col`).includes('top:12px'), `${cls} .near-map-col needs top:12px: the map no longer sits under a bar`);
  // The default is unchanged: the bar sticks to the top, and so does a short window's (that one already let it go).
  assert.ok(declarationsOf('.site-header').includes('position:sticky') && declarationsOf('.site-header').includes('top:0'), 'the bar follows the visitor unless the class is on the page');
  // The phone's scrolled-away logo is part of the same sum site.js and near.js make: what stays on screen is the height plus the (negative) top.
  assert.match(script, /staysOnScreen = bar\.offsetHeight \+ \(parseFloat\(getComputedStyle\(bar\)\.top\) \|\| 0\)/);
  assert.match(script, /window\.addEventListener\('resize', fitMenuBar\)/);
  assert.match(script, /new ResizeObserver\(fitMenuBar\)\.observe\(bar\)/);
});

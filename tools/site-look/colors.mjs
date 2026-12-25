// Reads the site's color schemes out of assets/style.css and checks them. Shared by test.mjs.
// A look (color scheme) is a set of --l-* (light) and --d-* (dark) colors; see "Looks" in style.css.
import { readFileSync } from 'node:fs';

/** Every scheme in the stylesheet: the selector that turns it on, or null for the default. */
export const SCHEME_SELECTORS = {
  colorful: [':root:not([data-scheme]),:root[data-scheme="colorful"]'],
  navy: [':root[data-scheme="navy"]'],
  bright: [':root[data-scheme="bright"]'],
};

/** The declarations of every plain rule (no nesting) whose selector is exactly `selector`. */
function declarationsOf(css, selector) {
  const out = {};
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const m of stripped.matchAll(new RegExp(`(?:^|[}\\s])${esc}\\s*\\{([^{}]*)\\}`, 'g'))) {
    for (const d of m[1].split(/;(?![^(]*\))/)) {
      const i = d.indexOf(':');
      if (i > 0) out[d.slice(0, i).trim()] = d.slice(i + 1).trim();
    }
  }
  return out;
}

/** The colors every scheme starts from (the first :root rule that holds --l-text). */
export function baseTokens(css) {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const block = [...stripped.matchAll(/(?:^|\})\s*:root\s*\{([^{}]*--l-text[^{}]*)\}/g)][0]?.[1];
  const out = {};
  for (const d of (block ?? '').split(/;(?![^(]*\))/)) {
    const i = d.indexOf(':');
    if (i > 0) out[d.slice(0, i).trim()] = d.slice(i + 1).trim();
  }
  return out;
}

/** The colors one scheme shows: the base ones, changed by the scheme's own rule. */
export function schemeTokens(css, scheme) {
  const tokens = { ...baseTokens(css) };
  for (const sel of SCHEME_SELECTORS[scheme]) Object.assign(tokens, declarationsOf(css, sel));
  return tokens;
}

export function loadCss(path = 'assets/style.css') {
  return readFileSync(path, 'utf8');
}

// --- color math (WCAG 2.2) ---------------------------------------------------------------------

export function parseColor(text) {
  const t = text.trim().toLowerCase();
  let m = /^#([0-9a-f]{3})$/.exec(t);
  if (m) return [...m[1]].map((c) => parseInt(c + c, 16)).concat(1);
  m = /^#([0-9a-f]{6})$/.exec(t);
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)).concat(1);
  m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(t);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
  throw new Error(`Not a color: ${text}`);
}

/** Puts a color with some see-through on a background. */
export function over(fg, bg) {
  const a = fg[3];
  return [0, 1, 2].map((i) => Math.round(fg[i] * a + bg[i] * (1 - a))).concat(1);
}

function lum([r, g, b]) {
  const f = (v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export function contrast(a, b) {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Every color stop in a gradient, like linear-gradient(#0a1630,#0d1f45 700px,#0a1630). */
export function gradientColors(value) {
  return [...value.matchAll(/#[0-9a-fA-F]{3,6}\b|rgba?\([^)]*\)/g)].map((m) => parseColor(m[0]));
}

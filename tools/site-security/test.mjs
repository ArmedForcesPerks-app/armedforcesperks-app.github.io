// Tests for check.mjs. Run: node --test tools/site-security/test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { checkPage, checkSecurityTxt, sitePages, TIP_PAGES } from './check.mjs';

const root = new URL('../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const index = read('index.html');
const free = read('free.html'); // a page with a script, a worker and the deal list, for the tests that loosen a policy

test('every page of the site passes', () => {
  const pages = sitePages(fileURLToPath(root));
  assert.ok(pages.includes('index.html') && pages.includes('deals.html') && pages.includes('404.html'));
  for (const page of pages) assert.deepEqual(checkPage(read(page), page), [], page);
});

test('a page without the security tags fails', () => {
  const bare = index.replace(/ *<meta http-equiv="Content-Security-Policy"[^>]*>\n/, '').replace(/ *<meta name="referrer"[^>]*>\n/, '');
  const problems = checkPage(bare).join('\n');
  assert.match(problems, /No Content Security Policy/);
  assert.match(problems, /No referrer tag/);
});

test('a policy that lets in outside or inline code fails', () => {
  for (const loose of ["script-src 'self' https://cdn.example.com", "script-src 'self' 'unsafe-inline'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data:", "connect-src *"]) {
    const page = free.replace("script-src 'self'", loose.startsWith('script-src') ? loose : `script-src 'self'; ${loose}`);
    assert.match(checkPage(page).join('\n'), /Only the site's own files/, loose);
  }
  assert.match(checkPage(free.replace("script-src 'self';", "script-src 'self'; style-src 'self' 'unsafe-inline';")).join('\n'), /style-src twice/);
  assert.match(checkPage(index.replace("default-src 'none'", "default-src 'self'")).join('\n'), /default-src 'none'/);
  assert.match(checkPage(index.replace(" base-uri 'none';", '')).join('\n'), /base-uri 'none'/);
});

test('only the Near me page may reach the map images, and only as data', () => {
  const near = read('near.html');
  const map = 'https://tiles.openfreemap.org';
  assert.ok(near.includes(`connect-src 'self' ${map};`));
  assert.deepEqual(checkPage(near, 'near.html'), []);
  // The same address anywhere else fails: another page, another directive, or a page with no name.
  assert.match(checkPage(near).join('\n'), /Only the site's own files/);
  assert.match(checkPage(near, 'free.html').join('\n'), /Only the site's own files/);
  assert.match(checkPage(free.replace("connect-src 'self'", `connect-src 'self' ${map}`), 'free.html').join('\n'), /Only the site's own files/);
  for (const directive of ['script-src', 'style-src', 'img-src', 'worker-src', 'font-src']) {
    assert.ok(near.includes(`${directive} 'self';`), directive);
    const page = near.replace(`${directive} 'self';`, `${directive} 'self' ${map};`);
    assert.match(checkPage(page, 'near.html').join('\n'), /Only the site's own files/, directive);
  }
  // Only that exact address: a lookalike, a wildcard or plain HTTP fails.
  for (const other of ['https://tiles.openfreemap.org.example.com', 'https://*.openfreemap.org', 'http://tiles.openfreemap.org', 'https:']) {
    assert.match(checkPage(near.replace(map, other), 'near.html').join('\n'), /Only the site's own files/, other);
  }
});

test('the policy tag has to come before the stylesheet', () => {
  const csp = / *<meta http-equiv="Content-Security-Policy"[^>]*>\n/.exec(index)[0];
  const late = index.replace(csp, '').replace('</head>', `${csp}</head>`);
  assert.match(checkPage(late).join('\n'), /must come before/);
});

test('inline code, inline styles, outside files and plain HTTP links fail', () => {
  const add = (html) => index.replace('</body>', `${html}</body>`);
  const checkIndex = (html) => checkPage(html, 'index.html'); // the homepage may link to the tip page
  assert.match(checkIndex(add('<script>alert(1)</script>')).join('\n'), /Inline <script>/);
  assert.deepEqual(checkIndex(add('<script type="application/ld+json">{}</script>')), []);
  assert.match(checkIndex(add('<script src="https://cdn.example.com/x.js"></script>')).join('\n'), /Script from another website/);
  assert.match(checkIndex(add('<script src="//cdn.example.com/x.js"></script>')).join('\n'), /Script from another website/);
  assert.deepEqual(checkIndex(add('<script src="/assets/x.js" defer></script>')), []);
  assert.match(checkIndex(index.replace('</head>', '<link rel="stylesheet" href="https://fonts.example.com/a.css"></head>')).join('\n'), /another website/);
  assert.match(checkIndex(add('<style>p{color:red}</style>')).join('\n'), /<style> block/);
  assert.match(checkIndex(add('<p style="color:red">x</p>')).join('\n'), /style="" attribute/);
  assert.match(checkIndex(add('<button onclick="go()">x</button>')).join('\n'), /onclick/);
  assert.match(checkIndex(add('<a href="http://example.com/">x</a>')).join('\n'), /Plain HTTP link/);
  assert.deepEqual(checkIndex(add('<a href="https://example.com/">x</a><a href="mailto:a@example.com">y</a>')), []);
});

test('only the homepage may link to a tip site, because the app opens the other pages', () => {
  assert.deepEqual(TIP_PAGES, ['index.html']);
  assert.match(index, /href="https:\/\/ko-fi\.com\/armedforcesperks"/); // the homepage tip button is the one allowed link
  assert.deepEqual(checkPage(index, 'index.html'), []);
  // Every other page of the site passes (see the first test), so none of them links to a tip site today.
  const tip = (url) => read('privacy.html').replace('</main>', `<a href="${url}">x</a></main>`);
  for (const url of [
    'https://ko-fi.com/armedforcesperks',
    'https://more.ko-fi.com/privacy',
    'https://www.ko-fi.com/x',
    'HTTPS://KO-FI.COM/x',
    '//ko-fi.com/x',
    'https://buymeacoffee.com/x',
    'https://www.patreon.com/x',
    'https://paypal.me/x',
    'https://opencollective.com/x',
    'https://liberapay.com/x',
    'https://cash.app/$x',
    'https://venmo.com/x',
    'https://ko-fi.com./x',
    'https://example.com@ko-fi.com/x',
  ]) {
    assert.match(checkPage(tip(url), 'privacy.html').join('\n'), /link to a tip site/, url);
    assert.match(checkPage(tip(url), 'terms.html').join('\n'), /link to a tip site/, url);
    assert.match(checkPage(tip(url)).join('\n'), /link to a tip site/, `${url} on a page with no name`);
  }
  // The same words in plain text, or a lookalike address, are fine.
  for (const ok of ['Tips go through Ko-fi on this website.', '<a href="https://example.com/ko-fi.com">x</a>', '<a href="https://notko-fi.com/x">x</a>', '<a href="https://ko-fi.com.example.com/x">x</a>', '<a href="/tips.html">x</a>']) {
    assert.deepEqual(checkPage(read('privacy.html').replace('</main>', `<p>${ok}</p></main>`), 'privacy.html'), [], ok);
  }
});

test('security.txt needs a contact and renewing at least 30 days before it expires', () => {
  const txt = read('.well-known/security.txt');
  const expires = new Date(/^Expires:\s*(\S+)/m.exec(txt)[1]);
  const daysBefore = (days) => new Date(expires.getTime() - days * 86400000);
  assert.deepEqual(checkSecurityTxt(txt, daysBefore(60)), []);
  assert.match(checkSecurityTxt(txt, daysBefore(10)).join('\n'), /expires on/);
  assert.match(checkSecurityTxt(txt.replace(/^Contact:.*$/m, ''), daysBefore(60)).join('\n'), /Contact/);
  assert.match(checkSecurityTxt(txt.replace(/^Expires:.*$/m, 'Expires: soon'), daysBefore(60)).join('\n'), /Expires/);
});

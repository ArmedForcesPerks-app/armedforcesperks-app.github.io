// Big text check. Opens every page of the website in Chrome on a small phone screen with the text made
// bigger (150% and 200%, what "larger text" in a phone's or browser's settings does) and checks that:
//  1. the page never scrolls sideways;
//  2. nothing (a button, a web address, a phone number, a heading) sticks out past the right edge of the
//     screen, except inside a box that is meant to scroll (the tables);
//  3. the same holds with every "details" box open (a deal's "How to get it", the Home page's lists);
//  4. the Near me page still fits after a real search, and the boxes the site opens on top of a page
//     (Appearance, "Before you email us", "I used this", "Show at the register") fit the screen too.
// It also checks itself: a box made too wide on purpose has to be caught, or the check fails.
//
// Nothing leaves this computer. The check serves this copy of the site itself and blocks every other
// request (the map's pictures are stood in for by a blank map style).
//
// Run by .github/workflows/big-text-check.yml. To run it yourself: in tools/big-text-check run
// `npm ci`, then from the top folder `node tools/big-text-check/check.mjs`.
//   CHROME_PATH=/path/to/chrome uses that browser instead of the installed Google Chrome.
// Exits with 1 if any page is wider than the screen.

import { createServer } from 'node:http';
import { readdir, readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
/** Phone widths: the smallest common one, and the most common Android one. */
const WIDTHS = [320, 360];
/** Text sizes, in percent of normal. */
const SIZES = [150, 200];
/** The same file types GitHub Pages sends, for this copy's test server. */
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};
/** An empty map, so the Near me page can open without reaching OpenFreeMap. */
const BLANK_MAP = JSON.stringify({ version: 8, name: 'blank', sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#dfe8f1' } }] });

const problems = [];
let views = 0;

async function serve() {
  const notFound = await readFile(join(ROOT, '404.html'));
  const server = createServer(async (req, res) => {
    try {
      let path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      if (path.endsWith('/')) path += 'index.html';
      const file = resolve(ROOT, `.${path}`);
      if (!file.startsWith(ROOT)) throw new Error('outside the site');
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404, { 'content-type': TYPES['.html'] });
      res.end(notFound);
    }
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return server;
}

/**
 * Runs inside the page. What is wider than the screen? The page itself (it would scroll sideways), and any box or
 * piece of text whose right edge is past the screen's, unless a box around it scrolls on purpose.
 */
function measure(width) {
  const inScroller = (el) => {
    for (let box = el.parentElement; box && box !== document.body; box = box.parentElement) {
      const overflow = getComputedStyle(box).overflowX;
      if ((overflow === 'auto' || overflow === 'scroll' || overflow === 'hidden') && box.scrollWidth > box.clientWidth + 1) return true;
    }
    return false;
  };
  const name = (el) => el.tagName.toLowerCase() + (el.id ? `#${el.id}` : '') + (typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).join('.')}` : '');
  const words = (el) => (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40);
  const flagged = [];
  for (const el of document.querySelectorAll('body *')) {
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || el.closest('.visually-hidden') || el.closest('#map')) continue;
    const box = el.getBoundingClientRect();
    if (!box.width && !box.height) continue;
    if (box.right > width + 1 && !inScroller(el)) {
      flagged.push({ el, line: `${name(el)} "${words(el)}" ends ${Math.round(box.right - width)}px past the screen`, past: box.right - width });
    } else if (style.display !== 'inline' && style.overflowX === 'visible' && el.scrollWidth > el.clientWidth + 1 && box.left + el.scrollWidth > width + 1 && !inScroller(el)) {
      // A box that fits, with text running out of it (a long word that cannot break).
      flagged.push({ el, line: `${name(el)} "${words(el)}" has text running ${Math.round(box.left + el.scrollWidth - width)}px past the screen`, past: box.left + el.scrollWidth - width });
    }
  }
  // Only the innermost boxes: the page, the main area and every box around a culprit are flagged too, and say nothing new.
  const out = flagged.filter((one) => !flagged.some((other) => other !== one && one.el.contains(other.el))).sort((a, b) => b.past - a.past).map((one) => one.line);
  return { sideways: document.documentElement.scrollWidth - width, out };
}

function record(label, result) {
  views++;
  if (result.sideways > 1) problems.push(`${label}: the page scrolls sideways (${result.sideways}px too wide)`);
  // The widest boxes first; the first few are enough to find the cause.
  for (const line of result.out.slice(0, 3)) problems.push(`${label}: ${line}`);
  if (result.out.length > 3) problems.push(`${label}: and ${result.out.length - 3} more`);
}

async function bigger(page, size) {
  await page.evaluate((percent) => document.documentElement.style.setProperty('font-size', `${percent}%`, 'important'), size);
}

/** The pages build their lists with JavaScript: wait until the first screen is drawn. */
async function settle(page) {
  await page.waitForFunction(() => !document.querySelector('main[data-building]'), null, { timeout: 30_000 });
  await page.waitForTimeout(400);
}

async function openEverything(page) {
  await page.evaluate(() => document.querySelectorAll('details').forEach((box) => { box.open = true; }));
  await page.waitForTimeout(150);
}

/** A box that was opened on top of the page (a dialog): does it fit? */
async function checkDialog(page, label, width) {
  const result = await page.evaluate((screenWidth) => {
    const box = document.querySelector('dialog[open]');
    if (!box) return { missing: true };
    const edge = box.getBoundingClientRect();
    const out = [];
    for (const el of box.querySelectorAll('*')) {
      const style = getComputedStyle(el);
      if (style.display === 'none' || el.closest('svg') || el.closest('.visually-hidden')) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width && rect.right > edge.right + 1) out.push(`${el.tagName.toLowerCase()} "${(el.innerText || '').trim().slice(0, 30)}" ends past the box`);
      else if (rect.width && style.display !== 'inline' && style.overflowX === 'visible' && el.scrollWidth > el.clientWidth + 1 && rect.left + el.scrollWidth > edge.right + 1) {
        out.push(`${el.tagName.toLowerCase()} "${(el.innerText || '').trim().slice(0, 30)}" has text running out of the box`);
      }
    }
    return { sideways: box.scrollWidth - box.clientWidth, left: edge.left, right: edge.right, out, screenWidth };
  }, width);
  views++;
  if (result.missing) return void problems.push(`${label}: the box did not open`);
  if (result.sideways > 1) problems.push(`${label}: the box scrolls sideways`);
  if (result.left < -1 || result.right > width + 1) problems.push(`${label}: the box is wider than the screen`);
  for (const line of result.out.slice(0, 4)) problems.push(`${label}: ${line}`);
}

async function newPhone(browser, origin, width) {
  const context = await browser.newContext({ viewport: { width, height: 720 } });
  // Only this copy of the site. The map style is a blank stand-in; every other request is blocked.
  await context.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith(origin)) return route.continue();
    if (url.startsWith('https://tiles.openfreemap.org/styles/')) return route.fulfill({ status: 200, contentType: 'application/json', body: BLANK_MAP });
    return route.abort();
  });
  return context;
}

async function main() {
  const pages = (await readdir(ROOT)).filter((file) => file.endsWith('.html')).sort();
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const chromePath = process.env.CHROME_PATH;
  const browser = await chromium.launch(chromePath ? { executablePath: chromePath } : { channel: 'chrome' });
  try {
    // The check has to be able to see a problem: a box that is far too wide must be caught.
    {
      const context = await newPhone(browser, origin, 320);
      const page = await context.newPage();
      await page.goto(`${origin}/404.html`, { waitUntil: 'load' });
      await page.evaluate(() => {
        const wide = document.createElement('p');
        wide.id = 'too-wide';
        wide.textContent = 'This box is wider than any phone.';
        wide.style.width = '900px';
        document.querySelector('main').appendChild(wide);
      });
      const seen = await page.evaluate(measure, 320);
      if (seen.sideways < 100 || !seen.out.some((line) => line.includes('p#too-wide'))) problems.push(`the check itself is broken: it did not notice a box 900px wide (it saw ${JSON.stringify(seen)})`);
      await context.close();
    }

    for (const width of WIDTHS) {
      const context = await newPhone(browser, origin, width);
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));

      for (const file of pages) {
        for (const size of SIZES) {
          for (const open of [false, true]) {
            await page.goto(`${origin}/${file}`, { waitUntil: 'load' });
            await settle(page);
            await bigger(page, size);
            if (open) await openEverything(page);
            record(`${file} at ${width}px wide, text ${size}%${open ? ', every box open' : ''}`, await page.evaluate(measure, width));
          }
        }
      }

      // Near me after real searches: a ZIP code (stores listed), a state, and a place that does not exist.
      for (const size of SIZES) {
        await page.goto(`${origin}/near.html`, { waitUntil: 'load' });
        await page.waitForSelector('#place-input', { state: 'visible', timeout: 30_000 });
        await bigger(page, size);
        const searches = [
          ['92101', () => document.querySelectorAll('#stores li').length > 0],
          ['Texas', () => document.getElementById('place-status').textContent.includes('map of Texas')],
          ['Guam', () => document.getElementById('place-status').dataset.tone === 'problem'],
        ];
        for (const [typed, done] of searches) {
          await page.fill('#place-input', typed);
          await page.evaluate(() => document.getElementById('place-go').click());
          await page.waitForFunction(done, null, { timeout: 30_000 });
          await page.waitForTimeout(500);
          record(`near.html after searching "${typed}" at ${width}px wide, text ${size}%`, await page.evaluate(measure, width));
        }
      }

      // The boxes that open on top of a page, at the biggest text.
      const big = SIZES[SIZES.length - 1];
      const opened = async (file, what, open) => {
        await page.goto(`${origin}/${file}`, { waitUntil: 'load' });
        await settle(page);
        await bigger(page, big);
        await open();
        await page.waitForTimeout(300);
        await checkDialog(page, `${what} at ${width}px wide, text ${big}%`, width);
      };
      await opened('index.html', 'the Appearance box', () => page.locator('.look-btn').evaluate((button) => button.click()));
      await opened('contact.html', 'the "Before you email us" box', () => page.locator('a[href^="mailto:"]').first().evaluate((link) => link.click()));
      await opened('deals.html#AFP-0001', 'the "Show at the register" box', () => page.locator('[data-register]').first().evaluate((button) => button.click()));
      await opened('deals.html#AFP-0001', 'the "I used this" box', () => page.getByRole('button', { name: 'I used this' }).first().evaluate((button) => button.click()));

      if (errors.length) problems.push(`script errors at ${width}px wide: ${[...new Set(errors)].slice(0, 3).join(' | ')}`);
      await context.close();
    }
  } finally {
    await browser.close();
    server.close();
  }

  console.log(`${views} screens checked at ${WIDTHS.join(' and ')} pixels wide with text ${SIZES.join('% and ')}% bigger.`);
  if (problems.length) {
    console.log(`\n${problems.length} problem(s):`);
    for (const line of problems) console.log(`  - ${line}`);
    console.log('\nSomething on a page is wider than a phone screen once the text is big. Words that cannot break, a button that cannot shrink,\nor a grid column that grows to its widest card are the usual causes. See the rules under "Big text" in assets/style.css.');
    process.exitCode = 1;
  } else {
    console.log('Nothing is wider than the screen.');
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

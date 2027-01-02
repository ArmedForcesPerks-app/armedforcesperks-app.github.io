// Near me map check. Opens the Near me page (near.html) in Chrome with the real map images from
// OpenFreeMap, on a phone-size and a computer-size screen, in light and dark, and checks what the
// page's other tests can't, because they stand in for OpenFreeMap:
//  - the real map draws, with the store pins, the numbers on the circles (they need the map's
//    font) and the "you are here" dot on top, and the store list fills in;
//  - the page's security policy blocks nothing the map needs, the map program's files arrive as
//    JavaScript, and the page reaches no website but this one and OpenFreeMap;
//  - a place that isn't found takes the old place's stores off the screen (the map stays), and a place
//    that is found brings them back;
//  - typing a city instead of sharing a location moves the map there: no place file downloads before
//    the search and only one small one after it, and the category tiles narrow the list;
//  - nothing about the map loads before you choose, and the page has no script errors;
//  - the "Military places near me" box: the page asks whether the list exists (a request that downloads
//    nothing) once the map opens, shows the box only if it does, downloads the list only when the box is
//    opened, and the picked groups draw on the real map as rings, with the picked place on top. The list
//    isn't on the website yet, so a sample list (the one the logic tests use) stands in for it.
// It saves a picture of each screen.
//
// Run by .github/workflows/near-map-check.yml. It loads the map a handful of times, like a person
// looking at it, which keeps it within OpenFreeMap's terms (no automated collecting of its data).
//
// Usage: node tools/near-map-check/check.mjs <folder for the pictures>
//   NEAR_CHECK_SITE=https://armedforcesperks.com checks the live website instead of this copy.
//   CHROME_PATH=/path/to/chrome uses that browser instead of the installed Google Chrome.
// Another script can also import run() and pass prepare(context), which gets each new browser
// window first (for example, to try this check out on a computer that can't reach OpenFreeMap).
// Exits with 1 if something on our side is wrong. If OpenFreeMap itself is down or too slow, it
// only warns, because there's nothing to fix here.

import { createServer } from 'node:http';
import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium, devices } from 'playwright-core';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const MAP_HOST = 'tiles.openfreemap.org';
/** Downtown San Antonio: several bases nearby and plenty of stores from our list. */
const HERE = { latitude: 29.4241, longitude: -98.4936 };
/** Downtown San Diego: where the sample list of military places has its places. */
const SAN_DIEGO = { latitude: 32.7157, longitude: -117.1611 };
const PHONE = devices['Pixel 7'];
const COMPUTER = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 };
/** The sample list of military places the page's logic tests use. It stands in for /data/places.json on the screens that look at the box. */
const PLACES_SAMPLE = join(ROOT, 'tools/site-logic/fixtures/military-places-sample.json');
/** Added to the browser's name on every request, so OpenFreeMap can tell this check from people. */
const TAG = ' ArmedForcesPerksSiteCheck (+https://armedforcesperks.com)';
/** Chrome on GitHub's computers draws in software (there's no graphics card) and says so. Harmless. */
const GL_NOISE = /GL Driver Message|GPU stall|GroupMarkerNotSet|SwiftShader|WebGL/i;
const MAP_WAIT_MS = 60_000;
/** The same file types GitHub Pages sends (from the mime-db list), for this copy's test server. */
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

const results = { passed: [], failed: [], warnings: [] };
/** The computer browser's own name, which TAG is added to. */
let computerUserAgent = '';
function ok(passed, what, why = '') {
  const line = passed || !why ? what : `${what} (${why})`;
  (passed ? results.passed : results.failed).push(line);
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${line}`);
  return passed;
}
function warn(what) {
  results.warnings.push(what);
  console.log(`WARN ${what}`);
}
const few = (list) => list.slice(0, 3).join('; ') + (list.length > 3 ? `; and ${list.length - 3} more` : '');

/** Serves this copy of the website the way GitHub Pages does: index.html for folders, else 404.html. */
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

/** A fresh browser window with its own settings, and a log of everything it downloads. */
async function screen(browser, base, prepare, { phone, dark, allowed, places = false, here = HERE }) {
  const ctx = await browser.newContext({
    ...(phone ? PHONE : COMPUTER),
    userAgent: (phone ? PHONE.userAgent : computerUserAgent) + TAG,
    colorScheme: dark ? 'dark' : 'light',
    geolocation: here,
    permissions: allowed ? ['geolocation'] : [],
  });
  const log = { urls: [], requests: [], placesStatus: 0, other: [], map: [], mapFailed: [], scripts: [], errors: [], csp: [] };
  const siteHost = new URL(base).host;
  ctx.on('request', (r) => {
    const url = new URL(r.url());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
    log.urls.push(r.url());
    // What this website was asked for, and how (a quick check that downloads nothing is a HEAD request).
    if (url.host === siteHost) log.requests.push(`${r.method()} ${url.pathname}${url.search}`);
    if (url.host !== siteHost && url.host !== MAP_HOST) log.other.push(r.url());
  });
  ctx.on('response', (r) => {
    const url = new URL(r.url());
    if (url.host === MAP_HOST) log.map.push({ status: r.status(), path: decodeURIComponent(url.pathname) });
    if (url.host === siteHost && url.pathname === '/data/places.json') log.placesStatus = r.status();
    if (url.pathname.endsWith('.mjs')) log.scripts.push({ path: url.pathname, type: r.headers()['content-type'] || '' });
  });
  ctx.on('requestfailed', (r) => {
    const url = new URL(r.url());
    // The map cancels pieces it no longer needs when it moves. That's normal. And a request this
    // page's own security policy blocked is our problem, not OpenFreeMap's (the policy check catches it).
    if (url.host === MAP_HOST && !/ERR_ABORTED|BLOCKED_BY_CSP/.test(r.failure()?.errorText || '')) {
      log.mapFailed.push(`${decodeURIComponent(url.pathname)}: ${r.failure()?.errorText}`);
    }
  });
  // Lets this check look at the page's map. Only in this test browser, never on the website.
  await ctx.route('**/assets/near.js', async (route) => {
    const res = await route.fetch();
    const body = `${await res.text()}\nwindow.__near = { get map() { return map; }, get me() { return me; }, get searched() { return searched; } };\n`;
    await route.fulfill({ response: res, body });
  });
  await prepare?.(ctx);
  // The sample list of military places, for the screens that look at the box (HEAD gets the headers only).
  if (places) {
    const body = await readFile(PLACES_SAMPLE, 'utf8');
    await ctx.route('**/data/places.json', (route) =>
      route.fulfill({ status: 200, contentType: TYPES['.json'], body: route.request().method() === 'HEAD' ? '' : body }),
    );
  }
  return { ctx, log };
}

async function open(ctx, log, url) {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => log.errors.push(`script error: ${e.message}`));
  page.on('console', (m) => {
    const text = m.text();
    if (/Content Security Policy|Refused to (load|connect|execute|apply|create)/i.test(text)) return log.csp.push(text);
    if (m.type() !== 'error' || GL_NOISE.test(text)) return;
    // The browser's own note about a map piece OpenFreeMap didn't send. Those are counted above.
    if (/^Failed to load resource/.test(text) && URL.parse(m.location().url)?.host === MAP_HOST) return;
    // And its note when the list of military places isn't published yet: the page asks first (a HEAD request) and
    // shows its box only if the list is there, so a "not found" for that one file is expected until it is.
    if (/^Failed to load resource/.test(text) && URL.parse(m.location().url)?.pathname === '/data/places.json') return;
    log.errors.push(`console: ${text}`);
  });
  await page.addInitScript(() => {
    window.__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective}: ${e.blockedURI}`));
  });
  await page.goto(url, { waitUntil: 'load' });
  return page;
}

/**
 * Waits until the map has stopped moving and every visible piece of it has arrived and drawn.
 * Throws if it doesn't within MAP_WAIT_MS, or if the page shows its "map couldn't load" message.
 */
async function settle(page) {
  const state = await page.waitForFunction(
    () => {
      if (!document.getElementById('map-error').hidden) {
        return `the page says “${document.getElementById('map-error-text').textContent.trim().replace(/\.$/, '')}”`;
      }
      const m = window.__near?.map;
      return !!m && m.isStyleLoaded() && !!m.getLayer('store-pins') && !m.isMoving() && m.loaded() && m.areTilesLoaded() && 'drawn';
    },
    null,
    { timeout: MAP_WAIT_MS, polling: 250 },
  );
  const result = await state.jsonValue();
  if (result !== 'drawn') throw new Error(result);
  await page.waitForTimeout(1000); // new map pieces and labels fade in
}

/** What's drawn on the map right now, and what the page shows. */
function look(page) {
  return page.evaluate(() => {
    const m = window.__near.map;
    const ours = new Set(['me', 'stores', 'military', 'selected']);
    const count = (layers) => m.queryRenderedFeatures({ layers }).length;
    return {
      base: m.queryRenderedFeatures().filter((f) => !ours.has(f.source)).length,
      clusters: count(['clusters']),
      numbers: count(['cluster-count']),
      pins: count(['store-pins']),
      military: count(['mil-clusters', 'mil-pins']),
      milClusters: count(['mil-clusters']),
      milNumbers: count(['mil-cluster-count']),
      me: count(['me-dot']),
      picked: count(['selected-pin']),
      rows: document.querySelectorAll('#stores button.store-row').length,
      mapError: !document.getElementById('map-error').hidden,
      credits: !!document.querySelector('.map-credits')?.checkVisibility(),
    };
  });
}

/** Did OpenFreeMap itself fail (down, busy, or unreachable)? Then it's a warning, not our bug. */
const mapServiceTrouble = (log) => log.mapFailed.length > 0 || log.map.some((r) => r.status >= 500 || r.status === 429);

/** What OpenFreeMap got wrong, for a warning. */
const troubleList = (log) => few([...log.mapFailed, ...log.map.filter((r) => r.status >= 400).map((r) => `${r.status} ${r.path}`)]) || 'no answer';

/** Waits for the map. Returns false (with a warning or a failure) if it didn't finish drawing. */
async function mapDrawn(page, log, label) {
  try {
    await settle(page);
    return true;
  } catch (err) {
    const why = /^the page says/.test(err.message) ? err.message : `the map didn't finish within ${MAP_WAIT_MS / 1000} seconds`;
    if (mapServiceTrouble(log)) {
      warn(`${label}: OpenFreeMap didn't send the map images (${troubleList(log)}), and ${why}. Nothing to fix on our side; run the check again later.`);
    } else {
      ok(false, `${label}: the map finished drawing`, `${why}, and OpenFreeMap reported no trouble`);
    }
    return false;
  }
}

/** A check of what the map drew. If OpenFreeMap had trouble on this screen, a miss is only a warning. */
function drawn(log, passed, what, why = '') {
  if (passed || !mapServiceTrouble(log)) return ok(passed, what, why);
  warn(`${what}: no, but OpenFreeMap had trouble (${troubleList(log)}). Run the check again later.`);
  return false;
}

/** The checks every screen gets, after it's done. */
async function common(page, log, label, { dark }) {
  const csp = [...(await page.evaluate(() => window.__csp)), ...log.csp];
  ok(csp.length === 0, `${label}: the security policy blocked nothing`, few(csp));
  ok(log.other.length === 0, `${label}: reached no website but this one and OpenFreeMap`, few(log.other));
  ok(log.errors.length === 0, `${label}: no script errors`, few(log.errors));
  const notScript = log.scripts.filter((s) => !/javascript/i.test(s.type)).map((s) => `${s.path}: ${s.type || 'no type'}`);
  ok(notScript.length === 0, `${label}: the map program's files arrive as JavaScript`, few(notScript));
  if (log.map.length) {
    const style = dark ? '/styles/dark' : '/styles/liberty';
    // (When OpenFreeMap had trouble, the warning above already says so.)
    if (!mapServiceTrouble(log)) ok(log.map.some((r) => r.path.startsWith(style) && r.status < 400), `${label}: the ${dark ? 'dark' : 'light'} map style loaded (${style})`);
    // A missing font or icon set means our settings point at something OpenFreeMap doesn't have.
    const missing = log.map.filter((r) => r.status === 404 && /\/(fonts|sprites)\//.test(r.path)).map((r) => r.path);
    ok(missing.length === 0, `${label}: the map's fonts and icons exist on OpenFreeMap`, few(missing));
    const odd = log.map.filter((r) => r.status >= 400 && r.status < 500 && r.status !== 429 && !/\/(fonts|sprites)\//.test(r.path));
    if (odd.length) warn(`${label}: OpenFreeMap said no to ${odd.length} map piece(s): ${few(odd.map((r) => `${r.status} ${r.path}`))}`);
  }
}

async function picture(page, dir, name) {
  // Pointer out of the way first, so no row or button shows its hover color in the picture.
  await page.mouse.move(0, 0);
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(dir, `${name}.png`) });
  console.log(`     picture: ${name}.png`);
}

/** Picks the closest store in the list, the way a person would, and checks the map marks it. */
async function pickStore(page, log, label) {
  const row = page.locator('#stores button.store-row').first();
  // The name's first piece of text (a local business also has hidden words for screen readers).
  const name = (await row.locator('.store-name').evaluate((e) => e.firstChild?.textContent || ''))?.trim();
  await row.click();
  await page.waitForSelector('#sel-name');
  if (!(await mapDrawn(page, log, `${label}, store picked`))) return false;
  const now = await look(page);
  drawn(log, now.picked > 0, `${label}: picking ${name} in the list marks it on the map`);
  ok((await page.textContent('#sel-name'))?.trim() === name, `${label}: the store card shows ${name}`);
  return true;
}

/**
 * The Military places box, on a screen where the sample list stands in for /data/places.json: the page asked whether
 * the list exists once the map opened (and downloaded nothing), the box is there and closed, opening it downloads the
 * list, the picked groups draw on the real map as rings, and picking a place marks it on the map and in the box.
 */
async function placesBox(page, log, label, outDir, prefix, { phone = false } = {}) {
  const asks = () => log.requests.filter((r) => r.includes('/data/places.json'));
  // On a wide screen the box has its own header. Below 960 px the header is hidden and the "Military Places" button in the category
  // row opens and closes the box instead (with every group on the first time).
  await page.waitForSelector('#places-slot #pl-toggle', { state: 'attached', timeout: 20_000 });
  if (phone) await page.waitForSelector('#cats button[data-mil]', { timeout: 20_000 });
  ok(asks().join() === 'HEAD /data/places.json', `${label}: the page asked whether the list exists once, without downloading it`, few(asks()));
  ok((await page.getAttribute('#pl-toggle', 'aria-expanded')) === 'false', `${label}: the box starts closed`);
  if (phone) {
    ok(!(await page.isVisible('#pl-toggle')) && !(await page.isVisible('.pl')), `${label}: no box under the map while it is closed, and its own header is hidden`);
    ok((await page.getAttribute('#cats button[data-mil]', 'aria-pressed')) === 'false', `${label}: the Military Places button starts off`);
    ok((await page.getByRole('button', { name: 'Military Places', exact: true }).count()) === 1, `${label}: the button is named "Military Places"`);
  } else {
    ok((await page.locator('#cats button[data-mil]').count()) === 0, `${label}: no Military Places button on a wide screen (the box has its own header)`);
    // WCAG 2.5.3: the button's name has every word it shows (its title and the line under it), or voice control can't say it.
    const wordsOnButton = (await page.locator('#pl-toggle').innerText()).replace(/\s+/g, ' ').trim();
    ok((await page.getByRole('button', { name: wordsOnButton }).count()) === 1, `${label}: the closed box's button is named by all the words on it`, `shows "${wordsOnButton}"`);
  }
  if (!(await mapDrawn(page, log, `${label}, box closed`))) return;
  drawn(log, (await look(page)).military === 0, `${label}: no military places on the map while the box is closed`);
  await page.click(phone ? '#cats button[data-mil]' : '#pl-toggle');
  await page.waitForSelector('#pl-body .pl-tiles .tile');
  ok(asks().join() === 'HEAD /data/places.json,GET /data/places.json', `${label}: the list downloads when the box is opened, and not before`, few(asks()));
  ok(asks().every((r) => !r.includes('?')), `${label}: nothing is added to the list's address`, few(asks()));
  if (phone) {
    ok((await page.getAttribute('#cats button[data-mil]', 'aria-pressed')) === 'true', `${label}: the button is on once the box is open`);
    const offTiles = await page.locator('#pl-body .pl-tiles .tile[aria-pressed="false"]').count();
    ok(offTiles === 0, `${label}: opened with the button, every group of places is on`, `${offTiles} off`);
  } else {
    await page.click('#pl-body .tile[data-key="base"]');
    await page.click('#pl-body .tile[data-key="va"]');
  }
  if (!(await mapDrawn(page, log, `${label}, groups picked`))) return;
  const now = await look(page);
  drawn(log, now.military > 0, `${label}: the picked groups draw as rings on the real map`);
  drawn(log, now.milClusters === 0 || now.milNumbers > 0, `${label}: the numbers on the military rings draw (the map's font loaded)`);
  const cards = await page.locator('#pl-body .pl-group .pl-cards > li').count();
  ok(cards > 0, `${label}: the box lists places, closest first`, `${cards} cards`);
  const first = page.locator('#pl-body .pl-group .pl-card-main').first();
  const name = ((await first.locator('.pl-name').textContent()) || '').trim();
  await first.click();
  await page.waitForSelector('#pl-sel-name');
  if (!(await mapDrawn(page, log, `${label}, place picked`))) return;
  drawn(log, (await look(page)).picked > 0, `${label}: picking ${name} in the box marks it on the map`);
  ok(((await page.textContent('#pl-sel-name')) || '').trim() === name, `${label}: the box shows the card of ${name}`);
  // A list item has to sit in a list, and the picked place's card sits above the tiles, so it is not one.
  ok((await page.evaluate(() => document.querySelector('#pl-selected .pl-card-sel').tagName)) === 'DIV', `${label}: the picked place's card is a plain box, not a list item outside a list`);
  await picture(page, outDir, `${prefix}-military-places`);
  ok(asks().length === 2, `${label}: the list was asked for twice in all, the check and the download`, few(asks()));
}

export async function run({ outDir, site = '', chromePath = '', prepare } = {}) {
  await mkdir(outDir, { recursive: true });
  const live = site.replace(/\/+$/, '');
  const server = live ? null : await serve();
  const base = live || `http://127.0.0.1:${server.address().port}`;
  console.log(`Checking ${live ? `the live website, ${live}` : 'this copy of the website'}\n`);

  const browser = await chromium.launch(chromePath ? { executablePath: chromePath } : { channel: 'chrome' });
  {
    const probe = await browser.newPage();
    computerUserAgent = await probe.evaluate(() => navigator.userAgent);
    await probe.close();
  }

  try {
    // 1. Phone, light, first visit: nothing loads until you choose, then "Use my location".
    {
      const label = 'Phone, light';
      const { ctx, log } = await screen(browser, base, prepare, { phone: true, dark: false, allowed: false });
      const page = await open(ctx, log, `${base}/near.html`);
      await page.waitForSelector('#intro:not([hidden])');
      await page.waitForTimeout(1500);
      const early = log.urls.filter((u) => /\/data\/|maplibre-gl(-worker)?\.mjs|openfreemap/.test(u));
      ok(early.length === 0, `${label}: nothing about the map loads before you choose`, few(early));
      await picture(page, outDir, 'phone-light-1-first-visit');

      await ctx.grantPermissions(['geolocation'], { origin: base });
      await page.click('#use-location');
      await page.waitForFunction(() => !!window.__near?.me, null, { timeout: 20_000 });
      if (await mapDrawn(page, log, label)) {
        const now = await look(page);
        drawn(log, now.base > 0, `${label}: the real map draws (streets, water, place names)`, 'nothing from the map images is drawn');
        drawn(log, now.clusters + now.pins > 0, `${label}: store pins and numbered circles draw`);
        drawn(log, now.clusters === 0 || now.numbers > 0, `${label}: the numbers on the circles draw (the map's font loaded)`);
        drawn(log, now.me > 0, `${label}: the "you are here" dot draws`);
        ok(now.rows > 0, `${label}: the store list shows stores near here`, `${now.rows} stores`);
        ok(!now.mapError && now.credits, `${label}: no map error, and the map credits show`);
        // The page asked whether the list of military places exists (a request that downloads nothing) once the map opened,
        // and shows its box only if it does. (This copy of the website has no such list yet; the live one may.)
        const asked = log.requests.filter((r) => r.includes('/data/places.json'));
        ok(asked.join() === 'HEAD /data/places.json', `${label}: the page asked once whether the list of military places exists, without downloading it`, few(asked));
        ok((await page.locator('#places-slot #pl-toggle').count()) === (log.placesStatus === 200 ? 1 : 0), `${label}: the Military places box shows only if the list exists`, `answer ${log.placesStatus}`);
        await picture(page, outDir, 'phone-light-2-near-you');
        // The store list, scrolled up to the top of the screen.
        await page.evaluate(() => {
          const top = document.getElementById('list-title').getBoundingClientRect().top + window.scrollY - 12;
          window.scrollTo({ top, behavior: 'instant' });
        });
        await page.waitForTimeout(500);
        await picture(page, outDir, 'phone-light-3-store-list');
        if (await pickStore(page, log, label)) await picture(page, outDir, 'phone-light-4-store-picked');
      }
      await common(page, log, label, { dark: false });
      await ctx.close();
    }

    // 2. Phone, light, "Browse the map without location": the whole country.
    {
      const label = 'Phone, light, without location';
      const { ctx, log } = await screen(browser, base, prepare, { phone: true, dark: false, allowed: false });
      const page = await open(ctx, log, `${base}/near.html`);
      await page.click('#browse');
      if (await mapDrawn(page, log, label)) {
        const now = await look(page);
        drawn(log, now.base > 0 && now.clusters > 0, `${label}: the map of the country draws with numbered circles`);
        ok(now.me === 0, `${label}: no "you are here" dot`);
        await picture(page, outDir, 'phone-light-5-whole-country');
      }
      await common(page, log, label, { dark: false });
      await ctx.close();
    }

    // 3. Phone, light, no location: type a city. Nothing about places downloads before the search, and
    // only one small file does after it; the map goes there; the category tiles narrow the list.
    {
      const label = 'Phone, light, city search';
      const { ctx, log } = await screen(browser, base, prepare, { phone: true, dark: false, allowed: false });
      const page = await open(ctx, log, `${base}/near.html`);
      await page.waitForSelector('#intro:not([hidden])');
      await page.waitForTimeout(1000);
      const early = log.urls.filter((u) => /\/data\/place-search\//.test(u));
      ok(early.length === 0, `${label}: no place file downloads before you search`, few(early));
      await page.fill('#place-input', 'Norfolk, VA');
      await page.click('#place-go');
      await page.waitForFunction(() => !!window.__near?.searched, null, { timeout: 20_000 });
      const files = log.urls.filter((u) => /\/data\/place-search\//.test(u)).map((u) => new URL(u).pathname);
      ok(files.length === 1 && files[0] === '/data/place-search/name/no.json', `${label}: one small place file downloads, named by the first two letters`, few(files));
      ok(!log.urls.some((u) => /norfolk/i.test(u)) && !page.url().includes('?'), `${label}: what was typed is in no address`);
      if (await mapDrawn(page, log, label)) {
        const now = await look(page);
        const at = await page.evaluate(() => {
          const c = window.__near.map.getCenter();
          return [c.lat, c.lng];
        });
        ok(Math.abs(at[0] - 36.92) < 0.3 && Math.abs(at[1] + 76.24) < 0.3, `${label}: the map is centered on Norfolk, Virginia`, at.map((n) => n.toFixed(2)).join(', '));
        drawn(log, now.base > 0 && now.clusters + now.pins > 0, `${label}: the real map and the store pins draw`);
        drawn(log, now.clusters === 0 || now.numbers > 0, `${label}: the numbers on the circles draw`);
        ok(now.me === 0, `${label}: no "you are here" dot, because no location was shared`);
        ok(now.rows > 0, `${label}: the store list shows stores near Norfolk`, `${now.rows} stores`);
        // Every button is an on/off switch: they all start on, one turns off on its own, "All" turns every one off (and back on),
        // and with none on the map has no stores and the page says what to do.
        const pressed = () => page.$$eval('#cats button[aria-pressed="true"]', (b) => b.map((x) => x.textContent.trim()));
        const start = await pressed();
        ok(start[0] === 'All' && start.length > 2, `${label}: "All" and every category start on`, start.join());
        await page.click('#cats button[data-group="food"]');
        const noFood = await pressed();
        ok(!noFood.includes('Food') && !noFood.includes('All') && noFood.length === start.length - 2, `${label}: tapping Food turns Food (and so All) off, the rest stay on`, noFood.join());
        await page.click('#cats button[data-all]');
        ok((await pressed()).length === start.length, `${label}: "All" turns every category back on`, (await pressed()).join());
        await page.click('#cats button[data-all]');
        ok((await pressed()).length === 0, `${label}: "All" turns every category off when they are all on`, (await pressed()).join());
        ok(
          (await page.isVisible('#pick-hint')) && ((await page.textContent('#pick-hint')) || '').trim() === 'Pick a category to see places.',
          `${label}: with none on, the page says "Pick a category to see places."`,
        );
        ok((await look(page)).rows === 0, `${label}: and the store list is empty`);
        await page.click('#cats button[data-group="food"]');
        await page.click('#cats button[data-group="fun"]');
        ok((await pressed()).join() === 'Food,Fun', `${label}: from none, two can be turned on`, (await pressed()).join());
        await page.click('#cats button[data-all]');
        ok((await pressed()).length === start.length, `${label}: "All" turns every category on again`, (await pressed()).join());
        await picture(page, outDir, 'phone-light-6-city-search');
      }
      await common(page, log, label, { dark: false });
      await ctx.close();
    }

    // 3b. Phone, light, no location: type a state. The map shows the whole state, the store list waits for a
    // zoom (a whole state has too many stores to list), and only the usual one small file downloads.
    {
      const label = 'Phone, light, state search';
      const { ctx, log } = await screen(browser, base, prepare, { phone: true, dark: false, allowed: false });
      const page = await open(ctx, log, `${base}/near.html`);
      await page.waitForSelector('#intro:not([hidden])');
      await page.fill('#place-input', 'Texas');
      await page.click('#place-go');
      await page.waitForFunction(() => !!window.__near?.searched, null, { timeout: 20_000 });
      const files = log.urls.filter((u) => /\/data\/place-search\//.test(u)).map((u) => new URL(u).pathname);
      ok(files.length === 1 && files[0] === '/data/place-search/name/te.json', `${label}: one small place file downloads, named by the first two letters`, few(files));
      ok(!log.urls.some((u) => /texas/i.test(u)) && !page.url().includes('?'), `${label}: what was typed is in no address`);
      if (await mapDrawn(page, log, label)) {
        const now = await look(page);
        const at = await page.evaluate(() => {
          const c = window.__near.map.getCenter();
          return [c.lat, c.lng, window.__near.map.getZoom()];
        });
        ok(Math.abs(at[0] - 31.18) < 1 && Math.abs(at[1] + 100.1) < 1, `${label}: the map is centered on Texas`, at.slice(0, 2).map((n) => n.toFixed(2)).join(', '));
        ok(at[2] < 6, `${label}: the map shows the whole state, not one town`, at[2].toFixed(1));
        drawn(log, now.base > 0 && now.clusters + now.pins > 0, `${label}: the real map and the store pins draw`);
        ok(now.me === 0, `${label}: no "you are here" dot, because no location was shared`);
        ok(now.rows === 0, `${label}: no store list until you zoom in`, `${now.rows} stores`);
        ok(await page.isVisible('#zoom-hint'), `${label}: the note about zooming in shows`);
        await picture(page, outDir, 'phone-light-7-state-search');
      }
      await common(page, log, label, { dark: false });
      await ctx.close();
    }

    // 3c. Phone, light, no location: search a place, then one that isn't found. The stores of the first place go away (a list
    // under "We couldn’t find that place" would read as the answer for what was just typed) while the map stays where it was;
    // searching a real place brings them back.
    {
      const label = 'Phone, light, a place that is not found';
      const { ctx, log } = await screen(browser, base, prepare, { phone: true, dark: false, allowed: false });
      const page = await open(ctx, log, `${base}/near.html`);
      await page.waitForSelector('#intro:not([hidden])');
      await page.fill('#place-input', 'Norfolk, VA');
      await page.click('#place-go');
      await page.waitForFunction(() => !!window.__near?.searched, null, { timeout: 20_000 });
      if (await mapDrawn(page, log, label)) {
        const first = await look(page);
        ok(first.rows > 0, `${label}: the store list shows stores near Norfolk first`, `${first.rows} stores`);
        // Guam: a real place that isn't on the list (its place file exists, so the browser logs no "not found" for it).
        await page.fill('#place-input', 'Guam');
        await page.click('#place-go');
        await page.waitForSelector('#place-status[data-tone="problem"]');
        ok(/^Near Me finds places by name in the 50 states, Washington, DC, and Puerto Rico\./.test((await page.textContent('#place-status')).trim()), `${label}: Guam gets the line about what Near Me finds by name`);
        const miss = await look(page);
        ok(miss.rows === 0 && (await page.isHidden('#list-title')), `${label}: no store list under the message`, `${miss.rows} stores`);
        ok(await page.locator('#near-app[data-nomatch]').count() === 1, `${label}: the page is marked as having no match`);
        ok((await page.textContent('#selected')).trim() === '', `${label}: no store card under the message`);
        drawn(log, miss.clusters + miss.pins > 0, `${label}: the map keeps its pins`);
        await picture(page, outDir, 'phone-light-8-place-not-found');
        await page.fill('#place-input', 'Norfolk, VA');
        await page.click('#place-go');
        await page.waitForSelector('#place-status:not([data-tone])');
        const again = await look(page);
        ok(again.rows > 0 && (await page.locator('#near-app[data-nomatch]').count()) === 0, `${label}: a place found brings the stores back`, `${again.rows} stores`);
      }
      await common(page, log, label, { dark: false });
      await ctx.close();
    }

    // 4 to 6. Location already allowed (the page uses it right away): phone dark, computer light
    // and dark, each with a store picked from the list.
    for (const { phone, dark } of [
      { phone: true, dark: true },
      { phone: false, dark: false },
      { phone: false, dark: true },
    ]) {
      const label = `${phone ? 'Phone' : 'Computer'}, ${dark ? 'dark' : 'light'}`;
      const prefix = `${phone ? 'phone' : 'computer'}-${dark ? 'dark' : 'light'}`;
      const { ctx, log } = await screen(browser, base, prepare, { phone, dark, allowed: true });
      const page = await open(ctx, log, `${base}/near.html`);
      await page.waitForFunction(() => !!window.__near?.me, null, { timeout: 20_000 });
      if (await mapDrawn(page, log, label)) {
        const now = await look(page);
        drawn(log, now.base > 0 && now.clusters + now.pins > 0 && now.me > 0, `${label}: map, store pins and "you are here" dot draw`);
        drawn(log, now.clusters === 0 || now.numbers > 0, `${label}: the numbers on the circles draw`);
        ok(now.rows > 0, `${label}: the store list shows stores near here`, `${now.rows} stores`);
        await picture(page, outDir, `${prefix}-1-near-you`);
        if (await pickStore(page, log, label)) await picture(page, outDir, `${prefix}-2-store-picked`);
      }
      await common(page, log, label, { dark });
      await ctx.close();
    }

    // 7. Computer, light, no location: the Military places box, with the sample list standing in for /data/places.json.
    {
      const label = 'Computer, light, military places';
      const { ctx, log } = await screen(browser, base, prepare, { phone: false, dark: false, allowed: false, places: true });
      const page = await open(ctx, log, `${base}/near.html`);
      await page.waitForSelector('#intro:not([hidden])');
      await page.waitForTimeout(1000);
      const early = log.requests.filter((r) => r.includes('/data/places.json'));
      ok(early.length === 0, `${label}: nothing about the list loads before you choose`, few(early));
      await page.fill('#place-input', 'San Diego, CA');
      await page.click('#place-go');
      await page.waitForFunction(() => !!window.__near?.searched, null, { timeout: 20_000 });
      await placesBox(page, log, label, outDir, 'computer-light-3');
      await common(page, log, label, { dark: false });
      await ctx.close();
    }

    // 8. Phone, dark, location already allowed: the same box on a phone, with the rings in their dark colors.
    {
      const label = 'Phone, dark, military places';
      const { ctx, log } = await screen(browser, base, prepare, { phone: true, dark: true, allowed: true, places: true, here: SAN_DIEGO });
      const page = await open(ctx, log, `${base}/near.html`);
      await page.waitForFunction(() => !!window.__near?.me, null, { timeout: 20_000 });
      await placesBox(page, log, label, outDir, 'phone-dark-3', { phone: true });
      await common(page, log, label, { dark: true });
      await ctx.close();
    }
  } finally {
    await browser.close();
    server?.close();
  }

  const { passed, failed, warnings } = results;
  console.log(`\n${passed.length} passed, ${failed.length} failed, ${warnings.length} warning(s). Pictures: ${outDir}`);
  // GitHub shows these on the run's page.
  const escape = (s) => s.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
  if (process.env.GITHUB_ACTIONS) {
    for (const f of failed) console.log(`::error title=Near me map check::${escape(f)}`);
    for (const w of warnings) console.log(`::warning title=Near me map check::${escape(w)}`);
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    const list = (items) => items.map((i) => `- ${i}`).join('\n');
    await appendFile(
      process.env.GITHUB_STEP_SUMMARY,
      [
        `## Near me map check (${live ? `live website, ${live}` : 'this copy of the website'})`,
        `${passed.length} passed, ${failed.length} failed, ${warnings.length} warning(s).`,
        failed.length ? `### Failed\n${list(failed)}` : '',
        warnings.length ? `### Warnings\n${list(warnings)}` : '',
        `### Passed\n${list(passed)}`,
        'Pictures of each screen are under **Artifacts** on this run (near-me-pictures).',
        '',
      ].join('\n\n'),
    );
  }
  return results;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  run({ outDir: resolve(process.argv[2] || 'near-me-pictures'), site: process.env.NEAR_CHECK_SITE, chromePath: process.env.CHROME_PATH })
    .then(({ failed }) => {
      process.exitCode = failed.length ? 1 : 0;
    })
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    });
}

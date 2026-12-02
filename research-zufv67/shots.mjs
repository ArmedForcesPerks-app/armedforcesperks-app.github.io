// TEMPORARY research job (never merged): pictures of the Near me map around downtown San Diego with the
// published store list (before) and with the list the daily run would publish after PR #31 (after).
// Prints how many numbered circles and single pins show, and saves the pictures for the job log.
import { chromium } from 'playwright-core';
import { copyFileSync } from 'node:fs';

const BASE = 'http://localhost:8080';
const SPOT = { latitude: 32.7157, longitude: -117.1611, accuracy: 30 }; // downtown San Diego
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const variant of ['before', 'after']) {
  copyFileSync(`/tmp/${variant}.json`, 'data/locations.json');
  for (const scheme of ['light', 'dark']) {
    const ctx = await browser.newContext({
      viewport: { width: 412, height: 892 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
      colorScheme: scheme, geolocation: SPOT, permissions: ['geolocation'], serviceWorkers: 'block',
    });
    const page = await ctx.newPage();
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log('console:', m.text().slice(0, 300)); });
    await page.goto(`${BASE}/near.html`, { waitUntil: 'networkidle' });
    // With location already allowed, the page skips its intro and goes straight to your area.
    if (await page.locator('#use-location').isVisible()) await page.locator('#use-location').click();
    await page.waitForFunction(() => window.__afpMap && window.__afpMap.getSource('stores'), null, { timeout: 90000 });
    await page.waitForSelector('#stores li', { timeout: 90000 });
    await page.waitForFunction(() => { const m = window.__afpMap; return m.loaded() && m.areTilesLoaded() && !m.isMoving(); }, null, { timeout: 90000 });
    await page.evaluate(() => document.querySelector('#near-app').scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(3000);
    const counts = await page.evaluate(() => {
      const m = window.__afpMap;
      const cl = m.queryRenderedFeatures({ layers: ['clusters'] });
      const byId = new Map(cl.map((f) => [f.properties.cluster_id, f.properties.point_count]));
      const pins = new Set(m.queryRenderedFeatures({ layers: ['store-pins'] }).map((f) => f.geometry.coordinates.join(',')));
      const c = m.getCanvas();
      return {
        zoom: Math.round(m.getZoom() * 100) / 100,
        mapPx: [c.clientWidth, c.clientHeight],
        circles: byId.size,
        storesInCircles: [...byId.values()].reduce((a, b) => a + b, 0),
        singlePins: pins.size,
        listTitle: document.querySelector('#list-title')?.textContent,
        categories: [...document.querySelectorAll('#cats [data-cat]')].map((b) => b.textContent),
      };
    });
    console.log('COUNTS', variant, scheme, JSON.stringify(counts));
    await page.screenshot({ path: `/tmp/shot-${variant}-${scheme}.png` });
    await ctx.close();
  }
}
await browser.close();

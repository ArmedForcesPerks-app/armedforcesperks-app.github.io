// Near me page for armedforcesperks.com: the app's Near me tab (src/app/(tabs)/near.tsx). A map
// of stores, restaurants and theaters with a military discount, a list of the ones near you, and
// directions.
//
// Privacy (see the Privacy Policy, "Near me map"):
//  - The browser is asked for your location only when you choose "Use my location", or when this
//    page opens if you already allowed this website before (like the app). Never in the background.
//  - The position is rounded to about 1 km right away and used only in this browser, to find
//    nearby stores and draw the "you are here" dot. It isn't saved and it's never sent anywhere:
//    the store list is one file for the whole country (the same for everyone), and the stores near
//    you are worked out here.
//  - The map library and the map images load only after "Use my location" or "Browse the map
//    without location". Map images come from OpenFreeMap, which sees the area on screen, like any
//    online map. This page's security policy lets it, and only it, reach tiles.openfreemap.org.
//  - No brand logos on the map (the logo permissions cover the app only).
//
// Every value from the store and deal lists is put on the page as plain text, never as HTML.

import { checkDealsFile, formatDate, headlineOf, isExpired, todayIso } from './deals-lib.js';
import { icon } from './icons.js';
import {
  businessKey,
  dealsForBrand,
  directionsLinks,
  distanceMiles,
  formatMiles,
  nearbyStores,
  parseLocationsFile,
  storeId,
  US_BOUNDS,
} from './locations-lib.js';
import { announce, el, fillIcons, plural } from './ui.js';

window.afpDealsStarted = true;

/** How far the list looks around the map's center. Same as the app. */
const LIST_RADIUS_MILES = 25;
const LIST_LIMIT = 60;
/** Below this zoom you're looking at a whole region; the list waits until you zoom in. */
const MIN_LIST_ZOOM = 8;
const NEAR_ZOOM = 11;
/** The same map styles as the app (src/components/store-map.tsx). */
const MAP_STYLES = {
  light: 'https://tiles.openfreemap.org/styles/liberty',
  dark: 'https://tiles.openfreemap.org/styles/dark',
};
/** MapLibre GL JS, kept on this site (assets/vendor/maplibre-gl, BSD 3-Clause license). */
const MAP_LIBRARY = '/assets/vendor/maplibre-gl/maplibre-gl.mjs';
const LOCATIONS_URL = '/data/locations.json';
const DEALS_URL = '/data/deals.json';
const FETCH_TIMEOUT_MS = 30_000;
const MAX_BYTES = 12_000_000;
/** If the browser never answers the location request (some just leave it open), stop waiting. */
const LOCATE_GIVE_UP_MS = 45_000;
/** Pins and numbered circles count as tapped within this many pixels, so they're easy to hit. */
const HIT_PX = 14;

const NOTICES = {
  denied:
    'Location is off for this website, so the map starts on the whole country. Zoom in to your area, or allow location for this website in your browser’s settings and try again.',
  unavailable:
    'Your device couldn’t find your area. Its location may be turned off. Turn it on and try again, or zoom in on the map.',
  noFix: 'Couldn’t find your area just now. Try again, or zoom in on the map.',
  unsupported: 'This browser can’t share your location, so the map starts on the whole country. Zoom in to your area.',
};

const $ = (id) => document.getElementById(id);
const els = {
  title: $('title'),
  intro: $('intro'),
  useLocation: $('use-location'),
  browse: $('browse'),
  app: $('near-app'),
  cats: $('cats'),
  mapBox: $('map-box'),
  map: $('map'),
  locating: $('locating'),
  mapError: $('map-error'),
  mapErrorText: $('map-error-text'),
  mapRetry: $('map-retry'),
  mapButtons: $('map-buttons'),
  zoomIn: $('zoom-in'),
  zoomOut: $('zoom-out'),
  recenter: $('recenter'),
  notice: $('notice'),
  noticeText: $('notice-text'),
  noticeRetry: $('notice-retry'),
  selected: $('selected'),
  loading: $('loading'),
  listError: $('list-error'),
  listRetry: $('list-retry'),
  zoomHint: $('zoom-hint'),
  listTitle: $('list-title'),
  listEmpty: $('list-empty'),
  listEmptyHint: $('list-empty-hint'),
  showAll: $('show-all'),
  stores: $('stores'),
  updated: $('updated'),
};

const darkQuery = matchMedia('(prefers-color-scheme: dark)');
const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
/** Same width as the stylesheet's two-column layout (map beside the list). */
const twoColumns = matchMedia('(min-width: 960px)');
const today = todayIso();

let phase = 'checking'; // 'checking' | 'intro' | 'map'
/** @type {null | keyof typeof NOTICES} */
let notice = null;
let locating = false;
/** Your rounded location, once you share it. Kept only in this page's memory. */
let me = null;
/** What the map shows: its center, its edges [west, south, east, north] and its zoom. */
let view = { center: { lat: 39.5, lon: -98.35 }, bounds: US_BOUNDS, zoom: 3 };
/** null until loaded: { stores: the checked store list, deals: deal by ID } */
let data = null;
let loadState = 'idle'; // 'idle' | 'loading' | 'failed' | 'done'
/** For each chain on the store list: the deal to show, or null. */
let brandDeals = [];
let categories = [];
let category = null;
/** Every store that matches the category (the map groups them into numbered circles). */
let mapStores = [];
let selectedId = null;
/** The MapLibre map once it's up, and the library itself. */
let map = null;
let mapLib = null;
let styleLoaded = false;

// ---------------------------------------------------------------------------
// Loading the store list and the deal list
// ---------------------------------------------------------------------------

/** Downloads one of the site's own data files, with a time limit and a size limit. */
async function fetchJson(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.text();
    if (body.length > MAX_BYTES) throw new Error('File too big');
    return JSON.parse(body);
  } finally {
    clearTimeout(timer);
  }
}

async function loadData() {
  if (loadState === 'loading' || loadState === 'done') return;
  loadState = 'loading';
  render();
  try {
    const [rawStores, rawDeals] = await Promise.all([fetchJson(LOCATIONS_URL), fetchJson(DEALS_URL)]);
    const stores = parseLocationsFile(rawStores);
    const file = checkDealsFile(rawDeals, '2000-01-01');
    if (!stores) throw new Error('Store list failed its checks');
    if (!file) throw new Error('Deal list failed its checks');
    data = { stores, deals: new Map(file.deals.map((d) => [d.id, d])) };
    pickDeals();
    loadState = 'done';
  } catch (err) {
    console.error('Near me:', err);
    loadState = 'failed';
  }
  updateStores();
  render();
}

/**
 * For each chain: its first deal that hasn't ended, like the app shows to someone who hasn't
 * picked who they are in Settings (the website has no such setting). A local business shows its
 * own offer instead.
 */
function pickDeals() {
  const byName = new Map();
  for (const d of data.deals.values()) {
    const k = businessKey(d.name);
    byName.set(k, [...(byName.get(k) ?? []), d]);
  }
  brandDeals = data.stores.brands.map((b) => {
    if (b.local) return null;
    for (const d of dealsForBrand(b, data.deals, byName)) {
      if (!isExpired(d, today)) return d;
    }
    return null;
  });
  categories = [
    ...new Set([
      ...brandDeals.filter(Boolean).map((d) => d.category),
      ...data.stores.brands.flatMap((b) => (b.local ? [b.local.category] : [])),
    ]),
  ].sort();
}

/** Does this brand's store show, with the picked category? */
function include(b) {
  const local = data.stores.brands[b]?.local;
  if (local) return !category || local.category === category;
  const d = brandDeals[b];
  return !!d && (!category || d.category === category);
}

/** Works out which stores go on the map, then hands them to the map. */
function updateStores() {
  mapStores = data ? data.stores.stores.filter((s) => include(s.brand)) : [];
  map?.getSource('stores')?.setData(storeFeatures());
}

// ---------------------------------------------------------------------------
// Location
// ---------------------------------------------------------------------------

/** Asks the browser for your location. Only called after you chose to share it. */
function locate() {
  openMap();
  notice = null;
  if (!('geolocation' in navigator)) {
    notice = 'unsupported';
    render();
    return;
  }
  locating = true;
  render();
  let answered = false;
  const giveUp = setTimeout(() => {
    if (answered) return;
    locating = false;
    notice = 'noFix';
    render();
  }, LOCATE_GIVE_UP_MS);
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      answered = true;
      clearTimeout(giveUp);
      locating = false;
      // Rounded to about 1 km right away: "near me" doesn't need more, and the page never stores it.
      const p = { lat: Math.round(pos.coords.latitude * 100) / 100, lon: Math.round(pos.coords.longitude * 100) / 100 };
      if (!Number.isFinite(p.lat) || !Number.isFinite(p.lon)) {
        notice = 'noFix';
        render();
        return;
      }
      me = p;
      notice = null;
      const d = 0.25;
      view = { center: p, bounds: [p.lon - d, p.lat - d, p.lon + d, p.lat + d], zoom: NEAR_ZOOM };
      map?.getSource('me')?.setData(meFeatures());
      flyTo(p, NEAR_ZOOM);
      render();
      announce('Showing stores near you');
    },
    (err) => {
      answered = true;
      clearTimeout(giveUp);
      locating = false;
      notice = err.code === 1 ? 'denied' : err.code === 2 ? 'unavailable' : 'noFix';
      render();
      announce(NOTICES[notice]);
    },
    { enableHighAccuracy: false, maximumAge: 10 * 60 * 1000, timeout: 20_000 },
  );
}

// ---------------------------------------------------------------------------
// The map
// ---------------------------------------------------------------------------

const styleUrl = () => (darkQuery.matches ? MAP_STYLES.dark : MAP_STYLES.light);

function showMapError(text, canRetry) {
  els.mapErrorText.textContent = text;
  els.mapRetry.hidden = !canRetry;
  els.mapError.hidden = false;
}

async function createMap() {
  try {
    mapLib ??= await import(MAP_LIBRARY);
  } catch (err) {
    console.error('Near me: map library', err);
    showMapError('The map couldn’t load. Check your connection and reload the page.', false);
    return;
  }
  try {
    map = new mapLib.Map({
      container: els.map,
      style: styleUrl(),
      // Your area if you shared it, otherwise the lower 48 states, whatever the screen size.
      ...(me ? { center: [me.lon, me.lat], zoom: NEAR_ZOOM } : { bounds: US_BOUNDS, fitBoundsOptions: { padding: 8 } }),
      minZoom: 2,
      maxZoom: 18,
      // MapLibre's own credits box would put the map service's credit HTML into the page and uses
      // icons this page's security policy blocks, so the page shows the same credits as plain links
      // under the map instead, like the app.
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      locale: { 'Map.Title': 'Map of stores. The store list on this page shows the same stores.' },
    });
  } catch (err) {
    // No WebGL (an old computer, or a browser setting that turns it off).
    console.error('Near me: map', err);
    map = null;
    showMapError('This browser can’t show the map. The store list still works when you use your location.', false);
    render();
    return;
  }
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  map.on('style.load', () => {
    styleLoaded = true;
    els.mapError.hidden = true;
    addLayers();
  });
  map.on('error', (e) => {
    // A map image that didn't download is retried by the map itself; only a style that never
    // loaded leaves the map blank, so only that is shown.
    console.warn('Near me: map', e.error?.message ?? e);
    if (!styleLoaded) showMapError('The map images couldn’t load right now.', true);
  });
  map.on('moveend', onMove);
  map.on('click', onMapClick);
  map.on('mousemove', onMouseMove);
  els.mapButtons.hidden = false;
  updateView();
  render();
}

/** Our layers on top of the map style: you, the stores, and the store you picked. Like the app's. */
function addLayers() {
  const dark = darkQuery.matches;
  const pin = dark ? '#8FB4FF' : '#1046D6';
  const onPin = dark ? '#121212' : '#FFFFFF';
  const ring = onPin;

  // You are here (approximate on purpose).
  map.addSource('me', { type: 'geojson', data: meFeatures() });
  map.addLayer({ id: 'me-area', type: 'circle', source: 'me', paint: { 'circle-radius': 24, 'circle-color': '#2F80ED', 'circle-opacity': 0.15 } });
  map.addLayer({
    id: 'me-dot',
    type: 'circle',
    source: 'me',
    paint: { 'circle-radius': 7, 'circle-color': '#2F80ED', 'circle-stroke-width': 3, 'circle-stroke-color': '#FFFFFF' },
  });

  // Every matching store, grouped into numbered circles where they're close together.
  map.addSource('stores', { type: 'geojson', data: storeFeatures(), cluster: true, clusterRadius: 44, clusterMaxZoom: 13 });
  map.addLayer({
    id: 'clusters',
    type: 'circle',
    source: 'stores',
    filter: ['has', 'point_count'],
    paint: {
      'circle-color': pin,
      'circle-opacity': 0.9,
      'circle-radius': ['step', ['get', 'point_count'], 15, 10, 18, 50, 22, 200, 27],
      'circle-stroke-width': 2,
      'circle-stroke-color': ring,
    },
  });
  map.addLayer({
    id: 'cluster-count',
    type: 'symbol',
    source: 'stores',
    filter: ['has', 'point_count'],
    layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Noto Sans Bold'], 'text-size': 13, 'text-allow-overlap': true },
    paint: { 'text-color': onPin },
  });
  map.addLayer({
    id: 'store-pins',
    type: 'circle',
    source: 'stores',
    filter: ['!', ['has', 'point_count']],
    paint: { 'circle-radius': 8, 'circle-color': pin, 'circle-stroke-width': 2, 'circle-stroke-color': ring },
  });

  // The store you picked, on top in a second color AND larger, so it doesn't rely on color alone.
  map.addSource('selected', { type: 'geojson', data: selectedFeatures() });
  map.addLayer({
    id: 'selected-pin',
    type: 'circle',
    source: 'selected',
    paint: { 'circle-radius': 13, 'circle-color': '#E8A317', 'circle-stroke-width': 3, 'circle-stroke-color': ring },
  });
}

const point = (lon, lat, properties = {}) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: [lon, lat] } });
const collection = (features) => ({ type: 'FeatureCollection', features });
const meFeatures = () => collection(me ? [point(me.lon, me.lat)] : []);
const storeFeatures = () => collection(mapStores.map((s, i) => point(s.lon, s.lat, { i })));
function selectedFeatures() {
  const s = selectedStore();
  return collection(s ? [point(s.lon, s.lat)] : []);
}

function flyTo(p, zoom) {
  map?.easeTo({ center: [p.lon, p.lat], zoom, duration: motionQuery.matches ? 0 : 600 });
}

function updateView() {
  const c = map.getCenter().wrap();
  const b = map.getBounds();
  view = { center: { lat: c.lat, lon: c.lng }, bounds: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], zoom: map.getZoom() };
}

/** The list follows the map: it shows the stores near the middle of what you're looking at. */
function onMove() {
  updateView();
  renderList();
}

/** The pin or numbered circle nearest to where you tapped or clicked, if one is close enough. */
function featureAt(pt) {
  if (!styleLoaded) return null;
  const box = [
    [pt.x - HIT_PX, pt.y - HIT_PX],
    [pt.x + HIT_PX, pt.y + HIT_PX],
  ];
  let best = null;
  let bestDist = Infinity;
  for (const f of map.queryRenderedFeatures(box, { layers: ['clusters', 'store-pins'] })) {
    const at = map.project(f.geometry.coordinates);
    const dist = Math.hypot(at.x - pt.x, at.y - pt.y);
    if (dist < bestDist) {
      best = f;
      bestDist = dist;
    }
  }
  return best;
}

async function onMapClick(e) {
  const f = featureAt(e.point);
  if (!f) return;
  const props = f.properties ?? {};
  if (props.cluster) {
    // A numbered circle: zoom in until it splits apart.
    let zoom = 12;
    try {
      zoom = await map.getSource('stores').getClusterExpansionZoom(props.cluster_id);
    } catch {
      // keep the default
    }
    map.easeTo({ center: f.geometry.coordinates, zoom: Math.min(zoom + 0.3, 16), duration: motionQuery.matches ? 0 : 500 });
    return;
  }
  const s = mapStores[props.i];
  if (!s) return;
  const id = storeId(s);
  selectedId = selectedId === id ? null : id;
  render();
  if (selectedId) {
    announce(`Showing ${brandName(s)}`);
    // On a phone the store's card is right under the map: bring it into view if it's below.
    els.selected.scrollIntoView({ block: 'nearest', behavior: motionQuery.matches ? 'auto' : 'smooth' });
  }
}

function onMouseMove(e) {
  map.getCanvas().style.cursor = featureAt(e.point) ? 'pointer' : '';
}

// ---------------------------------------------------------------------------
// Drawing the page
// ---------------------------------------------------------------------------

const brandName = (s) => data?.stores.brands[s.brand]?.name ?? '';

function selectedStore() {
  if (!selectedId) return null;
  return mapStores.find((s) => storeId(s) === selectedId) ?? null;
}

/** "Up to 15% off", like the app's list rows. */
function dealHeadline(deal) {
  if (!deal) return '';
  const h = headlineOf(deal);
  if (!h) return 'Military discount';
  return [h.small === 'UP TO' ? 'Up to' : '', h.big, h.small && h.small !== 'UP TO' ? h.small.toLowerCase() : ''].filter(Boolean).join(' ');
}

function openMap() {
  if (phase === 'map') return;
  // The button that was pressed goes away with the intro, so keyboard focus moves to the title.
  const hadFocus = els.intro.contains(document.activeElement);
  phase = 'map';
  els.intro.hidden = true;
  els.app.hidden = false;
  if (hadFocus) els.title.focus();
  void loadData();
  void createMap();
  render();
}

function render() {
  if (phase !== 'map') return;
  els.locating.hidden = !locating;
  els.recenter.hidden = !me || !map;
  els.notice.hidden = !notice;
  if (notice) {
    els.noticeText.textContent = NOTICES[notice];
    els.noticeRetry.hidden = notice === 'unsupported';
  }
  els.loading.hidden = loadState !== 'loading';
  els.listError.hidden = loadState !== 'failed';
  renderCategories();
  renderSelected();
  renderList();
  if (data) els.updated.textContent = ` Store list updated ${formatDate(data.stores.osmDate ?? data.stores.generated)}.`;
}

/** "All" and one button per category, like the app. Shown once there's more than one. */
function renderCategories() {
  const show = categories.length > 1;
  els.cats.hidden = !show;
  if (!show) return;
  if (!els.cats.childElementCount) {
    const tag = (value, label) =>
      el('button', { type: 'button', class: 'tag', 'aria-pressed': 'false', 'data-cat': value }, icon('check', 'ic-on'), el('span', { text: label }));
    els.cats.append(tag('', 'All'), ...categories.map((c) => tag(c, c)));
  }
  for (const b of els.cats.querySelectorAll('[data-cat]')) b.setAttribute('aria-pressed', String((b.dataset.cat || null) === category));
}

function renderSelected() {
  const s = data ? selectedStore() : null;
  map?.getSource('selected')?.setData(selectedFeatures());
  if (!s) {
    els.selected.replaceChildren();
    return;
  }
  const brand = data.stores.brands[s.brand];
  const deal = brandDeals[s.brand];
  const local = brand.local;
  const links = directionsLinks(s, brand.name || 'Store');
  const lines = [];
  if (deal) {
    const notes = [
      deal.where === 'Online' ? 'This deal is online only, so it may not apply in this store.' : '',
      deal.verification === 'Military ID' || deal.verification === 'DD-214' ? `Bring your ${deal.verification}.` : '',
      `Checked ${formatDate(deal.lastConfirmed)}.`,
    ];
    lines.push(el('p', { class: 'sel-deal', text: deal.summary }), el('p', { class: 'sel-line', text: notes.filter(Boolean).join(' ') }));
    if (deal.status === 'review') lines.push(badges(['warn', 'warning', 'Needs review']));
  }
  if (local) {
    lines.push(
      el('p', { class: 'sel-deal', text: local.offer }),
      el('p', {
        class: 'sel-line',
        text: `Local business. We read this offer on its own website on ${formatDate(local.checked)}; ask when you order or pay.`,
      }),
      el(
        'a',
        { class: 'icon-link', href: local.source, target: '_blank', rel: 'noopener' },
        icon('open'),
        'See the offer on their website',
        el('span', { class: 'visually-hidden', text: ' (opens in a new tab)' }),
      ),
    );
  }
  if (brand.participating) lines.push(badges(['neutral', 'info', 'Participating locations only. Ask this store first.']));
  els.selected.replaceChildren(
    el(
      'section',
      { class: 'store-card', 'aria-labelledby': 'sel-name' },
      el(
        'div',
        { class: 'sel-head' },
        el(
          'div',
          { class: 'sel-info' },
          el('h2', { class: 'sel-name', id: 'sel-name', tabindex: '-1', text: brand.name }),
          s.label ? el('p', { class: 'sel-line', text: s.label }) : null,
          me ? el('p', { class: 'sel-line', text: `About ${formatMiles(distanceMiles(me, s))} away` }) : null,
        ),
        el('button', { type: 'button', class: 'icon-btn', id: 'sel-close', 'aria-label': 'Close' }, icon('close')),
      ),
      ...lines,
      el(
        'div',
        { class: 'sel-buttons' },
        deal ? el('a', { class: 'btn btn-secondary', href: `/deals.html#${deal.id}` }, icon('deals'), 'See deal') : null,
        // Only the store's own position goes into the link, never yours.
        el(
          'a',
          { class: 'btn btn-primary', href: links.web, target: '_blank', rel: 'noopener' },
          icon('open'),
          'Directions',
          el('span', { class: 'visually-hidden', text: ' (opens Google Maps in a new tab)' }),
        ),
      ),
    ),
  );
}

function badges(...items) {
  return el(
    'ul',
    { class: 'badges' },
    ...items.map(([tone, iconName, text]) => el('li', { class: `badge badge-${tone}` }, icon(iconName), el('span', { text }))),
  );
}

/** The stores near the middle of the map (or near you), closest first. */
function nearList() {
  const listCenter = view.zoom >= MIN_LIST_ZOOM && map ? view.center : me;
  if (!data || !listCenter) return { listCenter, list: [] };
  const near = nearbyStores(mapStores, listCenter, LIST_RADIUS_MILES, LIST_LIMIT, () => true);
  // Distances from you when we know where you are.
  const list = me ? near.map((n) => ({ ...n, miles: distanceMiles(me, n.store) })).sort((a, b) => a.miles - b.miles) : near;
  return { listCenter, list };
}

function renderList() {
  if (phase !== 'map') return;
  const { listCenter, list } = nearList();
  const ready = loadState === 'done';
  els.zoomHint.hidden = !(ready && !listCenter);
  if (ready && !listCenter) {
    els.zoomHint.textContent = `${plural(mapStores.length, 'store', 'stores')} on the map. Tap or click a numbered circle, or zoom in to your area, to see a list of stores near you.`;
  }
  const showList = ready && !!listCenter;
  els.listTitle.hidden = !(showList && list.length);
  els.listEmpty.hidden = !(showList && !list.length);
  if (showList && list.length) {
    const n = list.length === LIST_LIMIT ? `${LIST_LIMIT}+` : String(list.length);
    const where = view.zoom >= MIN_LIST_ZOOM && map ? ' of the map center' : '';
    els.listTitle.textContent = `${n} ${list.length === 1 ? 'store' : 'stores'} within ${LIST_RADIUS_MILES} miles${where}`;
  }
  if (showList && !list.length) {
    els.listEmptyHint.textContent = category
      ? 'Try “All” at the top, or zoom out on the map to find the closest ones.'
      : 'Zoom out on the map to find the closest ones.';
    els.showAll.hidden = !category;
  }
  // Keep keyboard focus on the same store when the list is drawn again.
  const focusedId = document.activeElement?.closest?.('.store-row')?.dataset.id;
  els.stores.replaceChildren(...(showList ? list.map(storeRow) : []));
  if (focusedId) els.stores.querySelector(`[data-id="${CSS.escape(focusedId)}"]`)?.focus();
}

function storeRow(n) {
  const s = n.store;
  const brand = data.stores.brands[s.brand];
  const local = brand.local;
  const id = storeId(s);
  const comma = () => el('span', { class: 'visually-hidden', text: ', ' });
  return el(
    'li',
    null,
    el(
      'button',
      { type: 'button', class: 'store-row', 'data-id': id, 'aria-current': id === selectedId ? 'true' : null },
      el(
        'span',
        { class: 'store-text' },
        el('span', { class: 'store-name' }, brand.name, local ? el('span', { class: 'visually-hidden', text: ', local business' }) : null),
        comma(),
        el('span', { class: 'store-deal', text: local ? local.offer : dealHeadline(brandDeals[s.brand]) }),
        s.label ? comma() : null,
        s.label ? el('span', { class: 'store-addr', text: s.label }) : null,
      ),
      comma(),
      el('span', { class: 'store-miles', text: formatMiles(n.miles) }),
    ),
  );
}

// ---------------------------------------------------------------------------
// Buttons
// ---------------------------------------------------------------------------

/** Picking a store in the list shows it on the map, with its card right under the map. */
function pickFromList(id) {
  const s = mapStores.find((x) => storeId(x) === id);
  if (!s) return;
  selectedId = id;
  flyTo(s, Math.max(view.zoom, 13));
  render();
  const smooth = motionQuery.matches ? 'auto' : 'smooth';
  if (twoColumns.matches) {
    // The map stays in view beside the list; bring the store's card into view.
    els.selected.scrollIntoView({ block: 'nearest', behavior: smooth });
  } else {
    // On a phone: the map at the top of the screen, with the store's card right under it.
    window.scrollTo({ top: els.mapBox.getBoundingClientRect().top + window.scrollY - 8, behavior: smooth });
  }
  $('sel-name')?.focus({ preventScroll: true });
}

function wire() {
  els.useLocation.addEventListener('click', () => locate());
  els.browse.addEventListener('click', () => openMap());
  els.noticeRetry.addEventListener('click', () => locate());
  els.listRetry.addEventListener('click', () => {
    loadState = 'idle';
    void loadData();
  });
  els.mapRetry.addEventListener('click', () => {
    els.mapError.hidden = true;
    if (map) map.setStyle(styleUrl(), { diff: false });
    else void createMap();
  });
  els.zoomIn.addEventListener('click', () => map?.zoomIn());
  els.zoomOut.addEventListener('click', () => map?.zoomOut());
  els.recenter.addEventListener('click', () => me && flyTo(me, NEAR_ZOOM));
  els.cats.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    const next = b.dataset.cat || null;
    category = next === category ? null : next;
    updateStores();
    render();
    announce(category ? `Showing ${category}` : 'Showing all categories');
  });
  els.showAll.addEventListener('click', () => {
    category = null;
    updateStores();
    render();
    (els.listTitle.hidden ? els.listEmpty : els.listTitle).focus();
  });
  els.stores.addEventListener('click', (e) => {
    const row = e.target.closest('.store-row');
    if (row) pickFromList(row.dataset.id);
  });
  els.selected.addEventListener('click', (e) => {
    if (!e.target.closest('#sel-close')) return;
    const id = selectedId;
    selectedId = null;
    render();
    // Back to the store in the list, or to the list's title.
    const row = els.stores.querySelector(`[data-id="${CSS.escape(id)}"]`);
    if (row) row.focus();
    else if (!els.listTitle.hidden) els.listTitle.focus();
  });
  // Light or dark map with the device setting, like the rest of the site.
  darkQuery.addEventListener('change', () => {
    if (!map) return;
    styleLoaded = false;
    map.setStyle(styleUrl(), { diff: false });
  });
}

async function start() {
  fillIcons(document);
  wire();
  // If this website was allowed to use your location before, go straight to the map, like the
  // app. This only checks; it never asks.
  let allowed = false;
  try {
    allowed = 'geolocation' in navigator && (await navigator.permissions?.query({ name: 'geolocation' }))?.state === 'granted';
  } catch {
    // No way to check: show the choice.
  }
  if (allowed) {
    locate();
  } else {
    phase = 'intro';
    els.intro.hidden = false;
  }
}

start();

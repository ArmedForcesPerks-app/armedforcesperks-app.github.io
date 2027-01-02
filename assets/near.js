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
//  - A city, ZIP code or state can be typed instead (assets/place-search.js). It is worked out here:
//    after "Search" the page downloads one small public file of Census place points, picked by the
//    first two letters or digits typed and the same for everyone (a state needs no file of its own:
//    where the map goes for each state is a table in place-search.js). What is typed is never saved
//    and never put in the address bar, and the file is never asked for before a search.
//  - No brand logos on the map (the logo permissions cover the app only).
//  - "Military places near me" (assets/places-box.js) is a second public file, /data/places.json, the same for
//    everyone. Once the map opens, the page only asks whether that file exists (a request that downloads nothing)
//    and shows the box if it does. The file itself downloads when the box is first opened. Neither request
//    carries your location or anything you typed, and the closest places are worked out here.
//
// Every value from the store and deal lists is put on the page as plain text, never as HTML.

import { CATEGORIES_A_TO_Z } from './category-order.js';
import { checkDealsFile, formatDate, groupOfCategory, headlineOf, isExpired, todayIso } from './deals-lib.js';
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
import { allIcon, groupIcon } from './phosphor.js';
import { findPlace, parseQuery, STATES } from './place-search.js';
import { createPlacesBox } from './places-box.js';
import { announce, el, fillIcons, pageReady, plural } from './ui.js';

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
/** A place file is a few KB to about 50 KB; anything much bigger isn't ours. */
const MAX_PLACE_BYTES = 400_000;
/** The one category local businesses use that the Deals page doesn't have (barbers, salons, tattoo). */
const EXTRA_GROUPS = new Map([['Personal Care', 'health']]);
/** The category group a category belongs to, or null when it is in none (it then shows under All). */
const groupOf = (category) => groupOfCategory(category) ?? EXTRA_GROUPS.get(category) ?? null;

/** What a screen reader says about the map, without and with the military places on it. */
const MAP_TITLE = 'Map of stores. The store list on this page shows the same stores.';
const MAP_TITLE_WITH_PLACES = 'Map of stores and military places. The lists on this page show the same places.';

const NOTICES = {
  denied:
    'Location is off for this website, so the map starts on the whole country. Zoom in to your area, or allow location for this website in your browser’s settings and try again.',
  unavailable:
    'Your device couldn’t find your area. Its location may be turned off. Turn it on and try again, or zoom in on the map.',
  noFix: 'Couldn’t find your area just now. Try again, or zoom in on the map.',
  unsupported: 'This browser can’t share your location, so the map starts on the whole country. Zoom in to your area.',
};

/** What the page says about a search that didn't find a place. */
const PLACE_TEXT = {
  empty: 'Type a city, a 5-digit ZIP code, or a state.',
  short: 'Type the full name of a city, town, or state, or a 5-digit ZIP code.',
  badzip: 'A ZIP code has 5 digits. Check what you typed, or type a city name instead.',
  noneZip: 'Couldn’t find that ZIP code. Check the 5 digits, or type the city name instead.',
  nonePlace: 'Couldn’t find that place. Check the spelling, add the state (like Norfolk, VA), or try a ZIP code.',
  military:
    'ZIP codes that start with 09, 340, or 962 to 966 are for APO, FPO, and DPO military mail, so they don’t point to one place. Type the city or town instead.',
  // Guam's ZIP codes are on the map and so are a few of its stores, so this says "by name" (the app's draft says it doesn't have Guam).
  overseas:
    'Near Me finds places by name in the 50 states, Washington, DC, and Puerto Rico. It can’t look up Guam, other U.S. territories, or bases overseas by name. For a territory, try a ZIP code.',
  failed: 'Couldn’t look that up just now. Check your connection and try again.',
};

const $ = (id) => document.getElementById(id);
const els = {
  title: $('title'),
  intro: $('intro'),
  form: $('place-form'),
  placeInput: $('place-input'),
  placeGo: $('place-go'),
  placeStatus: $('place-status'),
  placeAlts: $('place-alts'),
  placeAltsTitle: $('place-alts-title'),
  placeAltsList: $('place-alts-list'),
  useLocation: $('use-location'),
  browse: $('browse'),
  app: $('near-app'),
  catsBox: $('cats-box'),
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
  placesSlot: $('places-slot'),
  loading: $('loading'),
  listError: $('list-error'),
  listRetry: $('list-retry'),
  zoomHint: $('zoom-hint'),
  listTitle: $('list-title'),
  listCap: $('list-cap'),
  pickHint: $('pick-hint'),
  listEmpty: $('list-empty'),
  listEmptyHint: $('list-empty-hint'),
  showAll: $('show-all'),
  stores: $('stores'),
  updated: $('updated'),
};

const darkQuery = matchMedia('(prefers-color-scheme: dark)');
/** A dark map or a light one: the Appearance choice if the visitor made one, otherwise the device's. */
function isDark() {
  const mode = document.documentElement.getAttribute('data-mode');
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  return darkQuery.matches;
}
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
/**
 * The city, ZIP code or state you searched for: { label, lat, lon, zoom, area }. Kept only in this page's memory. A whole
 * state (`area`) is too big to measure distances from, so for a state they stay your own, if you shared your location.
 */
let searched = null;
/** What the last search found: the places it could mean, and which one is showing (-1 for none). */
let found = { picks: [], at: -1 };
/** The point distances are measured from: the place you searched for (not a whole state), otherwise you. */
const anchor = () => (searched && !searched.area ? searched : me);
/** Where a new map opens: the place you searched for (a state shows whole), otherwise your area, otherwise the lower 48 states. */
const mapStart = () => (searched ? { lat: searched.lat, lon: searched.lon, zoom: searched.zoom } : me ? { lat: me.lat, lon: me.lon, zoom: NEAR_ZOOM } : null);
/** Counts searches, so an answer that arrives late for an older search is ignored. */
let searchToken = 0;
/** Place files already downloaded, by address. Kept only in this page's memory. */
const placeFiles = new Map();
/** What the map shows: its center, its edges [west, south, east, north] and its zoom. */
let view = { center: { lat: 39.5, lon: -98.35 }, bounds: US_BOUNDS, zoom: 3 };
/** null until loaded: { stores: the checked store list, deals: deal by ID } */
let data = null;
let loadState = 'idle'; // 'idle' | 'loading' | 'failed' | 'done'
/** For each chain on the store list: the deal to show, or null. */
let brandDeals = [];
/** For each chain: its category group (a key of CATEGORY_GROUPS in deals-lib.js), or null when its category is in none. */
let brandGroup = [];
/** The category groups that have at least one store on the list, A to Z. */
let shownGroups = [];
/**
 * The category groups that are on. Every button is an on/off switch: they all start on, any number can be on, "All" turns
 * them all on (or, when they already are, all off), and with none on the map has no stores and the page says so.
 */
const on = new Set();
/** The switches start on once, when the store list first arrives; after that the visitor's choices stay. */
let switchesStarted = false;
/** Every store that matches the categories that are on (the map groups them into numbered circles). */
let mapStores = [];
let selectedId = null;
/**
 * True after a search that found no place. The map stays where it was, but what sits under it (the store list, the picked
 * store's card, the Military places box) is hidden: next to "Couldn’t find that place" it would read as the answer for
 * the place just typed. It ends when a place is found, "Use my location" works, the box is emptied, or the map is used.
 */
let noMatch = false;
/** The MapLibre map once it's up, and the library itself. */
let map = null;
let mapLib = null;
let styleLoaded = false;

/** The military places on the map right now (the picked groups' places that have a spot), in the order the map's source has them. */
let milPins = [];
/**
 * "Military places near me": the folded box under the map. It stays out of the page until the list exists on this website,
 * downloads the list when it is first opened, and measures "closest" from the same point as the store list.
 */
const places = createPlacesBox({
  host: els.placesSlot,
  today,
  deals: () => data?.deals ?? null,
  where: () => {
    const fromMap = view.zoom >= MIN_LIST_ZOOM && !!map;
    return {
      from: fromMap ? view.center : anchor(),
      fromMap,
      hasMap: !!map,
      label: !fromMap && searched && !searched.area ? searched.label : '',
    };
  },
  onChange: () => updateMilitary(),
  onPick: (place) => pickPlace(place, true),
});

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
  // The stores are drawn (or the list failed): the footer can show without jumping.
  pageReady();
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
  brandGroup = data.stores.brands.map((b, i) => groupOf(b.local ? b.local.category : brandDeals[i]?.category));
  // Only the groups that have stores get a tile, so no tile ever leads to an empty map.
  const used = new Set();
  for (const s of data.stores.stores) {
    const g = brandGroup[s.brand];
    if (g && (data.stores.brands[s.brand].local || brandDeals[s.brand])) used.add(g);
  }
  shownGroups = CATEGORIES_A_TO_Z.filter((g) => used.has(g.key));
  if (!switchesStarted) {
    switchesStarted = true;
    for (const g of shownGroups) on.add(g.key);
  }
}

/** Is every category button on? (What "All" shows.) */
const allOn = () => shownGroups.length > 0 && shownGroups.every((g) => on.has(g.key));

/** Does this brand's store show, with the category buttons that are on? */
function include(b) {
  if (!data.stores.brands[b]?.local && !brandDeals[b]) return false;
  // A chain whose category is in no group has no button of its own: it shows while every button is on.
  return brandGroup[b] === null ? allOn() : on.has(brandGroup[b]);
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
      searched = null;
      clearPlace();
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

const styleUrl = () => (isDark() ? MAP_STYLES.dark : MAP_STYLES.light);
/** Whether the map was last drawn dark, so it is redrawn only when that really changes. */
let mapDark = isDark();

/** (Re)draws the map's own look in light or dark. The stores and the "you are here" dot are added again after. */
function applyStyle() {
  mapDark = isDark();
  styleLoaded = false;
  map.setStyle(styleUrl(), { diff: false });
}

/** The Appearance setting or the device's mode changed: switch the map between light and dark. */
function restyleMap() {
  if (map && isDark() !== mapDark) applyStyle();
}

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
  mapDark = isDark();
  try {
    map = new mapLib.Map({
      container: els.map,
      style: styleUrl(),
      // The place you searched for, or your area if you shared it, otherwise the lower 48 states,
      // whatever the screen size.
      ...(mapStart() ? { center: [mapStart().lon, mapStart().lat], zoom: mapStart().zoom } : { bounds: US_BOUNDS, fitBoundsOptions: { padding: 8 } }),
      minZoom: 2,
      maxZoom: 18,
      // MapLibre's own credits box would put the map service's credit HTML into the page and uses
      // icons this page's security policy blocks, so the page shows the same credits as plain links
      // under the map instead, like the app.
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      locale: { 'Map.Title': MAP_TITLE },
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
  const dark = mapDark;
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

  // Military places (bases, base stores, VA places), only while the box is open and groups are picked: a hollow ring with a dot,
  // where the stores are solid dots, so the two never rely on color alone. Grouped into numbered circles like the stores.
  const milDisc = dark ? '#121212' : '#FFFFFF';
  const milRing = dark ? '#FFFFFF' : '#0A3161';
  milPins = places.pins();
  map.addSource('military', { type: 'geojson', data: militaryFeatures(), cluster: true, clusterRadius: 44, clusterMaxZoom: 13 });
  map.addLayer({
    id: 'mil-clusters',
    type: 'circle',
    source: 'military',
    filter: ['has', 'point_count'],
    paint: {
      'circle-color': milDisc,
      'circle-radius': ['step', ['get', 'point_count'], 15, 10, 18, 50, 22, 200, 27],
      'circle-stroke-width': 4,
      'circle-stroke-color': milRing,
    },
  });
  map.addLayer({
    id: 'mil-cluster-count',
    type: 'symbol',
    source: 'military',
    filter: ['has', 'point_count'],
    layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Noto Sans Bold'], 'text-size': 13, 'text-allow-overlap': true },
    paint: { 'text-color': milRing },
  });
  map.addLayer({
    id: 'mil-pins',
    type: 'circle',
    source: 'military',
    filter: ['!', ['has', 'point_count']],
    paint: { 'circle-radius': 10, 'circle-color': milDisc, 'circle-stroke-width': 4, 'circle-stroke-color': milRing },
  });
  map.addLayer({
    id: 'mil-dots',
    type: 'circle',
    source: 'military',
    filter: ['!', ['has', 'point_count']],
    paint: { 'circle-radius': 3.5, 'circle-color': milRing },
  });

  // The store or military place you picked, on top in a second color AND larger, so it doesn't rely on color alone.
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
const militaryFeatures = () => collection(milPins.map((p, i) => point(p.lon, p.lat, { i })));
/** The spot of the picked store, or of the picked military place. */
function selectedSpot() {
  const s = selectedStore();
  if (s) return s;
  const p = places.selected();
  return p && p.lat !== null ? p : null;
}
function selectedFeatures() {
  const s = selectedSpot();
  return collection(s ? [point(s.lon, s.lat)] : []);
}

/** The box changed what is on the map (its picks, its open or closed state, the place picked in it): draw the military pins again. */
function updateMilitary() {
  // The box opened or closed (from its header or from the "Military Places" button), or its list was found: the button follows.
  if (phase === 'map') {
    renderTiles();
    updatePickHint();
  }
  milPins = places.pins();
  map?.getSource('military')?.setData(militaryFeatures());
  map?.getSource('selected')?.setData(selectedFeatures());
  map?.getCanvas().setAttribute('aria-label', milPins.length ? MAP_TITLE_WITH_PLACES : MAP_TITLE);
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
function onMove(e) {
  updateView();
  // The visitor moved the map (a drag, a pinch, the wheel, the arrow keys), not this page: the list comes back for where they look.
  if (noMatch && e?.originalEvent) {
    stopNoMatch();
    return;
  }
  renderList();
  places.refresh();
}

/** The map is being used again (moved, zoomed, a pin tapped): the stores under it come back. */
function stopNoMatch() {
  if (!noMatch) return;
  noMatch = false;
  render();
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
  for (const f of map.queryRenderedFeatures(box, { layers: ['clusters', 'store-pins', 'mil-clusters', 'mil-pins'] })) {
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
  stopNoMatch();
  const props = f.properties ?? {};
  const military = f.layer?.id?.startsWith('mil-');
  if (props.cluster) {
    // A numbered circle: zoom in until it splits apart.
    let zoom = 12;
    try {
      zoom = await map.getSource(military ? 'military' : 'stores').getClusterExpansionZoom(props.cluster_id);
    } catch {
      // keep the default
    }
    map.easeTo({ center: f.geometry.coordinates, zoom: Math.min(zoom + 0.3, 16), duration: motionQuery.matches ? 0 : 500 });
    return;
  }
  if (military) {
    const pin = milPins[props.i];
    if (pin) pickPlace(places.get(pin.id), false);
    return;
  }
  const s = mapStores[props.i];
  if (!s) return;
  const id = storeId(s);
  selectedId = selectedId === id ? null : id;
  // One thing is picked at a time: a store, or a military place.
  if (selectedId) places.select(null);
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
  // Does the list of military places exist yet? (A request that downloads nothing; the box shows only if it does.)
  void places.probe();
  render();
}

function render() {
  if (phase !== 'map') return;
  els.app.toggleAttribute('data-nomatch', noMatch);
  els.locating.hidden = !locating;
  els.recenter.hidden = !anchor() || !map;
  els.recenter.setAttribute('aria-label', searched && !searched.area ? `Center the map on ${searched.label}` : 'Center the map on my area');
  els.notice.hidden = !notice;
  if (notice) {
    els.noticeText.textContent = NOTICES[notice];
    els.noticeRetry.hidden = notice === 'unsupported';
  }
  els.loading.hidden = loadState !== 'loading';
  els.listError.hidden = loadState !== 'failed';
  renderTiles();
  renderSelected();
  renderList();
  places.refresh();
  if (data) els.updated.textContent = ` Store list updated ${formatDate(data.stores.osmDate ?? data.stores.generated)}.`;
}

/** What a screen reader hears after a button is pressed ("Showing Food, Fun"; the labels go in the Deals page's order). */
function categoriesText() {
  if (!on.size) return 'No categories on. Pick a category to see places.';
  if (allOn()) return 'Showing all categories';
  return `Showing ${shownGroups.filter((g) => on.has(g.key)).map((g) => g.label).join(', ')}`;
}

/**
 * "All" and one button for each category group that has stores, A to Z, like the Deals page. Each one is an on/off switch (a
 * filled button with a check mark is on); "All" is on while every other one is. Below 960 px, where the Military places box
 * has no header of its own, one more button, "Military Places", opens and closes that box.
 */
function renderTiles() {
  const stores = !!data && shownGroups.length > 0;
  const military = places.isAvailable() && !twoColumns.matches;
  els.catsBox.hidden = !(stores || military);
  if (!(stores || military)) return;
  const tile = (attrs, pic, label) =>
    el('button', { type: 'button', class: 'tile', 'aria-pressed': 'false', ...attrs }, pic, el('span', { text: label }), icon('check', 'tile-check'));
  if (stores && !els.cats.querySelector('[data-all]')) {
    els.cats.prepend(tile({ 'data-all': '' }, allIcon(), 'All'), ...shownGroups.map((g) => tile({ 'data-group': g.key }, groupIcon(g.key), g.label)));
  }
  const milTile = els.cats.querySelector('[data-mil]');
  if (military && !milTile) els.cats.append(tile({ 'data-mil': '' }, icon('gov', 'pic'), 'Military Places'));
  else if (!military && milTile) milTile.remove();
  for (const b of els.cats.querySelectorAll('button')) {
    const isOn = b.dataset.group ? on.has(b.dataset.group) : b.hasAttribute('data-mil') ? places.isOpen() : allOn();
    b.setAttribute('aria-pressed', String(isOn));
  }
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
        text: `Local business. I read this offer on its own website on ${formatDate(local.checked)}; ask when you order or pay.`,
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
          anchor()
            ? el('p', { class: 'sel-line', text: `About ${formatMiles(distanceMiles(anchor(), s))} ${searched && !searched.area ? `from ${searched.label}` : 'away'}` })
            : null,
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

/** The stores near the middle of the map (or near the place you searched for or you), closest first. */
function nearList() {
  const from = anchor();
  const listCenter = view.zoom >= MIN_LIST_ZOOM && map ? view.center : from;
  if (!data || !listCenter) return { listCenter, list: [] };
  const near = nearbyStores(mapStores, listCenter, LIST_RADIUS_MILES, LIST_LIMIT, () => true);
  // Distances from the place you searched for, or from you, when we know where that is.
  const list = from ? near.map((n) => ({ ...n, miles: distanceMiles(from, n.store) })).sort((a, b) => a.miles - b.miles) : near;
  return { listCenter, list };
}

/** Every category button is off and no military places are showing: an empty map, and one line saying what to do. */
function updatePickHint() {
  els.pickHint.hidden = !(loadState === 'done' && !noMatch && !on.size && !places.isOpen());
}

function renderList() {
  if (phase !== 'map') return;
  const { listCenter, list } = nearList();
  const ready = loadState === 'done';
  // With every category off there are no stores: no list and no count of stores on the map.
  const none = !on.size;
  updatePickHint();
  els.zoomHint.hidden = !(ready && !listCenter && !none);
  if (ready && !listCenter && !none) {
    els.zoomHint.textContent = `${plural(mapStores.length, 'store', 'stores')} on the map. Tap or click a numbered circle, or zoom in to your area, to see a list of stores near you.`;
  }
  const showList = ready && !!listCenter && !noMatch && !none;
  els.listTitle.hidden = !(showList && list.length);
  els.listCap.hidden = !(showList && list.length >= LIST_LIMIT);
  els.listEmpty.hidden = !(showList && !list.length);
  if (showList && list.length) {
    const n = list.length === LIST_LIMIT ? `${LIST_LIMIT}+` : String(list.length);
    const where = view.zoom >= MIN_LIST_ZOOM && map ? ' of the map center' : '';
    els.listTitle.textContent = `${n} ${list.length === 1 ? 'store' : 'stores'} within ${LIST_RADIUS_MILES} miles${where}`;
  }
  if (showList && !list.length) {
    els.listEmptyHint.textContent = allOn()
      ? 'Zoom out on the map to find the closest ones.'
      : 'Try turning more categories on above, or zoom out on the map to find the closest ones.';
    els.showAll.hidden = allOn();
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
// Searching for a city or ZIP code
// ---------------------------------------------------------------------------

/** One small public file of place points, the same for everyone. Only asked for after "Search". */
async function loadPlaceFile(path) {
  if (placeFiles.has(path)) return placeFiles.get(path);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(path, { signal: controller.signal });
    // No place name or ZIP code on the list starts with these two characters.
    if (res.status === 404) {
      placeFiles.set(path, null);
      return null;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.text();
    if (body.length > MAX_PLACE_BYTES) throw new Error('File too big');
    const file = JSON.parse(body);
    placeFiles.set(path, file);
    return file;
  } finally {
    clearTimeout(timer);
  }
}

function setPlaceStatus(text, tone = '') {
  els.placeStatus.textContent = text;
  els.placeStatus.hidden = !text;
  if (tone) els.placeStatus.dataset.tone = tone;
  else delete els.placeStatus.dataset.tone;
}

/** Says what went wrong with a search, on the page and to a screen reader. */
function placeProblem(text) {
  setPlaceStatus(text, 'problem');
  announce(text);
}

/**
 * A search that found no place: says so, and stops showing what was under the map for the place before it. (While the map isn't
 * open there is nothing under it to hide, and it must not start out hidden.)
 */
function placeMiss(text) {
  if (phase === 'map') {
    noMatch = true;
    selectedId = null;
    render();
  }
  placeProblem(text);
}

/** Forgets the last search: what was typed, what it said, and the other places it could mean. */
function clearPlace() {
  els.placeInput.value = '';
  setPlaceStatus('');
  els.placeAlts.hidden = true;
  els.placeAltsList.replaceChildren();
  found = { picks: [], at: -1 };
  noMatch = false;
}

/** The buttons for the other places a search could mean (every place except the one showing). */
function renderAlts(title) {
  const others = found.picks.map((place, i) => ({ place, i })).filter(({ i }) => i !== found.at);
  els.placeAlts.hidden = !others.length;
  els.placeAltsTitle.textContent = title;
  els.placeAltsList.replaceChildren(
    ...others.map(({ place, i }) => el('li', null, el('button', { type: 'button', class: 'tag', 'data-pick': String(i), text: place.label }))),
  );
}

/** What the page says while it shows the place searched for. */
const shownText = () => (searched.area ? `Showing the map of ${searched.label}.` : `Showing stores near ${searched.label}.`);

/** Shows the stores near one of the places the search found. */
function showPlace(i) {
  const pick = found.picks[i];
  if (!pick) return;
  found.at = i;
  places.select(null);
  // A city or ZIP code opens close up; a state (the pick says how far) shows whole, below the zoom where the list of stores starts.
  searched = { label: pick.label, lat: pick.lat, lon: pick.lon, zoom: pick.zoom ?? NEAR_ZOOM, area: !!pick.area };
  // About half the width of a map this far out, in degrees, until the map says where it really is.
  const d = pick.area ? 127 / 2 ** searched.zoom : 0.25;
  view = { center: { lat: pick.lat, lon: pick.lon }, bounds: [pick.lon - d, pick.lat - d, pick.lon + d, pick.lat + d], zoom: searched.zoom };
  selectedId = null;
  noMatch = false;
  openMap();
  flyTo(searched, searched.zoom);
  const text = shownText();
  setPlaceStatus(text);
  renderAlts('Not the one you meant?');
  render();
  announce(text);
}

/** Looks up what was typed in the box, then shows stores near it. */
async function searchPlace(text) {
  const token = ++searchToken;
  const kind = parseQuery(text).kind;
  setPlaceStatus('');
  els.placeAlts.hidden = true;
  els.placeGo.disabled = true;
  let result = null;
  try {
    result = await findPlace(text, loadPlaceFile);
  } catch (err) {
    console.error('Near me: place search', err);
  }
  if (token !== searchToken) return; // a newer search took over
  els.placeGo.disabled = false;
  if (!result) return placeProblem(PLACE_TEXT.failed);
  switch (result.status) {
    case 'found':
      found = { picks: result.picks, at: 0 };
      return showPlace(0);
    case 'other-state':
      found = { picks: result.picks, at: -1 };
      renderAlts('Places with that name in other states:');
      return placeMiss(`Couldn’t find that place in ${STATES[result.state] ?? 'that state'}.`);
    case 'military-zip':
      return placeMiss(PLACE_TEXT.military);
    case 'none':
      return placeMiss(kind === 'zip' ? PLACE_TEXT.noneZip : PLACE_TEXT.nonePlace);
    case 'overseas':
      return placeMiss(PLACE_TEXT.overseas);
    default:
      // Nothing typed, a single letter, or digits that aren't a ZIP code: back to the box.
      els.placeInput.focus();
      return placeProblem(PLACE_TEXT[result.status] ?? PLACE_TEXT.nonePlace);
  }
}

// ---------------------------------------------------------------------------
// Buttons
// ---------------------------------------------------------------------------

/** How much of the top of the screen the menu bar covers once the page has scrolled (it sticks there). */
function stuckBarHeight() {
  const bar = document.querySelector('.site-header');
  if (!bar) return 0;
  const style = getComputedStyle(bar);
  return style.position === 'sticky' ? Math.max(0, bar.offsetHeight + (parseFloat(style.top) || 0)) : 0;
}

/** Picking a store in the list shows it on the map, with its card right under the map. */
function pickFromList(id) {
  const s = mapStores.find((x) => storeId(x) === id);
  if (!s) return;
  selectedId = id;
  places.select(null);
  flyTo(s, Math.max(view.zoom, 13));
  render();
  bringIntoView(els.selected);
  $('sel-name')?.focus({ preventScroll: true });
}

/** After a pick in a list: beside the list (a computer) the card comes into view; on a phone the map is at the top of the screen with the card right under it. */
function bringIntoView(card) {
  const smooth = motionQuery.matches ? 'auto' : 'smooth';
  if (twoColumns.matches) {
    card.scrollIntoView({ block: 'nearest', behavior: smooth });
  } else {
    window.scrollTo({ top: els.mapBox.getBoundingClientRect().top + window.scrollY - stuckBarHeight() - 8, behavior: smooth });
  }
}

/**
 * A military place was picked: its card goes first in its box and its pin turns gold. From a card in the box (`fromList`) the map
 * moves to it; a tap on a pin leaves the map where it is. Picking the same place again lets go of it.
 */
function pickPlace(place, fromList) {
  if (!place) return;
  if (places.selected()?.id === place.id) {
    places.select(null);
    render();
    return;
  }
  // One thing is picked at a time: a store, or a military place.
  selectedId = null;
  places.select(place.id);
  if (fromList) flyTo(place, Math.max(view.zoom, 11));
  render();
  announce(`Showing ${place.name}`);
  const card = $('pl-selected');
  if (!card) return;
  if (fromList) {
    bringIntoView(card);
    $('pl-sel-name')?.focus({ preventScroll: true });
  } else {
    // On a phone the place's card is right under the map: bring it into view if it's below.
    card.scrollIntoView({ block: 'nearest', behavior: motionQuery.matches ? 'auto' : 'smooth' });
  }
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
    if (map) applyStyle();
    else void createMap();
  });
  els.zoomIn.addEventListener('click', () => {
    stopNoMatch();
    map?.zoomIn();
  });
  els.zoomOut.addEventListener('click', () => {
    stopNoMatch();
    map?.zoomOut();
  });
  els.recenter.addEventListener('click', () => {
    stopNoMatch();
    const at = anchor();
    if (at) flyTo(at, NEAR_ZOOM);
  });
  // Every category button is an on/off switch, so any number can be on. "All" turns them all on, or all off when they already are.
  // "Military Places" (narrow screens) opens and closes the box of bases, base stores, VA places, and veteran groups.
  els.cats.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !els.cats.contains(b)) return;
    if (b.hasAttribute('data-mil')) {
      // Its box is under the map: the button, the map, and the list all change together (places calls onChange).
      places.setOpen(!places.isOpen(), true);
      render();
      return;
    }
    const group = b.dataset.group;
    if (!group) {
      if (allOn()) on.clear();
      else for (const g of shownGroups) on.add(g.key);
    } else if (on.has(group)) on.delete(group);
    else on.add(group);
    updateStores();
    render();
    announce(categoriesText());
  });
  // Crossing the width where the box's own header comes and goes: the "Military Places" button comes and goes with it.
  twoColumns.addEventListener('change', () => {
    if (phase === 'map') renderTiles();
  });
  els.showAll.addEventListener('click', () => {
    for (const g of shownGroups) on.add(g.key);
    updateStores();
    render();
    (els.listTitle.hidden ? els.listEmpty : els.listTitle).focus();
  });
  // Search a city or ZIP code.
  els.placeStatus.tabIndex = -1;
  els.form.addEventListener('submit', (e) => {
    e.preventDefault();
    void searchPlace(els.placeInput.value);
  });
  // Emptying the box lets go of a search that found nothing: the stores come back, and the page says again what it was showing.
  els.placeInput.addEventListener('input', () => {
    if (!noMatch || els.placeInput.value.trim()) return;
    noMatch = false;
    setPlaceStatus(searched ? shownText() : '');
    if (found.at >= 0) renderAlts('Not the one you meant?');
    else els.placeAlts.hidden = true;
    render();
  });
  els.placeAltsList.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-pick]');
    if (!b) return;
    showPlace(Number(b.dataset.pick));
    // The button that was pressed is gone now: keep keyboard focus on the new answer.
    els.placeStatus.focus({ preventScroll: true });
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
  // Light or dark map with the Appearance setting, or the device's, like the rest of the site.
  darkQuery.addEventListener('change', restyleMap);
  document.addEventListener('afp:look-change', restyleMap);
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
  els.form.hidden = false;
  // (Nothing else could have been chosen yet, but if it was, leave it be.)
  if (phase !== 'checking') return;
  if (allowed) {
    // The map opens; the footer shows once its stores are drawn (loadData).
    locate();
  } else {
    phase = 'intro';
    els.intro.hidden = false;
    pageReady();
  }
}

start();

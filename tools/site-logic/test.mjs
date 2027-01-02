// Checks the website's own logic, the parts that are plain functions or plain data: the city and ZIP
// code search (what is typed, and the small Census files it reads), the contact form's email, the page
// numbers under a long list, the life moments, the "Remind me" calendar file, and what "Copy" and
// "Report a problem" make. Also a few rules that must never be broken quietly (nothing typed is sent
// or stored, the paid-link switch is off until someone turns it on on purpose).
// Run:  node --test tools/site-logic/test.mjs   (from the repo root; no installs needed)
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

import { byReach, CATEGORY_GROUPS, checkDealsFile, EMPTY_FILTERS, filterDeals, parseDeal, publicNotes, rankDeals, reachOf, reachStarts, REACH_TITLES, sortByReach, sortDeals } from '../../assets/deals-lib.js';
import { buildMail, copyTextOf, dealNumberOf, fitMessage, looksSensitive, MAIN_EMAIL, MAX_LINK, messageRoom, SUGGESTIONS_EMAIL, TOPICS, topicOf } from '../../assets/mail-form.js';
import { dealsForMoment, MIN_MOMENT_DEALS, MOMENTS, momentsWithDeals } from '../../assets/moments.js';
import { pageCount, pageFromParam, pageWindow, PAGE_SIZES, sizeFromParam } from '../../assets/page-window.js';
import { findPlace, isMilitaryMailZip, MAX_TYPED, normalizeName, parseQuery, shardKey, STATE_VIEWS, STATES, statesFor } from '../../assets/place-search.js';
import { distanceMiles, LOCAL_RESTRICTED_WORDS } from '../../assets/locations-lib.js'; // for the Military places tests
import { AUDIENCE_ORDER, cityLine, groupNotes, groupsWithContent, homeState, linksForGroup, listOnlyPlaces, MAX_PLACE_ROWS, nearestPlaces, parseMilitaryPlaces, PLACE_RESTRICTED_WORDS, pinsFor, relatedDealIds, sentenceList, siteOf, telNumber, whoCanShop } from '../../assets/places-lib.js';
import { canRemind, fold, reminderFileName, reminderIcs, reminderParts } from '../../assets/reminder.js';
import { dealPageUrl, dealShareText, reportProblemUrl } from '../../assets/share.js';
import { orList } from '../../assets/ui.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (path) => readFileSync(join(root, path), 'utf8');

// ===========================================================================================
// City, ZIP code and state search
// ===========================================================================================

/** Reads a place file from this folder, the way the page downloads it. Records every path asked for. */
const asked = [];
function diskShard(path) {
  asked.push(path);
  try {
    return JSON.parse(readFileSync(join(root, path), 'utf8'));
  } catch {
    return null; // like a 404: no file for those two characters
  }
}
const find = (text) => findPlace(text, diskShard);
const labels = (r) => (r.picks ?? []).map((p) => p.label);

test('names are made plain the same way every time', () => {
  assert.equal(normalizeName('St. Louis'), 'st louis');
  assert.equal(normalizeName('Saint Louis'), 'st louis');
  assert.equal(normalizeName('SAINT  LOUIS'), 'st louis');
  assert.equal(normalizeName('Ste. Genevieve'), 'ste genevieve');
  assert.equal(normalizeName('Ft. Worth'), 'fort worth');
  assert.equal(normalizeName('Mt Vernon'), 'mount vernon');
  assert.equal(normalizeName("O'Fallon"), 'ofallon');
  assert.equal(normalizeName('Winston-Salem'), 'winston salem');
  assert.equal(normalizeName('Cañon City'), 'canon city');
  assert.equal(normalizeName('Barnes & Noble'), 'barnes and noble');
  assert.equal(normalizeName(''), '');
  assert.equal(normalizeName(null), '');
});

test('what is typed is read as a ZIP code, a place, or something to ask about again', () => {
  const kinds = {
    '': 'empty',
    '   ': 'empty',
    '92101': 'zip',
    '92101-1234': 'zip',
    '92101 1234': 'zip',
    '  92101  ': 'zip',
    '1234': 'badzip',
    '123456': 'badzip',
    '1234-5678': 'badzip',
    x: 'short',
    '日本': 'short',
    '😀😀': 'short',
    '!!!': 'short',
    'Norfolk, VA': 'place',
    '29 Palms': 'place',
  };
  for (const [typed, kind] of Object.entries(kinds)) assert.equal(parseQuery(typed).kind, kind, JSON.stringify(typed));
  assert.equal(parseQuery(92101).kind, 'zip', 'a number is read like text');
  assert.equal(parseQuery(undefined).kind, 'empty');
});

test('a state is read from the end of what is typed, with or without a comma', () => {
  for (const typed of ['Norfolk, VA', 'norfolk va', 'Norfolk, Virginia', 'norfolk virginia', 'NORFOLK,VA', 'Norfolk , va']) {
    const q = parseQuery(typed);
    assert.deepEqual([q.name, q.state], ['norfolk', 'VA'], typed);
  }
  assert.deepEqual(['St. Louis, MO', 'Saint Louis MO'].map((t) => parseQuery(t).name), ['st louis', 'st louis']);
  assert.equal(parseQuery('Ft Worth, TX').name, 'fort worth');
  assert.equal(parseQuery('Washington, DC').state, 'DC');
  assert.equal(parseQuery('washington d.c.').state, 'DC');
  assert.equal(parseQuery('new york new york').name, 'new york');
  // A state's own name alone is a place name (West Virginia, Washington), not a state.
  assert.deepEqual([parseQuery('West Virginia').name, parseQuery('West Virginia').state], ['west virginia', null]);
  assert.equal(parseQuery('Washington').state, null);
  assert.equal(parseQuery('city of norfolk').name, 'norfolk');
  assert.equal(parseQuery('Town of Kittery, ME').name, 'kittery');
  assert.equal(parseQuery('Norfolk').state, null);
});

test('MT is Montana, not "Mount", and the St, Fort and Mount swaps still work in a name', () => {
  for (const typed of ['Butte, MT', 'butte mt', 'Butte, Montana', 'BUTTE,MT']) {
    const q = parseQuery(typed);
    assert.deepEqual([q.name, q.state], ['butte', 'MT'], typed);
  }
  const mv = parseQuery('Mt. Vernon, WA');
  assert.deepEqual([mv.name, mv.state], ['mount vernon', 'WA']);
  const mt = parseQuery('Mt Pleasant MT');
  assert.deepEqual([mt.name, mt.state], ['mount pleasant', 'MT']);
  assert.equal(parseQuery('Ft. Collins CO').name, 'fort collins');
  // Words that happen to be keys of every object are just words.
  for (const word of ['constructor', 'toString', 'hasOwnProperty', 'valueOf']) assert.equal(normalizeName(word), word.toLowerCase());
  assert.equal(normalizeName('__proto__'), 'proto');
});

test('a ZIP code inside longer text is found first; the rest is the place when it has no area', () => {
  for (const typed of ['San Diego, CA 92101', '92101 San Diego', '123 Main St, San Diego CA 92101-1234', 'san diego ca 92101']) {
    assert.equal(parseQuery(typed).zipInside, '92101', typed);
  }
  assert.equal(parseQuery('zip 92101').zipInside, '92101');
  assert.equal(parseQuery('92101 ').kind, 'zip');
  assert.equal(parseQuery('Atlanta, GA 30301').name, 'atlanta');
  assert.equal(parseQuery('Atlanta, GA 30301').state, 'GA');
  assert.equal(parseQuery('Route 66 and 1234').zipInside, null);
  assert.equal(parseQuery('12345678').kind, 'badzip');
});

test('only the first MAX_TYPED characters are read', () => {
  const q = parseQuery(`Norfolk, VA${' '.repeat(10)}${'x'.repeat(500)}`);
  assert.ok(q.typed.length <= MAX_TYPED);
});

test('military mail ZIP codes (APO, FPO, DPO) are told apart from other missing ones', () => {
  for (const zip of ['09012', '09999', '34012', '96201', '96266', '96601']) assert.equal(isMilitaryMailZip(zip), true, zip);
  for (const zip of ['92101', '30301', '34100', '96701', '96199', '10001']) assert.equal(isMilitaryMailZip(zip), false, zip);
});

test('ZIP codes are found, with the same points the Census gives', async () => {
  const near = (r, lat, lon) => {
    const p = r.picks[0];
    assert.ok(Math.abs(p.lat - lat) < 0.06 && Math.abs(p.lon - lon) < 0.06, `${r.picks[0].label} ${p.lat},${p.lon}`);
  };
  const sd = await find('92101');
  assert.equal(sd.status, 'found');
  assert.deepEqual(labels(sd), ['ZIP code 92101']);
  near(sd, 32.72, -117.16);
  near(await find('23511'), 36.94, -76.31);
  near(await find('28310'), 35.13, -78.99);
  near(await find('92101-1234'), 32.72, -117.16);
  near(await find('96701'), 21.4, -157.9);
  // ZIP codes with no area on the map are said so, not guessed.
  assert.equal((await find('30301')).status, 'none', 'a PO box ZIP code');
  assert.equal((await find('00000')).status, 'none');
  assert.equal((await find('99999')).status, 'none');
  assert.equal((await find('09012')).status, 'military-zip');
  assert.equal((await find('96266')).status, 'military-zip');
});

test('a ZIP code inside an address is found; a PO box one falls back to the place', async () => {
  assert.deepEqual(labels(await find('San Diego, CA 92101')), ['ZIP code 92101']);
  assert.deepEqual(labels(await find('123 Main St, San Diego CA 92101-1234')), ['ZIP code 92101']);
  assert.equal(labels(await find('Atlanta, GA 30301'))[0], 'Atlanta, GA');
  assert.equal(labels(await find('atlanta ga 30301-0001'))[0], 'Atlanta, GA');
});

test('cities are found by name, with the state when it is typed', async () => {
  for (const typed of ['Norfolk, VA', 'norfolk va', 'Norfolk, Virginia']) {
    const r = await find(typed);
    assert.equal(r.status, 'found', typed);
    assert.deepEqual(labels(r), ['Norfolk, VA'], 'a typed state gives that state only');
  }
  const norfolk = (await find('Norfolk')).picks;
  assert.equal(norfolk[0].label, 'Norfolk, VA', 'the biggest comes first');
  assert.ok(norfolk.length > 1 && norfolk.length <= 6);
  assert.ok(Math.abs(norfolk[0].lat - 36.92) < 0.05 && Math.abs(norfolk[0].lon + 76.24) < 0.05);
  assert.equal((await find('Springfield')).picks[0].label, 'Springfield, MO');
  assert.equal((await find('Springfield, IL')).picks[0].label, 'Springfield, IL');
  assert.equal((await find('San Diego')).picks[0].label, 'San Diego, CA');
  assert.equal((await find('Columbus, GA')).picks[0].label, 'Columbus, GA');
  assert.equal((await find('Kittery, ME')).picks[0].label, 'Kittery, ME');
  assert.equal((await find('Portsmouth, NH')).picks[0].label, 'Portsmouth, NH');
  assert.equal((await find('Washington, DC')).picks[0].label, 'Washington, DC');
  assert.equal((await find('San Juan, PR')).picks[0].label, 'San Juan, PR');
  assert.equal((await find('Anchorage')).picks[0].label, 'Anchorage, AK');
  assert.equal((await find('Honolulu')).picks[0].label, 'Honolulu, HI');
});

test('the same place answers to its short and long names', async () => {
  const stLouis = (await find('St. Louis, MO')).picks[0];
  for (const typed of ['Saint Louis, MO', 'saint louis mo', 'st louis missouri']) assert.deepEqual((await find(typed)).picks[0], stLouis, typed);
  assert.equal((await find('Ft Worth, TX')).picks[0].label, (await find('Fort Worth, TX')).picks[0].label);
  assert.equal((await find('Ft Worth, TX')).picks[0].label, 'Fort Worth, TX');
  // Big places the Census files under a long name.
  for (const [typed, want] of [
    ['Nashville', 'Nashville, TN'],
    ['Louisville', 'Louisville, KY'],
    ['Augusta, GA', 'Augusta, GA'],
    ['Athens, GA', 'Athens, GA'],
    ['Macon, GA', 'Macon, GA'],
    ['Lexington, KY', 'Lexington, KY'],
    ['Indianapolis', 'Indianapolis, IN'],
    ['Butte, MT', 'Butte, MT'],
  ]) {
    assert.equal((await find(typed)).picks[0].label, want, typed);
  }
});

test('big bases are found by name, ahead of a town that shares it', async () => {
  const bragg = labels(await find('Fort Bragg'));
  assert.equal(bragg[0], 'Fort Bragg, NC');
  assert.ok(bragg.includes('Fort Bragg, CA'), 'the California town is still offered');
  assert.deepEqual(labels(await find('Fort Bragg, CA')), ['Fort Bragg, CA']);
  assert.deepEqual(labels(await find('ft bragg nc')), ['Fort Bragg, NC']);
  const at = async (typed, lat, lon) => {
    const p = (await find(typed)).picks[0];
    assert.ok(Math.abs(p.lat - lat) < 0.5 && Math.abs(p.lon - lon) < 0.5, `${typed}: ${p.label} ${p.lat},${p.lon}`);
  };
  await at('Camp Pendleton', 33.3, -117.4);
  await at('Fort Hood', 31.1, -97.8);
  await at('JBLM', 47.1, -122.6);
  await at('Naval Station Norfolk', 36.9, -76.2);
  await at('Pearl Harbor', 21.4, -158);
  await at('Fort Shafter', 21.3, -157.9);
  await at('29 Palms', 34.1, -116.1);
  assert.equal((await find('Oceana')).picks[0].label, 'Oceana, VA', 'the base, not the West Virginia town');
});

test('a territory or a place overseas gets its own answer, and a real town with that name is still found', async () => {
  const overseas = [
    'Guam', 'guam', 'GUAM', 'Hagatna, Guam', 'Saipan', 'Tinian', 'American Samoa', 'Pago Pago, American Samoa', 'Northern Mariana Islands',
    'Virgin Islands', 'US Virgin Islands', 'St. Thomas, USVI', 'Okinawa', 'Kadena, Okinawa, Japan', 'Japan', 'Seoul, Korea', 'South Korea',
    'Ramstein, Germany', 'Naples, Italy', 'Rota, Spain', 'Lakenheath, England', 'London, United Kingdom', 'Manama, Bahrain', 'Djibouti',
    'overseas', 'Overseas bases',
  ];
  for (const typed of overseas) assert.equal((await find(typed)).status, 'overseas', typed);
  // A real town with one of those names wins, with or without its state.
  for (const [typed, first] of [['Samoa, CA', 'Samoa, CA'], ['Samoa', 'Samoa, CA'], ['Germany, PA', 'Germany, PA'], ['Germany', 'Germany, PA'], ['Italy, TX', 'Italy, TX'], ['Italy', 'Italy, TX'], ['England, AR', 'England, AR'], ['England', 'England, AR']]) {
    const r = await find(typed);
    assert.equal(r.status, 'found', typed);
    assert.equal(r.picks[0].label, first, typed);
  }
  // Puerto Rico is on the map (the page's line says so), and other misses still say "check the spelling".
  assert.equal((await find('San Juan, PR')).status, 'found');
  assert.equal((await find('Puerto Rico')).status, 'found');
  for (const typed of ['qwzxv', 'Narnia', 'Paris, France', 'Springfield, Mars']) assert.equal((await find(typed)).status, 'none', typed);
  // A ZIP code, a state that has no such place, and a half-typed search are never "overseas". (Guam's ZIP codes are on the map.)
  assert.equal((await find('96910')).status, 'found');
  assert.equal((await find('00000')).status, 'none');
  assert.equal((await find('Kittery, VA')).status, 'other-state');
  assert.equal((await find('1234')).status, 'badzip');
  // Whole words only. (isOverseas is imported here, not in the list at the top, which other pull requests add to.)
  const { isOverseas } = await import('../../assets/place-search.js');
  for (const typed of ['Koreatown', 'Samoans', 'Guama', 'Italyville', 'overseer']) assert.equal(isOverseas(typed), false, typed);
  for (const typed of ['okinawa japan', 'NAPLES, ITALY', 'a  guam   b', 'U.S. Virgin Islands']) assert.equal(isOverseas(typed), true, typed);
});

test('a name that is not found, or found only in other states, says so', async () => {
  assert.equal((await find('qwzxv')).status, 'none');
  assert.equal((await find('Route 66 and 1234')).status, 'none');
  const wrongState = await find('Kittery, VA');
  assert.equal(wrongState.status, 'other-state');
  assert.equal(wrongState.state, 'VA');
  assert.deepEqual(labels(wrongState), ['Kittery, ME']);
  for (const typed of ['', 'x', '1234', '日本']) assert.ok(['empty', 'short', 'badzip'].includes((await find(typed)).status), JSON.stringify(typed));
});

// ---- States (the app's Near me takes a state too: patch 0008 of the Dec 25 build) ----------------------------

const first = async (text) => labels(await find(text))[0];

test('a state typed by name, with or without "state", or by its two letters, is found and shown whole', async () => {
  for (const q of ['Texas', 'texas', 'TEXAS ', 'tx', 'TX', 'Tx', 'Texas state', 'texas State']) {
    const r = await find(q);
    assert.equal(r.status, 'found', q);
    const hit = r.picks[0];
    assert.equal(hit.label, 'Texas', q);
    assert.ok(Math.abs(hit.lat - 31.18) < 0.5 && Math.abs(hit.lon + 100.1) < 0.5, q);
    // Zoomed out far enough for the whole state, well below the zoom at which the list of stores shows (8).
    assert.ok(hit.zoom >= 3 && hit.zoom < 5, `${q} zoom ${hit.zoom}`);
    // A whole state is too big to measure distances from.
    assert.equal(hit.area, true, q);
  }
  assert.equal(await first('west virginia'), 'West Virginia', 'the state, never "West" in Virginia');
  assert.equal(await first('virginia'), 'Virginia');
  assert.equal(await first('North Carolina'), 'North Carolina');
  assert.equal(await first('new hampshire'), 'New Hampshire');
  assert.equal(await first('puerto rico'), 'Puerto Rico');
  assert.equal(await first('District of Columbia'), 'Washington, DC', 'the District is one city, so it reads like one');
  // Letters that are also everyday words still find the state.
  const letters = [];
  for (const q of ['in', 'or', 'ok', 'hi', 'me']) letters.push(await first(q));
  assert.deepEqual(letters, ['Indiana', 'Oregon', 'Oklahoma', 'Hawaii', 'Maine']);
  // The state comes first, then places that share its name.
  assert.deepEqual(labels(await find('indiana')).slice(0, 2), ['Indiana', 'Indiana, PA']);
});

test('a state that is also a famous city: the city is first, the state second and named as a state', async () => {
  assert.deepEqual(labels(await find('new york')).slice(0, 2), ['New York, NY', 'New York state']);
  assert.deepEqual(labels(await find('washington')).slice(0, 2), ['Washington, DC', 'Washington state']);
  assert.deepEqual(labels(await find('new york state')), ['New York state']);
  assert.deepEqual(labels(await find('Washington State')), ['Washington state']);
});

test('state names do not get in the way of places: "Springfield, IL", a half typed name, a city called Texas City', async () => {
  // The District by its letters: one city, so the list of stores shows (the website has no nicknames like the app's "la").
  const dc = (await find('dc')).picks;
  assert.deepEqual(labels({ picks: dc }), ['Washington, DC']);
  assert.equal(dc[0].area, false);
  assert.ok(dc[0].zoom >= 8, 'zoomed in far enough for the list of stores');
  assert.equal(await first('la'), 'Louisiana');
  // A place in a state is a place, not the state.
  const places = async (q) => (await find(q)).picks?.filter((p) => p.area !== undefined) ?? [];
  assert.equal((await places('Springfield, IL')).length, 0);
  assert.equal(await first('Springfield, IL'), 'Springfield, IL');
  assert.equal((await places('springfield')).length, 0);
  // Three letters is too short to guess a state (Tex, Cal and Mon are far more often the start of a city).
  assert.equal((await places('tex')).length, 0);
  assert.equal((await places('new')).length, 0);
  // Four or more letters that fit only one state show it, a little lower in the list.
  for (const [q, state] of [['texa', 'Texas'], ['wisc', 'Wisconsin'], ['west v', 'West Virginia'], ['calif', 'California']]) {
    assert.ok(labels(await find(q)).slice(0, 3).includes(state), q);
  }
  // Two states start with "miss" and two with "nort": neither is guessed.
  assert.equal((await places('miss')).length, 0);
  assert.equal((await places('north')).length, 0);
  // Nothing typed beyond a state's name is a state: "texas city" is the city.
  assert.equal(await first('texas city'), 'Texas City, TX');
  // Typed state alone with a place that does not exist: still the state; a typed state with a wrong place says so as before.
  assert.equal((await find('Kittery, VA')).status, 'other-state');
  assert.deepEqual(statesFor('Texas State'), { exact: 'TX', start: null });
  assert.deepEqual(statesFor('state'), { exact: null, start: null });
  assert.deepEqual(statesFor(''), { exact: null, start: null });
  assert.deepEqual(statesFor('__proto__'), { exact: null, start: null });
});

test('every state, DC and Puerto Rico has a view that fits it: a point inside its places, and a zoom that shows it whole', () => {
  const dir = join(root, 'data/place-search/name');
  const spread = new Map();
  for (const f of readdirSync(dir)) {
    const rows = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    for (const list of Object.values(rows)) {
      for (const [state, lat, lon] of list) {
        const b = spread.get(state) ?? { minLat: 90, maxLat: -90, minLon: 180, maxLon: -180 };
        b.minLat = Math.min(b.minLat, lat);
        b.maxLat = Math.max(b.maxLat, lat);
        b.minLon = Math.min(b.minLon, lon);
        b.maxLon = Math.max(b.maxLon, lon);
        spread.set(state, b);
      }
    }
  }
  assert.deepEqual(Object.keys(STATE_VIEWS).sort(), Object.keys(STATES).sort(), 'one view for each state, DC and Puerto Rico');
  assert.equal(Object.keys(STATE_VIEWS).length, 52);
  for (const [code, [lat, lon, zoom]] of Object.entries(STATE_VIEWS)) {
    const b = spread.get(code);
    assert.ok(b, `${code} has places`);
    // Alaska's places run across the 180th meridian, so its middle is set by hand.
    if (code !== 'AK') {
      assert.ok(lat >= b.minLat && lat <= b.maxLat, `${code} latitude ${lat}`);
      assert.ok(lon >= b.minLon && lon <= b.maxLon, `${code} longitude ${lon}`);
    }
    // Never past the map's own limit of 2; a state stays below the zoom where the list of stores starts (8), the District is a city.
    assert.ok(zoom >= 2 && zoom < 11, `${code} zoom ${zoom}`);
    assert.ok(code === 'DC' || zoom < 8, `${code} zoom ${zoom} is too close for a whole state`);
  }
  // Every state's own name finds its own view.
  return Promise.all(
    Object.entries(STATES).map(async ([code, name]) => {
      const hit = (await find(name)).picks.find((p) => p.zoom !== undefined);
      assert.ok(hit, name);
      assert.equal(hit.zoom, STATE_VIEWS[code][2], name);
    }),
  );
});

test('a state needs no file of its own: typing one asks only for the usual two-letter file', async () => {
  asked.length = 0;
  await find('Texas');
  assert.deepEqual(asked, ['/data/place-search/name/te.json']);
  asked.length = 0;
  await find('tx');
  assert.deepEqual(asked, ['/data/place-search/name/tx.json']);
});

test('whatever is typed, only a zip/NN.json or name/xx.json file is ever asked for', async () => {
  asked.length = 0;
  const nasty = [
    '../../etc/passwd',
    '..%2f..%2fsecret',
    '%2e%2e/%2e%2e',
    '<img src=x onerror=alert(1)>',
    'a/b\\c',
    '__proto__',
    'constructor',
    'toString',
    'hasOwnProperty',
    '"; DROP TABLE places;--',
    'ñandú',
    '😀 Norfolk 😀',
    'Norfolk\u0000, VA',
    `${'a'.repeat(300)}`,
    '12345\u202e',
    'ＮＯＲＦＯＬＫ',
  ];
  for (const typed of nasty) {
    const r = await find(typed);
    assert.ok(['found', 'other-state', 'none', 'overseas', 'military-zip', 'short', 'empty', 'badzip'].includes(r.status), typed);
    for (const p of r.picks ?? []) assert.ok(Number.isFinite(p.lat) && Number.isFinite(p.lon) && typeof p.label === 'string' && p.label.length <= 80, typed);
  }
  assert.ok(asked.length > 0);
  for (const path of asked) assert.match(path, /^\/data\/place-search\/(zip|name)\/[a-z0-9]{2}\.json$/, path);
  assert.equal(shardKey('st louis'), 'st');
  assert.equal(shardKey('29 palms'), '29');
});

test('a damaged or odd file never throws: it is just not found', async () => {
  const odd = [null, undefined, [], 'text', 7, { norfolk: 'x' }, { norfolk: [[1, 2, 3]] }, { norfolk: [['VA', 'a', 'b', 'Norfolk']] }, { norfolk: [['VA', 999, 999, 'Norfolk']] }, { norfolk: [['ZZ', 36, -76, 'Norfolk']] }];
  for (const file of odd) {
    const r = await findPlace('Norfolk, VA', async () => file);
    assert.equal(r.status, 'none', JSON.stringify(file));
  }
  const zipOdd = [null, {}, { 92101: 'x' }, { 92101: [1] }, { 92101: [999, 999] }, { 92101: [NaN, 1] }];
  for (const file of zipOdd) assert.equal((await findPlace('92101', async () => file)).status, 'none', JSON.stringify(file));
});

test('the place files are all there, add up, and stay small', () => {
  const dir = join(root, 'data/place-search');
  const index = JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8'));
  const zipFiles = readdirSync(join(dir, 'zip')).sort();
  const nameFiles = readdirSync(join(dir, 'name')).sort();
  assert.equal(zipFiles.length, index.zipFiles);
  assert.equal(nameFiles.length, index.nameFiles);
  let zips = 0;
  let names = 0;
  let places = 0;
  let total = 0;
  let gz = 0;
  let biggest = 0;
  for (const f of zipFiles) {
    assert.match(f, /^\d\d\.json$/);
    const text = readFileSync(join(dir, 'zip', f), 'utf8');
    const file = JSON.parse(text);
    for (const [zip, at] of Object.entries(file)) {
      assert.ok(zip.startsWith(f.slice(0, 2)) && /^\d{5}$/.test(zip), `${f} ${zip}`);
      assert.ok(Array.isArray(at) && at.length === 2 && at[0] >= -15 && at[0] <= 72 && at[1] >= -180 && at[1] <= 180, `${f} ${zip}`);
      zips++;
    }
    total += text.length;
    gz += gzipSync(text).length;
    biggest = Math.max(biggest, text.length);
  }
  for (const f of nameFiles) {
    assert.match(f, /^[a-z0-9]{2}\.json$/);
    const text = readFileSync(join(dir, 'name', f), 'utf8');
    const file = JSON.parse(text);
    for (const [name, rows] of Object.entries(file)) {
      assert.equal(shardKey(name), f.slice(0, 2), `${f} ${name}`);
      assert.equal(normalizeName(name), name, `${name} is already plain`);
      assert.ok(rows.length >= 1);
      names++;
      for (const [state, lat, lon, display] of rows) {
        assert.ok(STATES[state], `${name} ${state}`);
        assert.ok(lat >= -15 && lat <= 72 && lon >= -180 && lon <= 180, `${name} ${lat},${lon}`);
        assert.ok(typeof display === 'string' && display.length >= 2 && display.length <= 60, `${name} ${display}`);
        places++;
      }
    }
    total += text.length;
    gz += gzipSync(text).length;
    biggest = Math.max(biggest, text.length);
  }
  assert.equal(zips, index.zips);
  assert.equal(names, index.names);
  assert.equal(places, index.places);
  assert.ok(zips >= 33000, `${zips} ZIP code areas`);
  assert.ok(places >= 37000, `${places} places`);
  // One lookup downloads one file: keep each small (a few KB to tens of KB), and the whole set modest.
  assert.ok(biggest <= 64 * 1024, `the biggest file is ${biggest} bytes`);
  assert.ok(total <= 3.5 * 1024 * 1024, `all files are ${total} bytes`);
  assert.ok(gz <= 1024 * 1024, `all files together, compressed, are ${gz} bytes`);
  // Nothing else is hiding in the folder.
  assert.deepEqual(readdirSync(dir).sort(), ['index.json', 'name', 'zip']);
});

test('Near me measures from a city or ZIP code but not from a whole state, and the list waits for a zoom', () => {
  const near = read('assets/near.js');
  assert.match(near, /const anchor = \(\) => \(searched && !searched\.area \? searched : me\)/);
  assert.match(near, /area: !!pick\.area/);
  assert.match(near, /flyTo\(searched, searched\.zoom\)/);
  // The map opens where the person searched, even for a state, which has no distances of its own.
  assert.match(near, /const mapStart = \(\) => \(searched \?/);
  // The "N stores within 25 miles" title is for screen readers only; a note shows under a full list.
  const html = read('near.html');
  assert.match(html, /<h2 class="list-title visually-hidden" id="list-title"/);
  assert.match(html, /<p class="near-hint list-cap" id="list-cap" hidden>Showing the 60 stores closest to the middle of the map\. Move the map or turn some categories off to see others\.<\/p>/);
  assert.match(near, /els\.listCap\.hidden = !\(showList && list\.length >= LIST_LIMIT\)/);
  assert.match(html, /<label class="place-label" id="place-label" for="place-input">City, ZIP code, or state<\/label>/);
});

test('the search code stores and sends nothing about what was typed', () => {
  const near = read('assets/near.js');
  const search = read('assets/place-search.js');
  for (const [name, text] of [['near.js', near], ['place-search.js', search]]) {
    assert.doesNotMatch(text, /localStorage|sessionStorage|document\.cookie|indexedDB|sendBeacon|XMLHttpRequest|WebSocket|navigator\.share/, name);
    assert.doesNotMatch(text, /history\.(push|replace)State|location\.(search|hash|href)\s*=|location\.(assign|replace)\(|URLSearchParams/, `${name} does not put anything in the address bar`);
  }
  // The only fetches are the site's own files, and the place files only run after a search.
  const fetches = [...near.matchAll(/fetch\(([^)]*)\)/g)].map((m) => m[1].trim());
  assert.deepEqual(fetches, ['url, { signal: controller.signal }', 'path, { signal: controller.signal }']);
  assert.match(near, /const LOCATIONS_URL = '\/data\/locations\.json'/);
  assert.match(near, /const DEALS_URL = '\/data\/deals\.json'/);
  assert.match(near, /findPlace\(text, loadPlaceFile\)/);
  assert.equal([...near.matchAll(/loadPlaceFile/g)].length, 2, 'loadPlaceFile is defined once and handed to findPlace once');
});

test('a search that finds no place hides the stores of the place before it, and a place found brings them back', () => {
  const near = read('assets/near.js');
  const css = read('assets/style.css');
  // The three answers that are a miss end in placeMiss; a half-typed or empty search is not a miss and leaves the list alone.
  assert.match(near, /case 'other-state':[\s\S]*?return placeMiss\(`Couldn’t find that place in/);
  assert.match(near, /case 'military-zip':\s*return placeMiss\(PLACE_TEXT\.military\);/);
  assert.match(near, /case 'none':\s*return placeMiss\(/);
  assert.match(near, /case 'overseas':\s*return placeMiss\(PLACE_TEXT\.overseas\);/);
  assert.match(near, /overseas:\s*'Near Me finds places by name in the 50 states, Washington, DC, and Puerto Rico\. It can’t look up Guam, other U\.S\. territories, or bases overseas by name\. For a territory, try a ZIP code\.'/);
  assert.match(near, /default:[\s\S]*?return placeProblem\(PLACE_TEXT\[result\.status\]/);
  // A miss hides the list (and the picked store, and the Military places box through the style sheet); the map stays.
  assert.match(near, /const showList = ready && !!listCenter && !noMatch && !none;/);
  assert.match(near, /els\.app\.toggleAttribute\('data-nomatch', noMatch\)/);
  assert.match(css, /\.near-app\[data-nomatch\] \.places-slot\{display:none\}/);
  // It only starts while the map is open, and it ends when a place is found, the location works, the box is emptied, or the map is used.
  assert.match(near, /function placeMiss\(text\) \{\s*if \(phase === 'map'\) \{\s*noMatch = true;\s*selectedId = null;/);
  assert.match(near, /function showPlace\(i\) \{[\s\S]*?noMatch = false;[\s\S]*?\n\}/);
  assert.match(near, /function clearPlace\(\) \{[\s\S]*?noMatch = false;[\s\S]*?\n\}/);
  assert.match(near, /if \(noMatch && e\?\.originalEvent\) \{\s*stopNoMatch\(\);/);
  assert.match(near, /els\.placeInput\.addEventListener\('input'/);
  for (const button of ['zoomIn', 'zoomOut', 'recenter']) assert.match(near, new RegExp(`els\\.${button}\\.addEventListener\\('click', \\(\\) => \\{\\s*stopNoMatch\\(\\);`), button);
  assert.match(near, /const f = featureAt\(e\.point\);\s*if \(!f\) return;\s*stopNoMatch\(\);/);
});

// ===========================================================================================
// The contact form's email
// ===========================================================================================

test('the topic dropdown in contact.html is the same list as the form logic', () => {
  const html = read('contact.html');
  const options = [...html.matchAll(/<option value="([a-z]+)">([^<]+)<\/option>/g)].map((m) => [m[1], m[2].replace(/&#39;|&apos;/g, "'")]);
  assert.deepEqual(options, TOPICS.map((t) => [t.key, t.label]));
  assert.deepEqual(
    TOPICS.map((t) => t.label),
    ['Suggest a business or deal', "A deal is wrong or wasn’t honored", 'Problem with the website or app', 'I own a business', 'An idea for the app', 'Something else'],
  );
});

test('each topic goes to the right inbox with the right subject', () => {
  const to = Object.fromEntries(TOPICS.map((t) => [t.key, t.to]));
  assert.deepEqual(to, { deal: SUGGESTIONS_EMAIL, wrong: SUGGESTIONS_EMAIL, problem: MAIN_EMAIL, owner: MAIN_EMAIL, idea: SUGGESTIONS_EMAIL, other: SUGGESTIONS_EMAIL });
  assert.equal(SUGGESTIONS_EMAIL, 'armedforcesperks+suggestions@gmail.com');
  assert.equal(MAIN_EMAIL, 'armedforcesperks@gmail.com');
  for (const t of TOPICS) {
    // Mail to the suggestion address is filed by the "[AFP Suggestion]" subject, like the app's.
    assert.equal(t.to === SUGGESTIONS_EMAIL, t.subject.startsWith('[AFP Suggestion] '), t.key);
    assert.ok(t.fields.every((f) => ['business', 'website', 'deal', 'device'].includes(f)));
  }
  assert.equal(topicOf('nope'), null);
});

test('the email says what was typed and nothing else', () => {
  const mail = buildMail({ topic: 'wrong', first: 'Pat', last: 'Doe', email: 'pat@example.com', deal: 'Wild Adventures', ref: 'AFP-1099', message: 'It said $45.\nIt was $50.' });
  assert.equal(mail.to, SUGGESTIONS_EMAIL);
  assert.equal(mail.subject, '[AFP Suggestion] Deal fix (AFP-1099)');
  assert.equal(
    mail.body,
    [
      "Type: Fix a deal, or a deal wasn't honored",
      'Name: Pat Doe',
      'Reply to: pat@example.com',
      'Business or deal: Wild Adventures',
      'Deal number: AFP-1099',
      '',
      'It said $45.',
      'It was $50.',
      '',
      '—',
      'Sent from the contact form on armedforcesperks.com',
    ].join('\r\n'),
  );
  // The link opens the visitor's own email app, with only a subject and a body: no cc, no bcc, no extra address.
  const url = new URL(mail.href);
  assert.equal(url.protocol, 'mailto:');
  assert.equal(decodeURIComponent(url.pathname), SUGGESTIONS_EMAIL);
  assert.deepEqual([...url.searchParams.keys()].sort(), ['body', 'subject']);
  assert.equal(url.searchParams.get('subject'), mail.subject);
  assert.equal(url.searchParams.get('body'), mail.body);
  assert.equal(mail.plainHref, `mailto:${SUGGESTIONS_EMAIL}?subject=${encodeURIComponent(mail.subject)}`);
  assert.equal(mail.tooLong, false);
  assert.match(copyTextOf(mail), /^To: armedforcesperks\+suggestions@gmail\.com\nSubject: \[AFP Suggestion\] Deal fix \(AFP-1099\)\n\nType: /);
});

test('only the topic and the message are required; empty boxes leave no line', () => {
  assert.equal(buildMail({ topic: 'other', message: '' }), null);
  assert.equal(buildMail({ topic: 'other', message: '   \n  ' }), null);
  assert.equal(buildMail({ topic: 'nope', message: 'hi' }), null);
  assert.equal(buildMail({ message: 'hi' }), null);
  const mail = buildMail({ topic: 'idea', message: 'A dark mode' });
  assert.equal(mail.body.split('\r\n')[0], 'Type: Idea for the app');
  assert.doesNotMatch(mail.body, /Name:|Reply to:|Business|Deal number/);
  // A box the topic doesn't ask for is ignored, even if something fills it in.
  assert.doesNotMatch(buildMail({ topic: 'idea', message: 'hi', business: 'Acme', website: 'https://x.test' }).body, /Acme|x\.test/);
  assert.match(buildMail({ topic: 'owner', message: 'hi', business: 'Acme', website: 'https://x.test' }).body, /Business: Acme\r\nWebsite: https:\/\/x\.test/);
  assert.match(buildMail({ topic: 'problem', message: 'hi', device: 'Pixel 9, Chrome' }).body, /Device: Pixel 9, Chrome/);
});

test('a deal number comes from the report link or from what was typed, and is optional', () => {
  assert.equal(dealNumberOf('see afp-0042 please'), 'AFP-0042');
  assert.equal(dealNumberOf('AFP-123456'), 'AFP-123456');
  assert.equal(dealNumberOf('AFP-12'), '');
  assert.equal(dealNumberOf('NOTAFP-1234'), '');
  assert.equal(dealNumberOf(undefined), '');
  const typed = buildMail({ topic: 'wrong', deal: 'Joe\'s Diner AFP-3333', message: 'x' });
  assert.equal(typed.subject, '[AFP Suggestion] Deal fix (AFP-3333)');
  const none = buildMail({ topic: 'wrong', deal: "Joe's Diner", message: 'x' });
  assert.equal(none.subject, '[AFP Suggestion] Deal fix');
  assert.doesNotMatch(none.body, /Deal number/);
  // Only the deal topic carries a number.
  assert.equal(buildMail({ topic: 'idea', ref: 'AFP-1234', message: 'x' }).subject, '[AFP Suggestion] App idea');
});

test('what is typed is cleaned up, cut to length, and never breaks the link', () => {
  const long = buildMail({ topic: 'other', message: 'a'.repeat(5000) });
  assert.equal(long.body.split('\r\n\r\n')[1].length, 1500);
  const control = buildMail({ topic: 'other', first: 'Pa\u0000t\n\tDoe', message: 'one\u0007two\u001b\nthree' });
  assert.match(control.body, /Name: Pa t Doe/);
  assert.match(control.body, /onetwo\r\nthree/);
  const crlf = buildMail({ topic: 'other', message: 'a\r\nb\rc\nd' });
  assert.match(crlf.body, /a\r\nb\r\nc\r\nd/);
  // An emoji cut in half would make the link impossible to build: it is dropped, never half kept.
  for (const cut of [1499, 1500, 1501]) {
    const text = 'x'.repeat(cut - 1) + '😀😀😀';
    const mail = buildMail({ topic: 'other', message: text });
    assert.doesNotThrow(() => new URL(mail.href));
    assert.doesNotMatch(mail.body, /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/);
  }
  const lone = buildMail({ topic: 'other', message: 'a\ud83dz', first: '\ude00b' });
  assert.doesNotThrow(() => new URL(lone.href));
  assert.equal(buildMail({ topic: 'other', first: 'x'.repeat(100), message: 'm' }).body.match(/Name: (x+)/)[1].length, 40);
});

test('a message too long for an email link is flagged, and the part that fits is found', () => {
  const values = { topic: 'other', first: 'Pat', email: 'pat@example.com', message: '' };
  assert.equal(messageRoom({ ...values, message: 'short' }).fits, true);
  const big = { ...values, message: '😀 ok! & é\n'.repeat(150) };
  assert.equal(buildMail(big).tooLong, true);
  assert.equal(messageRoom(big).fits, false);
  const fit = fitMessage(big);
  assert.ok(fit.length > 0 && fit.length < big.message.length);
  assert.equal(messageRoom({ ...values, message: fit }).fits, true);
  assert.ok(buildMail({ ...values, message: fit }).href.length <= MAX_LINK);
  assert.equal(fitMessage({ ...values, message: 'all of it' }), 'all of it');
  // The room left shrinks as the message grows.
  const sentence = 'Thanks, this is a test message. ';
  assert.ok(messageRoom({ ...values, message: sentence.repeat(8) }).left < messageRoom({ ...values, message: sentence.repeat(2) }).left);
});

test('a text that looks like a Social Security or DoD ID number gets a notice; ordinary numbers do not', () => {
  for (const text of ['123-45-6789', '123 45 6789', '123456789', '1234567890', 'My SSN is 123-45-6789.', 'dod 1234567890 thanks', 'x123456789', 'call 6195551234 now']) {
    assert.equal(looksSensitive(text), true, text);
  }
  for (const text of ['', '619-555-1234', '(619) 828-3327', 'AFP-8121', 'ZIP 92101', '92101-1234', '92101 1234', '12345678', '12345678901', '1123-45-6789', '123-456-789', 'Open 9 to 5, call ahead']) {
    assert.equal(looksSensitive(text), false, text);
  }
  // Odd values never throw.
  for (const odd of [undefined, null, 5, {}, [], '\u0000\ud800']) assert.doesNotThrow(() => looksSensitive(odd));
  // No "lookbehind" in the code: iPhones before iOS 16.4 can't read one, and it would break the whole page.
  assert.ok(!/\(\?<[=!]/.test(read('assets/mail-form.js').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')), 'mail-form.js has a regular expression lookbehind');
});

test('the contact form sends and stores nothing by itself', () => {
  for (const file of ['assets/mail-form.js', 'assets/contact.js']) {
    const text = read(file);
    assert.doesNotMatch(text, /\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|localStorage|sessionStorage|document\.cookie|indexedDB/, file);
  }
  const html = read('contact.html');
  assert.match(html, /form-action 'none'/, 'the page cannot submit a form anywhere');
  assert.doesNotMatch(html, /<form[^>]*\saction=/i);
});

// ===========================================================================================
// Page numbers under a long list
// ===========================================================================================

test('page numbers: always the same number of slots, the first, the last and the page you are on', () => {
  for (let count = 1; count <= 60; count++) {
    for (let page = 1; page <= count; page++) {
      const w = pageWindow(page, count);
      const numbers = w.filter((x) => x !== 'gap');
      const tag = `page ${page} of ${count}: ${w.join(' ')}`;
      assert.equal(w.length, Math.min(count, 7), tag);
      assert.equal(numbers[0], 1, tag);
      assert.equal(numbers.at(-1), count, tag);
      assert.ok(numbers.includes(page), tag);
      assert.deepEqual(numbers, [...new Set(numbers)].sort((a, b) => a - b), tag);
      assert.ok(!w.some((x, i) => x === 'gap' && w[i + 1] === 'gap'), tag);
      // A gap that hides one page would be a number instead.
      w.forEach((x, i) => {
        if (x === 'gap') assert.ok(w[i + 1] - w[i - 1] >= 3, tag);
      });
    }
  }
  assert.deepEqual(pageWindow(1, 347), [1, 2, 3, 4, 5, 'gap', 347]);
  assert.deepEqual(pageWindow(5, 347), [1, 'gap', 4, 5, 6, 'gap', 347]);
  assert.deepEqual(pageWindow(347, 347), [1, 'gap', 343, 344, 345, 346, 347]);
  assert.deepEqual(pageWindow(1, 1), [1]);
});

test('how many pages, and which one a page address asks for', () => {
  assert.equal(pageCount(0, 25), 1);
  assert.equal(pageCount(25, 25), 1);
  assert.equal(pageCount(26, 25), 2);
  assert.equal(pageCount(6944, 25), 278);
  assert.equal(pageCount(6944, 100), 70);
  assert.equal(pageFromParam('3'), 3);
  assert.equal(pageFromParam('500', 21), 21);
  for (const bad of [undefined, null, '', 'abc', '0', '-1', '1.5', '1e3', '999999', '3 ', ' 3', '٣']) assert.equal(pageFromParam(bad, 21), 1, String(bad));
  assert.deepEqual(PAGE_SIZES, [25, 50, 100]);
  assert.equal(sizeFromParam('50'), 50);
  assert.equal(sizeFromParam('100'), 100);
  for (const bad of [undefined, '', '7', '0', '-25', '25.5', 'abc', '1000000', '0x32']) assert.equal(sizeFromParam(bad), 25, String(bad));
});

// ===========================================================================================
// Life moments
// ===========================================================================================

const deals = checkDealsFile(JSON.parse(read('data/deals.json')), '2000-01-01').deals;

test('the life moments are in Chris\'s order with his names, and each one has deals behind it', () => {
  assert.deepEqual(MOMENTS.map((m) => m.key), ['pcs', 'deploying', 'marriage', 'family', 'out', 'school']);
  const label = Object.fromEntries(MOMENTS.map((m) => [m.key, m.label]));
  assert.equal(label.marriage, 'Getting married');
  assert.equal(label.family, 'Starting a family');
  assert.ok(!MOMENTS.some((m) => /new baby/i.test(m.label)), '"New baby" was renamed');
  assert.deepEqual(momentsWithDeals(deals).map((m) => m.key), MOMENTS.map((m) => m.key));
  for (const m of MOMENTS) assert.ok(dealsForMoment(deals, m).length >= MIN_MOMENT_DEALS, m.key);
});

test('the deals the app added words for are in the moments they were meant for', () => {
  const by = (key) => new Set(dealsForMoment(deals, MOMENTS.find((m) => m.key === key)).map((d) => d.id));
  const marriage = by('marriage');
  const family = by('family');
  for (const id of ['AFP-1858', 'AFP-7958']) if (deals.some((d) => d.id === id)) assert.ok(marriage.has(id), `${id} is a wedding deal`);
  for (const id of ['AFP-0448', 'AFP-0712']) if (deals.some((d) => d.id === id)) assert.ok(family.has(id), `${id} helps a new family`);
});

// ===========================================================================================
// "Good to know": our own research remarks are never shown
// ===========================================================================================

test('"Good to know" hides our own research remarks and keeps what people need (the same rules as the app)', () => {
  // The notes column of the master sheet also holds our own research remarks ("Read live Dec 18, 2026 in the built-in browser",
  // "so active duty is Yes and the rest Unknown", "its own row"). publicNotes (assets/deals-lib.js, the app's code) hides them and
  // keeps terms, who qualifies, legal notes, and dates. Chris (Dec 26): the website must match the app.
  const hidden = [
    ['Read live Dec 18, 2026 in the built-in browser (no saved-copy marker).', null],
    ['Read twice live Dec 19 with the page reader. The page footer reads 2026. Online only, so no map pin.', null],
    ['Valid through March (last updated Nov 6, 2026).', 'Valid through March.'],
    ["Active duty and veterans are named, so those are Yes; Guard and reserve aren't named, so they're Unknown.", null],
    ['Same discount as the sister company (AFP-0199). Offer ends Jan 31.', 'Same discount as the sister company. Offer ends Jan 31.'],
    ['Judgment call for Chris: keep the row or drop it?', null],
    ['Useful fact; FLAG FOR CHRIS: merge? Another fact.', 'Useful fact. Another fact.'],
    ['Valid for active duty only; Read live Dec 18, 2026 in the built-in browser.', 'Valid for active duty only.'],
    ['Open to U.S. citizens only. Read live Dec 18, 2026 in the built-in browser.', 'Open to U.S. citizens only.'],
    ['Recheck in January 2027. Look again after the Jan 8 retreat.', null],
    ['Upgraded from Needs review.', null],
    ['EFMP', null],
    // The scout's and the reader's own steps (the app's check version 3; Dec 26: AFP-4052, 4115, 4116, 4703, 5663, 5528, 6259, 6256, 3096).
    ["The scout's first lead was a 2019 news article. Only the speedway is covered here, not the other tracks.", 'Only the speedway is covered here, not the other tracks.'],
    ["The scout first saw only the home page's teaser with no amount. The page names military and veterans.", 'The page names military and veterans.'],
    ["This is not the scout's Uniqueness Bella Stone Surfaces (a different company in Virginia). The street address is printed on the page.", 'The street address is printed on the page.'],
    ['The offer sits in a collapsed panel on the FAQs page; I opened the panel in the browser to read it. A valid military ID is named.', 'The offer sits in a collapsed panel on the FAQs page. A valid military ID is named.'],
    ['The page has no text of its own: its only content is the banner image, which I read from a screenshot, and the home page repeats the offer.', null],
    ['The pages name only active duty; drop it if bars with kitchens are out.', 'The pages name only active duty.'],
    ['Free rides on Veterans Day are seasonal and left out (see the seasonal rechecks).', 'Free rides on Veterans Day are seasonal and left out.'],
  ];
  for (const [sheet, shown] of hidden) assert.equal(publicNotes(sheet).kept, shown, sheet);
  // A remark that has a percent in it goes only when the deal says that percent itself; otherwise the figure stays (see the next test).
  const scoutNote = 'The scout first found a 2021 Keeper blog post that said 30%; the current ID.me page says 40%, so this row uses the current page.';
  assert.equal(publicNotes(scoutNote, 'Military discount of 30% or 40%').kept, null);
  assert.equal(publicNotes(scoutNote).kept, 'The current ID.me page says 40%.', 'a figure the deal does not say is not lost');
  const kept = [
    "Check the provider's license with your state board.",
    'Offer valid Dec 1, 2026 to Jan 15, 2027. Cannot be combined with other offers.',
    'Excludes sale items; limit one per customer.',
    'Front row seats are excluded. Tickets sell out two days in a row.',
    'U.S. military ID required. Dec. 5 is the last day.',
    'Military legal offices warn that copying a military ID card is against federal law (18 U.S.C. 701).',
    'Appointments after 6:30 PM cost more ($55).',
    'The page says "Military discount. Show ID." at checkout.',
    // Words that look like the scout's or the reader's steps but are about the deal.
    'Boy Scout and Girl Scout troops get the same rate.',
    'Eagle Scout families can use the discount too.',
    'The Scout Mountain ski area is nearby.',
    'Take I-95 to exit 12; the shop is on the left.',
  ];
  for (const text of kept) assert.equal(publicNotes(text).kept, text, text);
  // Hiding is done once: a cleaned note comes out the same.
  for (const [sheet] of hidden) {
    const once = publicNotes(sheet).kept;
    if (once) assert.equal(publicNotes(once).kept, once, sheet);
  }
});

test('a price or percent the deal does not say anywhere else is never hidden with a remark', () => {
  const list = 'Its Booksy page lists Military at $30 next to Haircut at $35.';
  assert.equal(publicNotes(list, 'Military haircut $30').kept, list, 'the regular price is not in the deal, so the note stays');
  assert.equal(publicNotes(list, 'Military haircut $30, regular $35').kept, null, 'the deal says both prices, so the note adds nothing');
  assert.equal(publicNotes('Read live Dec 18, 2026 in the built-in browser. Regular price is $45.', 'Military price $30').kept, 'Regular price is $45.');
  // A price that belongs to something else (a public sale banner) stays hidden with its remark.
  assert.equal(publicNotes('Read live Dec 18. The page banner shows a public 20% off site-wide offer, which is not part of this row.', '10% off for military').kept, null);
});

test('"Good to know" also hides the newer research wording (the app\'s Dec 27 filter) and still keeps what people need', () => {
  // The app's filter was widened after a read of the whole Deals tab (9,122 deals): about 2,200 deals added since the Dec 24
  // list use wording the Dec 26 filter did not know ("Read it again in January", what a barber's booking page listed). The
  // website uses the same code, pasted from the app's public-notes.js, so it answers exactly as the app does.
  const hidden = [
    ['Read it again in January.', null],
    ['Valid for active duty only. Read it again in January.', 'Valid for active duty only.'],
    ['Valid for active duty only; read the page again in spring 2027.', 'Valid for active duty only.'],
    ['Offer ends Jan 31. Nothing was submitted or contacted, and no account was created.', 'Offer ends Jan 31.'],
    ['No form was submitted. Offer valid for veterans.', 'Offer valid for veterans.'],
    ['The page shows no edit date; the offer runs through March.', 'The offer runs through March.'],
    ['Active duty Yes (all branches, all ranks); veterans need a VA card.', 'Veterans need a VA card.'],
    ['Valid at every location. Scope Nationwide: the offer is the same everywhere.', 'Valid at every location.'],
    ['Checked by hand because the webstore blocks automated readers.', null],
    ['Law text read: the statute covers veterans.', null],
    // What was looked up on a barber's booking page.
    ['The shop lists no website on Booksy.', null],
    ['Booksy pages for this shop list 14 barbers, one per barber.', null],
    ['Show your military ID at the chair. The page lists 14 barbers.', 'Show your military ID at the chair.'],
    ['Its mobile tag says the barber travels; the prices here are the list prices.', null],
  ];
  for (const [sheet, shown] of hidden) assert.equal(publicNotes(sheet).kept, shown, sheet);
  // A shop's own temporary Booksy promotion is not the military price: it goes, with its percent, and the rest of the note stays.
  const promo = 'A Booksy promotion showed up to 10% off when checked, which is temporary. Bring your military ID.';
  assert.equal(publicNotes(promo, 'Military haircut $30').kept, 'Bring your military ID.');
  assert.equal(publicNotes('A Booksy promotion showed up to 10% off when checked, which is temporary.', 'Military haircut $30').kept, null);
  // Wording that only looks like a research remark is about the deal and stays.
  const kept = [
    'Valid ID required. Read the terms again before you sign.',
    'The scope of the offer covers all store locations.',
    'Show your military ID. The shop lists its hours on the door.',
    'Active duty and veterans get 10% off; Guard and Reserve get the same.',
  ];
  for (const text of kept) assert.equal(publicNotes(text).kept, text, text);
  // Hiding is done once: a cleaned note comes out the same.
  for (const [sheet] of hidden) {
    const once = publicNotes(sheet).kept;
    if (once) assert.equal(publicNotes(once).kept, once, sheet);
  }
});

test('every page reads deals through parseDeal, so research remarks never reach a "Good to know" box', () => {
  const raw = JSON.parse(read('data/deals.json')).deals[0];
  assert.equal(parseDeal({ ...raw, notes: 'Read live Dec 18, 2026 in the built-in browser.' }).notes, null, 'nothing left, so no box');
  assert.equal(parseDeal({ ...raw, notes: 'Valid for active duty only; Read live Dec 18, 2026 in the built-in browser.' }).notes, 'Valid for active duty only.');
  assert.equal(parseDeal({ ...raw, notes: 'Cannot be combined with other offers.' }).notes, 'Cannot be combined with other offers.');
  // The one place a note is drawn.
  assert.ok(read('assets/deal-card.js').includes("if (deal.notes) box.append(heading('Good to know')"), 'the box is drawn only when a note is left');
});

test('no research remark is left in the notes of the real deal list as the site shows it', () => {
  const telltale = [/built-in browser/i, /\bRead live\b/, /for Chris/, /FLAG FOR/, /AFP-\d{4}/, /page reader|page fetch tool|deal scout/i, /saved[- ]cop(?:y|ies)/i, /master sheet/i, /\bthe scout\b/, /\bI opened the\b/, /read from a screenshot/i, /seasonal rechecks/i,
    // The newer wording (the app's Dec 27 filter).
    /\bread (?:it|the page|the site) again\b/i, /nothing was submitted/i, /\bno (?:edit|update) date/i, /lists no website on/i, /Booksy promotion showed/i, /\bScope (?:Nationwide|Regional|Local|State|Online|Worldwide)\b/];
  let withNotes = 0;
  for (const d of deals) {
    if (!d.notes) continue;
    withNotes++;
    for (const re of telltale) assert.equal(re.test(d.notes), false, `${d.id} still shows a research remark (${re}): ${d.notes.slice(0, 120)}`);
  }
  assert.ok(withNotes > 3000, `only ${withNotes} deals have a note left; the filter may be hiding too much`);
});

// ===========================================================================================
// "Nationwide first": the order the Deals and Free lists open in (the app's byReach)
// ===========================================================================================

const reachToday = '2026-12-26';
const reachIds = (list) => list.map((d) => d.id);
const reachNames = (list) => list.map((d) => d.name);
const madeDeal = (id, name, scope, extra = {}) => ({ ...deals[0], id, name, scope, expires: null, status: 'live', ...extra });
// Scrambled on purpose: names in no order, scopes mixed, two deals that have ended, one with no scope.
const MIXED = [
  madeDeal('T-01', 'Zulu Grill', 'Local'),
  madeDeal('T-02', 'Alpha Boots', 'Local'),
  madeDeal('T-03', 'Mike Motors', 'Nationwide'),
  madeDeal('T-04', 'Bravo Burgers', 'Regional'),
  madeDeal('T-05', 'Echo Electronics', 'Nationwide'),
  madeDeal('T-06', 'Texas: free license', 'Regional'),
  madeDeal('T-07', 'Delta Dental', null),
  madeDeal('T-08', 'Charlie Coffee', 'Nationwide'),
  madeDeal('T-09', 'Old Nationwide', 'Nationwide', { expires: '2020-01-01' }),
  madeDeal('T-10', 'Old Local', 'Local', { expires: '2020-01-01' }),
  madeDeal('T-11', 'Ski Pass (bought online)', 'Local', { where: 'Online' }),
  madeDeal('T-12', 'Online Shop', 'Nationwide', { where: 'Online' }),
];

test('reach comes from the scope column: Nationwide, Regional, Local, and a blank counts as Regional', () => {
  assert.equal(reachOf({ scope: 'Nationwide' }), 'nationwide');
  assert.equal(reachOf({ scope: 'Regional' }), 'regional');
  assert.equal(reachOf({ scope: 'Local' }), 'local');
  assert.equal(reachOf({ scope: null }), 'regional');
  assert.deepEqual(REACH_TITLES, { nationwide: 'NATIONWIDE', regional: 'REGIONAL', local: 'LOCAL' });
  // A Local deal that is bought online (a ski pass, theme park tickets) is still tied to one place: it stays Local.
  assert.equal(reachOf(madeDeal('T-X', 'Ski Pass', 'Local', { where: 'Online' })), 'local');
  assert.equal(reachOf(madeDeal('T-Y', 'Chain', 'Nationwide', { where: 'In store' })), 'nationwide');
  // The real list has all three, and nothing else.
  assert.deepEqual([...new Set(deals.map((d) => d.scope))].sort(), ['Local', 'Nationwide', 'Regional']);
});

test('Nationwide first: Nationwide, then Regional, then Local, A to Z inside each, ended deals last', () => {
  const sorted = sortByReach(MIXED, reachToday);
  assert.deepEqual(reachNames(sorted), [
    'Charlie Coffee', 'Echo Electronics', 'Mike Motors', 'Online Shop', // Nationwide
    'Bravo Burgers', 'Delta Dental', 'Texas: free license', // Regional, with the one that has no scope
    'Alpha Boots', 'Ski Pass (bought online)', 'Zulu Grill', // Local
    'Old Nationwide', 'Old Local', // ended: last, still in reach order
  ]);
  // Nothing is lost or doubled, and the list that was passed in is not changed.
  assert.deepEqual(new Set(reachIds(sorted)), new Set(reachIds(MIXED)));
  assert.equal(sorted.length, MIXED.length);
  assert.equal(MIXED[0].id, 'T-01');
});

test('byReach only moves deals between groups: each group keeps the A to Z order, and the whole list agrees', () => {
  const az = sortDeals(MIXED, reachToday);
  const moved = byReach(az, reachToday);
  assert.deepEqual(reachIds(moved), reachIds(sortByReach(MIXED, reachToday)));
  for (const group of ['nationwide', 'regional', 'local']) {
    const inAz = az.filter((d) => reachOf(d) === group && d.expires === null);
    const inMoved = moved.filter((d) => reachOf(d) === group && d.expires === null);
    assert.deepEqual(reachIds(inMoved), reachIds(inAz), group);
  }
  // On the whole real list too: one pass over the A to Z list gives the same as taking the groups one by one.
  const all = sortDeals(filterDeals(deals, EMPTY_FILTERS, reachToday), reachToday);
  const expected = ['Nationwide', 'Regional', 'Local'].flatMap((scope) => all.filter((d) => d.scope === scope));
  assert.equal(expected.length, all.length, 'every deal has a scope');
  assert.deepEqual(reachIds(byReach(all, reachToday)), reachIds(expected));
});

test('the first screen holds deals anyone can use', () => {
  const shown = sortByReach(filterDeals(deals, EMPTY_FILTERS, reachToday), reachToday);
  const nationwide = shown.filter((d) => d.scope === 'Nationwide').length;
  assert.ok(nationwide > 100, 'the list has plenty of nationwide deals');
  assert.ok(shown.slice(0, nationwide).every((d) => d.scope === 'Nationwide'));
  assert.ok(shown.slice(nationwide).every((d) => d.scope !== 'Nationwide'));
  assert.ok(shown.slice(0, 60).every((d) => d.scope === 'Nationwide'));
  // It is the same deals as plain A to Z, in another order.
  const az = sortDeals(filterDeals(deals, EMPTY_FILTERS, reachToday), reachToday);
  assert.deepEqual(new Set(reachIds(shown)), new Set(reachIds(az)));
  assert.notDeepEqual(reachIds(shown), reachIds(az));
});

test('titles: one above the first deal of each group, none for a list that is one group', () => {
  const sorted = sortByReach(MIXED.filter((d) => d.expires === null), reachToday);
  const starts = reachStarts(sorted);
  // The first deal of each group, in order.
  const firsts = ['nationwide', 'regional', 'local'].map((g) => sorted.find((d) => reachOf(d) === g).id);
  assert.deepEqual([...starts.keys()], firsts);
  assert.deepEqual([...starts.values()], ['nationwide', 'regional', 'local']);
  // Only two groups present: two titles. Only one: none, there is nothing to tell apart.
  const twoGroups = sortByReach(MIXED.filter((d) => d.expires === null && d.scope !== 'Regional' && d.scope !== null), reachToday);
  assert.deepEqual([...reachStarts(twoGroups).values()], ['nationwide', 'local']);
  assert.equal(reachStarts(sorted.filter((d) => d.scope === 'Local')), null);
  assert.equal(reachStarts([]), null);
});

test('paid links never change the order, and the code that orders deals reads only the scope, the end date and the name', () => {
  const before = reachIds(sortByReach(MIXED, reachToday));
  const flipped = MIXED.map((d, i) => ({ ...d, affiliateUrl: i % 2 ? null : `https://aff.example.com/${d.id}` }));
  assert.deepEqual(reachIds(sortByReach(flipped, reachToday)), before);
  const all = reachIds(sortByReach(deals, reachToday));
  const paid = deals.map((d, i) => ({ ...d, affiliateUrl: i % 3 ? d.affiliateUrl : `https://aff.example.com/${d.id}` }));
  assert.deepEqual(reachIds(sortByReach(paid, reachToday)), all);
  // The ordering code: from the group titles to the next function. Comments are left out of what is checked.
  const lib = read('assets/deals-lib.js').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const block = lib.slice(lib.indexOf('export const REACH_TITLES'), lib.indexOf('export function categoriesOf'));
  assert.ok(block.includes('export function reachStarts') && block.includes('export function byReach'), 'found the block');
  assert.doesNotMatch(block, /affiliate|\.where\b|\.category\b|\.summary\b|\.details\b|discountOf|isFree|\.keywords\b/);
});

test('Most % off and Most $ off break a tie by the standard order, so a deal anyone can use comes first', () => {
  const list = [
    madeDeal('T-21', 'Aaa Local Shoes', 'Local', { summary: '20% off shoes' }),
    madeDeal('T-22', 'Zzz Big Shoes', 'Nationwide', { summary: '20% off shoes' }),
    madeDeal('T-23', 'Mmm Regional Shoes', 'Regional', { summary: '20% off shoes' }),
    madeDeal('T-24', 'Bbb Local Museum', 'Local', { summary: 'Free admission' }),
    madeDeal('T-25', 'Yyy Big Museum', 'Nationwide', { summary: 'Free admission' }),
    madeDeal('T-26', 'Aaa Local Car', 'Local', { summary: '$500 off a car' }),
    madeDeal('T-27', 'Zzz Big Car', 'Nationwide', { summary: '$500 off a car' }),
  ];
  const standard = sortByReach(list, reachToday);
  const pct = rankDeals(standard, 'percent', reachToday);
  assert.deepEqual(reachNames(pct.map((r) => r.deal)), [
    'Zzz Big Shoes', 'Mmm Regional Shoes', 'Aaa Local Shoes', // 20% off: the same number, so the standard order
    'Yyy Big Museum', 'Zzz Big Car', 'Aaa Local Car', 'Bbb Local Museum', // everything else, in the standard order
  ]);
  const usd = rankDeals(standard, 'dollars', reachToday);
  assert.deepEqual(reachNames(usd.map((r) => r.deal)).slice(0, 2), ['Zzz Big Car', 'Aaa Local Car']);
});

test('Deals: Nationwide first is the default, A to Z is its own choice, a search keeps best match', () => {
  const src = read('assets/deals.js');
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.match(code, /const SORTS = \['standard', 'az', 'percent', 'dollars'\];/);
  assert.match(code, /let sort = 'standard';/);
  // Browsing starts from A to Z; the groups are moved together in one pass; the discount sorts start from that same order.
  assert.match(code, /if \(!search\) az = sortDeals\(filtered, today\);/);
  assert.match(code, /if \(sort === 'az' && az\) return \{ list: az, search, starts: null \};/);
  assert.match(code, /if \(az\) standard = byReach\(az, today\);/);
  assert.match(code, /starts: az \? reachTitles\(standard\) : null/);
  assert.match(code, /rankDeals\(standard, sort, today\)/);
  // The first choice reads "Best match" while searching and "Nationwide first" otherwise; A to Z is not offered while searching.
  assert.match(code, /searching \? 'Best match' : 'Nationwide first'/);
  assert.match(code, /els\.sortAz\.hidden = searching;/);
  assert.match(code, /r\.value === \(searching && sort === 'az' \? 'standard' : sort\)/);
  // A life moment and Ending soon stay as they were: A to Z, no reach titles.
  const compute = code.slice(code.indexOf('function compute(search)'), code.indexOf('const filtered = filterDeals(deals, filters, today);'));
  assert.ok(compute.includes('sortDeals(') && compute.includes("view.kind === 'ending'"), 'found the moment and ending branches');
  assert.doesNotMatch(compute, /byReach|sortByReach|reachTitles/);
  // The page: the four choices in this order, with the words and the hints of the app.
  const html = read('deals.html');
  const values = [...html.matchAll(/<input type="radio" name="sort" value="([a-z]+)"/g)].map((m) => m[1]);
  assert.deepEqual(values, ['standard', 'az', 'percent', 'dollars']);
  assert.match(html, /<span id="sort-standard">Nationwide first<\/span>/);
  assert.match(html, /<span>A to Z<\/span>/);
  assert.match(html, /id="sort-standard-hint">Nationwide deals first, then regional, then local, A to Z in each\.<\/p>/);
  assert.match(html, /id="sort-az-hint">Every deal in alphabetical order\.<\/p>/);
});

test('Free uses the same order and titles; Saved stays A to Z; the group words match the app', () => {
  const free = read('assets/free.js').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.match(free, /filterDeals\(deals, \{ \.\.\.EMPTY_FILTERS, statuses: who\.statuses, freeOnly: true/);
  assert.match(free, /sortByReach\(free, today\)/);
  assert.match(free, /groupStarts = reachTitles\(list\);/);
  assert.match(free, /level: groupStarts \? 4 : 3,/);
  const saved = read('assets/saved.js').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.match(saved, /sortDeals\(/);
  assert.doesNotMatch(saved, /byReach|sortByReach|reachTitles/);
  // The page's group titles are plain words (the style sheet draws them in capitals); they are the app's words.
  const browse = read('assets/browse.js');
  const words = Object.fromEntries([...browse.slice(browse.indexOf('export const REACH_WORDS')).split('};')[0].matchAll(/(\w+): '([^']+)'/g)].map((m) => [m[1], m[2]]));
  assert.deepEqual(Object.keys(words).sort(), Object.keys(REACH_TITLES).sort());
  for (const [group, title] of Object.entries(REACH_TITLES)) assert.equal(words[group].toUpperCase(), title);
  assert.match(read('assets/style.css'), /\.group-title[^{}]*\{[^}]*text-transform:uppercase/);
});

test('the Free page has a search box like Home\u2019s that searches only free perks and shows nothing loose', () => {
  const html = read('free.html');
  // At the top, above "Showing": the same box as Home's and the Deals page's.
  assert.ok(html.indexOf('id="search-box"') > 0 && html.indexOf('id="search-box"') < html.indexOf('id="status-slot"'), 'the search box comes before "Showing"');
  assert.match(html, /<div class="search" id="search-box" role="search">/);
  assert.match(html, /<label for="q" class="visually-hidden">Search free perks<\/label>/);
  assert.match(html, /placeholder="Search free perks, like museum"/);
  // The search runs in the Deals page's worker, so the page's policy has to allow workers like the Deals page does.
  assert.match(html, /worker-src 'self';/);
  const free = read('assets/free.js').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  // The big search file loads only when the box is first used, so people who just browse never download it.
  assert.match(free, /import\('\.\/search-client\.js'\)/);
  assert.doesNotMatch(free, /^import [^\n]*search-client/m);
  // The search only puts deals in order: its answer is matched against the free list, so nothing that is not free can show.
  assert.match(free, /const ok = new Map\(free\.map\(\(d\) => \[d\.id, d\]\)\);/);
  assert.match(free, /list = found\.ids\.map\(\(id\) => ok\.get\(id\)\)\.filter\(Boolean\);/);
  // Nothing close: no deals and no suggestions, one line and a link that searches every deal for the same words and groups.
  assert.match(free, /'No free perks match that\. ', el\('a', \{ href: pageLink\('\/deals\.html', who, \{ q \}\) \}, 'Search all deals'\)/);
  // The words live in the page address, like the Deals page.
  assert.match(free, /if \(query\.trim\(\)\) p\.set\('q', query\.trim\(\)\);/);
});

test('Near Me: every category button is an on/off switch, none on is an empty map with one line, and narrow screens get a Military Places button', () => {
  const html = read('near.html');
  const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const near = strip(read('assets/near.js'));
  const box = strip(read('assets/places-box.js'));
  const css = read('assets/style.css');
  // The row: "All" then the categories A to Z, each one a switch, and they all start on (once, when the store list arrives).
  assert.match(html, /<p class="near-pick-title" id="cats-title">Show on the map<\/p>/);
  assert.match(near, /if \(!switchesStarted\) \{\s*switchesStarted = true;\s*for \(const g of shownGroups\) on\.add\(g\.key\);/);
  assert.match(near, /else if \(on\.has\(group\)\) on\.delete\(group\);\s*else on\.add\(group\);/);
  // "All" is on while every one is; pressing it turns them all on, or all off when they already are.
  assert.match(near, /const allOn = \(\) => shownGroups\.length > 0 && shownGroups\.every\(\(g\) => on\.has\(g\.key\)\);/);
  assert.match(near, /if \(allOn\(\)\) on\.clear\(\);\s*else for \(const g of shownGroups\) on\.add\(g\.key\);/);
  // A chain with no category group has no button: it shows while every button is on. Nothing else shows for a button that is off.
  assert.match(near, /return brandGroup\[b\] === null \? allOn\(\) : on\.has\(brandGroup\[b\]\);/);
  // With none on: no stores on the map, no list or count, and one line.
  assert.match(html, /<p class="near-hint" id="pick-hint" hidden>Pick a category to see places\.<\/p>/);
  assert.match(near, /const none = !on\.size;/);
  assert.match(near, /els\.pickHint\.hidden = !\(loadState === 'done' && !noMatch && !on\.size && !places\.isOpen\(\)\);/);
  // Below 960 px (where the page goes to two columns) the box has no header, and a "Military Places" button in the row opens it
  // with every group on; on a wide screen the box sits beside the map with its own header, as before.
  assert.match(near, /const military = places\.isAvailable\(\) && !twoColumns\.matches;/);
  assert.match(near, /tile\(\{ 'data-mil': '' \}, icon\('gov', 'pic'\), 'Military Places'\)/);
  assert.match(near, /places\.setOpen\(!places\.isOpen\(\), true\);/);
  assert.match(near, /matchMedia\('\(min-width: 960px\)'\)/);
  assert.match(css, /@media \(min-width:960px\)\{\s*\.near-grid\{display:grid/);
  assert.match(css, /@media \(max-width:959\.98px\)\{\s*\.pl-h\{display:none\}\s*\.pl-closed\{display:none\}\s*\}/);
  assert.match(box, /function setOpen\(next, allGroups = false\)/);
  assert.match(box, /else if \(allGroups && !picked\.length\) \{\s*if \(data\) picked = groups\(\)\.map\(\(g\) => g\.key\);\s*else pickAllOnLoad = true;/);
  // The header toggle still opens it with no group on, as before.
  assert.match(box, /case 'toggle':\s*setOpen\(!open\);/);
});

test('the life moment buttons on the home page say what the rules file says', () => {
  // The home page's buttons are plain HTML (so they show before any script runs); the rules file is generated from the
  // app. If the two drift apart, a person sees one name on the home page and another on the Deals page.
  const html = read('index.html');
  const buttons = [...html.matchAll(/<a class="moment"[^>]*data-moment="([a-z]+)"[^>]*>([\s\S]*?)<\/a>/g)];
  // One pass, so a text like "&amp;quot;" is read once (as "&quot;") and never twice.
  const entities = { rsquo: '’', amp: '&', quot: '"' };
  const decode = (t) => t.replace(/&(rsquo|amp|quot);/g, (_, name) => entities[name]);
  assert.deepEqual(buttons.map((b) => b[1]), MOMENTS.map((m) => m.key), 'same buttons in the same order');
  for (const [tag, key, inner] of buttons) {
    const moment = MOMENTS.find((m) => m.key === key);
    const title = tag.match(/title="([^"]*)"/);
    assert.ok(title, `${key} has a hint`);
    assert.equal(decode(title[1]), moment.hint, `${key} hint`);
    const label = inner.match(/<span>([^<]*)<\/span>/);
    assert.equal(decode(label[1]), moment.label, `${key} label`);
  }
});

test('the eight category buttons on the home page say what the rules file says, in A to Z order, and the money group is "Benefits & Aid"', async () => {
  // Same reason as the life moment buttons: the home page's tiles are plain HTML, the Deals page and Near Me build theirs from the
  // rules file (generated from the app). Chris picked "Benefits & Aid" on Dec 26 (it was "Money & Benefits"); the group's key stays
  // 'money', so a shared link like deals.html?group=money keeps working.
  const html = read('index.html');
  const tiles = [...html.matchAll(/<a class="tile" href="\/deals\.html\?group=([A-Za-z]+)"[^>]*>([\s\S]*?)<\/a>/g)];
  // One pass, the same way as the life moment test above.
  const entities = { rsquo: '’', amp: '&', quot: '"' };
  const decode = (t) => t.replace(/&(rsquo|amp|quot);/g, (_, name) => entities[name]);
  // Chris (Dec 29): "alphabetize the categories". The rules file keeps the app's order; every button row on the site uses assets/category-order.js.
  const { CATEGORIES_A_TO_Z } = await import('../../assets/category-order.js');
  assert.deepEqual(tiles.map((t) => t[1]), CATEGORIES_A_TO_Z.map((g) => g.key), 'same tiles in the same order');
  assert.deepEqual(
    CATEGORIES_A_TO_Z.map((g) => g.label),
    ['Benefits & Aid', 'Family, School & Work', 'Food', 'Fun', 'Health & Fitness', 'Home & Auto', 'Shopping', 'Travel'],
  );
  assert.deepEqual([...CATEGORIES_A_TO_Z.map((g) => g.key)].sort(), CATEGORY_GROUPS.map((g) => g.key).sort(), 'the same eight groups, only the order differs');
  assert.ok(read('assets/deals.js').includes('for (const g of CATEGORIES_A_TO_Z)'), 'the Deals page builds its buttons from the A to Z list');
  assert.ok(read('assets/near.js').includes('CATEGORIES_A_TO_Z.filter'), 'Near Me builds its buttons from the A to Z list');
  for (const [, key, inner] of tiles) {
    const label = inner.match(/<span>([^<]*)<\/span>/);
    assert.equal(decode(label[1]), CATEGORY_GROUPS.find((g) => g.key === key).label, `${key} label`);
  }
  // The names, in the order the app shows them (the app's own test pins the same list).
  assert.deepEqual(
    CATEGORY_GROUPS.map((g) => g.label),
    ['Food', 'Shopping', 'Travel', 'Fun', 'Health & Fitness', 'Home & Auto', 'Benefits & Aid', 'Family, School & Work'],
  );
  assert.equal(CATEGORY_GROUPS.find((g) => g.label === 'Benefits & Aid').key, 'money');
  // The old name is gone from every page and every script that people read.
  for (const file of readdirSync(root).filter((f) => f.endsWith('.html'))) assert.ok(!/Money (&|&amp;|and) Benefits/.test(read(file)), `${file} still says "Money & Benefits"`);
  for (const file of readdirSync(join(root, 'assets')).filter((f) => f.endsWith('.js'))) assert.ok(!/Money (&|&amp;|and) Benefits/.test(read(`assets/${file}`)), `assets/${file} still says "Money & Benefits"`);
});

// ===========================================================================================
// Commas and apostrophes in plain screen text (the app's proofreading pass, Dec 25)
// ===========================================================================================

test('a list in a sentence keeps the comma before "or" once there are three or more', () => {
  assert.equal(orList([]), '');
  assert.equal(orList(['veterans']), 'veterans');
  assert.equal(orList(['veterans', 'retirees']), 'veterans or retirees');
  assert.equal(orList(['active duty', 'veterans', 'retirees']), 'active duty, veterans, or retirees');
  assert.equal(orList(['a', 'b', 'c', 'd']), 'a, b, c, or d');
});

test('the lists in plain screen text keep their commas, and plain text uses the curly apostrophe', () => {
  // Chris (Dec 25): "also check for other grammar errors too like the comma." The legal and disclaimer notes were left for his
  // say-so and changed on Dec 26 (his "yes, do all of it"); the next test pins them.
  const expected = [
    ['index.html', 'Military discounts, veteran benefits, and more, all in one place.'],
    ['index.html', 'plus education, travel, and family support.'],
    ['index.html', 'Ideas, missing deals, and fixes, straight to the creator'],
    ['index.html', 'Affiliate, ambassador, and other disclosures'],
    ['deals.html', 'Every deal, freebie, and perk'],
    ['deals.html', 'Every deal, freebie, and perk in the app, with source links and last-checked dates.'],
    ['deals.html', 'then grants, aid, and payments, then everything else'],
    ['assets/deals.js', "dollarsPaid: 'Grants, aid, and payments'"],
    ['free.html', 'Free items, services, admission, and benefits for every group on this site.'],
    ['assets/free.js', 'Free items, services, admission, and benefits'],
    ['contact.html', 'a missing deal, or a fix'],
    ['assets/contact.js', 'any SSN, DoD ID, or other personal numbers'],
    ['assets/mail-form.js', 'retirees, spouses, or family'],
    ['assets/deal-card.js', 'Copies the business, the deal, and a link to it'],
    ['assets/near.js', '09, 340, or 962 to 966 are for APO, FPO, and DPO military mail'],
    ['saved.html', 'choose &ldquo;I used this,&rdquo; and enter how much you saved'],
  ];
  for (const [file, text] of expected) assert.ok(read(file).includes(text), `${file} should say: ${text}`);
  // The same words in the same place are what the app says.
  assert.equal(read('assets/free.js').includes('admission and benefits'), false);
  for (const file of ['contact.js', 'deal-card.js', 'savings-dialog.js']) {
    const code = read(`assets/${file}`).split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
    assert.equal(/[A-Za-z]\\?'(t|s|re|ve|ll|d|m)\b/.test(code.replace(/'[^'\n]*'/g, '""')), false, `${file} has a straight apostrophe in screen text`);
  }
});

test('the legal and privacy wording: commas in lists, "state" beside city and ZIP code, "Near Me", curly apostrophes', () => {
  // Chris (Dec 26): "yes, do all of it" to the legal and privacy wording cleanup, on the website and in the app. The meaning did
  // not change. The sentences the app says too (src/constants/site.ts and about.tsx there) must read the same on both sides:
  // change both or neither.
  const pages = readdirSync(root).filter((f) => f.endsWith('.html'));
  assert.equal(pages.length, 12);
  // The words a page shows: a plain walk over the text that steps past tags, comments, scripts, and styles (not a security filter).
  const plain = (file) => {
    const html = read(file);
    const lower = html.toLowerCase();
    let text = '';
    let i = 0;
    while (i < html.length) {
      if (html[i] !== '<') {
        text += html[i++];
        continue;
      }
      text += ' ';
      if (html.startsWith('<!--', i)) {
        const end = html.indexOf('-->', i);
        i = end === -1 ? html.length : end + 3;
        continue;
      }
      const rawName = ['script', 'style'].find((name) => lower.startsWith(`<${name}`, i));
      const end = html.indexOf('>', i);
      i = end === -1 ? html.length : end + 1;
      if (rawName) {
        const close = lower.indexOf(`</${rawName}`, i);
        const closeEnd = close === -1 ? -1 : html.indexOf('>', close);
        i = closeEnd === -1 ? html.length : closeEnd + 1;
      }
    }
    return text.replace(/\s+/g, ' ');
  };
  for (const page of pages) {
    // The notice in the footer of every page, the name of the map tab, and the apostrophe are written one way.
    assert.ok(read(page).includes('not legal, financial, tax, medical, or official benefits advice'), `${page}: footer notice`);
    assert.equal(read(page).includes('Near me'), false, `${page} writes "Near me"; the tab is "Near Me"`);
    assert.equal(/[A-Za-z]'[A-Za-z]/.test(plain(page)), false, `${page} has a straight apostrophe in plain text`);
  }
  // Word for word what the app says (the app's side is pinned in its own tests).
  const shared = [
    ['assets/deal-card.js', 'Armed Forces Perks is independent and not affiliated with the VA, the DoD, or any branch of the military.'],
    ['assets/deal-card.js', 'This is general information, not legal, financial, tax, medical, or official benefits advice.'],
    ['assets/deal-card.js', 'Financial or insurance product. Shown as a plain link to the official site for information only. We do not recommend, compare, or earn money from financial products.'],
    ['sources.html', 'It is independent and not affiliated with the VA, the DoD, or any branch of the military.'],
    ['index.html', 'We don&rsquo;t use official seals, emblems, or logos.'],
    ['index.html', 'Information here is general consumer information, not legal, financial, tax, medical, or official benefits advice. Each business or agency decides who qualifies, so check the official source before you rely on it.'],
    ['index.html', 'military ID, or service records.'],
    ['near.html', 'Some stores may be missing, closed, or in the wrong spot, and some businesses don’t offer the discount at every location.'],
    ['assets/register-dialog.js', 'It is not a coupon, a code, or proof of anything, and the business decides who qualifies. Offers can change, so the cashier’s answer wins.'],
    // Chris (Dec 26): "never" is a promise about the future, so the line says what is true today, on the website and in the app.
    // Chris (Dec 29): it is just him, so "We don't sell your data" became "No data sold".
    ['index.html', 'No ads. No subscription. No account needed. No data sold.'],
  ];
  for (const [file, text] of shared) assert.ok(read(file).includes(text), `${file} should say: ${text}`);
  for (const page of pages) assert.equal(/never sell|never sold|not ever sell/i.test(plain(page)), false, `${page} still promises "never sell"`);
  // Typing a state is named everywhere a city or ZIP code is. Nothing else is collected: the same one small file is asked for.
  for (const page of ['privacy.html', 'near.html', 'delete-account.html', 'disclosures.html', 'terms.html']) {
    assert.equal(/city or ZIP code|city, town or ZIP code|City and ZIP code|a ZIP code or the name/.test(plain(page)), false, `${page} still names only a city or ZIP code`);
  }
  assert.ok(plain('privacy.html').includes('city, ZIP code, or state'));
  assert.ok(plain('near.html').includes('If you search a city, ZIP code, or state instead'));
  // The life moment called "New baby" is now "Starting a family".
  assert.equal(plain('privacy.html').includes('New baby'), false);
  assert.ok(plain('privacy.html').includes('“Starting a family”'));
});

// ===========================================================================================
// "Military places near me": the list file, the words, and what the box may ask for
// ===========================================================================================

const placesSample = () => JSON.parse(read('tools/site-logic/fixtures/military-places-sample.json'));
const placesParsed = () => {
  const d = parseMilitaryPlaces(placesSample());
  assert.ok(d, 'the sample file parses');
  return d;
};
/** A script's source without its comments, so a comment that explains a rule doesn't trip a check. */
const codeOf = (path) =>
  read(path)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');

// Downtown San Diego, and a spot in Kansas that is far from every base in the sample.
const SAN_DIEGO = { lat: 32.7157, lon: -117.1611 };
const KANSAS = { lat: 39, lon: -98 };

test('the sample places file parses: groups, kinds, notes, places and link cards come through', () => {
  const d = placesParsed();
  assert.deepEqual(
    d.groups.map((g) => g.key),
    ['base', 'store', 'va', 'vetgroup'],
  );
  assert.equal(d.places.length, 22);
  assert.equal(d.byId.size, 22);
  assert.equal(d.links.length, 4);
  assert.deepEqual(
    d.storeLinks.map((l) => l.id),
    ['link-nex-store-finder', 'link-exchange-store-finder'],
  );
  assert.deepEqual(d.sectionNotes, ['list-only']);
  assert.equal(d.kinds.get('commissary').group, 'store');
  assert.equal(d.kinds.get('commissary').access.veteran, 'some');
  assert.match(d.notes.get('crisis').text, /988/);
  assert.equal(d.generated, '2026-12-26T21:09Z');
  // A place carries its group from its kind.
  assert.equal(d.byId.get('va-san-diego-vet-center').group, 'va');
  assert.equal(d.byId.get('base-nb-san-diego').group, 'base');
});

test('a missing, empty, newer or oversized places file means no box', () => {
  assert.equal(parseMilitaryPlaces(null), null);
  assert.equal(parseMilitaryPlaces(undefined), null);
  assert.equal(parseMilitaryPlaces('places'), null);
  assert.equal(parseMilitaryPlaces({}), null);
  assert.equal(parseMilitaryPlaces({ ...placesSample(), places: [] }), null);
  assert.equal(parseMilitaryPlaces({ ...placesSample(), groups: [] }), null);
  assert.equal(parseMilitaryPlaces({ ...placesSample(), schema: 2 }), null, 'a file from a newer design is not guessed at');
  assert.equal(parseMilitaryPlaces({ ...placesSample(), generated: 'yesterday' }), null);
  const many = placesSample();
  many.places = Array.from({ length: MAX_PLACE_ROWS + 1 }, (_, i) => ({ ...many.places[0], id: `base-${i}` }));
  assert.equal(parseMilitaryPlaces(many), null);
  // Every row bad is the same as no rows.
  assert.equal(parseMilitaryPlaces({ ...placesSample(), places: [{ id: 'x' }, 'row', null] }), null);
});

test('a bad place row is skipped, never fatal', () => {
  const f = placesSample();
  const good = f.places.find((p) => p.id === 'base-nb-san-diego');
  f.places.push(
    { ...good, id: 'x-http', url: 'http://example.com/a' },
    { ...good, id: 'x-js', url: 'javascript:alert(1)' },
    { ...good, id: 'x-nourl', url: '' },
    { ...good, id: 'x-state', state: 'California' },
    { ...good, id: 'x-kind', kind: 'bunker' },
    { ...good, id: 'x-html', name: '<b>Base</b>' },
    { ...good, id: 'x-email', name: 'Write to me@example.com' },
    { ...good, id: 'x-gun', name: 'Gun Club' },
    { ...good, id: 'x-ammo', city: 'Ammunition Hill' },
    { ...good, id: 'bad id with spaces' },
    { ...good, id: '' },
    { ...good }, // a duplicate id
    'not a row',
    null,
    { ...good, id: 'x-ok', name: 'Fine Place' },
  );
  const d = parseMilitaryPlaces(f);
  assert.equal(d.places.length, 23, 'only the one good new row was added');
  assert.ok(d.byId.has('x-ok'));
});

test('a place keeps working when an optional field is bad: the field is dropped', () => {
  const f = placesSample();
  const good = f.places.find((p) => p.id === 'base-nb-san-diego');
  f.places.push(
    { ...good, id: 'o-phone', phone: '(619) 556-1011', phoneNote: 'ignored without a number' },
    { ...good, id: 'o-pos', lat: 32.1, lon: undefined },
    { ...good, id: 'o-range', lat: 95, lon: -117 },
    { ...good, id: 'o-date', checked: 'last week' },
    { ...good, id: 'o-zip', zip: 'abc' },
    { ...good, id: 'o-deals', alsoDealIds: ['AFP-1077', 'not-a-deal', 'AFP-1077', 7] },
  );
  const d = parseMilitaryPlaces(f);
  assert.equal(d.byId.get('o-phone').phone, '');
  assert.equal(d.byId.get('o-phone').phoneNote, '');
  assert.equal(d.byId.get('o-pos').lat, null, 'a position needs both numbers');
  assert.equal(d.byId.get('o-pos').lon, null);
  assert.equal(d.byId.get('o-range').lat, null);
  assert.equal(d.byId.get('o-date').checked, '');
  assert.equal(d.byId.get('o-zip').zip, '');
  assert.deepEqual(d.byId.get('o-deals').alsoDealIds, ['AFP-1077']);
});

test('place texts are plain: control characters and runs of spaces are cleaned, and notes that are not text are dropped', () => {
  const f = placesSample();
  const good = f.places.find((p) => p.id === 'base-nb-san-diego');
  f.places.push({ ...good, id: 'x-clean', name: '  Fort\u0007  Test\n  Base  ' });
  f.notes.bad = { text: '<s' + 'cript>x</s' + 'cript>', sources: [] };
  f.notes.gun = { text: 'Buy a gun here.', sources: [] };
  f.notes.http = { text: 'Fine text.', sources: ['http://insecure.example.com', 'https://www.va.gov/x'] };
  const d = parseMilitaryPlaces(f);
  assert.equal(d.byId.get('x-clean').name, 'Fort Test Base');
  assert.equal(d.notes.has('bad'), false);
  assert.equal(d.notes.has('gun'), false);
  assert.deepEqual(d.notes.get('http').sources, ['https://www.va.gov/x'], 'only https sources stay');
});

test('a place with no position stays in the list but gets no pin; a position needs both numbers', () => {
  const d = placesParsed();
  assert.equal(d.byId.get('base-camp-parks').lat, null);
  assert.equal(d.byId.get('store-deca-imperial-beach').lat, null);
  assert.equal(d.byId.get('base-nb-san-diego').lat, 32.6785);
  assert.equal(d.byId.get('store-deca-san-diego-nb').lon, -117.1259);
});

test('link cards keep only https links and need a name', () => {
  const f = placesSample();
  f.links.push(
    { id: 'link-bad-url', name: 'Bad', org: 'x', url: 'http://example.com' },
    { id: 'link-no-name', name: '', org: 'x', url: 'https://example.com' },
    { id: 'link-gun', name: 'Find a gun range', org: 'x', url: 'https://example.com' },
    { id: 'link-ok', name: 'Good', org: 'Org', url: 'https://example.com/finder', dealIds: ['AFP-0001', 'nope'] },
  );
  const d = parseMilitaryPlaces(f);
  assert.deepEqual(
    d.links.map((l) => l.id),
    ['link-vfw-post-finder', 'link-legion-post-finder', 'link-dav-chapter-finder', 'link-uso-center-finder', 'link-ok'],
  );
  assert.deepEqual(d.links.at(-1).dealIds, ['AFP-0001']);
});

test('a places file with no storeLinks key still loads (the key is optional)', () => {
  const f = placesSample();
  delete f.storeLinks;
  const d = parseMilitaryPlaces(f);
  assert.deepEqual(d.storeLinks, []);
  assert.deepEqual(linksForGroup(d, 'store'), []);
});

test('the firearm-word check for places is the one the store list uses', () => {
  assert.equal(PLACE_RESTRICTED_WORDS.source, LOCAL_RESTRICTED_WORDS.source);
  assert.equal(PLACE_RESTRICTED_WORDS.flags, LOCAL_RESTRICTED_WORDS.flags);
  // The sample's rows pass it (the research thread ran the same list over the real file).
  const d = placesParsed();
  for (const p of d.places) assert.equal(PLACE_RESTRICTED_WORDS.test(`${p.name} ${p.city} ${p.address}`), false, p.name);
});

test('who can shop: Chris\u2019s audience order, "some veterans" for a partial yes, the comma before the last item', () => {
  const d = placesParsed();
  assert.deepEqual(AUDIENCE_ORDER, ['activeDuty', 'guardReserve', 'veteran', 'retiree', 'family']);
  assert.equal(whoCanShop(d.kinds.get('commissary').access), 'Who can shop: active duty, guard and reserve, some veterans, retirees, and families.');
  // Written in another order in the file, it still reads in Chris's order.
  assert.equal(whoCanShop({ family: 'yes', veteran: 'yes', activeDuty: 'yes' }), 'Who can shop: active duty, veterans, and families.');
  assert.equal(whoCanShop({ activeDuty: 'yes', family: 'yes' }), 'Who can shop: active duty and families.');
  assert.equal(whoCanShop({ veteran: 'yes' }), 'Who can shop: veterans.');
  // Kinds that aren't stores have no such line.
  assert.equal(whoCanShop(d.kinds.get('installation').access), null);
  assert.equal(whoCanShop(null), null);
  assert.equal(whoCanShop({}), null);
});

test('small word helpers for places', () => {
  assert.equal(sentenceList([]), '');
  assert.equal(sentenceList(['a']), 'a');
  assert.equal(sentenceList(['a', 'b']), 'a and b');
  assert.equal(sentenceList(['a', 'b', 'c']), 'a, b, and c');
  assert.equal(telNumber('907-213-6405 ext. 3016'), '9072136405');
  assert.equal(telNumber('619-556-1011'), '6195561011');
  assert.equal(siteOf('https://www.va.gov/alaska-health-care/locations/x/'), 'va.gov');
  assert.equal(siteOf('https://installations.militaryonesource.mil/in-depth-overview/eielson-afb'), 'installations.militaryonesource.mil');
  const d = placesParsed();
  assert.equal(cityLine(d.byId.get('base-eielson-afb')), 'AK');
  assert.equal(cityLine(d.byId.get('store-deca-san-diego-nb')), 'San Diego, CA 92136');
});

test('closest first: bases from downtown San Diego, with the far ones last', () => {
  const d = placesParsed();
  const near = nearestPlaces(d, 'base', SAN_DIEGO, distanceMiles);
  assert.equal(near.length, 8, 'the 8 bases that have a position; the 2 without one are not here');
  const ids = near.map((n) => n.place.id);
  assert.deepEqual(ids.slice(0, 3), ['base-mcrd-san-diego', 'base-nb-coronado', 'base-nb-san-diego']);
  assert.equal(ids.at(-1), 'base-eielson-afb');
  assert.ok(near.every((n, i) => i === 0 || n.miles >= near[i - 1].miles), 'sorted by distance');
  assert.ok(near[0].miles < 5 && near.at(-1).miles > 2000);
  // A group whose places have no position anywhere has no "closest" list.
  assert.deepEqual(nearestPlaces(d, 'va', SAN_DIEGO, distanceMiles).map((n) => n.place.id), ['va-san-diego-medical-center']);
  assert.deepEqual(nearestPlaces(d, 'vetgroup', SAN_DIEGO, distanceMiles), []);
});

test('places with no position are listed: your state first, a nearer base first, then by state and name', () => {
  const d = placesParsed();
  const ids = (from) => listOnlyPlaces(d, 'store', from, distanceMiles).map((p) => p.id);
  assert.deepEqual(ids(SAN_DIEGO), [
    'store-deca-north-island-nas', // CA, on Naval Base Coronado
    'store-cgx-san-diego', // CA, no base named
    'store-deca-imperial-beach',
    'store-mcx-mclb-barstow',
    'store-deca-eielson-afb', // AK, on a base we know
    'store-deca-jber-anchorage-commissary', // AK
  ]);
  // With nothing to measure from, it is by state and name.
  assert.deepEqual(ids(null), [
    'store-deca-jber-anchorage-commissary',
    'store-deca-eielson-afb',
    'store-cgx-san-diego',
    'store-deca-imperial-beach',
    'store-mcx-mclb-barstow',
    'store-deca-north-island-nas',
  ]);
  // Bases without a position: California first for someone in California.
  assert.deepEqual(listOnlyPlaces(d, 'base', SAN_DIEGO, distanceMiles).map((p) => p.id), ['base-camp-parks', 'base-uscg-alameda']);
});

test('home state is the state of the closest base, within 250 miles', () => {
  const d = placesParsed();
  assert.equal(homeState(d, SAN_DIEGO, distanceMiles), 'CA');
  assert.equal(homeState(d, KANSAS, distanceMiles), '');
  assert.equal(homeState(d, null, distanceMiles), '');
});

test('pins: only places with a position, only for the picked groups', () => {
  const d = placesParsed();
  assert.equal(pinsFor(d, ['base']).length, 8);
  assert.deepEqual(pinsFor(d, ['store']).map((p) => p.id).sort(), ['store-deca-san-diego-nb', 'store-mcx-miramar']);
  assert.equal(pinsFor(d, ['base', 'store', 'va']).length, 8 + 2 + 1);
  assert.deepEqual(pinsFor(d, ['vetgroup']), [], 'veteran groups are link cards, never pins');
  assert.deepEqual(pinsFor(d, []), [], 'nothing picked, nothing on the map');
});

test('related deals: the place\u2019s own first, then its kind\u2019s, each once', () => {
  const d = placesParsed();
  assert.deepEqual(relatedDealIds(d, d.byId.get('base-nb-coronado')), ['AFP-4811', 'AFP-0480', 'AFP-0630', 'AFP-0631', 'AFP-0613']);
  assert.deepEqual(relatedDealIds(d, d.byId.get('va-chula-vista-clinic')), ['AFP-0525', 'AFP-6832']);
});

test('place notes: the crisis line belongs to the VA group; a kind with no rows adds no note; the veteran groups say links only', () => {
  const d = placesParsed();
  const va = groupNotes(d, 'va');
  assert.deepEqual(va.own.map((n) => n.id), ['crisis']);
  assert.deepEqual(va.kinds.map((n) => n.id), ['va-care', 'check-first', 'vet-center']);
  const store = groupNotes(d, 'store');
  assert.ok(!store.kinds.some((n) => n.id === 'exchange-nex'), 'the Navy Exchange has no rows, so its note is not shown');
  assert.deepEqual(store.kinds.map((n) => n.id), ['commissary', 'entry', 'check-first', 'exchange', 'exchange-mcx']);
  assert.deepEqual(groupNotes(d, 'vetgroup').own.map((n) => n.id), ['links-only']);
  // The crisis note is the group's, so it is never also in the folded notes.
  assert.ok(!va.kinds.some((n) => n.id === 'crisis'));
});

test('groups with nothing behind them get no tile; link cards count as something', () => {
  const d = placesParsed();
  assert.equal(groupsWithContent(d).length, 4);
  const f = placesSample();
  f.links = [];
  assert.deepEqual(groupsWithContent(parseMilitaryPlaces(f)).map((g) => g.key), ['base', 'store', 'va']);
  const g = placesSample();
  g.places = g.places.filter((p) => !p.id.startsWith('va-'));
  assert.deepEqual(groupsWithContent(parseMilitaryPlaces(g)).map((x) => x.key), ['base', 'store', 'vetgroup']);
  assert.deepEqual(linksForGroup(d, 'vetgroup').map((l) => l.name), ['Find a VFW post', 'Find an American Legion post', 'Find a DAV chapter', 'Find a USO center']);
  assert.deepEqual(linksForGroup(d, 'base'), []);
});

// ---- What the box may ask for, and how it puts the words on the page (pins on the source) ----

test('the places list is one public file on this website, asked about only after the map opens and downloaded only when the box is opened, with nothing about the person', () => {
  const box = codeOf('assets/places-box.js');
  assert.match(box, /export const PLACES_URL = '\/data\/places\.json';/, 'one file, no query string');
  // Exactly two requests: the quick "is it there yet" check, which downloads nothing, and the download itself. Neither carries a
  // cookie, a location, or anything typed.
  const fetches = [...box.matchAll(/fetch\(([^)]*)\)/g)].map((m) => m[1].trim());
  assert.deepEqual(fetches, ["PLACES_URL, { method: 'HEAD', credentials: 'omit', signal: controller.signal }", "PLACES_URL, { credentials: 'omit', signal: controller.signal }"]);
  assert.doesNotMatch(box, /localStorage|sessionStorage|document\.cookie|indexedDB|sendBeacon|XMLHttpRequest|WebSocket|navigator\.share|navigator\.geolocation|history\.(push|replace)State|URLSearchParams/);
  // The download starts from the box's open button (and "Try again"), nowhere else.
  assert.match(box, /if \(open && load === 'idle'\) void download\(\);/);
  assert.equal([...box.matchAll(/void download\(\)/g)].length, 2, 'the open button and "Try again"');
  assert.equal([...box.matchAll(/\bdownload\(\)/g)].length, 3, 'defined once, called twice');
  // The size and time limits are on.
  assert.match(box, /length > MAX_PLACES_CHARS \* 2/);
  assert.match(box, /body\.length > MAX_PLACES_CHARS/);
  assert.match(box, /PROBE_TIMEOUT_MS/);
  assert.match(box, /LOAD_TIMEOUT_MS/);
  // The "is it there yet" check is made when the map opens, not when the page loads; the page never asks for the file itself.
  const near = codeOf('assets/near.js');
  assert.equal([...near.matchAll(/places\.probe\(\)/g)].length, 1);
  const openMap = near.slice(near.indexOf('function openMap()'));
  assert.ok(openMap.slice(0, openMap.indexOf('\n}\n')).includes('void places.probe();'), 'probed inside openMap');
  assert.equal([...near.matchAll(/fetch\(/g)].length, 2, 'near.js has the same two fetches as before: the store list and the place files');
  assert.doesNotMatch(near, /places\.json|PLACES_URL/, 'near.js never names the file; only the box does');
});

test('the box is hidden until the list exists, and pins appear only while it is open and groups are picked', () => {
  const box = codeOf('assets/places-box.js');
  // Nothing is drawn until the HEAD request says the file is there.
  assert.match(box, /if \(res\.ok\) \{\s*available = true;/);
  assert.match(box, /function draw\(\) \{\s*if \(!available\) return;/);
  assert.match(box, /if \(!open \|\| !data\) return \[\];/, 'no pins while the box is closed or the list has not loaded');
  assert.match(box, /pinsFor\(data, picked\)/);
  // Closing the box takes its pins off the map and clears the place that was picked.
  assert.match(box, /if \(!open\) selectedId = null;/);
  // The page: the box sits under the map in the list column, and an empty slot takes no room.
  const html = read('near.html');
  const col = html.slice(html.indexOf('<div class="near-list-col">'));
  assert.ok(col.indexOf('<div id="selected"></div>') < col.indexOf('<div class="places-slot" id="places-slot"></div>'), 'the slot follows the selected store card');
  assert.ok(col.indexOf('id="places-slot"') < col.indexOf('id="loading"'), 'and comes before the store list');
  assert.equal([...html.matchAll(/id="places-slot"/g)].length, 1);
  assert.match(read('assets/style.css'), /\.places-slot:empty\s*\{\s*display:\s*none/);
});

test('the map draws military places as rings with a dot, and the picked place on top in gold', () => {
  const near = codeOf('assets/near.js');
  // The store pins stay filled dots; the military ones are hollow: a different shape, not only a different color.
  for (const id of ['mil-clusters', 'mil-cluster-count', 'mil-pins', 'mil-dots', 'selected-pin']) assert.ok(near.includes(`id: '${id}'`), id);
  assert.match(near, /map\.addSource\('military', \{ type: 'geojson', data: militaryFeatures\(\), cluster: true/);
  assert.match(near, /id: 'mil-pins',[\s\S]*?'circle-color': milDisc, 'circle-stroke-width': 4, 'circle-stroke-color': milRing/);
  const at = (id) => near.indexOf(`id: '${id}'`);
  assert.ok(at('clusters') < at('mil-clusters') && at('store-pins') < at('mil-clusters'), 'drawn above the stores');
  assert.ok(at('mil-dots') < at('selected-pin'), 'the gold pin is drawn on top');
  // A tap on a military pin or circle is read like a tap on a store, and only one thing is picked at a time.
  assert.match(near, /layers: \['clusters', 'store-pins', 'mil-clusters', 'mil-pins'\]/);
  assert.match(near, /if \(selectedId\) places\.select\(null\);/);
  assert.match(near, /void places\.probe\(\);/);
  // The map says in words that it has places on it, and the box redraws only for what changes it.
  assert.match(near, /milPins\.length \? MAP_TITLE_WITH_PLACES : MAP_TITLE/);
});

test('the box puts the list\u2019s words on the page as plain text, never as HTML, and links only to https', () => {
  const box = codeOf('assets/places-box.js');
  assert.doesNotMatch(box, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function|createContextualFragment/);
  // Every link in a card comes from the checked row (https only, see the parse tests), the number's digits, the website's own deal
  // page, or the directions helper that takes the place's own position.
  const hrefs = ['href: url,', 'href: `tel:${telNumber(place.phone)}`', 'href: place.url,', 'href: directionsLinks({ lat: place.lat, lon: place.lon, label: cityLine(place) }, place.name).web,', 'href: l.url,', 'href: `/deals.html#${d.id}`'];
  assert.equal([...box.matchAll(/href:/g)].length, hrefs.length, 'no other kind of link in the box');
  for (const h of hrefs) assert.ok(box.includes(h), h);
  // Links that leave the site open in a new tab without handing over the page.
  for (const m of box.matchAll(/target: '_blank'/g)) assert.match(box.slice(m.index, m.index + 40), /rel: 'noopener'/);
  assert.equal([...box.matchAll(/target: '_blank'/g)].length, 4);
  // The row checks that keep a bad link out of the box.
  const lib = codeOf('assets/places-lib.js');
  assert.match(lib, /startsWith\('https:\/\/'\)|https:/);
});

test('a place card has who can shop, phone, official page, directions (only with a position), the date and deal links; no logos', () => {
  const box = codeOf('assets/places-box.js');
  assert.match(box, /whoCanShop\(kind\?\.access \?\? null\)/);
  assert.match(box, /`Call \$\{place\.phone\}`/);
  assert.match(box, /'Official page'/);
  assert.match(box, /placed\s*\?\s*el\(\s*'a',[\s\S]*?'Directions'/);
  assert.match(box, /`Checked \$\{formatDate\(place\.checked\)\}`/);
  assert.match(box, /'Related deals'/);
  // Deals are looked up in the website's own list, never copied from the file, and a deal that has ended is left out.
  assert.match(box, /all\.get\(id\)/);
  assert.match(box, /!isExpired\(d, today\)/);
  assert.ok(!/Image|logo/i.test(box), 'plain text names, no logos');
  // Only a place that has a position can be shown on the map, so only its card is a button.
  assert.match(box, /placed && !isSelected/);
  // Picked tiles have a check mark as well as a fill.
  assert.match(box, /icon\('check', 'tile-check'\)/);
  assert.match(box, /'aria-pressed': String\(picked\.includes\(g\.key\)\)/);
  assert.match(box, /Select one or all that apply/);
  // The not-a-deal line is the file's own, with ours as a fallback.
  assert.match(box, /This is a list of places, not deals or endorsements\./);
  assert.match(box, /note \|\| FALLBACK_NOTE/);
});

test('the privacy policy and the delete-your-data page say what the Military places box asks for, downloads and keeps', () => {
  const privacy = read('privacy.html');
  assert.equal([...privacy.matchAll(/<strong>Military places list\.<\/strong>/g)].length, 2, 'one bullet for the app and one for the website');
  assert.ok(privacy.includes('the App does three things over the internet. None of them sends your location.'));
  assert.ok(privacy.includes('only when you first open the box, and then checks for a new copy at most about once a week'));
  assert.ok(privacy.includes('the page downloads the list, one public file for the whole country, the same for everyone, only when you open the box'));
  assert.ok(privacy.includes('a request that downloads nothing'));
  assert.equal([...privacy.matchAll(/the store’s or place’s location/g)].length, 2, 'Directions in the app and on the website');
  assert.equal([...privacy.matchAll(/military places list/gi)].length >= 7, true, 'the list is named in every place the store list is');
  assert.ok(privacy.includes('saved store list, military places list, and map images, or uninstall the App'));
  const del = read('delete-account.html');
  assert.equal([...del.matchAll(/military places list/g)].length, 4);
});

// ===========================================================================================
// "Remind me" calendar file, "Copy" and "Report a problem"
// ===========================================================================================

const wild = {
  id: 'AFP-1099',
  name: 'Wild Adventures',
  summary: 'Military admission $45 + tax (1 day), up to 6, through Dec 29',
  expires: '2026-12-29',
  sourceUrl: 'https://example.com/military?a=1&b=2',
};

test('a reminder is an all-day event on the last day', () => {
  const p = reminderParts(wild);
  assert.equal(p.title, 'Deal ends: Wild Adventures');
  assert.equal(p.start, '20261229');
  assert.equal(p.end, '20261230');
  assert.equal(p.link, 'https://example.com/military?a=1&b=2');
  assert.match(p.notes, /^Military admission \$45/);
  assert.match(p.notes, /Official page: https:\/\/example\.com\/military\?a=1&b=2/);
  assert.equal(reminderParts({ ...wild, expires: '2026-12-31' }).end, '20270101', 'the end rolls into the next year');
  assert.equal(reminderParts({ ...wild, expires: '2028-02-29' }).end, '20280301', 'leap day');
  for (const expires of [undefined, null, '', 'soon', '2026-02-31', '2026-13-01', '2026-00-10', '2026-12-32', '12/29/2026', '2026-12-29T10:00']) assert.equal(reminderParts({ ...wild, expires }), null, String(expires));
  // Only a web address that starts with https:// is kept.
  assert.equal(reminderParts({ ...wild, sourceUrl: 'http://example.com' }).link, '');
  assert.equal(reminderParts({ ...wild, sourceUrl: 'javascript:alert(1)' }).link, '');
  assert.equal(reminderParts({ ...wild, sourceUrl: 'https://' }).link, '');
  assert.equal(reminderParts({ ...wild, name: ` ${'x'.repeat(300)} ` }).title.length, 'Deal ends: '.length + 100);
});

test('Remind me is offered only for a deal that has not ended', () => {
  assert.equal(canRemind(wild, '2026-12-25'), true);
  assert.equal(canRemind(wild, '2026-12-29'), true, 'the last day itself');
  assert.equal(canRemind(wild, '2026-12-30'), false);
  assert.equal(canRemind({ ...wild, expires: undefined }, '2026-12-25'), false);
  assert.equal(canRemind({ ...wild, expires: '2026-02-31' }, '2026-01-01'), false);
});

test('every page that shows deal cards can tell a screen reader what Remind me and Copy did', () => {
  // Remind me and Copy speak their result through <p id="announce"> (announce() in ui.js does nothing without it). The Deals and Free
  // pages had no such place, so a screen reader heard nothing there after tapping Remind me.
  for (const page of ['deals.html', 'free.html', 'saved.html', 'near.html']) {
    assert.ok(read(page).includes('<p class="visually-hidden" id="announce" aria-live="polite"></p>'), `${page} needs the announcement area`);
  }
});

test('the calendar file is valid: lines folded at 75 bytes, special characters escaped, a stable UID', () => {
  const now = new Date('2026-12-25T12:34:56Z');
  const ics = reminderIcs(wild, now);
  assert.ok(ics.endsWith('\r\n') && !/[^\r]\n/.test(ics), 'CRLF line ends');
  const lines = ics.trimEnd().split('\r\n');
  assert.equal(lines[0], 'BEGIN:VCALENDAR');
  assert.equal(lines.at(-1), 'END:VCALENDAR');
  for (const l of lines) assert.ok(new TextEncoder().encode(l).length <= 75, `too long: ${l}`);
  const unfolded = ics.replace(/\r\n /g, '');
  for (const want of [
    'VERSION:2.0',
    'UID:afp-1099-20261229@armedforcesperks.com',
    'DTSTAMP:20261225T123456Z',
    'DTSTART;VALUE=DATE:20261229',
    'DTEND;VALUE=DATE:20261230',
    'SUMMARY:Deal ends: Wild Adventures',
    'URL:https://example.com/military?a=1&b=2',
    'TRANSP:TRANSPARENT',
    'TRIGGER:-PT15H',
    'END:VEVENT',
  ]) {
    assert.ok(unfolded.includes(want), want);
  }
  // Commas, semicolons, backslashes and line breaks in the words are escaped.
  const tricky = reminderIcs({ ...wild, name: 'Tom, Dick; & Harry\\Co', summary: 'Line one\nLine two, with; marks' }, now).replace(/\r\n /g, '');
  assert.match(tricky, /SUMMARY:Deal ends: Tom\\, Dick\\; & Harry\\\\Co\r\n/);
  assert.match(tricky, /DESCRIPTION:Line one\\nLine two\\, with\\; marks\\n\\nOfficial page/);
  // Words that can't make an event fold into it as text, never as new calendar lines.
  const inject = reminderIcs({ ...wild, summary: 'x\r\nEND:VEVENT\r\nBEGIN:VEVENT' }, now);
  assert.equal(inject.split('\r\n').filter((l) => l === 'END:VEVENT').length, 1);
  assert.equal(reminderIcs({ ...wild, expires: 'nope' }), null);
});

test('folding never splits a character, and unfolding gives the text back', () => {
  const samples = ['x'.repeat(200), 'é'.repeat(80), '😀'.repeat(40), `DESCRIPTION:${'Ünïcödé 😀 '.repeat(20)}`, 'short'];
  for (const text of samples) {
    const folded = fold(text);
    for (const l of folded.split('\r\n')) assert.ok(new TextEncoder().encode(l).length <= 75, l);
    assert.equal(folded.replace(/\r\n /g, ''), text);
    assert.doesNotMatch(folded, /\ufffd/);
  }
});

test('the calendar file is named after the business', () => {
  assert.equal(reminderFileName(wild), 'deal-ends-wild-adventures.ics');
  assert.equal(reminderFileName({ name: 'Café Münch & Sons!!' }), 'deal-ends-cafe-munch-sons.ics');
  assert.equal(reminderFileName({ name: '日本' }), 'deal-ends-reminder.ics');
  assert.equal(reminderFileName({ name: '../../etc/passwd' }), 'deal-ends-etc-passwd.ics');
  assert.ok(reminderFileName({ name: 'x'.repeat(200) }).length <= 'deal-ends-.ics'.length + 40);
});

test('Copy puts the business, the deal and its address on the clipboard', () => {
  const origin = 'https://armedforcesperks.com';
  assert.equal(dealPageUrl(wild, origin), 'https://armedforcesperks.com/deals.html#AFP-1099');
  assert.equal(dealShareText(wild, origin), `Wild Adventures\n${wild.summary}\nhttps://armedforcesperks.com/deals.html#AFP-1099`);
  assert.equal(dealShareText({ ...wild, name: '  Wild\n  Adventures ', summary: ' a\n b ' }, origin), 'Wild Adventures\na b\nhttps://armedforcesperks.com/deals.html#AFP-1099');
});

test('Report a problem opens the form set to "wrong", with the deal filled in', () => {
  const url = reportProblemUrl(wild);
  assert.equal(url, '/contact.html?topic=wrong&deal=Wild%20Adventures&ref=AFP-1099#suggestion-box');
  const parsed = new URL(url, 'https://armedforcesperks.com');
  assert.equal(parsed.searchParams.get('topic'), 'wrong');
  assert.equal(parsed.searchParams.get('ref'), 'AFP-1099');
  const odd = reportProblemUrl({ id: 'AFP-1', name: 'A&B "Co" <b>#1?' });
  const q = new URL(odd, 'https://armedforcesperks.com');
  assert.equal(q.searchParams.get('deal'), 'A&B "Co" <b>#1?');
  assert.equal(q.hash, '#suggestion-box');
  assert.equal(new URL(reportProblemUrl({ id: 'AFP-1', name: 'x'.repeat(500) }), 'https://a.test').searchParams.get('deal').length, 100);
});

// ===========================================================================================
// Rules that must not be broken quietly
// ===========================================================================================

test('paid links stay off on the website until someone turns them on on purpose', () => {
  const card = read('assets/deal-card.js');
  assert.match(
    card,
    /const WEBSITE_AFFILIATE_LINKS = false;/,
    [
      'WEBSITE_AFFILIATE_LINKS is no longer false. Before paid or ambassador links go on the website:',
      '  1. GitHub Pages is not meant for sites built around commercial transactions (GitHub usage limits): move the website',
      '     to a host that allows it, or accept that risk on purpose.',
      '  2. Recheck every "No ads" line on the website and in the app (see .github/SECURITY.md, "Paid links").',
      '  3. Then change this test.',
    ].join('\n'),
  );
  assert.match(card, /!deal\.financial/, 'a paid link never goes on a financial deal');
  assert.match(card, /rel[^;]*sponsored/, 'a paid link is marked rel="sponsored"');
});

test('the email notice keeps the link out of the page markup and only ever opens a mailto: link', () => {
  const code = read('assets/site.js');
  // The link used to wait in a data-href attribute and was read back from it; code scanning rightly flagged that.
  assert.ok(!/data-href/.test(code), 'site.js keeps the email link in the page markup');
  assert.deepEqual(code.match(/location\.href\s*=\s*[^;]+;/g), ['location.href = target;'], 'site.js navigates to something other than the checked link');
  assert.ok(/function mailtoOnly\(/.test(code) && /\/\^mailto:\/i\.test\(/.test(code), 'the mailto: check is gone');
});

test('every page that has a way to email me shows the "before you email me" notice', () => {
  const site = read('assets/site.js');
  assert.match(site, /Before you email me/);
  assert.match(site, /mailto:/);
  for (const file of readdirSync(root).filter((f) => f.endsWith('.html'))) {
    assert.match(read(file), /<script src="\/assets\/site\.js" defer><\/script>/, `${file} loads site.js`);
  }
  assert.ok(statSync(join(root, 'assets/site.js')).size > 0);
});

test('the About section on Home is laid out like the app: Contact first, four plain sections, and only two dropdowns', () => {
  // Chris, Dec 26: the app's About has two dropdowns, "Not a government app" and "VA claims and ratings"; the rest is plain text.
  // The website's Home has the same, in the same order. The app's own tests pin its side; change both or neither.
  const html = read('index.html');
  const start = html.indexOf('<div class="about" id="about">');
  const end = html.indexOf('<div class="box tip-card" id="tip">');
  assert.ok(start > 0 && end > start, 'found the About section');
  const about = html.slice(start, end);
  const folds = about.indexOf('<div class="folds">');
  assert.ok(folds > 0, 'found the dropdowns');
  // Exactly two dropdowns, closed to start with, and they are the two the app has.
  assert.deepEqual([...about.matchAll(/<details class="fold" id="([a-z-]+)">/g)].map((m) => m[1]), ['not-government', 'va-claims']);
  assert.equal(about.includes('<details open'), false);
  assert.deepEqual([...about.matchAll(/<span class="fold-title"[^>]*>([^<]+)<\/span>/g)].map((m) => m[1]), ['Not a government app', 'VA claims and ratings']);
  // Top to bottom: Contact (the email button, then the Suggestion Box), the four plain sections, then the two dropdowns.
  const order = ['id="contact-title"', 'class="email-card"', 'href="/contact.html#suggestion-box"', 'id="who-runs-it"', 'id="about-the-deals"', 'id="ads-and-paid-links"', 'id="your-privacy"', 'id="not-government"', 'id="va-claims"'];
  let at = -1;
  for (const marker of order) {
    const i = about.indexOf(marker);
    assert.ok(i > at, `${marker} is missing or out of order`);
    at = i;
  }
  for (const id of ['who-runs-it', 'about-the-deals', 'ads-and-paid-links', 'your-privacy']) {
    assert.ok(about.indexOf(`<h3 class="sec-title" id="${id}">`) > 0 && about.indexOf(`<h3 class="sec-title" id="${id}">`) < folds, `${id} is a plain section above the dropdowns`);
  }
  assert.equal(html.split('href="/contact.html#suggestion-box"').length - 1, 1, 'the Suggestion Box row is on the page once, under Contact');
  // The words. The privacy paragraph and the "who runs it" sentence match the app; the government clause lives in its dropdown.
  assert.ok(about.includes('It&rsquo;s free to use, and it isn&rsquo;t run by any business listed in it.'));
  assert.ok(about.includes('This website has no ads, no cookies, and no analytics. No data sold. I will never ask for your DoD ID, Social Security number, military ID, or service records.'));
  const notGov = about.slice(about.indexOf('id="not-government"'), about.indexOf('id="va-claims"'));
  assert.ok(notGov.includes('No government endorsement is stated or implied. Armed Forces Perks is not a government app and does not represent any government agency.</p>'));
  assert.ok(notGov.includes('<p>It isn&rsquo;t run by the government.</p>'));
  assert.ok(notGov.includes('<p>Branch names are used only to describe who a deal is for. We don&rsquo;t use official seals, emblems, or logos.</p>'));
  // Chris, Dec 25: nothing about being a government app shows while that dropdown is closed. The plain part says nothing of the kind.
  let plain = '';
  let inTag = false;
  for (const ch of about.slice(0, folds)) {
    if (ch === '<') inTag = true;
    else if (ch === '>') { inTag = false; plain += ' '; }
    else if (!inTag) plain += ch;
  }
  assert.equal(/government/i.test(plain), false, 'the plain part of About does not mention the government');
});

test('the Deals page folds its two legal notes into one closed row, word for word, and every footer still carries them', () => {
  // Chris (Dec 26): fold both notes into one row people tap to open, and shorten the headline, so the search box and the first
  // deals are not two screens down on a phone. The wording inside the row did not change; the footer of every page has the notices too.
  const html = read('deals.html');
  const fold = html.match(/<details class="fold notes-fold" id="disclosure">([\s\S]*?)<\/details>/);
  assert.ok(fold, 'the two notes are one <details> row');
  assert.equal(/\sopen[\s>=]/.test(fold[0].slice(0, fold[0].indexOf('>') + 1)), false, 'the row is closed until someone taps it');
  const label = fold[1].match(/<summary>([\s\S]*?)<\/summary>/)[1].replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  assert.equal(label, 'Independent, not official. Ads and paid links.');
  const body = fold[1].replace(/\s+/g, ' ');
  assert.ok(body.includes('<p><strong>Independent, not official.</strong> Armed Forces Perks is not affiliated with or endorsed by the Department of Defense, the VA, any branch of service, or any government agency.</p>'));
  assert.ok(body.includes('<p><strong>Ads and paid links.</strong> Some deal links, in our app and on this website, may be affiliate or ambassador links, marked <strong>"Paid link"</strong>. If you buy after using one, we may earn a commission or other compensation from the business or its affiliate network, at no extra cost to you. What we earn never decides which deals we list or where they appear. <a href="/disclosures.html">Affiliate and ambassador disclosure</a>.</p>'));
  assert.equal(html.includes('class="note disclose"'), false, 'no open copy of the notes is left above the list');
  // The headline stays short: a promise, the heading, one sentence, and the no-catch line.
  const hero = html.match(/<div class="hero-card">([\s\S]*?)<\/div>/)[1];
  assert.equal((hero.match(/<p /g) ?? []).length, 3);
  assert.ok(hero.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').length < 230, 'the headline box grew long again');
  for (const page of readdirSync(root).filter((f) => f.endsWith('.html'))) {
    const footer = read(page).split('<footer')[1] ?? '';
    assert.ok(footer.includes('is not affiliated with, endorsed by, or sponsored by'), `${page}: the independent notice is in the footer`);
    assert.ok(footer.includes('not legal, financial, tax, medical'), `${page}: the not-advice notice is in the footer`);
    assert.ok(footer.includes('marked "Paid link"'), `${page}: the paid-link notice is in the footer`);
  }
});

test('on a phone the top menu leaves Contact out so it fits one row, and every page keeps Contact in its footer', () => {
  // Chris (Dec 26): on phones the menu wrapped onto two rows up to about 400 px wide. Contact leaves the top bar on a phone (the
  // site's phone width, 640 px and under) and stays in the footer of every page; a computer keeps the full menu.
  const css = read('assets/style.css');
  const phone = css.indexOf('@media (max-width:640px){');
  assert.ok(phone > 0, 'the phone block is there');
  const rule = '.nav a[href="/contact.html"]{display:none}';
  const at = css.indexOf(rule);
  assert.ok(at > phone, 'the rule is inside the phone block');
  assert.equal(css.indexOf(rule, at + 1), -1, 'and only there');
  assert.ok(at < css.indexOf('\n@media', phone + 1), 'before the next block starts');
  for (const page of readdirSync(root).filter((f) => f.endsWith('.html'))) {
    const html = read(page);
    const navStart = html.indexOf('<nav class="nav"');
    const nav = html.slice(navStart, html.indexOf('</nav>', navStart));
    assert.ok(nav.includes('<a href="/contact.html"'), `${page}: a computer still sees Contact in the top menu`);
    assert.ok(nav.indexOf('<a href="/contact.html"') > nav.indexOf('<a href="/saved.html"'), `${page}: Contact is the last link, so hiding it leaves the five main pages in order`);
    const footer = html.split('<footer')[1] ?? '';
    assert.ok(footer.includes('<li><a href="/contact.html">Contact</a></li>'), `${page}: the footer has a Contact link`);
  }
});

test('the "free to use" and "no ads" lines say what is true now, with no "today", "never", or "always"', () => {
  // Chris (Dec 26): "why put today bc thats implying it could be tmrw, just drop the today." Free and no ads are facts about the
  // present, not promises, so the sentences say them plainly and leave out "today", "never", "always", "forever", and "ever". The app
  // says the same (its About page and Play listing are checked in the app's own tests); change both or neither.
  const pages = readdirSync(root).filter((f) => f.endsWith('.html'));
  assert.equal(pages.length, 12);
  assert.ok(read('index.html').includes('<p class="promise">Free to use.</p>'));
  assert.ok(read('deals.html').includes('<p class="promise">Free to use.</p>'));
  assert.ok(read('index.html').includes('Armed Forces Perks is free to use and has no banner or video ads. Some deal links, in the app and on this website, may be affiliate or ambassador links'));
  assert.ok(read('disclosures.html').includes('The app and this website are free to use and have no banner or video ads. Some deal links'));
  assert.ok(read('index.html').includes('Armed Forces Perks is free to use. Tips help cover'));
  assert.ok(read('index.html').includes('It&rsquo;s free to use, and it isn&rsquo;t run by any business listed in it.'));
  // Every sentence that says the app is free, has no ads, no subscription, or no account: the words on each page, and the
  // descriptions in its head (what a search result or a shared link shows).
  const about = /free to use|banner or video ads|no ads|no subscription|no account|ad-free/i;
  const promise = /\b(today|tomorrow|always|forever|ever|never)\b/i;
  let seen = 0;
  for (const page of pages) {
    const html = read(page);
    const heads = [...html.matchAll(/<meta\s[^>]*content="([^"]*)"/g)].map((m) => m[1]);
    for (const text of [...heads, html.replace(/<[^>]*>/g, ' ')]) {
      for (const sentence of text.split(/(?<=[.!?])\s+/)) {
        if (!about.test(sentence)) continue;
        seen++;
        assert.equal(promise.test(sentence), false, `${page} words free or no ads as a promise: ${sentence.replace(/\s+/g, ' ').slice(0, 160)}`);
      }
    }
  }
  assert.ok(seen >= 6, `expected the free and no-ads sentences to be found (found ${seen})`);
});

test('every page carries the share preview tags, and they point at a real 1200 by 630 picture', () => {
  // Chris (Dec 26): when a link to the site is sent in a text or posted, the preview shows the app icon on navy, the name, and
  // "Military discounts, perks, and benefits": one picture for every page. Link apps remember a picture by its address, so if it
  // is ever redrawn, keep it 1200 x 630 and small, and give the file a new name in every page at the same time.
  const pages = readdirSync(root).filter((f) => f.endsWith('.html'));
  assert.equal(pages.length, 12);
  const png = readFileSync(join(root, 'assets/share-preview.png'));
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'assets/share-preview.png is a PNG file');
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630], 'the size link previews expect');
  assert.ok(png.length <= 200 * 1024, `the picture is ${png.length} bytes; some apps skip a preview picture over 300 KB`);
  const metaOf = (html, attr, key) => {
    const open = `<meta ${attr}="${key}" content="`;
    const at = html.indexOf(open);
    if (at === -1) return undefined;
    assert.equal(html.indexOf(open, at + 1), -1, `${key} is written once`);
    const from = at + open.length;
    return html.slice(from, html.indexOf('"', from));
  };
  const titleOf = (html) => {
    const from = html.indexOf('<title>') + '<title>'.length;
    return html.slice(from, html.indexOf('</title>', from));
  };
  for (const page of pages) {
    const html = read(page);
    assert.equal(metaOf(html, 'property', 'og:image'), 'https://armedforcesperks.com/assets/share-preview.png', `${page}: og:image`);
    assert.equal(metaOf(html, 'property', 'og:image:type'), 'image/png', `${page}: og:image:type`);
    assert.equal(metaOf(html, 'property', 'og:image:width'), '1200', `${page}: og:image:width`);
    assert.equal(metaOf(html, 'property', 'og:image:height'), '630', `${page}: og:image:height`);
    const alt = metaOf(html, 'property', 'og:image:alt') ?? '';
    assert.ok(alt.includes('Armed Forces Perks') && alt.includes('Military discounts, perks, and benefits'), `${page}: the picture's description`);
    assert.equal(metaOf(html, 'property', 'og:site_name'), 'Armed Forces Perks', `${page}: og:site_name`);
    assert.equal(metaOf(html, 'name', 'twitter:card'), 'summary_large_image', `${page}: twitter:card`);
    assert.equal(metaOf(html, 'property', 'og:type'), 'website', `${page}: og:type`);
    assert.equal(metaOf(html, 'property', 'og:title'), titleOf(html), `${page}: the preview title is the page title`);
    assert.ok((metaOf(html, 'property', 'og:description') ?? '').length > 0, `${page}: og:description`);
    // The pages that can be searched for say where they live; the two kept out of search (Saved, Page not found) do not.
    const kept = page === 'saved.html' || page === '404.html';
    assert.equal(html.includes('<meta name="robots" content="noindex">'), kept, `${page}: noindex only on Saved and Page not found`);
    const address = metaOf(html, 'property', 'og:url');
    if (kept) assert.equal(address, undefined, `${page}: no web address of its own`);
    else assert.equal(html.includes(`<link rel="canonical" href="${address}">`), true, `${page}: og:url is the canonical address`);
  }
});

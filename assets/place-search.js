// Finds a U.S. place from what someone types on the Near me page: a city or town ("Norfolk, VA"),
// a 5-digit ZIP code, or a state ("Texas", "TX"). It turns the words into a point on the map. It
// sends nothing anywhere except the request for one small public file, chosen by the first two
// characters of what was typed (see below), and it keeps nothing. A state needs no file of its own:
// where the map goes for each state is the table STATE_VIEWS below (the same table the app has).
//
// The places come from the U.S. Census Bureau's Gazetteer files (public domain), cut into small
// files by tools/place-search/build.mjs and kept in /data/place-search/:
//   zip/92.json   every ZIP code area that starts with 92, as { "92101": [lat, lon], ... }
//   name/no.json  every place whose name starts with "no", as { "norfolk": [[state, lat, lon, name], ...] }
// The page downloads only the one file it needs, once someone searches. The file is the same for
// everyone, so the request shows the host only its name (the first two characters), never the rest
// of what was typed and never where the person is. The Privacy Policy says so.
//
// This file has no page code in it: tools/site-logic/test.mjs runs it in Node, and
// tools/place-search/build.mjs uses the same normalizeName() so that what is typed is always
// matched the way the files were cut.

export const PLACE_DATA = '/data/place-search';
/** The most characters read from the box (a pasted address is longer than a city name). */
export const MAX_TYPED = 100;

export const STATES = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado',
  CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia',
  HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas',
  KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts',
  MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana',
  NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico',
  NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma',
  OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota',
  TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington',
  WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming', PR: 'Puerto Rico',
};

/** Words people shorten. Applied to what is typed AND to the Census names, so both sides agree. */
const WORD_FIX = new Map([
  ['saint', 'st'],
  ['sainte', 'ste'],
  ['ft', 'fort'],
  ['mt', 'mount'],
]);

const STATE_BY_NAME = new Map(Object.entries(STATES).map(([abbr, name]) => [plainWords(name), abbr]));
const LONGEST_STATE_WORDS = 3; // "district of columbia"

/**
 * Words in one plain form: lowercase, no accents, no dots or apostrophes, hyphens and slashes as
 * spaces. Used to read a state ("MT" is Montana, so it must not be swapped for "mount").
 */
function plainWords(text) {
  let t = String(text ?? '').toLowerCase();
  t = t.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  t = t.replace(/&/g, ' and ');
  t = t.replace(/['’`.]/g, '');
  return t.replace(/[^a-z0-9]+/g, ' ').trim();
}

/**
 * One plain form for a place name: plainWords(), and St, Ste, Fort and Mount spelled one way.
 * "St. Louis", "Saint Louis" and "saint louis" all become "st louis".
 */
export function normalizeName(text) {
  return plainWords(text)
    .split(' ')
    .filter(Boolean)
    .map((w) => WORD_FIX.get(w) ?? w)
    .join(' ');
}

/** The first two letters or digits of a normalized name decide which file holds it. */
export function shardKey(normalized) {
  return normalized.replace(/ /g, '').slice(0, 2);
}

export const zipShardPath = (zip) => `${PLACE_DATA}/zip/${zip.slice(0, 2)}.json`;
export const nameShardPath = (normalized) => `${PLACE_DATA}/name/${shardKey(normalized)}.json`;

/**
 * Reads what was typed.
 *  { kind: 'empty' }                       nothing typed
 *  { kind: 'zip', zip }                    "92101" or "92101-1234"
 *  { kind: 'badzip' }                      only digits, but not a 5-digit ZIP code
 *  { kind: 'short' }                       a single letter
 *  { kind: 'place', name, state, typed, zipInside }
 *                                          "Norfolk, VA", "norfolk virginia", "Norfolk" (state is null).
 *                                          A ZIP code inside longer text ("San Diego, CA 92101", or a
 *                                          pasted address) is zipInside: it is tried first, and when it has
 *                                          no area (a PO box ZIP code) the other words are the place.
 */
export function parseQuery(input) {
  const typed = String(input ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_TYPED);
  if (!typed) return { kind: 'empty' };
  const zip = /^(\d{5})(?:[- ]?\d{4})?$/.exec(typed);
  if (zip) return { kind: 'zip', zip: zip[1] };
  if (/\d/.test(typed) && !/[a-z]/i.test(typed)) return { kind: 'badzip' };

  const zipInside = /(?:^|\D)(\d{5})(?:-\d{4})?(?!\d)/.exec(typed)?.[1] ?? null;
  const text = zipInside ? typed.replace(zipInside, ' ').replace(/-\d{4}(?!\d)/, ' ').replace(/\s+/g, ' ').trim().replace(/[,\s]+$/, '') : typed;
  if (zipInside && normalizeName(text).replace(/ /g, '').length < 2) return { kind: 'zip', zip: zipInside };

  let state = null;
  let cityText = text;
  const comma = text.lastIndexOf(',');
  // A state's own name alone ("west virginia", "washington") is read as a place name, not a state.
  if (STATE_BY_NAME.has(plainWords(text))) {
    // fall through with no state
  } else if (comma !== -1) {
    const asState = stateOf(plainWords(text.slice(comma + 1)));
    if (asState) {
      state = asState;
      cityText = text.slice(0, comma);
    } else {
      cityText = text.replace(/,/g, ' ');
    }
  } else {
    // No comma: a state at the end ("norfolk va", "norfolk virginia") when something comes before it.
    const words = plainWords(text).split(' ');
    for (let n = Math.min(LONGEST_STATE_WORDS, words.length - 1); n >= 1; n--) {
      const asState = stateOf(words.slice(-n).join(' '));
      if (asState) {
        state = asState;
        cityText = words.slice(0, -n).join(' ');
        break;
      }
    }
  }
  let name = normalizeName(cityText);
  // "city of norfolk", "town of kittery"
  name = name.replace(/^(city|town|village|borough) of /, '');
  if (name.replace(/ /g, '').length < 2) return { kind: 'short' };
  return { kind: 'place', name, state, typed, zipInside };
}

function stateOf(normalized) {
  if (!normalized) return null;
  if (/^[a-z]{2}$/.test(normalized) && STATES[normalized.toUpperCase()]) return normalized.toUpperCase();
  return STATE_BY_NAME.get(normalized) ?? null;
}

/**
 * Where the map goes for a state: [latitude, longitude, zoom]. The point is the middle of the state's places and the zoom
 * puts the whole state on the map (the same table as the app's src/lib/places.ts). Alaska and DC are set by hand, because
 * Alaska's places cross the 180th meridian. tools/site-logic/test.mjs checks that every point is inside its state's places,
 * that every state is here, and that none zooms in as far as the list of stores (zoom 8).
 */
export const STATE_VIEWS = {
  AK: [62, -152, 2.4],
  AL: [32.62, -86.72, 4.8],
  AR: [34.76, -92.19, 5.2],
  AZ: [34.17, -111.91, 4.5],
  CA: [37.28, -119.26, 3.7],
  CO: [39.0, -105.55, 4.9],
  CT: [41.52, -72.74, 6.8],
  DC: [38.9, -77.02, 10.5],
  DE: [39.14, -75.41, 6.5],
  FL: [27.77, -83.67, 4.4],
  GA: [32.83, -83.19, 4.9],
  HI: [20.63, -157.31, 5.5],
  IA: [41.95, -93.4, 5.1],
  ID: [45.36, -114.08, 4.0],
  IL: [39.75, -89.52, 4.4],
  IN: [39.83, -86.38, 4.9],
  KS: [38.5, -98.33, 4.9],
  KY: [37.81, -85.67, 5.0],
  LA: [31.11, -91.68, 5.1],
  MA: [42.06, -71.72, 6.0],
  MD: [38.85, -77.28, 5.6],
  ME: [45.22, -68.98, 4.7],
  MI: [44.59, -86.29, 4.2],
  MN: [46.43, -93.78, 4.2],
  MO: [38.31, -92.4, 4.7],
  MS: [32.62, -89.81, 4.8],
  MT: [46.8, -110.02, 4.2],
  NC: [35.2, -79.75, 4.7],
  ND: [47.47, -100.32, 4.9],
  NE: [41.5, -99.74, 4.7],
  NH: [43.94, -71.6, 5.5],
  NJ: [40.11, -74.71, 5.6],
  NM: [34.41, -106.04, 4.6],
  NV: [38.56, -117.04, 4.1],
  NY: [42.79, -75.83, 4.7],
  OH: [40.17, -82.66, 5.1],
  OK: [35.38, -98.71, 4.7],
  OR: [44.09, -120.74, 4.7],
  PA: [40.97, -77.61, 5.2],
  PR: [18.23, -66.28, 6.8],
  RI: [41.59, -71.51, 7.1],
  SC: [33.64, -80.95, 5.4],
  SD: [44.22, -100.22, 4.9],
  TN: [35.81, -85.88, 4.8],
  TX: [31.18, -100.1, 3.6],
  UT: [39.5, -111.59, 4.6],
  VA: [37.93, -79.39, 4.8],
  VT: [43.88, -72.42, 5.6],
  WA: [47.29, -120.83, 4.9],
  WI: [44.68, -89.88, 4.6],
  WV: [38.94, -80.17, 5.1],
  WY: [42.99, -107.56, 4.8],
};

/** How a state is named in the list of places that fit ("Texas"). */
const STATE_LABELS = new Map(Object.entries(STATES));
// A state that is also a famous city: the label says which, so the two are not mixed up.
STATE_LABELS.set('NY', 'New York state');
STATE_LABELS.set('WA', 'Washington state');
// The District is one city, so it reads like one.
STATE_LABELS.set('DC', 'Washington, DC');
/** For these the city comes first when someone types the name ("New York" and "Washington" are most often the city). */
const CITY_FIRST = new Set(['NY', 'WA']);

/** The pick for a state. `area` says it is too big to measure distances from (the District is one city). */
function stateHit(code) {
  const [lat, lon, zoom] = STATE_VIEWS[code];
  return { label: STATE_LABELS.get(code), lat, lon, zoom, area: code !== 'DC' };
}

/**
 * The state a typed text means, if it means one: exactly its name, with or without "state" after it ("texas",
 * "New York state"), or exactly its two letters ("tx", "ny"). A start of four or more letters that fits only one state's
 * name ("texa", "wisc", "west v") is a looser match, suggested a little lower in the list.
 */
export function statesFor(text) {
  let words = plainWords(text).split(' ').filter(Boolean);
  if (words.length > 1 && words[words.length - 1] === 'state') words = words.slice(0, -1);
  const full = words.join(' ');
  const none = { exact: null, start: null };
  if (!full) return none;
  const named = STATE_BY_NAME.get(full);
  if (named) return { exact: named, start: null };
  if (words.length === 1 && full.length === 2 && Object.hasOwn(STATES, full.toUpperCase())) return { exact: full.toUpperCase(), start: null };
  if (full.length >= 4) {
    const starts = [...STATE_BY_NAME.keys()].filter((n) => n.startsWith(full));
    if (starts.length === 1) return { exact: null, start: STATE_BY_NAME.get(starts[0]) };
  }
  return none;
}

/**
 * Words for places this page has no places for: U.S. territories other than Puerto Rico, and the countries where U.S. bases are.
 * Whole words or phrases, in plain form. They matter only when nothing at all was found, so a real U.S. town with one of these
 * names (Samoa, CA; Germany, PA; Italy, TX; England, AR) is still found as a place.
 */
const OVERSEAS_WORDS = [
  'guam', 'saipan', 'tinian', 'samoa', 'mariana', 'marianas', 'northern mariana islands', 'virgin islands', 'usvi',
  'okinawa', 'japan', 'korea', 'germany', 'italy', 'spain', 'england', 'united kingdom', 'bahrain', 'djibouti', 'overseas',
];

/** Does what was typed name a territory or a place overseas? ("Naples, Italy", "Guam", "okinawa japan") */
export function isOverseas(text) {
  const words = ` ${plainWords(text)} `;
  return OVERSEAS_WORDS.some((w) => words.includes(` ${w} `));
}

/** APO, FPO and DPO mail codes aren't places. */
export const isMilitaryMailZip = (zip) => /^(09\d|340|96[2-6])/.test(zip);

const finite = (n) => typeof n === 'number' && Number.isFinite(n);
const inRange = (lat, lon) => finite(lat) && finite(lon) && lat >= -15 && lat <= 72 && lon >= -180 && lon <= 180;
const place = (label, lat, lon) => ({ label, lat, lon });

/**
 * Finds the place. `loadShard(path)` returns one of the small files, parsed (the page passes a
 * function that downloads it; the tests pass one that reads it from disk). Never throws for
 * something typed: unknown places and odd files come back as a status the page can word.
 *
 *  { status: 'empty' | 'short' | 'badzip' | 'none' | 'military-zip' }
 *  { status: 'overseas' }                   nothing was found, and the words are a territory (Guam) or a country with
 *                                           U.S. bases (isOverseas), so "check the spelling" would be the wrong answer
 *  { status: 'found', picks }               picks[0] is the match. With no state typed, the rest are places
 *                                           with the same name in other states, biggest first (for "Not the
 *                                           one you meant?"); with a state typed, only places in that state.
 *                                           A state typed by name or letters ("Texas", "tx") is a pick too, with
 *                                           the zoom that fits it and area: true (the District is one city)
 *  { status: 'other-state', state, picks }  the name exists, but not in the state that was typed
 */
export async function findPlace(input, loadShard) {
  const q = parseQuery(input);
  if (q.kind === 'empty' || q.kind === 'short' || q.kind === 'badzip') return { status: q.kind };

  /** The point of a ZIP code area, or null when the ZIP code has none. */
  const zipPoint = async (zip) => {
    const shard = await loadShard(zipShardPath(zip));
    const at = shard && Object.hasOwn(shard, zip) ? shard[zip] : null;
    return Array.isArray(at) && inRange(at[0], at[1]) ? place(`ZIP code ${zip}`, at[0], at[1]) : null;
  };
  if (q.kind === 'zip') {
    const here = await zipPoint(q.zip);
    if (here) return { status: 'found', picks: [here] };
    return { status: isMilitaryMailZip(q.zip) ? 'military-zip' : 'none' };
  }
  // A ZIP code inside longer text is the best place to point the map; one with no area is left out.
  if (q.zipInside) {
    const here = await zipPoint(q.zipInside);
    if (here) return { status: 'found', picks: [here] };
  }

  const shard = await loadShard(nameShardPath(q.name));
  const rows = shard && Object.hasOwn(shard, q.name) && Array.isArray(shard[q.name]) ? shard[q.name] : [];
  const all = [];
  for (const r of rows) {
    if (Array.isArray(r) && typeof r[0] === 'string' && STATES[r[0]] && typeof r[3] === 'string' && inRange(r[1], r[2])) {
      all.push({ state: r[0], ...place(`${r[3].slice(0, 60)}, ${r[0]}`, r[1], r[2]) });
    }
  }
  const strip = ({ state, ...p }) => p; // eslint-disable-line no-unused-vars
  let result;
  if (!all.length) {
    result = { status: 'none' };
  } else if (!q.state) {
    result = { status: 'found', picks: all.slice(0, 6).map(strip) };
  } else {
    const here = all.filter((p) => p.state === q.state);
    const elsewhere = all.filter((p) => p.state !== q.state);
    result = here.length ? { status: 'found', picks: here.slice(0, 6).map(strip) } : { status: 'other-state', state: q.state, picks: elsewhere.slice(0, 5).map(strip) };
  }
  // A state typed by name or letters goes first, except New York and Washington, where the city goes first. A start of a state's
  // name goes third, so the places being typed are still in sight. "Springfield, IL" is a place in a state, so it has no state of
  // its own to suggest.
  if (!q.state) {
    const { exact, start } = statesFor(q.typed);
    const code = exact ?? start;
    if (code) {
      const picks = result.status === 'found' ? result.picks : [];
      const at = exact ? (CITY_FIRST.has(exact) ? Math.min(1, picks.length) : 0) : Math.min(2, picks.length);
      picks.splice(at, 0, stateHit(code));
      return { status: 'found', picks: picks.slice(0, 6) };
    }
  }
  if (result.status === 'none' && isOverseas(q.typed)) return { status: 'overseas' };
  return result;
}

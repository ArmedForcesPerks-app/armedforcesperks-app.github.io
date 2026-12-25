// Finds a U.S. place from what someone types on the Near me page: a city or town ("Norfolk, VA"),
// or a 5-digit ZIP code. It turns the words into a point on the map. It sends nothing anywhere
// except the request for one small public file, chosen by the first two characters of what was
// typed (see below), and it keeps nothing.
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
 *  { status: 'found', picks }               picks[0] is the match. With no state typed, the rest are places
 *                                           with the same name in other states, biggest first (for "Not the
 *                                           one you meant?"); with a state typed, only places in that state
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
  if (!all.length) return { status: 'none' };
  if (!q.state) return { status: 'found', picks: all.slice(0, 6).map(strip) };
  const here = all.filter((p) => p.state === q.state);
  const elsewhere = all.filter((p) => p.state !== q.state);
  if (here.length) return { status: 'found', picks: here.slice(0, 6).map(strip) };
  return { status: 'other-state', state: q.state, picks: elsewhere.slice(0, 5).map(strip) };
}

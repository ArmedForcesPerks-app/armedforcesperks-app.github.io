// Builds the small files the Near me page uses to find a city or ZIP code (data/place-search/).
// Run by hand when you want fresher Census data (it changes about once a year); there is no
// schedule, and the page never downloads anything from the Census Bureau, only these files.
//
//   1. Download these from https://www2.census.gov/ into one empty folder and unzip the first three:
//        geo/docs/maps-data/data/gazetteer/2026_Gazetteer/2026_Gaz_zcta_national.zip
//        geo/docs/maps-data/data/gazetteer/2026_Gazetteer/2026_Gaz_place_national.zip
//        geo/docs/maps-data/data/gazetteer/2026_Gazetteer/2026_Gaz_cousubs_national.zip
//        programs-surveys/popest/datasets/2020-2025/cities/totals/sub-est2025.csv
//      (U.S. Census Bureau data is public domain.)
//   2. node tools/place-search/build.mjs <that folder>
//   3. node --test tools/site-logic/test.mjs
//
// What it makes:
//   data/place-search/zip/NN.json    every ZIP code area starting with NN: { "92101": [lat, lon] }
//   data/place-search/name/ab.json   every place starting with "ab": { "norfolk": [[state, lat, lon, name], ...] }
//   data/place-search/index.json     where it came from, when, and how many
// Points are rounded to 2 decimals (about 1 km), plenty for "stores within 25 miles".
//
// Places are the Census "places" (cities, towns, villages, boroughs and census-designated places)
// plus, for the states where towns are the real local governments (New England, New York, New
// Jersey, Pennsylvania, Ohio, Michigan, Wisconsin and Minnesota), their county subdivisions. When
// two places in one state share a name, the biggest is kept. Several states can share a name; the
// page lists them biggest first, using the Census population estimate (the estimate is used only
// to put them in order and is not kept in the files).
//
// Bases: the Census has no place for some big bases (Fort Bragg, Fort Benning and more), and its
// "Fort Bragg" is a town in California. INSTALLATIONS below lists the best-known bases by name, each
// pointing at a Census place that is at or beside it, so "Fort Bragg" finds the Army post first. The
// same list is in the app's scripts/build-places.mjs, so the app and this website find the same bases:
// change both together. The build stops if a place a base points at isn't in the Census files.
//
// Not covered: PO box and military mail ZIP codes (APO, FPO and DPO), which aren't places, and
// the U.S. territories other than Puerto Rico.

import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeName, shardKey, STATES } from '../../assets/place-search.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const out = join(root, 'data/place-search');
const dir = process.argv[2];
if (!dir) {
  console.error('Usage: node tools/place-search/build.mjs <folder with the Census files>');
  process.exit(2);
}

const round2 = (n) => Math.round(n * 100) / 100;
/** The Gazetteer files are separated by "|", with a header line. Returns rows as objects. */
async function table(file, separator) {
  const text = (await readFile(join(dir, file), 'utf8')).replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/).filter(Boolean);
  const head = lines[0].split(separator).map((h) => h.trim());
  return lines.slice(1).map((line) => {
    const cells = line.split(separator);
    return Object.fromEntries(head.map((h, i) => [h, (cells[i] ?? '').trim()]));
  });
}
/** A small CSV reader for the population file (no quoted commas in the columns used, but names can have them). */
async function csv(file) {
  const text = (await readFile(join(dir, file), 'utf8')).replace(/^\uFEFF/, '');
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line) continue;
    const cells = [];
    let cell = '';
    let quoted = false;
    for (const ch of line) {
      if (ch === '"') quoted = !quoted;
      else if (ch === ',' && !quoted) {
        cells.push(cell);
        cell = '';
      } else cell += ch;
    }
    cells.push(cell);
    rows.push(cells);
  }
  const head = rows[0];
  return rows.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

// ---------------------------------------------------------------- population (only to order same names)
const population = new Map();
for (const r of await csv('sub-est2025.csv')) {
  const n = Number(r.POPESTIMATE2025 || r.POPESTIMATE2024 || r.ESTIMATESBASE2020 || 0);
  if (r.SUMLEV === '162') population.set(`p${r.STATE}${r.PLACE}`, n);
  if (r.SUMLEV === '061') population.set(`s${r.STATE}${r.COUNTY}${r.COUSUB}`, n);
}

// ---------------------------------------------------------------- names
// Words the Census adds to a name. Matched case-sensitively at the end, longest first, so "Carson
// City" (a name) keeps its City, and "Jersey City city" loses only the last one.
const SUFFIXES = [
  ' (balance)',
  ' city and borough',
  ' consolidated government',
  ' unified government',
  ' metropolitan government',
  ' metro government',
  ' urban county',
  ' municipality',
  ' zona urbana',
  ' comunidad',
  ' plantation',
  ' township',
  ' borough',
  ' village',
  ' town',
  ' city',
  ' CDP',
];
function plainName(name) {
  let n = name.trim();
  for (let again = true; again; ) {
    again = false;
    for (const s of SUFFIXES) {
      if (n.endsWith(s) && n.length > s.length) {
        n = n.slice(0, -s.length).trim();
        again = true;
        break;
      }
    }
  }
  return n;
}
/** Big places the Census files under a long or odd name, and the plain name people type. */
const KNOWN_ALIASES = new Map([
  ['Urban Honolulu', 'Honolulu'],
  ['Macon-Bibb County', 'Macon'],
  ['Anaconda-Deer Lodge County', 'Anaconda'],
  ['Hartsville/Trousdale County', 'Hartsville'],
]);
/** "Nashville-Davidson metropolitan government (balance)" should also answer to "Nashville". */
function aliases(raw, plain) {
  if (KNOWN_ALIASES.has(plain)) return [KNOWN_ALIASES.get(plain)];
  if (!/government|urban county|Butte-Silver Bow|Helena-West Helena/.test(raw)) return [];
  const first = plain.split(/[-/,]/)[0].trim();
  return first && first !== plain ? [first] : [];
}

/** state + normalized name -> best place (biggest population, then biggest land). */
const best = new Map();
function add({ state, raw, lat, lon, pop, land, cdp }) {
  if (!STATES[state] || !Number.isFinite(lat) || !Number.isFinite(lon)) return;
  const plain = plainName(raw);
  for (const name of [plain, ...aliases(raw, plain)]) {
    const key = normalizeName(name);
    if (key.replace(/ /g, '').length < 2) continue;
    const id = `${state}|${key}`;
    const rank = [pop, cdp ? 0 : 1, land];
    const old = best.get(id);
    if (old && (old.rank[0] > rank[0] || (old.rank[0] === rank[0] && (old.rank[1] > rank[1] || (old.rank[1] === rank[1] && old.rank[2] >= rank[2]))))) continue;
    best.set(id, { state, key, display: name, lat: round2(lat), lon: round2(lon), pop, rank });
  }
}

let placeRows = 0;
for (const r of await table('2026_Gaz_place_national.txt', '|')) {
  placeRows++;
  add({
    state: r.USPS,
    raw: r.NAME,
    lat: Number(r.INTPTLAT),
    lon: Number(r.INTPTLONG),
    pop: population.get(`p${r.GEOID.slice(0, 2)}${r.GEOID.slice(2)}`) ?? 0,
    land: Number(r.ALAND_SQMI) || 0,
    cdp: / CDP$/.test(r.NAME),
  });
}
// County subdivisions in the states where towns and townships are the real local governments.
const TOWN_STATES = new Set(['CT', 'MA', 'ME', 'NH', 'RI', 'VT', 'NY', 'NJ', 'PA', 'OH', 'MI', 'WI', 'MN']);
let subRows = 0;
for (const r of await table('2026_Gaz_cousubs_national.txt', '|')) {
  if (!TOWN_STATES.has(r.USPS) || r.FUNCSTAT !== 'A') continue;
  // Skip areas that aren't towns (unorganized territory, "county subdivisions not defined", CCDs).
  if (!/ (town|city|township|village|borough|plantation)$/.test(r.NAME)) continue;
  subRows++;
  add({
    state: r.USPS,
    raw: r.NAME,
    lat: Number(r.INTPTLAT),
    lon: Number(r.INTPTLONG),
    pop: population.get(`s${r.GEOID.slice(0, 2)}${r.GEOID.slice(2, 5)}${r.GEOID.slice(5)}`) ?? 0,
    land: Number(r.ALAND_SQMI) || 0,
    cdp: false,
  });
}

// ---------------------------------------------------------------- bases the Census has no place for
// [name people type, state, the Census place it is at or beside, that place's state]. The point is that
// place's center, a few miles from the gate: right for "stores within 25 miles". Both the old and the new
// names are listed where the Army or Navy has renamed a base.
const INSTALLATIONS = [
  ['Fort Bragg', 'NC', 'Fayetteville', 'NC'],
  ['Fort Liberty', 'NC', 'Fayetteville', 'NC'],
  ['Camp Lejeune', 'NC', 'Jacksonville', 'NC'],
  ['Cherry Point', 'NC', 'Havelock', 'NC'],
  ['Fort Benning', 'GA', 'Columbus', 'GA'],
  ['Fort Moore', 'GA', 'Columbus', 'GA'],
  ['Fort Gordon', 'GA', 'Augusta', 'GA'],
  ['Fort Eisenhower', 'GA', 'Augusta', 'GA'],
  ['Fort Jackson', 'SC', 'Columbia', 'SC'],
  ['Parris Island', 'SC', 'Beaufort', 'SC'],
  ['Shaw AFB', 'SC', 'Sumter', 'SC'],
  ['Fort Hood', 'TX', 'Fort Cavazos', 'TX'],
  ['Fort Sam Houston', 'TX', 'San Antonio', 'TX'],
  ['Joint Base San Antonio', 'TX', 'San Antonio', 'TX'],
  ['JBSA', 'TX', 'San Antonio', 'TX'],
  ['Dyess AFB', 'TX', 'Abilene', 'TX'],
  ['Goodfellow AFB', 'TX', 'San Angelo', 'TX'],
  ['Fort Rucker', 'AL', 'Fort Novosel', 'AL'],
  ['Maxwell AFB', 'AL', 'Montgomery', 'AL'],
  ['Fort Polk', 'LA', 'Fort Johnson North', 'LA'],
  ['Fort Lee', 'VA', 'Fort Gregg-Adams', 'VA'],
  ['Fort Eustis', 'VA', 'Newport News', 'VA'],
  ['Fort Story', 'VA', 'Virginia Beach', 'VA'],
  ['Naval Station Norfolk', 'VA', 'Norfolk', 'VA'],
  ['Oceana', 'VA', 'Virginia Beach', 'VA'],
  ['Fort Sill', 'OK', 'Lawton', 'OK'],
  ['Tinker AFB', 'OK', 'Midwest City', 'OK'],
  ['Fort Huachuca', 'AZ', 'Sierra Vista', 'AZ'],
  ['Luke AFB', 'AZ', 'Glendale', 'AZ'],
  ['Davis-Monthan AFB', 'AZ', 'Tucson', 'AZ'],
  ['Fort Leavenworth', 'KS', 'Leavenworth', 'KS'],
  ['Fort Detrick', 'MD', 'Frederick', 'MD'],
  ['Joint Base Andrews', 'MD', 'Andrews AFB', 'MD'],
  ['Fort Myer', 'VA', 'Arlington', 'VA'],
  ['Fort Hamilton', 'NY', 'New York', 'NY'],
  ['Fort McCoy', 'WI', 'Sparta', 'WI'],
  ['Naval Station Great Lakes', 'IL', 'North Chicago', 'IL'],
  ['Fort Wainwright', 'AK', 'Fairbanks', 'AK'],
  ['Joint Base Elmendorf-Richardson', 'AK', 'Anchorage', 'AK'],
  ['JBER', 'AK', 'Anchorage', 'AK'],
  ['Fort Shafter', 'HI', 'Honolulu', 'HI'],
  ['Pearl Harbor', 'HI', 'Pearl City', 'HI'],
  ['Joint Base Lewis-McChord', 'WA', 'Fort Lewis', 'WA'],
  ['JBLM', 'WA', 'Fort Lewis', 'WA'],
  ['Naval Base San Diego', 'CA', 'San Diego', 'CA'],
  ['MCAS Miramar', 'CA', 'San Diego', 'CA'],
  ['29 Palms', 'CA', 'Twentynine Palms', 'CA'],
  ['Travis AFB', 'CA', 'Fairfield', 'CA'],
  ['Peterson Space Force Base', 'CO', 'Colorado Springs', 'CO'],
  ['MacDill AFB', 'FL', 'Tampa', 'FL'],
  ['Keesler AFB', 'MS', 'Biloxi', 'MS'],
  ['Hill AFB', 'UT', 'Layton', 'UT'],
  ['Ellsworth AFB', 'SD', 'Box Elder', 'SD'],
  ['Camp Pendleton', 'CA', 'Camp Pendleton Mainside', 'CA'],
  ['Fort Campbell', 'KY', 'Fort Campbell North', 'KY'],
  ['Naval Station Mayport', 'FL', 'Atlantic Beach', 'FL'],
  ['Joint Base Langley-Eustis', 'VA', 'Hampton', 'VA'],
  ['Langley AFB', 'VA', 'Hampton', 'VA'],
  ['Dover AFB', 'DE', 'Dover', 'DE'],
];
const BASE_RANK = 1e12; // bigger than any town, so a base is listed first when its name is shared
const missing = [];
for (const [name, st, near, nearSt] of INSTALLATIONS) {
  const target = best.get(`${nearSt}|${normalizeName(near)}`);
  if (!target) {
    missing.push(`${name}, ${st} points at ${near}, ${nearSt}`);
    continue;
  }
  const key = normalizeName(name);
  best.set(`${st}|${key}`, { state: st, key, display: name, lat: target.lat, lon: target.lon, pop: BASE_RANK, rank: [BASE_RANK, 1, 0] });
}
if (missing.length) {
  console.error(`INSTALLATIONS: these point at a place that isn't in the Census files:\n  ${missing.join('\n  ')}`);
  process.exit(1);
}

/** key -> entries, biggest first (ties: state letters, so the files never change from run to run). */
const byName = new Map();
for (const p of best.values()) {
  if (!byName.has(p.key)) byName.set(p.key, []);
  byName.get(p.key).push(p);
}
const shards = new Map();
for (const [key, list] of [...byName].sort(([a], [b]) => (a < b ? -1 : 1))) {
  list.sort((a, b) => b.pop - a.pop || (a.state < b.state ? -1 : 1));
  const sk = shardKey(key);
  if (!shards.has(sk)) shards.set(sk, {});
  shards.get(sk)[key] = list.map((p) => [p.state, p.lat, p.lon, p.display]);
}

// ---------------------------------------------------------------- ZIP codes
const zips = new Map();
let zipRows = 0;
for (const r of await table('2026_Gaz_zcta_national.txt', '|')) {
  const lat = Number(r.INTPTLAT);
  const lon = Number(r.INTPTLONG);
  if (!/^\d{5}$/.test(r.GEOID) || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
  zipRows++;
  const sk = r.GEOID.slice(0, 2);
  if (!zips.has(sk)) zips.set(sk, {});
  zips.get(sk)[r.GEOID] = [round2(lat), round2(lon)];
}

// ---------------------------------------------------------------- write
await rm(out, { recursive: true, force: true });
await mkdir(join(out, 'zip'), { recursive: true });
await mkdir(join(out, 'name'), { recursive: true });
const sortedObject = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
for (const [k, v] of zips) await writeFile(join(out, 'zip', `${k}.json`), JSON.stringify(sortedObject(v)) + '\n');
for (const [k, v] of shards) await writeFile(join(out, 'name', `${k}.json`), JSON.stringify(v) + '\n');
const index = {
  note: 'Made by tools/place-search/build.mjs from U.S. Census Bureau data (public domain). Do not edit by hand.',
  sources: ['2026 Gazetteer: ZIP Code Tabulation Areas, places and county subdivisions', 'Vintage 2025 population estimates (only to put same-named places in order)'],
  generated: new Date().toISOString().slice(0, 10),
  zipFiles: zips.size,
  zips: zipRows,
  nameFiles: shards.size,
  names: byName.size,
  places: best.size,
  bases: INSTALLATIONS.length,
};
await writeFile(join(out, 'index.json'), JSON.stringify(index, null, 2) + '\n');
console.log(`${placeRows} places and ${subRows} county subdivisions -> ${best.size} places under ${byName.size} names in ${shards.size} files; ${INSTALLATIONS.length} bases; ${zipRows} ZIP codes in ${zips.size} files`);

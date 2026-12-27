// GENERATED, do not edit by hand. Copied from the app repo's src/lib/military-places.ts (the app's next-build patch 0029, not merged there yet, sha256 731e7c3a97be)
// with only the TypeScript types removed, so the website uses exactly the same rules as the app.
/**
 * Military places for the "Near me" tab (bases, base stores, VA places, and links to veteran groups): file
 * validation and the helpers the box uses. Shared by the app and the Node tests, so (like locations.ts) it has no
 * imports and uses only erasable TypeScript.
 *
 * The file is the website's published copy of the research thread's places file (schema 1):
 *
 *   https://armedforcesperks.com/data/places.json
 *
 * Privacy: one nationwide file, the same for everyone. It is downloaded only when the person opens the box on Near
 * me; the request carries no location, account, device ID or cookies. What is nearby is worked out on the phone.
 *
 * Every text in it is shown as plain text, never as HTML. Links are https only. Unknown keys are ignored and a
 * row that doesn't check out is skipped, so a bad row can't break the file. A file with no places in it, or one that
 * can't be read, is treated as "no places": the box stays hidden (parseMilitaryPlaces returns null).
 */

export const PLACES_SCHEMA = 1;
/** A file longer than this many characters is refused (the finished file is about 0.2 MB; with clinics, about 0.8 MB). */
export const MAX_PLACES_CHARS = 2_000_000;
/** More rows than this and the file is refused. */
export const MAX_PLACE_ROWS = 5000;

const MAX_GROUPS = 8;
const MAX_KINDS = 40;
const MAX_NOTES = 60;
const MAX_LINKS = 8;
const MAX_DEALS = 8;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
/** The build time, like 2026-12-26T21:09Z (a plain date is fine too). */
const GENERATED = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?Z?)?$/;
const DEAL_ID = /^AFP-\d{4,}$/;
/** A plain https link (same rule as the deal list's and the store list's links). */
const HTTPS_URL = /^https:\/\/[^\s/?#@]+\.[^\s/?#@]+([/?#][^\s]*)?$/i;
const KEY = /^[a-z][a-z0-9-]{0,29}$/;
const PLACE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
const STATE = /^[A-Z]{2}$/;
const PHONE = /^\d{3}-\d{3}-\d{4}( ext\. \d{1,6})?$/;
const EMAIL = /\S+@\S+\.\S+/;
/**
 * Google Play doesn't allow apps that help sell firearms or ammunition. Same words as LOCAL_RESTRICTED_WORDS in
 * locations.ts (copied because this file has no imports; a test keeps them equal).
 */
export const PLACE_RESTRICTED_WORDS = /\b(fire ?arms?|ammo|ammunition|guns?|handguns?|rifles?|pistols?|shotguns?)\b/i;
const RESTRICTED_ALLOWED = /\bBlack Rifle Coffee\b/gi;
const restricted = (s        ) => PLACE_RESTRICTED_WORDS.test(s.replace(RESTRICTED_ALLOWED, ''));

                                                 

/** Who can shop in a store: for each audience, `yes`, or `some` (some veterans only, after a sign-up). */
                                                                                        
                                                               
/** Chris's order everywhere: active duty, guard and reserve, veterans, retirees, then families. */
export const AUDIENCE_ORDER             = ['activeDuty', 'guardReserve', 'veteran', 'retiree', 'family'];

/** One of the tiles: Bases, Base stores, VA, Veteran groups. `notes` are ids into the file's notes, shown with the group. */
                                                                                        
                                                                                                                                 
                                                                        
                             
             
               
                                       
                
               
                
                                   
              
                 
               
              
                  
                
                    
                                            
             
                        
                                                                        
                     
                     
                                                                                
                  
                                                                                             
                   
  
/** A card that only links out to an official finder (veteran groups, and the two exchanges). */
                                                                                                  

                              
                    
                       
                                
                                
                                                                         
                         
                          
                                   
                     
                          
  

/** Plain text: control characters and runs of spaces become one space; anything that looks like HTML or an email address is dropped. */
function text(value         , max        )         {
  if (typeof value !== 'string') return '';
  const s = value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
  if (s.length > max || /[<>]/.test(s) || EMAIL.test(s)) return '';
  return s;
}

function link(value         )         {
  return typeof value === 'string' && value.length <= 300 && HTTPS_URL.test(value) ? value : '';
}

function dealIds(value         )           {
  const out           = [];
  if (Array.isArray(value)) for (const d of value) if (typeof d === 'string' && DEAL_ID.test(d) && !out.includes(d)) out.push(d);
  return out.slice(0, MAX_DEALS);
}

function noteIds(value         )           {
  const out           = [];
  if (Array.isArray(value)) for (const n of value) if (typeof n === 'string' && KEY.test(n) && !out.includes(n)) out.push(n);
  return out.slice(0, 10);
}

function accessOf(value         )                {
  if (!value || typeof value !== 'object') return null;
  const o = value                           ;
  const out         = {};
  for (const a of AUDIENCE_ORDER) if (o[a] === 'yes' || o[a] === 'some') out[a] = o[a]                  ;
  return Object.keys(out).length ? out : null;
}

function linksOf(value         )              {
  const out              = [];
  if (!Array.isArray(value)) return out;
  for (const row of value.slice(0, MAX_LINKS)) {
    const x = (row ?? {})                           ;
    const id = typeof x.id === 'string' && PLACE_ID.test(x.id) ? x.id : '';
    const name = text(x.name, 80);
    const org = text(x.org, 80);
    const url = link(x.url);
    if (!id || !name || !url || restricted(name) || out.some((l) => l.id === id)) continue;
    out.push({ id, name, org, url, dealIds: dealIds(x.dealIds) });
  }
  return out;
}

/** Checks a downloaded (or cached) places file. Returns null if it can't be used or has no places. Never throws. */
export function parseMilitaryPlaces(raw         )                        {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw                           ;
  if (typeof o.schema !== 'number' || o.schema > PLACES_SCHEMA) return null;
  if (typeof o.generated !== 'string' || !GENERATED.test(o.generated)) return null;
  if (!Array.isArray(o.groups) || o.groups.length === 0 || !Array.isArray(o.places)) return null;
  if (o.places.length === 0 || o.places.length > MAX_PLACE_ROWS) return null;

  const groups               = [];
  for (const g of o.groups.slice(0, MAX_GROUPS)) {
    const x = (g ?? {})                           ;
    const key = typeof x.key === 'string' && KEY.test(x.key) ? x.key : '';
    const label = text(x.label, 40);
    if (!key || !label || groups.some((q) => q.key === key)) continue;
    groups.push({ key, label, about: text(x.about, 200), notes: noteIds(x.notes) });
  }
  if (!groups.length) return null;

  const notes = new Map                   ();
  const rawNotes = o.notes && typeof o.notes === 'object' ? (o.notes                           ) : {};
  for (const id of Object.keys(rawNotes).slice(0, MAX_NOTES)) {
    const x = (rawNotes[id] ?? {})                           ;
    const body = text(x.text, 1500);
    if (!KEY.test(id) || !body || restricted(body)) continue;
    const sources = Array.isArray(x.sources) ? x.sources.map(link).filter(Boolean).slice(0, 4) : [];
    notes.set(id, { id, text: body, sources });
  }

  const kinds = new Map                   ();
  const rawKinds = o.kinds && typeof o.kinds === 'object' ? (o.kinds                           ) : {};
  for (const key of Object.keys(rawKinds).slice(0, MAX_KINDS)) {
    const x = (rawKinds[key] ?? {})                           ;
    const group = typeof x.group === 'string' ? x.group : '';
    const label = text(x.label, 60);
    if (!KEY.test(key) || !label || !groups.some((g) => g.key === group)) continue;
    kinds.set(key, { key, group, label, notes: noteIds(x.notes), dealIds: dealIds(x.dealIds), access: accessOf(x.access) });
  }

  const places                  = [];
  const byId = new Map                       ();
  for (const row of o.places) {
    const x = (row ?? {})                           ;
    const id = typeof x.id === 'string' && PLACE_ID.test(x.id) ? x.id : '';
    const kind = typeof x.kind === 'string' ? kinds.get(x.kind) : undefined;
    const name = text(x.name, 120);
    const state = typeof x.state === 'string' && STATE.test(x.state) ? x.state : '';
    const url = link(x.url);
    if (!id || !kind || !name || !state || !url || byId.has(id)) continue;
    const city = text(x.city, 60);
    const address = text(x.address, 120);
    if (restricted(name) || restricted(city) || restricted(address)) continue;
    const lat = typeof x.lat === 'number' && Number.isFinite(x.lat) && x.lat >= -90 && x.lat <= 90 ? x.lat : null;
    const lon = typeof x.lon === 'number' && Number.isFinite(x.lon) && x.lon >= -180 && x.lon <= 180 ? x.lon : null;
    const placed = lat !== null && lon !== null;
    const phone = typeof x.phone === 'string' && PHONE.test(x.phone) ? x.phone : '';
    const place                = {
      id,
      kind: kind.key,
      group: kind.group,
      name,
      state,
      url,
      branch: text(x.branch, 40),
      city,
      zip: typeof x.zip === 'string' && /^\d{5}(-\d{4})?$/.test(x.zip) ? x.zip : '',
      address,
      phone,
      phoneNote: phone ? text(x.phoneNote, 120) : '',
      on: typeof x.on === 'string' && PLACE_ID.test(x.on) ? x.on : '',
      alsoDealIds: dealIds(x.alsoDealIds),
      lat: placed ? lat : null,
      lon: placed ? lon : null,
      checked: typeof x.checked === 'string' && ISO_DATE.test(x.checked) ? x.checked : '',
      recheck: x.recheck === true,
    };
    places.push(place);
    byId.set(id, place);
  }
  if (!places.length) return null;

  const sectionNotes = noteIds(o.sectionNotes);
  return { generated: o.generated, groups, kinds, notes, sectionNotes, places, byId, links: linksOf(o.links), storeLinks: linksOf(o.storeLinks) };
}

// ---------------------------------------------------------------------------
// Words and lists
// ---------------------------------------------------------------------------

const AUDIENCE_WORDS                                     = {
  activeDuty: ['active duty', 'some active duty'],
  guardReserve: ['guard and reserve', 'some guard and reserve'],
  veteran: ['veterans', 'some veterans'],
  retiree: ['retirees', 'some retirees'],
  family: ['families', 'some families'],
};

/** A list in a sentence, with the comma before the last item (Chris's rule): "a", "a and b", "a, b, and c". */
export function sentenceList(items          )         {
  if (items.length <= 1) return items.join('');
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

/** "Who can shop: active duty, guard and reserve, some veterans, retirees, and families." Null when the kind has no such line. */
export function whoCanShop(access               )                {
  if (!access) return null;
  const parts = AUDIENCE_ORDER.filter((a) => access[a]).map((a) => AUDIENCE_WORDS[a][access[a] === 'some' ? 1 : 0]);
  return parts.length ? `Who can shop: ${sentenceList(parts)}.` : null;
}

/** The number to dial: digits only, no extension (the person adds it on the phone's keypad). */
export function telNumber(phone        )         {
  return phone.replace(/ ext\. \d+$/, '').replace(/\D/g, '');
}

/** The part of a link a person recognizes: its site, like "www.va.gov". */
export function siteOf(url        )         {
  const m = /^https:\/\/([^/?#]+)/i.exec(url);
  return m ? m[1].replace(/^www\./i, '') : '';
}

/** "Camp Pendleton, CA" or "San Diego, CA 92134": the line under a place's name. */
export function cityLine(p               )         {
  const head = p.city ? `${p.city}, ${p.state}` : p.state;
  return p.zip ? `${head} ${p.zip}` : head;
}

// ---------------------------------------------------------------------------
// What the box shows
// ---------------------------------------------------------------------------

                                                      
                                                                

/** The places of one group that have a position (they get a pin). */
export function placedInGroup(data                , group        )                  {
  return data.places.filter((p) => p.group === group && p.lat !== null && p.lon !== null);
}

/** The places of the picked groups that have a position, for the map's pins. */
export function pinsFor(data                , picked          )                  {
  return data.places.filter((p) => p.lat !== null && p.lon !== null && picked.includes(p.group));
}

/** A group's placed places, closest to `from` first. */
export function nearestPlaces(data                , group        , from       , distance          )              {
  const out              = [];
  for (const place of placedInGroup(data, group)) out.push({ place, miles: distance(from, { lat: place.lat          , lon: place.lon           }) });
  out.sort((a, b) => a.miles - b.miles || a.place.name.localeCompare(b.place.name));
  return out;
}

/** The state of the base closest to `from` (within 250 miles), or '' when there isn't one: where "your area" is, roughly. */
export function homeState(data                , from              , distance          )         {
  if (!from) return '';
  let best = '';
  let bestMiles = 250;
  for (const p of data.places) {
    if (p.lat === null || p.lon === null || data.kinds.get(p.kind)?.group !== 'base') continue;
    const miles = distance(from, { lat: p.lat, lon: p.lon });
    if (miles < bestMiles) {
      bestMiles = miles;
      best = p.state;
    }
  }
  return best;
}

/**
 * A group's places that have no position (listed only, no pin), in the order a person nearby would want: the ones in the
 * state of the closest base first (stores that name their base, the closest base first), then everything else by state and name.
 */
export function listOnlyPlaces(data                , group        , from              , distance          )                  {
  const here = homeState(data, from, distance);
  const keyed = data.places
    .filter((p) => p.group === group && (p.lat === null || p.lon === null))
    .map((place) => {
      const base = place.on ? data.byId.get(place.on) : undefined;
      const via = from && base && base.lat !== null && base.lon !== null ? distance(from, { lat: base.lat, lon: base.lon }) : Infinity;
      return { place, via, mine: here && place.state === here ? 0 : 1 };
    });
  keyed.sort(
    (a, b) =>
      a.mine - b.mine ||
      (a.via === b.via ? 0 : a.via < b.via ? -1 : 1) ||
      a.place.state.localeCompare(b.place.state) ||
      a.place.name.localeCompare(b.place.name),
  );
  return keyed.map((k) => k.place);
}

/** The link cards that belong to a group: the veteran groups' finders, and the two exchange store finders at the end of Base stores. */
export function linksForGroup(data                , group        )              {
  if (group === 'vetgroup') return data.links;
  if (group === 'store') return data.storeLinks;
  return [];
}

/** The groups that have something to show (a place or a link card): a tile for a group with nothing behind it is left out. */
export function groupsWithContent(data                )               {
  return data.groups.filter((g) => data.places.some((p) => p.group === g.key) || linksForGroup(data, g.key).length > 0);
}

/** The AFP deals to link on a place: its own extras first, then its kind's, each once. */
export function relatedDealIds(data                , place               )           {
  const out           = [];
  for (const id of [...place.alsoDealIds, ...(data.kinds.get(place.kind)?.dealIds ?? [])]) if (!out.includes(id)) out.push(id);
  return out;
}

/** The notes that go with a group: its own (shown first, as they are) and those of the kinds that have places in it (shown once). */
export function groupNotes(data                , group        )                                           {
  const g = data.groups.find((x) => x.key === group);
  const own = (g?.notes ?? []).map((id) => data.notes.get(id)).filter((n)                 => !!n);
  const usedKinds = new Set(data.places.filter((p) => p.group === group).map((p) => p.kind));
  const ids           = [];
  for (const [key, kind] of data.kinds) {
    if (kind.group !== group || !usedKinds.has(key)) continue;
    for (const id of kind.notes) if (!ids.includes(id) && !g?.notes.includes(id)) ids.push(id);
  }
  return { own, kinds: ids.map((id) => data.notes.get(id)).filter((n)                 => !!n) };
}

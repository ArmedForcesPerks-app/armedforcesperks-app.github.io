// GENERATED, do not edit by hand. Copied from the app repo's src/lib/locations.ts (commit ef8be56)
// with only the TypeScript types removed, so the website uses exactly the same rules as the app.
/**
 * Store locations for the "Near me" map: file validation, distances and nearby search.
 *
 * Shared by the app and the Node tests, so (like deals.ts) it has no imports and uses only
 * erasable TypeScript.
 *
 * Privacy: everything here runs on the phone. The phone downloads one nationwide store list
 * (the same file for everyone), then works out what's nearby by itself. Your location is
 * never sent anywhere.
 *
 * Data: OpenStreetMap, © OpenStreetMap contributors, Open Database License (ODbL 1.0), plus
 * local businesses whose military offer was checked by hand on each business's own website.
 */

export const LOCATIONS_SCHEMA = 1;
/** A downloaded list smaller than this is treated as a mistake. */
export const MIN_STORES = 200;
const MAX_STORES = 250_000;
const MAX_BRANDS = 500;

/** A local business (not a chain) whose military offer was read on the business's own website. */
                          
                                                               
                
                                                                                
                   
                                                              
                 
                                                               
                  
  

                          
              
               
                                                           
                  
                                                         
                         
                                                                                                  
                     
  

                     
                             
                
              
              
                                                                        
                
  

                              
                    
                                                              
                         
                       
                  
  

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const DEAL_ID = /^AFP-\d{4,}$/;
const MAX_LOCAL = 20_000;
/** A plain https link (same rule as the deal list's links). */
const HTTPS_URL = /^https:\/\/[^\s/?#@]+\.[^\s/?#@]+([/?#][^\s]*)?$/i;
/**
 * Google Play doesn't allow apps that help sell firearms or ammunition. Same words as
 * RESTRICTED_WORDS in deals.ts (copied because this file has no imports; a test keeps them equal).
 */
export const LOCAL_RESTRICTED_WORDS = /\b(fire ?arms?|ammo|ammunition|guns?|handguns?|rifles?|pistols?|shotguns?)\b/i;
const RESTRICTED_ALLOWED = /\bBlack Rifle Coffee\b/gi;
const restricted = (s        ) => LOCAL_RESTRICTED_WORDS.test(s.replace(RESTRICTED_ALLOWED, ''));

function text(value         , max        )         {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

/** Checks a downloaded (or cached) locations file. Returns null if it can't be used. Never throws. */
export function parseLocationsFile(raw         )                        {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw                           ;
  if (typeof o.schema !== 'number' || o.schema > LOCATIONS_SCHEMA) return null;
  if (typeof o.generated !== 'string' || !ISO_DATE.test(o.generated)) return null;
  if (!Array.isArray(o.brands) || o.brands.length === 0 || o.brands.length > MAX_BRANDS) return null;
  if (!Array.isArray(o.stores) || o.stores.length > MAX_STORES) return null;

  const brands               = [];
  for (const b of o.brands) {
    const x = (b ?? {})                           ;
    const rawKey = text(x.key, 40);
    const key = /^[a-z0-9]+$/.test(rawKey) ? rawKey : '';
    const name = text(x.name, 60);
    const deals = Array.isArray(x.deals) ? x.deals.filter((d)              => typeof d === 'string' && DEAL_ID.test(d)).slice(0, 10) : [];
    // Keep the slot even if a brand is broken, so store indexes still line up; it just shows nothing.
    brands.push({ key, name, deals: key && name ? deals : [], participating: x.participating === true });
  }

  const stores          = [];
  for (const row of o.stores) {
    if (!Array.isArray(row)) continue;
    const [b, lat, lon, label] = row             ;
    if (typeof b !== 'number' || !Number.isInteger(b) || b < 0 || b >= brands.length) continue;
    if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) continue;
    stores.push({ brand: b, lat, lon, label: text(label, 100) });
  }
  if (stores.length < MIN_STORES) return null;

  // Local businesses: [lat, lon, name, address, category, offer, source page, date checked].
  // Each one becomes its own one-store "brand" after the chains, so the map and list treat it
  // like any store; a row that doesn't check out is skipped.
  const local = Array.isArray(o.local) ? o.local.slice(0, MAX_LOCAL) : [];
  for (const row of local) {
    if (!Array.isArray(row)) continue;
    const [lat, lon, name, label, category, offer, source, checked] = row             ;
    if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) continue;
    const n = text(name, 80);
    const info             = {
      offer: text(offer, 200),
      category: text(category, 40),
      source: typeof source === 'string' && source.length <= 300 && HTTPS_URL.test(source) ? source : '',
      checked: typeof checked === 'string' && ISO_DATE.test(checked) ? checked : '',
    };
    if (!n || !info.offer || !info.category || !info.source || !info.checked) continue;
    if (restricted(n) || restricted(info.offer)) continue;
    brands.push({ key: `local${brands.length}`, name: n, deals: [], participating: false, local: info });
    stores.push({ brand: brands.length - 1, lat, lon, label: text(label, 100) });
  }
  const osmDate = typeof o.osmDate === 'string' && ISO_DATE.test(o.osmDate) ? o.osmDate : null;
  return { generated: o.generated, osmDate, brands, stores };
}

// ---------------------------------------------------------------------------
// Distance and nearby search
// ---------------------------------------------------------------------------

                                                 

const EARTH_MILES = 3958.8;
const RAD = Math.PI / 180;

export function distanceMiles(a       , b       )         {
  const dLat = (b.lat - a.lat) * RAD;
  const dLon = (b.lon - a.lon) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_MILES * Math.asin(Math.min(1, Math.sqrt(h)));
}

                                                          

/**
 * Stores within `radiusMiles` of `center`, closest first, at most `limit`.
 * `include(brandIndex)` decides which chains count (e.g. only ones with a current deal).
 */
export function nearbyStores(
  stores         ,
  center       ,
  radiusMiles        ,
  limit        ,
  include                            ,
)                {
  // Cheap box check first, then the exact distance.
  const dLat = radiusMiles / 69;
  const cos = Math.max(0.01, Math.cos(center.lat * RAD));
  const dLon = radiusMiles / (69 * cos);
  const out                = [];
  for (const s of stores) {
    if (Math.abs(s.lat - center.lat) > dLat) continue;
    let lonDiff = Math.abs(s.lon - center.lon);
    if (lonDiff > 180) lonDiff = 360 - lonDiff;
    if (lonDiff > dLon) continue;
    if (!include(s.brand)) continue;
    const miles = distanceMiles(center, s);
    if (miles <= radiusMiles) out.push({ store: s, miles });
  }
  out.sort((a, b) => a.miles - b.miles);
  return out.slice(0, limit);
}

/** [west, south, east, north], as the map reports its visible area. */
                                                      

/** Stores inside the visible map area, closest to `center` first, at most `limit`. */
export function storesInBounds(
  stores         ,
  bounds        ,
  center       ,
  limit        ,
  include                            ,
)                {
  const [w, s, e, n] = bounds;
  const wraps = w > e; // area crosses the 180° line (Guam / Marianas side)
  const out                = [];
  for (const st of stores) {
    if (st.lat < s || st.lat > n) continue;
    if (wraps ? st.lon < w && st.lon > e : st.lon < w || st.lon > e) continue;
    if (!include(st.brand)) continue;
    out.push({ store: st, miles: distanceMiles(center, st) });
  }
  out.sort((a, b) => a.miles - b.miles);
  return out.slice(0, limit);
}

/** Business name reduced for comparing: "The Home Depot" and "Home Depot" match, as do "&" and "and". */
export function businessKey(name        )         {
  return name
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/^the\s+/, '')
    .replace(/[^a-z0-9]/g, '');
}

/**
 * The deals that belong to a chain on the map. Deal IDs can be renumbered when the deal sheet
 * changes, so an ID only counts if the deal's business name matches the chain; otherwise the
 * deal is found by name. This way a store can never show another business's deal.
 * (For IDs, a name that starts the same way also counts, e.g. "Regal" and "Regal Cinemas".)
 */
export function dealsForBrand                                        (
  brand                                    ,
  byId                ,
  byName                  ,
)      {
  const key = businessKey(brand.name);
  if (!key) return [];
  const out      = [];
  for (const id of brand.deals) {
    const d = byId.get(id);
    if (!d) continue;
    // The store file found this ID by name ("Regal" may be "Regal Cinemas" in the deal sheet), so
    // a name that starts the same way is the same business. Anything else is a renumbered ID.
    const dk = businessKey(d.name);
    if (dk === key || dk.startsWith(key) || key.startsWith(dk)) out.push(d);
  }
  for (const d of byName.get(key) ?? []) if (!out.includes(d)) out.push(d);
  return out;
}

export function formatMiles(miles        )         {
  if (miles < 0.1) return 'Under 0.1 mi';
  if (miles < 10) return `${miles.toFixed(1)} mi`;
  return `${Math.round(miles)} mi`;
}

/** Stable ID for a store (used for map features and list keys). */
export function storeId(s       )         {
  return `${s.brand}:${s.lat.toFixed(5)},${s.lon.toFixed(5)}`;
}

/**
 * Links that open directions in the person's own maps app. Only the STORE's position and
 * name go into the link, never the person's location (their maps app works that out).
 *  - geo: opens the phone's default maps app on Android.
 *  - the https link is the fallback (Google Maps in the browser or app).
 */
export function directionsLinks(store       , name        )                               {
  const lat = store.lat.toFixed(5);
  const lon = store.lon.toFixed(5);
  const q = encodeURIComponent(`${name}${store.label ? `, ${store.label}` : ''}`.replace(/[()]/g, ' ').slice(0, 140));
  return {
    geo: `geo:${lat},${lon}?q=${lat},${lon}(${q})`,
    web: `https://www.google.com/maps/search/?api=1&query=${lat}%2C${lon}`,
  };
}

/** The continental U.S., used when the person browses without sharing location. */
export const US_BOUNDS         = [-125, 24.5, -66.9, 49.4];

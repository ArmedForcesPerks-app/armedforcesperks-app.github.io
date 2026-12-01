// Saved deals and My savings on the website, kept only in this browser (localStorage), the way
// the app keeps them only on the phone. Same names and formats as the app (src/lib/storage.ts):
// a list of saved deal IDs, and the savings entries that parseEntries checks (savings-lib.js).
//
// Nothing here is ever sent anywhere: there is no account, no cookie and no server. The website
// and the app don't share what they save. Clearing this site's data in the browser, or "Clear
// saved data in this browser" on the Saved page, erases it.

import { newEntryId, parseEntries, sortEntries } from './savings-lib.js';

const KEYS = { favorites: 'afp.favorites.v1', savings: 'afp.savings.v1' };
const CHANGED = 'afp-saved-change';
const DEAL_ID = /^AFP-\d{4,}$/;

let works = null;

/**
 * False when the browser won't let this site store anything (for example, when it blocks all
 * site data). The pages then hide Save and "I used this" and say why on the Saved page.
 */
export function storageWorks() {
  if (works !== null) return works;
  try {
    const k = 'afp.check';
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    works = true;
  } catch {
    works = false;
  }
  return works;
}

function read(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw == null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
}

/** Returns false when the browser refused (storage blocked or full), so the page can say so. */
function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    return false;
  }
  window.dispatchEvent(new Event(CHANGED));
  return true;
}

/** The IDs of the saved deals. Anything that isn't a deal ID is dropped. */
export function savedIds() {
  const raw = read(KEYS.favorites);
  return new Set(Array.isArray(raw) ? raw.filter((id) => typeof id === 'string' && DEAL_ID.test(id)) : []);
}

/** Saves or unsaves a deal. Returns true or false for saved now, or null if the browser refused. */
export function toggleSaved(id) {
  const ids = savedIds();
  if (ids.has(id)) ids.delete(id);
  else ids.add(id);
  return write(KEYS.favorites, [...ids]) ? ids.has(id) : null;
}

/** My savings entries, newest first, checked the same way as the app. */
export function savingsEntries() {
  return sortEntries(parseEntries(read(KEYS.savings)));
}

/** entry: { dealId, dealName, cents, date, note }. Returns false if the browser refused. */
export function addSaving(entry) {
  return write(KEYS.savings, sortEntries([...savingsEntries(), { ...entry, id: newEntryId() }]));
}

export function updateSaving(id, update) {
  return write(KEYS.savings, sortEntries(savingsEntries().map((e) => (e.id === id ? { ...e, ...update } : e))));
}

export function deleteSaving(id) {
  return write(KEYS.savings, savingsEntries().filter((e) => e.id !== id));
}

/** Erases saved deals and My savings from this browser. */
export function clearSaved() {
  try {
    localStorage.removeItem(KEYS.favorites);
    localStorage.removeItem(KEYS.savings);
  } catch {
    return false;
  }
  window.dispatchEvent(new Event(CHANGED));
  return true;
}

/** Calls fn after saved deals or savings change, in this tab or in another tab of this site. */
export function onSavedChange(fn) {
  window.addEventListener(CHANGED, fn);
  window.addEventListener('storage', (e) => {
    if (e.key === null || e.key === KEYS.favorites || e.key === KEYS.savings) fn();
  });
}

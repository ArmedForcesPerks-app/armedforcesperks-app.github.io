// Searches for the Deals page. The search index is built in a Web Worker (search-worker.js), so the page
// never freezes while it is built, which takes several seconds on a slow phone. Where a worker can't run
// (a very old browser), the same search runs on the page itself, and the index is built on first use.

import { buildIndex, searchDeals } from './search.js';

/**
 * text: the deal list as the page downloaded it (JSON text), deals: the same list, checked.
 * Returns { search(query) -> Promise of the app's search result }. Starts building the index right away.
 */
export function createSearcher(text, deals) {
  let worker = null;
  let local = null;
  const pending = new Map();
  let nextId = 1;

  function searchHere(query) {
    local ??= buildIndex(deals);
    return searchDeals(local, query);
  }

  /** The worker is gone or can't search: answer everything waiting, and everything after, on the page. */
  function giveUp() {
    worker?.terminate();
    worker = null;
    for (const [id, p] of pending) {
      pending.delete(id);
      setTimeout(() => p.resolve(searchHere(p.query)), 0);
    }
  }

  try {
    worker = new Worker('/assets/search-worker.js', { type: 'module' });
    worker.addEventListener('message', (e) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      if (e.data.result) p.resolve(e.data.result);
      else {
        giveUp();
        setTimeout(() => p.resolve(searchHere(p.query)), 0);
      }
    });
    worker.addEventListener('error', giveUp);
    worker.addEventListener('messageerror', giveUp);
    worker.postMessage({ type: 'init', text });
  } catch {
    worker = null;
  }

  return {
    search(query) {
      if (!worker) return new Promise((resolve) => setTimeout(() => resolve(searchHere(query)), 0));
      return new Promise((resolve) => {
        const id = nextId++;
        pending.set(id, { resolve, query });
        worker.postMessage({ type: 'search', id, query });
      });
    },
  };
}

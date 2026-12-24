// Runs the Deals page's search off the page's main thread (a Web Worker), so typing and scrolling stay
// smooth while the search index is built. The index is the slow part: with thousands of deals it takes
// a second on a computer and several seconds on a slow phone.
//
// The page sends the deal list it already downloaded ({ type: 'init', text }); after that each
// { type: 'search', id, query } is answered with { id, result }, using the app's own search rules
// (search.js). Nothing here touches the network, and nothing a visitor types leaves the browser.

import { checkDealsFile } from './deals-lib.js';
import { buildIndex, searchDeals } from './search.js';

let index = null;

self.addEventListener('message', (e) => {
  const m = e.data;
  if (m.type === 'init') {
    const file = checkDealsFile(JSON.parse(m.text), '2000-01-01');
    index = file ? buildIndex(file.deals) : null;
  } else if (m.type === 'search') {
    // null tells the page that the worker couldn't search, so it searches on its own.
    self.postMessage({ id: m.id, result: index ? searchDeals(index, m.query) : null });
  }
});

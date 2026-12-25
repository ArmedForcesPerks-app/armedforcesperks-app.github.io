// Reads the deal list for the home page off the page's main thread (a Web Worker), so scrolling and
// tapping stay smooth while a list of thousands of deals is downloaded and checked. The page itself
// only needs a few small things from it: Ending soon, which life moments have enough deals, which
// groups the "Showing" box can offer, and how many deals there are.
//
// It downloads the same public file the Deals page uses (/data/deals.json) and uses the app's own rules
// (deals-lib.js and moments-lib.js, copied from the app) to check and filter it. Nothing here touches
// anything but that one file from this website, and nothing a visitor picks leaves the browser.
//
// Messages in:  { type: 'init' }  and  { type: 'query', id, who, today }
// Messages out: { type: 'ready', generated, choices, tags, moments }, { type: 'answer', id, count, ending }
//               and { type: 'failed' } when the list can't be loaded or doesn't pass its checks.

import { audiencesOf, checkDealsFile, EMPTY_FILTERS, endingSoonFor, endsParts, filterDeals, headlineOf, statusChoicesOf } from './deals-lib.js';
import { momentsWithDeals } from './moments-lib.js';

/** How many Ending soon cards the home page shows before "See all". */
const SHOWN = 8;

let deals = null;

async function load() {
  const res = await fetch('/data/deals.json');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const file = checkDealsFile(JSON.parse(await res.text()), '2000-01-01');
  if (!file) throw new Error('Deal list failed its checks');
  deals = file.deals;
  self.postMessage({
    type: 'ready',
    generated: file.generated,
    choices: statusChoicesOf(deals),
    tags: audiencesOf(deals),
    moments: momentsWithDeals(deals).map((m) => m.key),
  });
}

/** One Ending soon card, the same words the Deals page's card shows. */
function card(deal, today) {
  const h = headlineOf(deal);
  const headline = h ? [h.small === 'UP TO' ? 'UP TO' : '', h.big, h.small === 'UP TO' ? '' : h.small].filter(Boolean).join(' ') : '';
  const { lead, when } = endsParts(deal.expires, today);
  return { id: deal.id, name: deal.name, lead, when, headline };
}

self.addEventListener('message', (e) => {
  const m = e.data;
  if (m.type === 'init') {
    load().catch(() => self.postMessage({ type: 'failed' }));
  } else if (m.type === 'query' && deals) {
    const who = m.who ?? {};
    const filters = {
      ...EMPTY_FILTERS,
      statuses: Array.isArray(who.statuses) ? who.statuses : [],
      audiences: Array.isArray(who.audiences) ? who.audiences : [],
      confirmedOnly: who.confirmedOnly === true,
    };
    const ending = endingSoonFor(deals, filters, m.today);
    self.postMessage({
      type: 'answer',
      id: m.id,
      count: filterDeals(deals, filters, m.today).length,
      ending: { total: ending.length, cards: ending.slice(0, SHOWN).map((d) => card(d, m.today)) },
    });
  }
});

// Free page for armedforcesperks.com: the app's Free tab ("Free for you").
//
// Everything that is free (free items, services, admission, and benefits) for the groups the visitor
// picks under "Showing ... Change". With a group picked, only free things that clearly include that
// group show; with "All" it is every free perk. Like the Deals page it reads the same public deal
// list the app downloads and uses the app's own rules (deals-lib.js), and everything runs in the
// browser: nothing is stored or sent anywhere. The choice lives only in the page address
// (?for=veteran), so a link carries it.
//
// The search box at the top looks like Home's and searches only the free perks, with the app's search
// rules (the same worker the Deals page uses). It only puts the free perks in order of how well they
// match: nothing that is not free can show, and when nothing is close the page shows no deals at all,
// just one line and a link to search every deal. The words live in the page address too (?q=museum).

import { audiencesOf, EMPTY_FILTERS, filterDeals, formatDate, sortByReach, statusChoicesOf, todayIso } from './deals-lib.js';
import { carryWho, loadDeals, pageLink, pager, reachTitles, readWho, statusBlock, writeWho } from './browse.js';
import { pageFromParam, sizeFromParam } from './page-window.js';
import { dealCard, syncSaveButtons, wireDealActions } from './deal-card.js';
import { onSavedChange, savedIds, storageWorks } from './store.js';
import { el, fillIcons, orList, pageReady, plural } from './ui.js';

window.afpDealsStarted = true;

// In sentences every group is lowercase (the app's wording), so no group stands out from the rest.
const STATUS_WORDS = {
  activeDuty: 'active duty',
  guardReserve: 'guard and reserve',
  veteran: 'veterans',
  retiree: 'retirees',
  family: 'spouses and families',
  goldStar: 'gold star families and survivors',
  efmp: 'EFMP families',
};

const $ = (id) => document.getElementById(id);
const els = {
  sub: $('sub'),
  filters: $('filters'),
  q: $('q'),
  qClear: $('q-clear'),
  statusSlot: $('status-slot'),
  count: $('count'),
  updated: $('updated'),
  note: $('search-note'),
  listBar: $('list-bar'),
  listTitle: $('list-title'),
  list: $('deal-list'),
  empty: $('empty'),
  pager: $('pager'),
  error: $('load-error'),
};

let byId = new Map();
let deals = [];
let who = { statuses: [], audiences: [], confirmedOnly: false };
let today = todayIso();
let status = null;
let pages = null;
// Which page of the list opens the next time it is drawn: the page address's ?page=, then back to 1.
let pendingPage = 1;
// How many to a page (?per=), or null to keep what the visitor last picked.
let pendingSize = null;
let shownSearch = location.search;
// The words in the search box (the page address's ?q=), the deal list as the page downloaded it (kept
// until the search starts), the search once it has started, and a counter so a slow answer to older
// words never replaces a newer list.
let query = '';
let dealsText = null;
let searcher = null;
let searchTicket = 0;
let typing = 0;
// Save and "I used this" show only when this browser lets the site store them.
const canSave = storageWorks();
let saved = canSave ? savedIds() : new Set();

/** The small title above the first deal of each group (Nationwide, Regional, Local), when there is more than one group. */
let groupStarts = null;

// True once a group title has been drawn above the deals of the page being drawn.
let titledAbove = false;

function dealItem(deal, index) {
  const title = groupStarts?.get(deal.id);
  // Each page of the list starts over: a page that opens partway through a group has no title above its first deals.
  if (index === 0) titledAbove = false;
  if (title) titledAbove = true;
  return el(
    'li',
    { class: 'deal-item' },
    title ? el('h3', { class: 'group-title', text: title }) : null,
    dealCard(deal, {
      // Deal names sit one heading level below a group title, or right under the list's own heading when no title is above them yet.
      level: titledAbove ? 4 : 3,
      statuses: who.statuses,
      today,
      saved: canSave ? saved.has(deal.id) : undefined,
      // Deal links point to the Home page, where every deal can be opened.
      dealLink: `/#${deal.id}`,
    }),
  );
}

/**
 * The search, as the Deals page runs it (search-client.js: a worker builds the index while the visitor types).
 * It is fetched and started only when the box is first used, so the page stays light for everyone who only browses.
 */
function getSearcher() {
  searcher ??= import('./search-client.js').then(({ createSearcher }) => {
    const started = createSearcher(dealsText, deals);
    dealsText = null;
    return started;
  });
  return searcher;
}

/**
 * Shows the list. With search words, the search runs first and the list is drawn when the answer comes;
 * a newer change cancels an answer that is still on its way.
 */
function render() {
  const ticket = ++searchTicket;
  const q = query.trim();
  if (!q) {
    paint(null);
    return;
  }
  // Say so only when it takes a moment: most searches answer at once.
  const slow = setTimeout(() => {
    if (ticket === searchTicket) els.count.replaceChildren(el('span', { text: 'Searching…' }));
  }, 150);
  getSearcher()
    .then((s) => s.search(q))
    .then(
      (found) => {
        clearTimeout(slow);
        if (ticket === searchTicket) paint(found);
      },
      (err) => {
        // The search file didn't load (the connection dropped): show every free perk and say so.
        clearTimeout(slow);
        console.error('Free page search:', err);
        searcher = null;
        if (ticket === searchTicket) paint(null, true);
      },
    );
}

/** Draws the list for the groups picked and, when `found` is the search's answer, the words typed. */
function paint(found, searchFailed = false) {
  const picked = who.statuses.length > 0;
  const q = query.trim();
  // Like the app: with a group picked, only free things that clearly include it.
  const free = filterDeals(deals, { ...EMPTY_FILTERS, statuses: who.statuses, freeOnly: true, confirmedOnly: picked }, today);
  let list;
  if (found) {
    // Best match first. The search only puts these in order: a deal that is not free, or not for the groups picked, cannot show.
    const ok = new Map(free.map((d) => [d.id, d]));
    list = found.ids.map((id) => ok.get(id)).filter(Boolean);
    groupStarts = null;
  } else {
    // Like Home in the app: Nationwide deals first, then Regional, then Local, A to Z in each group (sortByReach in deals-lib.js).
    list = sortByReach(free, today);
    groupStarts = reachTitles(list);
  }
  pages.set(list, pendingPage, pendingSize ?? pages.size);
  pendingPage = 1;
  pendingSize = null;

  els.sub.textContent = `Free items, services, admission, and benefits${picked ? ' that clearly include the groups you picked.' : ' for every group on this site.'}`;
  els.qClear.hidden = !els.q.value;
  const words = who.statuses.map((k) => STATUS_WORDS[k]);
  const forWho = !picked ? '' : ` for ${orList(words)}`;
  const matching = found ? ` matching “${q}”` : '';
  // Seen: "53 FREE PERKS", like the app. Heard: the whole sentence, so screen readers know what changed.
  els.count.replaceChildren(
    el('span', { 'aria-hidden': 'true', text: list.length === 1 ? '1 free perk' : `${list.length.toLocaleString('en-US')} free perks` }),
    el('span', { class: 'visually-hidden', text: `${plural(list.length, 'free perk', 'free perks')}${forWho}${matching}` }),
  );

  // "Showing results for ..." when the search fixed a spelling, like the Deals page.
  els.note.replaceChildren();
  els.note.hidden = true;
  if (searchFailed) {
    els.note.textContent = 'The search didn’t load, so this shows every free perk. Reload the page to try again.';
    els.note.hidden = false;
  } else if (found && list.length && Object.keys(found.corrected).length) {
    els.note.append('Showing results for ');
    Object.values(found.corrected).forEach((to, i) => els.note.append(el('strong', { text: `${i ? ', ' : ''}“${to}”` })));
    els.note.hidden = false;
  }

  els.empty.replaceChildren();
  els.empty.hidden = list.length > 0;
  if (!list.length && found) {
    // Nothing is close to the words: no deals, no loose guesses, only this line and a way to search everything.
    els.empty.append(
      el('p', { class: 'empty-body' }, 'No free perks match that. ', el('a', { href: pageLink('/', who, { q }) }, 'Search all deals')),
    );
  } else if (!list.length) {
    els.empty.append(
      el('h3', { class: 'empty-title', text: 'No free perks for those groups yet' }),
      el('p', { class: 'empty-body', text: 'I only list what a business or agency says in writing. Pick “All” to see every free perk.' }),
      el('button', { type: 'button', class: 'btn btn-primary', 'data-action': 'all' }, 'Show every free perk'),
    );
  }
}

/** The page address for the current choices, opened at `page` (the ?page= part is left off for page 1). */
function pageUrl(page = 1) {
  const p = new URLSearchParams();
  if (query.trim()) p.set('q', query.trim());
  writeWho(p, who);
  // How many to a page and which page: the usual 25 and page 1 are left out of the address.
  if (pages && pages.size !== sizeFromParam(null)) p.set('per', String(pages.size));
  if (page > 1) p.set('page', String(page));
  const qs = p.toString();
  return `${location.pathname}${qs ? '?' + qs : ''}`;
}

/** The visitor opened another page of the list: picking one adds a Back step. */
function pageChanged(page, how) {
  if (how === 'push') history.pushState(null, '', pageUrl(page));
  else history.replaceState(null, '', pageUrl(page) + location.hash);
  shownSearch = location.search;
}

function changed() {
  status.update(who);
  carryWho(who);
  history.replaceState(null, '', pageUrl(pendingPage) + location.hash);
  shownSearch = location.search;
  render();
}

/** Back and Forward between pages of the list: read the address again. */
function onPopState() {
  if (location.search === shownSearch) return;
  const p = new URLSearchParams(location.search);
  who = readWho(p, statusChoicesOf(deals), audiencesOf(deals));
  query = (p.get('q') || '').slice(0, 80);
  if (els.q.value !== query) els.q.value = query;
  pendingPage = pageFromParam(p.get('page'));
  pendingSize = sizeFromParam(p.get('per'));
  status.update(who);
  carryWho(who);
  shownSearch = location.search;
  render();
}

/**
 * The search box: the list follows the words a moment after typing stops (or at once on Enter), the
 * search starts loading as soon as the box is touched, and Clear empties it and brings every free perk back.
 */
function wireSearch() {
  const apply = () => {
    clearTimeout(typing);
    const next = els.q.value.slice(0, 80);
    const same = next.trim() === query.trim();
    query = next;
    // Only spaces added or taken away: the list is the same, so it is not drawn again.
    if (same) return;
    pendingPage = 1;
    changed();
  };
  els.q.addEventListener('focus', () => {
    // Start the search's index while the words are still being typed.
    getSearcher().catch(() => {
      searcher = null;
    });
  });
  els.q.addEventListener('input', () => {
    els.qClear.hidden = !els.q.value;
    clearTimeout(typing);
    typing = setTimeout(apply, 200);
  });
  els.q.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      apply();
    }
  });
  els.qClear.addEventListener('click', () => {
    clearTimeout(typing);
    els.q.value = '';
    els.qClear.hidden = true;
    query = '';
    pendingPage = 1;
    changed();
    els.q.focus();
  });
}

async function start() {
  fillIcons(document);
  let file;
  try {
    file = await loadDeals();
  } catch (err) {
    console.error('Free page:', err);
    els.count.textContent = '';
    els.error.hidden = false;
    pageReady();
    return;
  }
  deals = file.deals;
  dealsText = file.text;
  byId = new Map(deals.map((d) => [d.id, d]));
  today = todayIso();
  els.updated.textContent = `List updated ${formatDate(file.generated)}`;
  const choices = statusChoicesOf(deals);
  const tags = audiencesOf(deals);
  // The page address may also carry the Deals page's other choices; they are kept so a link back to
  // Deals brings them along, but only the groups matter here.
  const params = new URLSearchParams(location.search);
  who = readWho(params, choices, tags);
  query = (params.get('q') || '').slice(0, 80);
  els.q.value = query;
  pendingPage = pageFromParam(params.get('page'));
  pendingSize = sizeFromParam(params.get('per'));

  pages = pager({
    list: els.list,
    bar: els.listBar,
    nav: els.pager,
    render: dealItem,
    noun: 'free perks',
    label: 'Free perk pages',
    href: (n) => pageUrl(n),
    onPage: pageChanged,
    focusTarget: els.listTitle,
    size: pendingSize,
  });
  status = statusBlock({
    id: 'status',
    choices,
    tags: [],
    // This page always shows clear matches only, so it leaves out the switch.
    clearSwitch: false,
    who,
    onChange: (next) => {
      who = next;
      // Words still being typed are kept, so a quick change of group never loses them.
      clearTimeout(typing);
      query = els.q.value.slice(0, 80);
      pendingPage = 1;
      changed();
    },
  });
  els.statusSlot.append(status.root);

  wireSearch();
  window.addEventListener('popstate', onPopState);
  els.empty.addEventListener('click', (e) => {
    if (!e.target.closest('[data-action="all"]')) return;
    who = { ...who, statuses: [], confirmedOnly: false };
    pendingPage = 1;
    changed();
  });
  wireDealActions(els.list, { dealById: (id) => byId.get(id) });
  if (canSave) {
    // Saved or unsaved here, on the Saved page or in another tab: every Save button follows.
    onSavedChange(() => {
      saved = savedIds();
      syncSaveButtons(els.list);
    });
  }
  els.filters.hidden = false;
  changed();
  // The list is drawn: the footer and the "Before you go" box can show without jumping.
  pageReady();
}

start();

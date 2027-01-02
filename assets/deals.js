// Home page for armedforcesperks.com: the deal list, search and everything around it, in one page.
// (The website used to have a separate Deals page. /deals.html now forwards here, see deals-redirect.js.)
//
// Reads the same public deal list the app downloads (/data/deals.json, refreshed from the master
// sheet) and uses the app's own rules to check, filter, search, sort and label deals (deals-lib.js,
// search.js and moments-lib.js are copied from the app). It looks and works like the app's Home
// tab: search, "Showing: ... Change" for who the deals are for, the eight Categories, Life moments,
// Ending soon, the sort buttons and the same deal cards (deal-card.js), with Save and "I used this".
// Two more views of the same page, like the app's own screens: a life moment (?moment=pcs) and the
// whole Ending soon list (?ending=1). The intro and About sections of the old Home page are static
// HTML below the list.
//
// Everything runs in the browser: no cookies, no trackers, nothing sent anywhere. Filter choices
// live only in the page address, so a filtered list or a single deal can be shared as a link. Saved
// deals and My savings stay in this browser only (store.js).

import {
  audiencesOf,
  byReach,
  categoriesOf,
  CATEGORY_GROUPS,
  EMPTY_FILTERS,
  ENDING_SOON_DAYS,
  endingSoonFor,
  endsParts,
  filterDeals,
  formatDate,
  headlineOf,
  rankDeals,
  sortDeals,
  statusChoicesOf,
  todayIso,
  whoFilters,
} from './deals-lib.js';
import { carryWho, loadDeals, pageLink, pager, reachTitles, readWho, statusBlock, writeWho } from './browse.js';
import { CATEGORIES_A_TO_Z } from './category-order.js';
import { pageFromParam, sizeFromParam } from './page-window.js';
import { dealCard, SUGGESTIONS_EMAIL, syncSaveButtons, wireDealActions } from './deal-card.js';
import { categoryIcon, icon } from './icons.js';
import { dealsForMoment, momentOf, momentsWithDeals } from './moments.js';
import { groupIcon, momentIcon } from './phosphor.js';
import { createSearcher } from './search-client.js';
import { onSavedChange, savedIds, storageWorks } from './store.js';
import { el, fillIcons, orList, pageReady, plural } from './ui.js';

window.afpDealsStarted = true;

// The old "Free for veterans" link (?free=1) now lives on the Free page, with the same choices.
const params = new URLSearchParams(location.search);
const toFree = params.get('free') === '1';
if (toFree) {
  const keep = new URLSearchParams();
  for (const k of ['for', 'audience', 'confirmed']) if (params.has(k)) keep.set(k, params.get(k));
  const qs = keep.toString();
  location.replace(`/free.html${qs ? `?${qs}` : ''}${location.hash}`);
}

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
const AUDIENCE_WORDS = { Deployed: 'deployed', Kids: 'kids', Spouse: 'spouses', Family: 'families' };
// Sort by: "standard" is Nationwide first (Nationwide deals, then Regional, then Local, A to Z in each group;
// byReach in deals-lib.js), or best match first while searching. "az" is plain A to Z and is not offered while
// searching. "percent" and "dollars" are Most % off and Most $ off (rankDeals in deals-lib.js). They go only by the
// size of the discount and, between equal ones, by the standard order. None of the orders looks at paid links.
const SORTS = ['standard', 'az', 'percent', 'dollars'];
// Shown above the first deal of each group in the Most % off and Most $ off orders (the app's words).
const GROUP_TITLES = {
  percent: 'Percent off',
  dollarsOff: 'Dollars off',
  dollarsPaid: 'Grants, aid, and payments',
  rest: 'Everything else',
};
// When nothing in the list has that kind of number, so the order stays the same.
const NONE_TITLES = { percent: 'No % off deals here', dollars: 'No $ off deals here' };
const DEAL_HASH = /^#(AFP-\d{4,})$/;
/** How many deals Ending soon's swipe row shows before "See all" (the See all page lists every one). */
const ENDING_SHOWN = 8;

const $ = (id) => document.getElementById(id);
const HOME = '/';
const els = {
  pageTitle: $('page-title'),
  disclosure: $('disclosure'),
  below: $('below-list'),
  head: $('view-head'),
  title: $('view-title'),
  sub: $('view-sub'),
  back: $('back-link'),
  filters: $('filters'),
  searchBox: $('search-box'),
  q: $('q'),
  qClear: $('q-clear'),
  statusSlot: $('status-slot'),
  catBlock: $('cat-block'),
  tiles: $('tiles'),
  catPicked: $('cat-picked'),
  momentsBlock: $('moments-block'),
  moments: $('moments'),
  endingBlock: $('ending-block'),
  ending: $('ending'),
  sortBox: $('sort-box'),
  sortStandard: $('sort-standard'),
  sortStandardInput: $('sort-standard-input'),
  sortAz: $('sort-az'),
  clear: $('clear'),
  count: $('count'),
  updated: $('updated'),
  note: $('search-note'),
  listBar: $('list-bar'),
  listTitle: $('list-title'),
  list: $('deal-list'),
  empty: $('empty'),
  pager: $('pager'),
  foot: $('view-foot'),
  error: $('load-error'),
};

let deals = [];
let byId = new Map();
let categories = [];
let choices = [];
let audienceTags = [];
let moments = [];
let searcher = null;
let searchTicket = 0;
let results = [];
let groupStarts = null;
let sort = 'standard';
let today = todayIso();
// Which page this is: the Deals home, one life moment, or the whole Ending soon list.
let view = { kind: 'home' };
let status = null;
let pages = null;
// Which page of the list to open the next time the list is drawn: the page address's ?page=, then back to 1.
// pendingSize is how many to a page (?per=), or null to keep what the visitor last picked.
let pendingPage = 1;
let pendingSize = null;
// The part of the page address after the ?, as the page last set it (a change in just the #part is not a new list).
let shownSearch = location.search;
// Save and "I used this" show only when this browser lets the site store them.
const canSave = storageWorks();
let saved = canSave ? savedIds() : new Set();
const filters = { ...EMPTY_FILTERS };
/** Everything except the search words, back to "show everything". */
const NO_FILTERS = { statuses: [], category: null, group: null, audiences: [], freeOnly: false, confirmedOnly: false };

const who = () => ({ statuses: filters.statuses, audiences: filters.audiences, confirmedOnly: filters.confirmedOnly });

/** Opens the visitor's own email app with a "Missing deal" suggestion, like the app's Suggestion Box. */
function suggestMailto(query) {
  const q = query.trim();
  const subject = '[AFP Suggestion] Missing deal';
  const body = `Type: Missing deal\n\n${q ? `${q}: ` : ''}`;
  return `mailto:${SUGGESTIONS_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

// True once a group title has been drawn above the deals of the page being drawn.
let titledAbove = false;

/** One list item: the deal card, with its group's title above it when the list is sorted by discount. */
function dealItem(deal, index) {
  const title = groupStarts?.get(deal.id);
  // Each page of the list starts over: a page that opens partway through a group has no title above its first deals.
  if (index === 0) titledAbove = false;
  if (title) titledAbove = true;
  // Deal names sit one heading level below a group title, or right under the list's own heading when no title is above them yet.
  const level = titledAbove ? 4 : 3;
  return el(
    'li',
    { class: 'deal-item' },
    title ? el('h3', { class: 'group-title', text: title }) : null,
    dealCard(deal, {
      level,
      statuses: filters.statuses,
      today,
      saved: canSave ? saved.has(deal.id) : undefined,
      dealLink: `#${deal.id}`,
      showEnds: view.kind === 'ending',
    }),
  );
}

// ---------------------------------------------------------------------------
// Filtering, sorting, rendering, address bar
// ---------------------------------------------------------------------------

/** The list for the current view. `search` is the answer to the search words, when there are some. */
function compute(search) {
  if (view.kind === 'moment') {
    const forMoment = dealsForMoment(deals, view.moment);
    return { list: sortDeals(filterDeals(forMoment, whoFilters(filters), today), today), search: null, starts: null, total: forMoment.length };
  }
  if (view.kind === 'ending') return { list: endingSoonFor(deals, filters, today), search: null, starts: null };
  const filtered = filterDeals(deals, filters, today);
  // Like the app: browsing starts from A to Z, and "Nationwide first" is that list with the groups moved together (one
  // pass). Searching keeps best match first (the search itself puts a deal anyone can use ahead of a local one when two
  // match equally well), and A to Z is not offered there.
  let az = null;
  let standard = null;
  if (!search) az = sortDeals(filtered, today);
  else {
    // Search order is best match first; filters still apply.
    const ok = new Map(filtered.map((d) => [d.id, d]));
    standard = search.ids.map((id) => ok.get(id)).filter(Boolean);
  }
  if (sort === 'az' && az) return { list: az, search, starts: null };
  if (az) standard = byReach(az, today);
  // A small title above the first deal of each group, when there is more than one group to tell apart.
  if (sort === 'standard' || sort === 'az') return { list: standard, search, starts: az ? reachTitles(standard) : null };
  const ranked = rankDeals(standard, sort, today);
  // The first deal of each group gets the group's title above it.
  const starts = new Map();
  ranked.forEach((r, i) => {
    if (i && ranked[i - 1].group === r.group) return;
    starts.set(r.deal.id, i === 0 && r.group === 'rest' ? NONE_TITLES[sort] : GROUP_TITLES[r.group]);
  });
  return { list: ranked.map((r) => r.deal), search, starts };
}

/**
 * Shows the list. With search words, the search runs first (in a worker, so the page never freezes), and
 * the list is drawn when the answer comes; a newer change cancels an answer that is still on its way.
 */
function render() {
  const ticket = ++searchTicket;
  const q = view.kind === 'home' ? filters.query.trim() : '';
  if (!q) {
    paint(compute(null));
    return;
  }
  // Say so only when it takes a moment: most searches answer at once.
  const slow = setTimeout(() => setCount('Searching…', 'Searching'), 150);
  searcher.search(q).then((search) => {
    clearTimeout(slow);
    if (ticket === searchTicket) paint(compute(search));
  });
}

function paint({ list, search, starts, total }) {
  results = list;
  groupStarts = starts;
  pages.set(list, pendingPage, pendingSize ?? pages.size);
  pendingPage = 1;
  pendingSize = null;
  renderRows();
  updateCount();
  updateSearchNote(search);
  updateEmpty(search, total);
  els.clear.hidden = view.kind !== 'home' || activeCount() === 0;
  els.foot.hidden = view.kind !== 'moment' || list.length === 0;
}

/** Life moments and Ending soon: only while browsing (no search words, no category picked). */
function renderRows() {
  const browsing = view.kind === 'home' && !filters.query.trim() && !filters.group && !filters.category;
  els.momentsBlock.hidden = !(browsing && moments.length);
  if (!els.momentsBlock.hidden && !els.moments.childElementCount) {
    els.moments.append(
      ...moments.map((m) => el('a', { class: 'moment', 'data-moment': m.key, href: '#', title: m.hint }, momentIcon(m.key), el('span', { text: m.label }))),
    );
  }
  for (const a of els.moments.children) a.setAttribute('href', pageLink(HOME, who(), { moment: a.dataset.moment }));

  // Ending soon also needs something to be ending, so the row never says "nothing".
  const ending = browsing ? endingSoonFor(deals, filters, today) : [];
  els.endingBlock.hidden = ending.length === 0;
  if (ending.length) {
    els.ending.replaceChildren(
      ...ending.slice(0, ENDING_SHOWN).map(endingCard),
      el(
        'a',
        { class: 'end-card end-all', href: pageLink(HOME, who(), { ending: '1' }) },
        el('span', { class: 'end-all-title', text: 'See all' }),
        el('span', { class: 'end-all-count', text: `${ending.length} ending soon` }),
        icon('chevron'),
      ),
    );
  }
}

/** One small card in the Ending soon row: the last day first, then the deal and its headline. */
function endingCard(deal) {
  const h = headlineOf(deal);
  const headline = h ? [h.small === 'UP TO' ? 'UP TO' : '', h.big, h.small === 'UP TO' ? '' : h.small].filter(Boolean).join(' ') : '';
  const { lead, when } = endsParts(deal.expires, today);
  return el(
    'a',
    { class: 'end-card', href: `#${deal.id}`, 'data-open': deal.id },
    el('p', { class: 'end-date' }, icon('calendar'), el('span', null, `${lead} `, el('b', { text: when }))),
    el('p', { class: 'end-name', text: deal.name }),
    headline ? el('p', { class: 'end-headline', text: headline }) : null,
  );
}

/** Filters "Clear filters" resets, the same as the app (the "who is it for" picks stay). */
function activeCount() {
  return (
    (filters.group ? 1 : 0) +
    (filters.category ? 1 : 0) +
    (filters.audiences.length ? 1 : 0) +
    (filters.confirmedOnly ? 1 : 0) +
    (filters.query ? 1 : 0)
  );
}

/** The count: seen as "962 DEALS", like the app; heard as the whole sentence, so screen readers know what changed. */
function setCount(seen, heard, ending = false) {
  els.count.className = ending ? 'count count-ending' : 'count';
  els.count.replaceChildren(
    ...(ending ? [el('span', { class: 'ending-mark', 'aria-hidden': 'true', text: '!' })] : []),
    el('span', { 'aria-hidden': 'true', text: seen }),
    el('span', { class: 'visually-hidden', text: heard }),
  );
}

function updateCount() {
  const total = results.length;
  const seen = total === 1 ? '1 deal' : `${total.toLocaleString('en-US')} deals`;
  if (view.kind === 'ending') {
    setCount(`${seen} ending soon`, `${plural(total, 'deal', 'deals')} ending in the next ${ENDING_SOON_DAYS} days`, true);
    return;
  }
  const parts = [];
  if (view.kind === 'moment') parts.push(`for ${view.moment.label}`);
  if (filters.statuses.length) {
    const words = filters.statuses.map((k) => STATUS_WORDS[k]);
    parts.push(`for ${orList(words)}`);
  }
  if (filters.group) parts.push(`in ${CATEGORY_GROUPS.find((g) => g.key === filters.group).label}`);
  if (filters.category) parts.push(`in ${filters.category}`);
  if (filters.audiences.length) parts.push(`tagged ${orList(filters.audiences.map((a) => AUDIENCE_WORDS[a]))}`);
  if (filters.query.trim()) parts.push(`matching "${filters.query.trim()}"`);
  const order =
    sort === 'percent'
      ? ', most percent off first'
      : sort === 'dollars'
        ? ', most dollars off first'
        : sort === 'az' && !filters.query.trim()
          ? ', A to Z'
          : '';
  setCount(seen, `${plural(total, 'deal', 'deals')}${parts.length ? ' ' + parts.join(' ') : ''}${order}`);
}

function updateSearchNote(search) {
  els.note.replaceChildren();
  els.note.hidden = true;
  if (!search || !results.length) return;
  const fixes = Object.entries(search.corrected);
  if (!fixes.length) return;
  els.note.append('Showing results for ');
  fixes.forEach(([, to], i) => els.note.append(el('strong', { text: `${i ? ', ' : ''}“${to}”` })));
  els.note.hidden = false;
}

/** When nothing shows: the app's messages, with a way forward. */
function updateEmpty(search, total) {
  els.empty.replaceChildren();
  els.empty.hidden = results.length > 0;
  if (results.length) return;
  if (view.kind === 'ending') {
    els.empty.append(el('p', { class: 'empty-body', text: `Nothing is ending in the next ${ENDING_SOON_DAYS} days.` }));
    return;
  }
  if (view.kind === 'moment') {
    els.empty.append(
      el('h3', { class: 'empty-title', text: total ? 'None of these include the groups you picked' : 'No deals here yet' }),
      el('p', {
        class: 'empty-body',
        text: total ? 'There are perks for this moment, but not for the groups you picked.' : 'I only list what I’ve checked with the business or agency, so I won’t guess.',
      }),
      total ? el('button', { type: 'button', class: 'btn btn-primary', 'data-action': 'every-group' }, 'Show every group') : null,
    );
    return;
  }
  const q = filters.query.trim();
  if (search && !search.ids.length) {
    const cats = search.suggestions.length ? search.suggestions : categories;
    els.empty.append(
      el('h3', { class: 'empty-title', text: `No verified deal yet for “${q}”` }),
      el('p', {
        class: 'empty-body',
        text: 'I only list deals I’ve checked with the business, so I won’t guess. Know one I’m missing? Tell me and I’ll look into it.',
      }),
      el('a', { class: 'btn btn-primary', href: suggestMailto(q) }, 'Suggest a deal', icon('idea')),
      el('p', { class: 'sec-title', text: search.suggestions.length ? 'Try browsing' : 'Browse a category' }),
      el(
        'div',
        { class: 'wrap-chips' },
        ...cats.map((c) => el('button', { type: 'button', class: 'tag', 'data-cat': c }, icon(categoryIcon(c)), el('span', { text: c }))),
      ),
    );
    return;
  }
  const found = !!search?.ids.length;
  els.empty.append(
    el('h3', { class: 'empty-title', text: 'No deals match your filters' }),
    el('p', {
      class: 'empty-body',
      text: found ? `There are deals for “${q}”, but not with the filters you picked.` : 'Try clearing a filter or two.',
    }),
    el('button', { type: 'button', class: 'btn btn-primary', 'data-action': found ? 'show-all' : 'clear' }, found ? 'Show all of them' : 'Clear filters'),
    el('a', { class: 'btn btn-secondary', href: suggestMailto(q) }, icon('idea'), 'Suggest a deal'),
  );
}

// "New baby" became "Starting a family": a link someone saved or shared with the old word still works.
const OLD_MOMENT_KEYS = { baby: 'family' };

function readUrl() {
  const p = new URLSearchParams(location.search);
  pendingPage = pageFromParam(p.get('page'));
  pendingSize = sizeFromParam(p.get('per'));
  Object.assign(filters, readWho(p, choices, audienceTags));
  const asked = p.get('moment') || '';
  const moment = momentOf(OLD_MOMENT_KEYS[asked] ?? asked);
  if (moment && moments.some((m) => m.key === moment.key)) view = { kind: 'moment', moment };
  else if (p.get('ending') === '1') view = { kind: 'ending' };
  else view = { kind: 'home' };
  if (view.kind !== 'home') return;
  filters.query = (p.get('q') || '').slice(0, 80);
  const g = p.get('group');
  filters.group = CATEGORY_GROUPS.some((x) => x.key === g) ? g : null;
  const c = p.get('category');
  filters.category = c && categories.includes(c) ? c : null;
  const s = p.get('sort');
  sort = SORTS.includes(s) ? s : 'standard';
}

/** The page address for the current choices, opened at `page` (the ?page= part is left off for page 1). */
function pageUrl(page = 1) {
  const p = new URLSearchParams();
  if (view.kind === 'moment') p.set('moment', view.moment.key);
  else if (view.kind === 'ending') p.set('ending', '1');
  else {
    if (filters.query.trim()) p.set('q', filters.query.trim());
    if (filters.group) p.set('group', filters.group);
    if (filters.category) p.set('category', filters.category);
    if (sort !== 'standard') p.set('sort', sort);
  }
  writeWho(p, who());
  // How many to a page and which page: the usual 25 and page 1 are left out of the address.
  if (pages && pages.size !== sizeFromParam(null)) p.set('per', String(pages.size));
  if (page > 1) p.set('page', String(page));
  const qs = p.toString();
  return `${location.pathname}${qs ? '?' + qs : ''}`;
}

/** Puts the choices in the page address, in place (no new Back step); the list starts again on page 1. */
function writeUrl() {
  history.replaceState(null, '', pageUrl(pendingPage) + location.hash);
  shownSearch = location.search;
}

/**
 * The visitor opened another page of the list: picking one adds a Back step, so Back returns to the
 * page before. A link to one deal that moves the list to its page only changes the address in place.
 */
function pageChanged(page, how) {
  if (how === 'push') {
    history.pushState(null, '', pageUrl(page));
  } else {
    history.replaceState(null, '', pageUrl(page) + location.hash);
  }
  shownSearch = location.search;
}

function syncControls() {
  if (els.q.value !== filters.query) els.q.value = filters.query;
  els.qClear.hidden = !els.q.value;
  for (const b of els.tiles.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.group === filters.group));
  // A category picked from a search suggestion ("Try browsing"): shown so it can be taken off again.
  els.catPicked.replaceChildren(
    ...(filters.category
      ? [
          el(
            'button',
            { type: 'button', class: 'tag', 'aria-pressed': 'true', 'data-cat-off': '' },
            icon('check', 'ic-on'),
            el('span', { text: filters.category }),
            el('span', { class: 'visually-hidden', text: ' (shows every category again)' }),
          ),
        ]
      : []),
  );
  // While searching the first choice is "Best match" and there is no A to Z (a search is ordered by how well a deal matches).
  const searching = filters.query.trim() !== '';
  for (const r of els.sortBox.querySelectorAll('input')) r.checked = r.value === (searching && sort === 'az' ? 'standard' : sort);
  els.sortStandard.textContent = searching ? 'Best match' : 'Nationwide first';
  if (searching) els.sortStandardInput.removeAttribute('aria-describedby');
  else els.sortStandardInput.setAttribute('aria-describedby', 'sort-standard-hint');
  els.sortAz.hidden = searching;
  status.update(who());
  carryWho(who());
  els.back.setAttribute('href', pageLink(HOME, who()));
  els.foot.querySelector('a')?.setAttribute('href', pageLink(HOME, who()));
}

function changed() {
  pendingPage = 1;
  syncControls();
  writeUrl();
  render();
}

/** Back and Forward between pages of the list (and between different choices): read the address again. */
function onPopState() {
  // A change in only the #part (a link to one deal) isn't a new list; hashchange handles it.
  if (location.search === shownSearch) return;
  shownSearch = location.search;
  clearTimeout(timer);
  readUrl();
  syncControls();
  render();
}

/** Which page is this? Shows only what belongs to it, and gives a life moment or Ending soon its own heading. */
function showView() {
  const home = view.kind === 'home';
  // Only the main view has the legal note row, the intro and the About sections; a moment or Ending soon is a screen of its own.
  els.pageTitle.hidden = !home;
  els.disclosure.hidden = !home;
  els.below.hidden = !home;
  els.head.hidden = home;
  els.searchBox.hidden = !home;
  els.catBlock.hidden = !home;
  els.sortBox.hidden = !home;
  if (view.kind === 'moment') {
    els.title.textContent = view.moment.label;
    els.sub.textContent = view.moment.about;
    els.foot.replaceChildren('Perks for one state or city aren’t mixed in here. Search a state or city name on ', el('a', { href: pageLink(HOME, who()) }, 'Home'), ' to find them.');
    document.title = `${view.moment.label} | Armed Forces Perks`;
  } else if (view.kind === 'ending') {
    els.title.textContent = 'Ending soon';
    els.sub.textContent = `Deals whose last day is in the next ${ENDING_SOON_DAYS} days, soonest first.`;
    document.title = 'Ending soon | Armed Forces Perks';
  }
}

/** Opens a deal from a link like /#AFP-0001 (or the old /deals.html#AFP-0001), clearing filters if they hide it. */
function openFromHash() {
  const m = DEAL_HASH.exec(location.hash);
  if (!m || !byId.has(m[1])) return;
  const id = m[1];
  if (!results.some((d) => d.id === id)) {
    Object.assign(filters, { query: '', ...NO_FILTERS });
    changed();
  }
  const at = results.findIndex((d) => d.id === id);
  if (at === -1) {
    // Ended deals are hidden from the list; show the one that was linked at the top.
    pages.prepend(byId.get(id));
    results = pages.items;
    els.empty.hidden = true;
  } else {
    pages.reveal(at);
  }
  const card = document.getElementById(id);
  card.querySelector('details').open = true;
  card.scrollIntoView({ block: 'start' });
  card.querySelector('summary').focus({ preventScroll: true });
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

function buildControls() {
  fillIcons(document);
  // The eight category groups, as pictures with their words, A to Z. Tap one to see only those deals.
  for (const g of CATEGORIES_A_TO_Z) {
    els.tiles.append(
      el('button', { type: 'button', class: 'tile', 'aria-pressed': 'false', 'data-group': g.key }, groupIcon(g.key), el('span', { text: g.label }), icon('check', 'tile-check')),
    );
  }
  status = statusBlock({
    id: 'status',
    choices,
    // Like the app, the family and deployment tags are a Home choice; a moment page follows them.
    tags: view.kind === 'home' ? audienceTags : [],
    who: who(),
    onChange: (next) => {
      takeQuery();
      Object.assign(filters, next);
      changed();
    },
  });
  els.statusSlot.replaceChildren(status.root);
}

let timer = 0;
/** Any change also picks up words still being typed, so a quick filter change never loses them. */
function takeQuery() {
  clearTimeout(timer);
  if (view.kind === 'home') filters.query = els.q.value.slice(0, 80);
}

function wire() {
  els.q.addEventListener('input', () => {
    els.qClear.hidden = !els.q.value;
    clearTimeout(timer);
    timer = setTimeout(() => {
      filters.query = els.q.value.slice(0, 80);
      changed();
    }, 200);
  });
  els.q.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      takeQuery();
      changed();
    }
  });
  els.qClear.addEventListener('click', () => {
    clearTimeout(timer);
    filters.query = '';
    changed();
    els.q.focus();
  });
  els.tiles.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    takeQuery();
    filters.group = filters.group === b.dataset.group ? null : b.dataset.group;
    filters.category = null;
    changed();
  });
  els.catPicked.addEventListener('click', (e) => {
    if (!e.target.closest('button')) return;
    takeQuery();
    filters.category = null;
    changed();
  });
  els.ending.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-open]');
    if (!a) return;
    // Opens the deal in the list below, even when the address already points at it.
    e.preventDefault();
    history.replaceState(null, '', `${location.pathname}${location.search}#${a.dataset.open}`);
    openFromHash();
  });
  els.sortBox.addEventListener('change', (e) => {
    takeQuery();
    sort = SORTS.includes(e.target.value) ? e.target.value : 'standard';
    changed();
  });
  els.clear.addEventListener('click', () => {
    clearTimeout(timer);
    Object.assign(filters, { ...EMPTY_FILTERS, statuses: filters.statuses });
    changed();
    els.q.focus();
  });
  els.empty.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    takeQuery();
    if (b.dataset.cat) {
      filters.query = '';
      filters.category = b.dataset.cat;
      filters.group = null;
    } else if (b.dataset.action === 'show-all' || b.dataset.action === 'every-group') {
      Object.assign(filters, b.dataset.action === 'every-group' ? { statuses: [], audiences: [], confirmedOnly: false } : NO_FILTERS);
    } else if (b.dataset.action === 'clear') {
      Object.assign(filters, { ...EMPTY_FILTERS, statuses: filters.statuses });
    }
    changed();
    if (view.kind === 'home') els.q.focus();
  });
  window.addEventListener('popstate', onPopState);
  window.addEventListener('hashchange', openFromHash);
  // Save, "I used this" and "Show at the register" on every card. Save and "I used this" need this
  // browser to allow storage; the register page doesn't.
  wireDealActions(els.list, { dealById: (id) => byId.get(id) });
  if (canSave) {
    // Saved or unsaved here, on the Saved page or in another tab: every Save button follows.
    onSavedChange(() => {
      saved = savedIds();
      syncSaveButtons(els.list);
    });
  }
}

async function start() {
  let file;
  try {
    file = await loadDeals();
  } catch (err) {
    console.error('Deals page:', err);
    els.count.textContent = '';
    els.error.hidden = false;
    pageReady();
    return;
  }
  deals = file.deals;
  byId = new Map(deals.map((d) => [d.id, d]));
  categories = categoriesOf(deals);
  choices = statusChoicesOf(deals);
  audienceTags = audiencesOf(deals);
  moments = momentsWithDeals(deals);
  today = todayIso();
  els.updated.textContent = `List updated ${formatDate(file.generated)}`;
  readUrl();
  // Search runs in a worker that builds its index while the page gets ready. Only the Deals home searches.
  if (view.kind === 'home') searcher = createSearcher(file.text, deals);
  file.text = null;
  pages = pager({
    list: els.list,
    bar: els.listBar,
    nav: els.pager,
    render: dealItem,
    noun: 'deals',
    label: 'Deal pages',
    href: (n) => pageUrl(n),
    onPage: pageChanged,
    focusTarget: els.listTitle,
    size: pendingSize ?? sizeFromParam(null),
  });
  buildControls();
  showView();
  syncControls();
  wire();
  els.q.disabled = false;
  render();
  // The list is drawn: the footer, the "Before you buy" box and the About sections can show without jumping.
  pageReady();
  openFromHash();
  openAnchor();
}

/**
 * A link to a part of the page below the list (/#business, /#tips) can only land in the right place once the list
 * above it is drawn. The deals' own #AFP-0001 links are handled by openFromHash.
 */
function openAnchor() {
  if (DEAL_HASH.test(location.hash)) return;
  let id = '';
  try {
    id = decodeURIComponent(location.hash.slice(1));
  } catch {
    return;
  }
  document.getElementById(id)?.scrollIntoView({ block: 'start' });
}

if (!toFree) start();

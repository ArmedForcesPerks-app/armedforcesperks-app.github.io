// Free page for armedforcesperks.com: the app's Free tab ("Free for you").
//
// Everything that is free (free items, services, admission, and benefits) for the groups the visitor
// picks under "Showing ... Change". With a group picked, only free things that clearly include that
// group show; with "All" it is every free perk. Like the Deals page it reads the same public deal
// list the app downloads and uses the app's own rules (deals-lib.js), and everything runs in the
// browser: nothing is stored or sent anywhere. The choice lives only in the page address
// (?for=veteran), so a link carries it.

import { audiencesOf, EMPTY_FILTERS, filterDeals, formatDate, sortByReach, statusChoicesOf, todayIso } from './deals-lib.js';
import { carryWho, loadDeals, pager, reachTitles, readWho, statusBlock, writeWho } from './browse.js';
import { pageFromParam, sizeFromParam } from './page-window.js';
import { dealCard, syncSaveButtons, wireDealActions } from './deal-card.js';
import { onSavedChange, savedIds, storageWorks } from './store.js';
import { el, orList, pageReady, plural } from './ui.js';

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
  statusSlot: $('status-slot'),
  count: $('count'),
  updated: $('updated'),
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
// Save and "I used this" show only when this browser lets the site store them.
const canSave = storageWorks();
let saved = canSave ? savedIds() : new Set();

/** The small title above the first deal of each group (Nationwide, Regional, Local), when there is more than one group. */
let groupStarts = null;

function dealItem(deal) {
  const title = groupStarts?.get(deal.id);
  return el(
    'li',
    { class: 'deal-item' },
    title ? el('h3', { class: 'group-title', text: title }) : null,
    dealCard(deal, {
      // Deal names sit one heading level below the group titles.
      level: groupStarts ? 4 : 3,
      statuses: who.statuses,
      today,
      saved: canSave ? saved.has(deal.id) : undefined,
      // Deal links point to the Deals page, where every deal can be opened.
      dealLink: `/deals.html#${deal.id}`,
    }),
  );
}

function render() {
  const picked = who.statuses.length > 0;
  // Like the app: with a group picked, only free things that clearly include it.
  // Like Home in the app: Nationwide deals first, then Regional, then Local, A to Z in each group (sortByReach in deals-lib.js).
  const list = sortByReach(filterDeals(deals, { ...EMPTY_FILTERS, statuses: who.statuses, freeOnly: true, confirmedOnly: picked }, today), today);
  groupStarts = reachTitles(list);
  pages.set(list, pendingPage, pendingSize ?? pages.size);
  pendingPage = 1;
  pendingSize = null;

  els.sub.textContent = `Free items, services, admission, and benefits${picked ? ' that clearly include the groups you picked.' : ' for every group on this site.'}`;
  const words = who.statuses.map((k) => STATUS_WORDS[k]);
  const forWho = !picked ? '' : ` for ${orList(words)}`;
  // Seen: "53 FREE PERKS", like the app. Heard: the whole sentence, so screen readers know what changed.
  els.count.replaceChildren(
    el('span', { 'aria-hidden': 'true', text: list.length === 1 ? '1 free perk' : `${list.length.toLocaleString('en-US')} free perks` }),
    el('span', { class: 'visually-hidden', text: `${plural(list.length, 'free perk', 'free perks')}${forWho}` }),
  );

  els.empty.replaceChildren();
  els.empty.hidden = list.length > 0;
  if (!list.length) {
    els.empty.append(
      el('h3', { class: 'empty-title', text: 'No free perks for those groups yet' }),
      el('p', { class: 'empty-body', text: 'We only list what a business or agency says in writing. Pick “All” to see every free perk.' }),
      el('button', { type: 'button', class: 'btn btn-primary', 'data-action': 'all' }, 'Show every free perk'),
    );
  }
}

/** The page address for the current choices, opened at `page` (the ?page= part is left off for page 1). */
function pageUrl(page = 1) {
  const p = new URLSearchParams();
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
  pendingPage = pageFromParam(p.get('page'));
  pendingSize = sizeFromParam(p.get('per'));
  status.update(who);
  carryWho(who);
  shownSearch = location.search;
  render();
}

async function start() {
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
  byId = new Map(deals.map((d) => [d.id, d]));
  today = todayIso();
  els.updated.textContent = `List updated ${formatDate(file.generated)}`;
  const choices = statusChoicesOf(deals);
  const tags = audiencesOf(deals);
  // The page address may also carry the Deals page's other choices; they are kept so a link back to
  // Deals brings them along, but only the groups matter here.
  const params = new URLSearchParams(location.search);
  who = readWho(params, choices, tags);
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
      pendingPage = 1;
      changed();
    },
  });
  els.statusSlot.append(status.root);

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

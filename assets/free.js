// Free page for armedforcesperks.com: the app's Free tab ("Free for you").
//
// Everything that is free (free items, services, admission and benefits) for the groups the visitor
// picks under "Showing ... Change". With a group picked, only free things that clearly include that
// group show; with "All" it is every free perk. Like the Deals page it reads the same public deal
// list the app downloads and uses the app's own rules (deals-lib.js), and everything runs in the
// browser: nothing is stored or sent anywhere. The choice lives only in the page address
// (?for=veteran), so a link carries it.

import { audiencesOf, EMPTY_FILTERS, filterDeals, formatDate, sortDeals, statusChoicesOf, todayIso } from './deals-lib.js';
import { carryWho, loadDeals, pager, readWho, statusBlock, writeWho } from './browse.js';
import { dealCard, syncSaveButtons, wireDealActions } from './deal-card.js';
import { onSavedChange, savedIds, storageWorks } from './store.js';
import { el, plural } from './ui.js';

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
  list: $('deal-list'),
  empty: $('empty'),
  more: $('more'),
  error: $('load-error'),
};

let byId = new Map();
let deals = [];
let who = { statuses: [], audiences: [], confirmedOnly: false };
let today = todayIso();
let status = null;
let pages = null;
// Save and "I used this" show only when this browser lets the site store them.
const canSave = storageWorks();
let saved = canSave ? savedIds() : new Set();

function dealItem(deal) {
  return el(
    'li',
    { class: 'deal-item' },
    dealCard(deal, {
      level: 3,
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
  const list = sortDeals(filterDeals(deals, { ...EMPTY_FILTERS, statuses: who.statuses, freeOnly: true, confirmedOnly: picked }, today), today);
  pages.set(list);

  els.sub.textContent = `Free items, services, admission and benefits${picked ? ' that clearly include the groups you picked.' : ' for every group on this site.'}`;
  const words = who.statuses.map((k) => STATUS_WORDS[k]);
  const forWho = !picked ? '' : ` for ${words.length > 1 ? words.slice(0, -1).join(', ') + ' or ' + words[words.length - 1] : words[0]}`;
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

function changed() {
  status.update(who);
  carryWho(who);
  const p = new URLSearchParams();
  writeWho(p, who);
  const qs = p.toString();
  history.replaceState(null, '', `${location.pathname}${qs ? '?' + qs : ''}${location.hash}`);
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
  who = readWho(new URLSearchParams(location.search), choices, tags);

  pages = pager({ list: els.list, button: els.more, render: dealItem, noun: 'free perks' });
  status = statusBlock({
    id: 'status',
    choices,
    tags: [],
    // This page always shows clear matches only, so it leaves out the switch.
    clearSwitch: false,
    who,
    onChange: (next) => {
      who = next;
      changed();
    },
  });
  els.statusSlot.append(status.root);

  els.more.addEventListener('click', () => pages.more());
  els.empty.addEventListener('click', (e) => {
    if (!e.target.closest('[data-action="all"]')) return;
    who = { ...who, statuses: [], confirmedOnly: false };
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
}

start();

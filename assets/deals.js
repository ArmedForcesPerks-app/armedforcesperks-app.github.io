// Deals page for armedforcesperks.com.
//
// Reads the same public deal list the app downloads (/data/deals.json, refreshed nightly from
// the master sheet) and uses the app's own rules to check, filter, search, sort and label deals
// (deals-lib.js and search.js are copied from the app). It looks and works like the app's Deals
// tab: the "Show deals & perks for" grid, category buttons, More filters, Sort by, and the same
// deal cards (deal-card.js), with Save and "I used this". Everything runs in the browser: no
// cookies, no trackers, nothing sent anywhere. Filter choices live only in the page address, so a
// filtered list or a single deal can be shared as a link. Saved deals and My savings stay in this
// browser only (store.js).

import {
  AUDIENCE_TAGS,
  audiencesOf,
  categoriesOf,
  checkDealsFile,
  EMPTY_FILTERS,
  filterDeals,
  formatDate,
  rankDeals,
  sortDeals,
  STATUS_OPTIONS,
  todayIso,
} from './deals-lib.js';
import { dealCard, SUGGESTIONS_EMAIL, syncSaveButtons, wireDealActions } from './deal-card.js';
import { categoryIcon, icon } from './icons.js';
import { buildIndex, searchDeals } from './search.js';
import { onSavedChange, savedIds, storageWorks } from './store.js';
import { el, fillIcons, plural } from './ui.js';

window.afpDealsStarted = true;

const PAGE_SIZE = 40;
const STATUS_WORDS = {
  activeDuty: 'active duty',
  guardReserve: 'guard and reserve',
  veteran: 'veterans',
  retiree: 'retirees',
  family: 'spouses and families',
};
// "Family and deployment" tags, the same labels as the app.
const AUDIENCE_LABELS = { Deployed: 'Deployed', Kids: 'Kids', Spouse: 'Spouses', Family: 'Families' };
// Sort by: "standard" is A to Z, or best match first while searching. "percent" and "dollars" are
// Most % off and Most $ off (rankDeals in deals-lib.js). They go only by the size of the
// discount, never by paid links.
const SORTS = ['standard', 'percent', 'dollars'];
// Shown above the first deal of each group in the Most % off and Most $ off orders (the app's words).
const GROUP_TITLES = {
  percent: 'Percent off',
  dollarsOff: 'Dollars off',
  dollarsPaid: 'Grants, aid and payments',
  rest: 'Everything else',
};
// When nothing in the list has that kind of number, so the order stays the same.
const NONE_TITLES = { percent: 'No % off deals here', dollars: 'No $ off deals here' };
const DEAL_HASH = /^#(AFP-\d{4,})$/;

const $ = (id) => document.getElementById(id);
const els = {
  filters: $('filters'),
  q: $('q'),
  qClear: $('q-clear'),
  forBox: $('for'),
  cats: $('cats'),
  moreToggle: $('more-toggle'),
  moreLabel: $('more-label'),
  morePanel: $('more-panel'),
  audGroup: $('aud-group'),
  aud: $('aud'),
  free: $('free'),
  confirmed: $('confirmed'),
  confirmedRow: $('confirmed-row'),
  confirmedHint: $('confirmed-hint'),
  hideReview: $('hide-review'),
  sortBox: $('sort'),
  sortStandard: $('sort-standard'),
  vetFree: $('vet-free'),
  vetFreeBody: $('vet-free-body'),
  clear: $('clear'),
  count: $('count'),
  updated: $('updated'),
  note: $('search-note'),
  list: $('deal-list'),
  empty: $('empty'),
  more: $('more'),
  error: $('load-error'),
};

let deals = [];
let byId = new Map();
let categories = [];
let audienceTags = [];
let index = null;
let results = [];
let groupStarts = null;
let shown = 0;
let sort = 'standard';
let today = todayIso();
// Save and "I used this" show only when this browser lets the site store them.
const canSave = storageWorks();
let saved = canSave ? savedIds() : new Set();
const filters = { ...EMPTY_FILTERS };
/** Everything except the search words, back to "show everything". */
const NO_FILTERS = { statuses: [], category: null, audiences: [], freeOnly: false, confirmedOnly: false, hideNeedsReview: false };
/** The "Free for veterans" shortcut: free things that clearly include veterans. */
const VET_FREE = { ...EMPTY_FILTERS, statuses: ['veteran'], freeOnly: true, confirmedOnly: true };
const vetFreeOn = () =>
  filters.freeOnly && filters.confirmedOnly && filters.statuses.length === 1 && filters.statuses[0] === 'veteran';

/** Opens the visitor's own email app with a "Missing deal" suggestion, like the app's Suggestion Box. */
function suggestMailto(query) {
  const q = query.trim();
  const subject = '[AFP Suggestion] Missing deal';
  const body = `Type: Missing deal\n\n${q ? `${q}: ` : ''}`;
  return `mailto:${SUGGESTIONS_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** One list item: the deal card, with its group's title above it when the list is sorted by discount. */
function dealItem(deal) {
  const title = groupStarts?.get(deal.id);
  // Deal names sit one heading level below the group titles.
  const level = groupStarts ? 4 : 3;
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
    }),
  );
}

// ---------------------------------------------------------------------------
// Filtering, sorting, rendering, address bar
// ---------------------------------------------------------------------------

function compute() {
  const filtered = filterDeals(deals, filters, today);
  const q = filters.query.trim();
  let list = null;
  let search = null;
  if (!q) list = sortDeals(filtered, today);
  else {
    // Search order is best match first; filters still apply.
    search = searchDeals(index, q);
    const ok = new Map(filtered.map((d) => [d.id, d]));
    list = search.ids.map((id) => ok.get(id)).filter(Boolean);
  }
  if (sort === 'standard') return { list, search, starts: null };
  const ranked = rankDeals(list, sort, today);
  // The first deal of each group gets the group's title above it.
  const starts = new Map();
  ranked.forEach((r, i) => {
    if (i && ranked[i - 1].group === r.group) return;
    starts.set(r.deal.id, i === 0 && r.group === 'rest' ? NONE_TITLES[sort] : GROUP_TITLES[r.group]);
  });
  return { list: ranked.map((r) => r.deal), search, starts };
}

function render({ keepShown = false } = {}) {
  const { list, search, starts } = compute();
  results = list;
  groupStarts = starts;
  const target = keepShown ? Math.max(shown, PAGE_SIZE) : PAGE_SIZE;
  shown = Math.min(target, results.length);
  els.list.replaceChildren(...results.slice(0, shown).map(dealItem));
  updateMore();
  updateCount();
  updateSearchNote(search);
  updateEmpty(search);
  els.clear.hidden = activeCount() === 0;
}

/** Filters "Clear filters" resets, the same as the app (the "for" picks stay). */
function activeCount() {
  return (
    (filters.category ? 1 : 0) +
    (filters.audiences.length ? 1 : 0) +
    (filters.freeOnly ? 1 : 0) +
    (filters.confirmedOnly ? 1 : 0) +
    (filters.hideNeedsReview ? 1 : 0) +
    (filters.query ? 1 : 0)
  );
}

function updateMore() {
  const left = results.length - shown;
  els.more.hidden = left <= 0;
  els.more.textContent = `Show more deals (${left.toLocaleString('en-US')} more)`;
}

function updateCount() {
  const total = results.length;
  const parts = [];
  if (filters.freeOnly) parts.push('that are free');
  if (filters.statuses.length) {
    const words = filters.statuses.map((k) => STATUS_WORDS[k]);
    parts.push(`for ${words.length > 1 ? words.slice(0, -1).join(', ') + ' or ' + words[words.length - 1] : words[0]}`);
  }
  if (filters.category) parts.push(`in ${filters.category}`);
  if (filters.audiences.length) parts.push(`tagged ${filters.audiences.map((a) => AUDIENCE_LABELS[a]).join(' or ')}`);
  if (filters.query.trim()) parts.push(`matching "${filters.query.trim()}"`);
  const order = sort === 'percent' ? ', most percent off first' : sort === 'dollars' ? ', most dollars off first' : '';
  // Seen: "962 DEALS", like the app. Heard: the whole sentence, so screen readers know what changed.
  els.count.replaceChildren(
    el('span', { 'aria-hidden': 'true', text: total === 1 ? '1 deal' : `${total.toLocaleString('en-US')} deals` }),
    el('span', { class: 'visually-hidden', text: `${plural(total, 'deal', 'deals')}${parts.length ? ' ' + parts.join(' ') : ''}${order}` }),
  );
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

/** When nothing shows: the app's two messages, with a way forward. */
function updateEmpty(search) {
  els.empty.replaceChildren();
  els.empty.hidden = results.length > 0;
  if (results.length) return;
  const q = filters.query.trim();
  if (search && !search.ids.length) {
    const cats = search.suggestions.length ? search.suggestions : categories;
    els.empty.append(
      el('h3', { class: 'empty-title', text: `No verified deal yet for “${q}”` }),
      el('p', {
        class: 'empty-body',
        text: 'We only list deals we’ve checked with the business, so we won’t guess. Know one we’re missing? Tell us and we’ll look into it.',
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

function readUrl() {
  const p = new URLSearchParams(location.search);
  filters.query = (p.get('q') || '').slice(0, 80);
  // ?for=veteran,family (several allowed; the old single value still works).
  const wanted = (p.get('for') || '').split(',');
  filters.statuses = STATUS_OPTIONS.map((o) => o.key).filter((k) => wanted.includes(k));
  filters.freeOnly = p.get('free') === '1';
  const c = p.get('category');
  filters.category = c && categories.includes(c) ? c : null;
  const aud = (p.get('audience') || '').split(',');
  filters.audiences = audienceTags.filter((a) => aud.includes(a));
  filters.confirmedOnly = filters.statuses.length > 0 && p.get('confirmed') === '1';
  filters.hideNeedsReview = p.get('hidereview') === '1';
  const s = p.get('sort');
  sort = SORTS.includes(s) ? s : 'standard';
}

function writeUrl() {
  const p = new URLSearchParams();
  if (filters.query.trim()) p.set('q', filters.query.trim());
  if (filters.statuses.length) p.set('for', filters.statuses.join(','));
  if (filters.freeOnly) p.set('free', '1');
  if (filters.category) p.set('category', filters.category);
  if (filters.audiences.length) p.set('audience', filters.audiences.join(','));
  if (filters.confirmedOnly) p.set('confirmed', '1');
  if (filters.hideNeedsReview) p.set('hidereview', '1');
  if (sort !== 'standard') p.set('sort', sort);
  const qs = p.toString();
  history.replaceState(null, '', `${location.pathname}${qs ? '?' + qs : ''}${location.hash}`);
}

/** On phones the category row scrolls sideways: bring the picked category into view. */
function revealCategory() {
  const b = els.cats.querySelector('[aria-pressed="true"]');
  if (!b || els.cats.scrollWidth <= els.cats.clientWidth) return;
  const row = els.cats.getBoundingClientRect();
  const r = b.getBoundingClientRect();
  if (r.left < row.left || r.right > row.right) els.cats.scrollLeft += r.left - row.left - 16;
}

function setMorePanel(open) {
  els.morePanel.hidden = !open;
  els.moreToggle.setAttribute('aria-expanded', String(open));
  els.moreLabel.textContent = open ? 'Fewer filters' : 'More filters';
}

function syncControls() {
  if (els.q.value !== filters.query) els.q.value = filters.query;
  els.qClear.hidden = !els.q.value;
  for (const box of els.forBox.querySelectorAll('input')) {
    box.checked = box.value ? filters.statuses.includes(box.value) : filters.statuses.length === 0;
  }
  for (const b of els.cats.querySelectorAll('button')) {
    b.setAttribute('aria-pressed', String((b.dataset.cat || null) === filters.category));
  }
  for (const b of els.aud.querySelectorAll('button')) b.setAttribute('aria-pressed', String(filters.audiences.includes(b.dataset.aud)));
  els.free.checked = filters.freeOnly;
  const on = vetFreeOn();
  els.vetFree.classList.toggle('on', on);
  // Screen readers hear that the "Free for veterans" shortcut is the view being shown.
  if (on) els.vetFree.setAttribute('aria-current', 'true');
  else els.vetFree.removeAttribute('aria-current');
  const picked = filters.statuses.length > 0;
  els.confirmed.disabled = !picked;
  els.confirmed.checked = filters.confirmedOnly;
  els.confirmedRow.classList.toggle('disabled', !picked);
  els.confirmedHint.textContent = picked ? 'Hides deals where the business does not say.' : 'Pick who the deals are for above first.';
  els.hideReview.checked = filters.hideNeedsReview;
  for (const r of els.sortBox.querySelectorAll('input')) r.checked = r.value === sort;
  els.sortStandard.textContent = filters.query.trim() ? 'Best match' : 'A to Z';
}

function changed() {
  filters.confirmedOnly = filters.statuses.length > 0 && filters.confirmedOnly;
  syncControls();
  writeUrl();
  render();
}

/** Opens a deal from a link like /deals.html#AFP-0001, clearing filters if they hide it. */
function openFromHash() {
  const m = DEAL_HASH.exec(location.hash);
  if (!m || !byId.has(m[1])) return;
  const id = m[1];
  if (!results.some((d) => d.id === id)) {
    Object.assign(filters, { query: '', ...NO_FILTERS });
    syncControls();
    writeUrl();
    render();
  }
  let at = results.findIndex((d) => d.id === id);
  if (at === -1) {
    // Ended deals are hidden from the list; show the one that was linked at the top.
    results = [byId.get(id), ...results];
    at = 0;
    els.list.prepend(dealItem(byId.get(id)));
    shown += 1;
    els.empty.hidden = true;
  } else if (at >= shown) {
    els.list.append(...results.slice(shown, at + 1).map(dealItem));
    shown = at + 1;
    updateMore();
  }
  const card = document.getElementById(id);
  const details = card.querySelector('details');
  details.open = true;
  card.scrollIntoView({ block: 'start' });
  card.querySelector('summary').focus({ preventScroll: true });
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

function fillControls() {
  fillIcons(document);
  // "Everyone" first, then each status in the app's order. Pick all that apply.
  for (const o of [{ key: '', short: 'Everyone' }, ...STATUS_OPTIONS]) {
    els.forBox.append(
      el(
        'label',
        { class: 'cell' },
        el('input', { type: 'checkbox', value: o.key }),
        el('span', { class: 'cell-face' }, icon('check'), el('span', { text: o.short })),
      ),
    );
  }
  // One category at a time; "All" shows every category. Each has the app's icon.
  const catButton = (cat, label, iconName) =>
    el('button', { type: 'button', class: 'tag', 'aria-pressed': 'false', 'data-cat': cat }, icon(iconName, 'ic-off'), icon('check', 'ic-on'), el('span', { text: label }));
  els.cats.append(catButton('', 'All', 'all'), ...categories.map((c) => catButton(c, c, categoryIcon(c))));
  // A tag only shows once at least one deal has it, so it never leads to an empty list.
  if (audienceTags.length) {
    els.aud.append(
      ...audienceTags.map((a) =>
        el('button', { type: 'button', class: 'tag', 'aria-pressed': 'false', 'data-aud': a }, icon('check', 'ic-on'), el('span', { text: AUDIENCE_LABELS[a] })),
      ),
    );
    els.audGroup.hidden = false;
  }
  const vetFree = filterDeals(deals, VET_FREE, today).length;
  if (vetFree) {
    els.vetFreeBody.textContent = `${plural(vetFree, 'free item, service or benefit', 'free items, services and benefits')} from the VA and from businesses`;
    els.vetFree.prepend(icon('gift', 'spot-icon'));
    els.vetFree.append(icon('chevron', 'spot-end ic-chevron'), icon('close', 'spot-end ic-close'));
    els.vetFree.hidden = false;
  }
}

function wire() {
  let timer = 0;
  // Any change also picks up words still being typed, so a quick filter change never loses them.
  const takeQuery = () => {
    clearTimeout(timer);
    filters.query = els.q.value.slice(0, 80);
  };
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
  els.forBox.addEventListener('change', (e) => {
    takeQuery();
    const key = e.target.value;
    if (!key) filters.statuses = [];
    else {
      const next = e.target.checked ? [...filters.statuses, key] : filters.statuses.filter((k) => k !== key);
      filters.statuses = STATUS_OPTIONS.map((o) => o.key).filter((k) => next.includes(k));
    }
    changed();
  });
  els.cats.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    takeQuery();
    const cat = b.dataset.cat || null;
    filters.category = cat && filters.category !== cat ? cat : null;
    changed();
  });
  els.moreToggle.addEventListener('click', () => setMorePanel(els.morePanel.hidden));
  els.aud.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    takeQuery();
    const a = b.dataset.aud;
    const next = filters.audiences.includes(a) ? filters.audiences.filter((x) => x !== a) : [...filters.audiences, a];
    filters.audiences = AUDIENCE_TAGS.filter((x) => next.includes(x));
    changed();
  });
  els.free.addEventListener('change', () => {
    takeQuery();
    filters.freeOnly = els.free.checked;
    changed();
  });
  els.confirmed.addEventListener('change', () => {
    takeQuery();
    filters.confirmedOnly = els.confirmed.checked;
    changed();
  });
  els.hideReview.addEventListener('change', () => {
    takeQuery();
    filters.hideNeedsReview = els.hideReview.checked;
    changed();
  });
  els.sortBox.addEventListener('change', (e) => {
    takeQuery();
    sort = SORTS.includes(e.target.value) ? e.target.value : 'standard';
    changed();
  });
  els.vetFree.addEventListener('click', (e) => {
    e.preventDefault();
    clearTimeout(timer);
    const turnOn = !vetFreeOn();
    Object.assign(filters, turnOn ? { ...VET_FREE } : { query: '', ...NO_FILTERS });
    // Like the app: show the switches that the shortcut turned on.
    if (turnOn) setMorePanel(true);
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
    } else if (b.dataset.action === 'show-all') {
      Object.assign(filters, NO_FILTERS);
    } else if (b.dataset.action === 'clear') {
      Object.assign(filters, { ...EMPTY_FILTERS, statuses: filters.statuses });
    }
    changed();
    revealCategory();
    els.q.focus();
  });
  els.more.addEventListener('click', () => {
    const first = shown;
    shown = Math.min(shown + PAGE_SIZE, results.length);
    els.list.append(...results.slice(first, shown).map(dealItem));
    updateMore();
    // Keep keyboard and screen reader users in place: move focus to the first new deal.
    const next = els.list.children[first];
    if (next) next.querySelector('summary').focus();
  });
  window.addEventListener('hashchange', openFromHash);
  if (canSave) {
    wireDealActions(els.list, { dealById: (id) => byId.get(id) });
    // Saved or unsaved here, on the Saved page or in another tab: every Save button follows.
    onSavedChange(() => {
      saved = savedIds();
      syncSaveButtons(els.list);
    });
  }
}

async function start() {
  try {
    const res = await fetch('/data/deals.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const file = checkDealsFile(await res.json(), '2000-01-01');
    if (!file) throw new Error('Deal list failed its checks');
    deals = file.deals;
    byId = new Map(deals.map((d) => [d.id, d]));
    categories = categoriesOf(deals);
    audienceTags = audiencesOf(deals);
    index = buildIndex(deals);
    today = todayIso();
    els.updated.textContent = `List updated ${formatDate(file.generated)}`;
  } catch (err) {
    console.error('Deals page:', err);
    els.count.textContent = '';
    els.error.hidden = false;
    return;
  }
  fillControls();
  readUrl();
  // Open More filters when the link turned one of its filters on, so it's clear why the list is shorter.
  if (filters.audiences.length || filters.freeOnly || filters.confirmedOnly || filters.hideNeedsReview) setMorePanel(true);
  syncControls();
  wire();
  els.filters.hidden = false;
  render();
  revealCategory();
  openFromHash();
}

start();

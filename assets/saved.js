// Saved page for armedforcesperks.com: the app's Saved tab (src/app/(tabs)/saved.tsx).
//
// "Saved deals" shows the deals saved with the bookmark, as the same cards as the Deals page.
// "My savings" totals what was entered with "I used this", with the app's own math
// (savings-lib.js). Both are kept only in this browser (store.js) and never sent anywhere, and
// "Clear saved data in this browser" erases them. Which view shows lives in the page address
// (?view=savings), so "Added $X to My savings. View" can open it.

import { checkDealsFile, formatDate, sortDeals, todayIso } from './deals-lib.js';
import { dealCard, syncSaveButtons, wireDealActions } from './deal-card.js';
import { icon } from './icons.js';
import { formatMoney, savingsTotals } from './savings-lib.js';
import { openSavingsDialog } from './savings-dialog.js';
import { clearSaved, deleteSaving, onSavedChange, savedIds, savingsEntries, storageWorks, updateSaving } from './store.js';
import { announce, el, fillIcons, pageReady, plural } from './ui.js';

window.afpDealsStarted = true;

const $ = (id) => document.getElementById(id);
const els = {
  tabDeals: $('tab-deals'),
  tabSavings: $('tab-savings'),
  storageOff: $('storage-off'),
  viewDeals: $('view-deals'),
  missing: $('missing'),
  error: $('list-error'),
  list: $('saved-list'),
  dealsEmpty: $('deals-empty'),
  dealsEmptyTitle: $('deals-empty-title'),
  viewSavings: $('view-savings'),
  savingsFull: $('savings-full'),
  total: $('total'),
  since: $('since'),
  stats: $('stats'),
  entriesTitle: $('entries-title'),
  entries: $('entries'),
  savingsEmpty: $('savings-empty'),
  savingsEmptyTitle: $('savings-empty-title'),
  clearBox: $('clear-data'),
  clearBtn: $('clear-btn'),
};

/** null while the deal list loads, false if it couldn't load, else the deals by ID. */
let byId = null;
let today = todayIso();
/** After deleting an entry: where focus goes once the list is drawn again. */
let pendingFocus = null;

// ---------------------------------------------------------------------------
// Which view
// ---------------------------------------------------------------------------

const viewFromUrl = () => (new URLSearchParams(location.search).get('view') === 'savings' ? 'savings' : 'deals');

function showView(view) {
  const savings = view === 'savings';
  els.viewDeals.hidden = savings;
  els.viewSavings.hidden = !savings;
  if (savings) {
    els.tabSavings.setAttribute('aria-current', 'page');
    els.tabDeals.removeAttribute('aria-current');
    renderSavings();
  } else {
    els.tabDeals.setAttribute('aria-current', 'page');
    els.tabSavings.removeAttribute('aria-current');
    renderDeals();
  }
  document.title = `${savings ? 'My Savings' : 'Saved Deals'} | Armed Forces Perks`;
}

/** Links to this page (the two tabs, "Added $X to My savings. View") switch views without reloading. */
function wireViewLinks() {
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || url.pathname !== location.pathname || url.hash) return;
    e.preventDefault();
    if (url.search !== location.search) history.pushState(null, '', url.pathname + url.search);
    const view = viewFromUrl();
    showView(view);
    if (a.closest('.view-tabs')) a.focus();
    else (view === 'savings' ? els.tabSavings : els.tabDeals).focus();
    announce(view === 'savings' ? 'Showing My savings' : 'Showing saved deals');
  });
  window.addEventListener('popstate', () => showView(viewFromUrl()));
}

// ---------------------------------------------------------------------------
// Saved deals
// ---------------------------------------------------------------------------

function cardItem(deal) {
  return el(
    'li',
    { class: 'deal-item', 'data-id': deal.id },
    dealCard(deal, { level: 3, statuses: [], today, saved: true, dealLink: `/deals.html#${deal.id}` }),
  );
}

/** The saved deals that are still listed, in the app's order (A to Z, ended deals last). */
function savedDeals() {
  const ids = savedIds();
  const list = sortDeals([...ids].map((id) => byId.get(id)).filter(Boolean), today);
  return { list, missing: ids.size - list.length };
}

function renderDeals() {
  if (els.viewDeals.hidden || byId === null) return;
  if (byId === false) {
    els.error.hidden = false;
    return;
  }
  const { list } = savedDeals();
  els.list.replaceChildren(...list.map(cardItem));
  updateDealsNotes();
}

function updateDealsNotes() {
  const { list, missing } = savedDeals();
  els.missing.hidden = missing === 0;
  els.missing.textContent =
    missing === 1 ? '1 saved deal is no longer listed and was hidden.' : `${missing} saved deals are no longer listed and were hidden.`;
  els.dealsEmpty.hidden = list.length > 0;
}

/**
 * After a change: removes the cards of deals no longer saved, keeping everything else as it is
 * (open details stay open). A deal saved in another tab draws the list again.
 */
function refreshDeals() {
  if (els.viewDeals.hidden || !byId) return;
  const ids = savedIds();
  const items = [...els.list.children];
  const shown = new Set(items.map((li) => li.dataset.id));
  if ([...ids].some((id) => byId.has(id) && !shown.has(id))) {
    renderDeals();
    return;
  }
  const focusAt = items.findIndex((li) => li.contains(document.activeElement));
  const gone = items.filter((li) => !ids.has(li.dataset.id));
  for (const li of gone) li.remove();
  updateDealsNotes();
  syncSaveButtons(els.list);
  // If the card with focus went away, focus moves to the next saved deal's bookmark (or the one
  // before it), or to "Nothing saved yet".
  if (focusAt !== -1 && !items[focusAt].isConnected) {
    const near =
      items.slice(focusAt + 1).find((li) => li.isConnected) ?? items.slice(0, focusAt).reverse().find((li) => li.isConnected);
    if (near) near.querySelector('.save-btn').focus();
    else els.dealsEmptyTitle.focus();
  }
}

// ---------------------------------------------------------------------------
// My savings
// ---------------------------------------------------------------------------

function stat(label, value) {
  return el('div', { class: 'stat' }, el('dt', { text: label }), el('dd', { text: value }));
}

function entryItem(entry) {
  const money = formatMoney(entry.cents);
  const date = formatDate(entry.date);
  // Heard as "$42.00 saved at Nike on Nov 30, 2026", like the app.
  const words = [
    el('span', { class: 'entry-amt', text: money }),
    el(
      'span',
      { class: 'entry-text' },
      el('span', { class: 'visually-hidden', text: ' saved at ' }),
      el('span', { class: 'entry-name', text: entry.dealName }),
      el('span', { class: 'visually-hidden', text: ' on ' }),
      el('span', { class: 'entry-date', text: date }),
    ),
  ];
  // Opens the deal on the Deals page, when it's still listed.
  const listed = !byId || byId.has(entry.dealId);
  const main = listed
    ? el('a', { class: 'entry-main', href: `/deals.html#${entry.dealId}` }, ...words)
    : el('span', { class: 'entry-main' }, ...words);
  return el(
    'li',
    { class: 'entry', 'data-id': entry.id },
    main,
    el(
      'button',
      { type: 'button', class: 'icon-btn', 'data-edit': entry.id, 'aria-label': `Edit ${money} at ${entry.dealName}` },
      icon('edit'),
    ),
    el(
      'button',
      { type: 'button', class: 'icon-btn', 'data-delete': entry.id, 'aria-label': `Delete ${money} at ${entry.dealName}` },
      icon('delete'),
    ),
  );
}

function renderSavings() {
  if (els.viewSavings.hidden) return;
  const entries = savingsEntries();
  const has = entries.length > 0;
  els.savingsFull.hidden = !has;
  els.savingsEmpty.hidden = has;
  if (has) {
    today = todayIso();
    const t = savingsTotals(entries, today);
    els.total.textContent = formatMoney(t.all);
    els.since.textContent = `Since ${formatDate(t.since)} · ${plural(entries.length, 'entry', 'entries')}`;
    els.stats.replaceChildren(
      stat('This month', formatMoney(t.month)),
      stat('This year', formatMoney(t.year)),
      stat('Deals used', t.dealsUsed.toLocaleString('en-US')),
    );
    els.entries.replaceChildren(...entries.map(entryItem));
  } else {
    els.entries.replaceChildren();
  }
  if (pendingFocus) {
    const target = pendingFocus.id ? els.entries.querySelector(`[${pendingFocus.attr}="${pendingFocus.id}"]`) : null;
    (target ?? (has ? els.entriesTitle : els.savingsEmptyTitle)).focus();
    pendingFocus = null;
  }
}

function wireSavings() {
  els.entries.addEventListener('click', (e) => {
    const edit = e.target.closest('[data-edit]');
    const del = e.target.closest('[data-delete]');
    const id = (edit ?? del)?.dataset.edit ?? (edit ?? del)?.dataset.delete;
    if (!id) return;
    const entry = savingsEntries().find((x) => x.id === id);
    if (!entry) return;
    if (edit) {
      openSavingsDialog({
        title: 'Edit entry',
        subtitle: entry.dealName,
        initial: entry,
        today: todayIso(),
        onSubmit: (d) => updateSaving(entry.id, d),
        onClose: (cents) => {
          // The list was drawn again, so put focus back on this entry's new Edit button.
          els.entries.querySelector(`[data-edit="${entry.id}"]`)?.focus();
          if (cents !== null) announce(`Changed to ${formatMoney(cents)}`);
        },
      });
      return;
    }
    const msg = `Remove ${formatMoney(entry.cents)} at ${entry.dealName} from ${formatDate(entry.date)}?`;
    if (!confirm(`Delete this entry?\n\n${msg}`)) return;
    // Focus moves to the next entry's Delete button (or the one before it).
    const li = del.closest('li');
    const near = li.nextElementSibling ?? li.previousElementSibling;
    pendingFocus = { attr: 'data-delete', id: near?.dataset.id ?? null };
    if (deleteSaving(entry.id)) announce(`Deleted ${formatMoney(entry.cents)} at ${entry.dealName}`);
    else pendingFocus = null;
  });
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

async function loadDeals() {
  try {
    const res = await fetch('/data/deals.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const file = checkDealsFile(await res.json(), '2000-01-01');
    if (!file) throw new Error('Deal list failed its checks');
    byId = new Map(file.deals.map((d) => [d.id, d]));
  } catch (err) {
    console.error('Saved page:', err);
    byId = false;
  }
}

async function start() {
  fillIcons(document);
  const view = viewFromUrl();
  if (!storageWorks()) {
    els.storageOff.hidden = false;
    pageReady();
    return;
  }
  wireViewLinks();
  wireDealActions(els.list, {
    dealById: (id) => (byId ? byId.get(id) : undefined),
    onToggle: (deal, savedNow) => {
      if (!savedNow) announce(`Removed ${deal.name} from saved deals`);
    },
  });
  wireSavings();
  els.clearBtn.addEventListener('click', () => {
    const msg = 'This removes your saved deals and your My savings entries from this browser. It can’t be undone.';
    if (!confirm(`Clear saved data?\n\n${msg}`)) return;
    if (!clearSaved()) return;
    announce('Saved deals and My savings cleared from this browser');
    (viewFromUrl() === 'savings' ? els.savingsEmptyTitle : els.dealsEmptyTitle).focus();
  });
  // Saved, unsaved, added or deleted here or in another tab: this page follows.
  onSavedChange(() => {
    refreshDeals();
    renderSavings();
  });
  showView(view);
  await loadDeals();
  renderDeals();
  // Entries link to their deals only once it's known the deal is still listed.
  renderSavings();
  // The "Clear saved data" box and the footer wait for the list, so they don't jump down when it is drawn.
  els.clearBox.hidden = false;
  pageReady();
}

start();

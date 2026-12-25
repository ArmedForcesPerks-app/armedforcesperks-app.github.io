// Home page for armedforcesperks.com: the app's Home and About screens, one after the other.
//
// The page is plain links without this script: the eight categories, the life moments, "See what's
// ending soon" and every About link all work. This script adds what needs the browser:
//  - the search box, which opens the Deals page with the words (the Deals page searches live);
//  - the app's "Showing: ... Change" box for who the deals are for. The choice lives only in the page
//    address, like on the Deals page, and it rides along on every link to Deals and Free;
//  - the parts that need the deal list: Ending soon, hiding a life moment that has too few deals, and
//    the number of deals. The list is big (about 2 MB), so a Web Worker (home-worker.js) downloads and
//    reads it, only once Ending soon is about to scroll into view, and never on a data saver or a very
//    slow connection. Until then (or when it can't load) the page shows a plain "See what's ending soon"
//    link in its place.
//
// Everything runs in the browser: no cookies, nothing stored, nothing sent anywhere.

import { carryWho, pageLink, readWho, statusBlock, writeWho } from './browse.js';
import { FILTER_TAGS, formatDate, STATUS_OPTIONS, STATUS_TAG, todayIso } from './deals-lib.js';
import { icon } from './icons.js';
import { el, plural } from './ui.js';

const $ = (id) => document.getElementById(id);
const els = {
  q: $('q'),
  qClear: $('q-clear'),
  qGo: $('q-go'),
  statusSlot: $('status-slot'),
  momentsBlock: $('moments-block'),
  moments: $('moments'),
  endingBlock: $('ending-block'),
  ending: $('ending'),
  updated: $('updated'),
};

// What the "Showing" box offers before the deal list is known: the groups every deal can name. Gold
// Star and EFMP join once a deal carries those tags, like on the Deals page.
const DEFAULT_CHOICES = STATUS_OPTIONS.map((o) => o.key).filter((k) => !STATUS_TAG[k]);

let choices = DEFAULT_CHOICES;
let tags = FILTER_TAGS;
let who = readWho(new URLSearchParams(location.search), choices, tags);
let status = null;
let worker = null;
// What the worker knows about the whole list, and its answer for the current "who".
let info = null;
let ticket = 0;

// ---------------------------------------------------------------------------
// Links that carry "who is it for"
// ---------------------------------------------------------------------------

/** Points a link at the same place with the current "who is it for" choices (its first address is kept). */
function carry(a) {
  a.dataset.base ??= a.getAttribute('href');
  const url = new URL(a.dataset.base, location.origin);
  a.setAttribute('href', pageLink(url.pathname, who, Object.fromEntries(url.searchParams)) + url.hash);
}

function syncLinks() {
  for (const a of document.querySelectorAll('a[data-carry]')) carry(a);
  carryWho(who);
}

function writeUrl() {
  const p = new URLSearchParams();
  writeWho(p, who);
  const qs = p.toString();
  history.replaceState(null, '', `${location.pathname}${qs ? `?${qs}` : ''}${location.hash}`);
}

// ---------------------------------------------------------------------------
// "Showing: All deals   Change"
// ---------------------------------------------------------------------------

function buildStatus() {
  const wasOpen = status ? !status.root.querySelector('.status-panel').hidden : false;
  status = statusBlock({ id: 'status', choices, tags, who, onChange: change });
  els.statusSlot.replaceChildren(status.root);
  if (wasOpen) status.root.querySelector('.status-change').click();
}

function change(next) {
  who = next;
  status.update(who);
  writeUrl();
  syncLinks();
  startData();
  ask();
}

// ---------------------------------------------------------------------------
// Search: the Deals page does the searching
// ---------------------------------------------------------------------------

function search() {
  const q = els.q.value.trim().slice(0, 80);
  if (!q) {
    els.q.focus();
    return;
  }
  location.assign(pageLink('/deals.html', who, { q }));
}

/** Like the app's box, it shows only the magnifier and the hint until words are typed; then Clear and Search appear. */
function syncSearchButtons() {
  const typed = els.q.value.length > 0;
  els.qClear.hidden = !typed;
  els.qGo.hidden = !typed;
}

function wireSearch() {
  els.q.addEventListener('input', syncSearchButtons);
  els.q.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      search();
    }
  });
  els.qClear.addEventListener('click', () => {
    els.q.value = '';
    syncSearchButtons();
    els.q.focus();
  });
  els.qGo.addEventListener('click', search);
  // The search box is switched off in the page itself until this script is ready to run it.
  els.q.disabled = false;
  syncSearchButtons();
}

// ---------------------------------------------------------------------------
// The deal list: Ending soon, life moments, the count
// ---------------------------------------------------------------------------

/** A phone on a data saver or a very slow connection skips the 2 MB list; so does a browser with no workers. */
function canLoadList() {
  const c = navigator.connection;
  if (c && (c.saveData || /^(slow-)?2g$/.test(c.effectiveType ?? ''))) return false;
  return typeof Worker === 'function';
}

function startData() {
  if (worker || info || !canLoadList()) return;
  try {
    worker = new Worker('/assets/home-worker.js', { type: 'module' });
  } catch {
    worker = null;
    return;
  }
  worker.addEventListener('message', (e) => {
    const m = e.data;
    if (m.type === 'ready') {
      info = m;
      useInfo();
      ask();
    } else if (m.type === 'answer' && m.id === ticket) {
      paint(m);
    } else if (m.type === 'failed') {
      giveUp();
    }
  });
  worker.addEventListener('error', giveUp);
  worker.addEventListener('messageerror', giveUp);
  worker.postMessage({ type: 'init' });
}

/** The list can't be read: the page keeps its plain links. */
function giveUp() {
  worker?.terminate();
  worker = null;
  info = null;
}

/** What the whole list says about this page's choices: which groups to offer, which moments to show. */
function useInfo() {
  const sameChoices = info.choices.join() === choices.join() && info.tags.join() === tags.join();
  if (!sameChoices) {
    choices = info.choices;
    tags = info.tags;
    // A group the page didn't know yet (Gold Star) may be in the address.
    who = readWho(new URLSearchParams(location.search), choices, tags);
    buildStatus();
    syncLinks();
  }
  for (const a of els.moments.children) a.hidden = !info.moments.includes(a.dataset.moment);
  els.momentsBlock.hidden = info.moments.length === 0;
}

/** Asks the worker for Ending soon and the count for the current choices. */
function ask() {
  if (!worker || !info) return;
  ticket += 1;
  worker.postMessage({ type: 'query', id: ticket, who, today: todayIso() });
}

/** One small card in the Ending soon row: the last day first, then the deal and its headline. */
function endingCard(c) {
  return el(
    'a',
    { class: 'end-card', href: `/deals.html#${c.id}`, 'data-carry': '' },
    el('p', { class: 'end-date' }, icon('calendar'), el('span', null, `${c.lead} `, el('b', { text: c.when }))),
    el('p', { class: 'end-name', text: c.name }),
    c.headline ? el('p', { class: 'end-headline', text: c.headline }) : null,
  );
}

function paint(answer) {
  const { total, cards } = answer.ending;
  // Ending soon also needs something to be ending, so the row never says "nothing".
  els.endingBlock.hidden = total === 0;
  if (total > 0) {
    const hadFocus = els.ending.contains(document.activeElement);
    els.ending.replaceChildren(
      ...cards.map(endingCard),
      el(
        'a',
        { class: 'end-card end-all', href: '/deals.html?ending=1', 'data-carry': '' },
        el('span', { class: 'end-all-title', text: 'See all' }),
        el('span', { class: 'end-all-count', text: `${total} ending soon` }),
        icon('chevron'),
      ),
    );
    syncLinks();
    if (hadFocus) els.ending.querySelector('a')?.focus();
  }
  const picked = who.statuses.length > 0 || who.audiences.length > 0;
  els.updated.textContent = `${plural(answer.count, 'deal', 'deals')}${picked ? ' for your choices' : ''} \u00b7 list updated ${formatDate(info.generated)}`;
}

// ---------------------------------------------------------------------------

buildStatus();
syncLinks();
wireSearch();

// The list is only downloaded when Ending soon is about to be seen, so a visitor who just reads the top
// of the page never pays for it.
if ('IntersectionObserver' in window) {
  const watcher = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    watcher.disconnect();
    startData();
  });
  watcher.observe(els.endingBlock);
} else {
  setTimeout(startData, 2000);
}

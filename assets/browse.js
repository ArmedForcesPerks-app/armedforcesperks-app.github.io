// Shared by the Deals and Free pages: loading the deal list, the "Showing: ... Change" box (the app's
// "Your status"), the "who is it for" choices in the page address, and showing a long list a page
// at a time. Everything runs in the browser: nothing is sent anywhere. The choices live only in
// the page address, so a link carries them and closing the page forgets them.

import { checkDealsFile, reachStarts, STATUS_OPTIONS, statusSpoken, statusSummary } from './deals-lib.js';
import { icon } from './icons.js';
import { PAGE_SIZES, pageCount, pageWindow } from './page-window.js';
import { el } from './ui.js';


// The small title above the first deal of each group in the "Nationwide first" order (the app writes them in capitals,
// REACH_TITLES in deals-lib.js; the page's group titles are drawn in capitals by the style sheet, so the words stay plain
// for a screen reader).
export const REACH_WORDS = { nationwide: 'Nationwide', regional: 'Regional', local: 'Local' };

/**
 * For a list in the "Nationwide first" order: the title to put above the first deal of each group, as a Map from that deal's
 * id to the title, or null when the whole list is one group (nothing to tell apart, so no titles).
 */
export function reachTitles(ordered) {
  const starts = reachStarts(ordered);
  if (!starts) return null;
  return new Map([...starts].map(([id, group]) => [id, REACH_WORDS[group]]));
}

// "Family and deployment" tags, the same labels as the app.
export const AUDIENCE_LABELS = {
  Deployed: 'Deployed',
  Kids: 'Kids',
  Spouse: 'Spouses',
  Family: 'Families',
  'Gold Star': 'Gold Star',
  EFMP: 'EFMP',
};

/**
 * Downloads and checks the deal list: the same file and the same checks the app uses. Returns
 * { deals, generated, text }, where text is the downloaded JSON (for the search worker to read too).
 */
export async function loadDeals() {
  const res = await fetch('/data/deals.json');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  const file = checkDealsFile(JSON.parse(text), '2000-01-01');
  if (!file) throw new Error('Deal list failed its checks');
  return { ...file, text };
}

// ---------------------------------------------------------------------------
// "Who is it for": ?for=veteran,family&audience=Kids&confirmed=1
// ---------------------------------------------------------------------------

/**
 * The "who is it for" part of the filters, read from the page address: the groups picked under "Your
 * status", the family and deployment tags, and "Only deals that clearly include me". `choices` are
 * the groups the page offers (statusChoicesOf) and `tags` the tags it offers (audiencesOf).
 */
export function readWho(params, choices, tags) {
  const wanted = (params.get('for') || '').split(',');
  const statuses = STATUS_OPTIONS.map((o) => o.key).filter((k) => choices.includes(k) && wanted.includes(k));
  const aud = (params.get('audience') || '').split(',');
  return {
    statuses,
    audiences: tags.filter((a) => aud.includes(a)),
    confirmedOnly: statuses.length > 0 && params.get('confirmed') === '1',
  };
}

/** Puts the "who is it for" choices into a set of address parameters. */
export function writeWho(params, who) {
  if (who.statuses.length) params.set('for', who.statuses.join(','));
  if (who.audiences.length) params.set('audience', who.audiences.join(','));
  if (who.confirmedOnly) params.set('confirmed', '1');
}

/** A page address that carries the "who is it for" choices (and any extra parameters). */
export function pageLink(path, who, extra = {}) {
  const p = new URLSearchParams(extra);
  writeWho(p, who);
  const qs = p.toString();
  return qs ? `${path}?${qs}` : path;
}

/** The menu and footer pages that read "who is it for" from their address: Home, Deals and Free. */
const WHO_PAGES = ['/', '/deals.html', '/free.html'];

/**
 * Makes the menu and footer links to Home, Deals and Free carry the choices, so picking "Veterans"
 * once is enough when moving between those pages. The choices are never stored: they travel in the link.
 */
export function carryWho(who) {
  for (const a of document.querySelectorAll('.nav a, .site-footer .links a')) {
    a.dataset.path ??= a.getAttribute('href');
    if (WHO_PAGES.includes(a.dataset.path)) a.setAttribute('href', pageLink(a.dataset.path, who));
  }
}

// ---------------------------------------------------------------------------
// "Showing: Veterans   Change"
// ---------------------------------------------------------------------------

/**
 * The app's "Your status" box: one line saying who the deals are for, and a Change button that opens
 * the groups to pick from right there. The first cell says "All".
 *
 * opts: id (unique on the page), choices (the status keys to offer), tags (family and deployment tags
 * to offer, or none), clearSwitch (false leaves out "Only deals that clearly include me", for a page
 * that always shows clear matches only), who, onChange(newWho). Returns { root, update(who) }; the
 * page calls update after it has taken the new choices.
 */
export function statusBlock({ id, choices, tags, clearSwitch = true, who, onChange }) {
  const options = STATUS_OPTIONS.filter((o) => choices.includes(o.key));
  const panelId = `${id}-panel`;
  let current = who;

  const text = el('p', { class: 'status-text', id: `${id}-text` });
  const change = el(
    'button',
    { type: 'button', class: 'status-change', 'aria-expanded': 'false', 'aria-controls': panelId, 'aria-label': 'Change who the deals are for' },
    el('span', { text: 'Change' }),
    icon('expand'),
  );
  const cells = el('div', {
    class: 'cells',
    role: 'group',
    'aria-label': 'Show deals and perks for. Pick every group you qualify for.',
  });
  for (const o of [{ key: '', short: 'All' }, ...options]) {
    cells.append(
      el(
        'label',
        { class: 'cell' },
        el('input', { type: 'checkbox', value: o.key }),
        el('span', { class: 'cell-face' }, icon('check'), el('span', { text: o.short })),
      ),
    );
  }

  // The family and deployment tags only show when at least one deal has them (the page passes those).
  const tagBox = el('div', { class: 'wrap-chips' });
  const tagGroup = el(
    'div',
    { class: 'aud-group', role: 'group', 'aria-labelledby': `${id}-tags-title`, hidden: tags.length === 0 },
    el('p', { class: 'panel-title', id: `${id}-tags-title`, text: 'Family and deployment' }),
    tagBox,
  );
  for (const a of tags) {
    tagBox.append(
      el('button', { type: 'button', class: 'tag', 'aria-pressed': 'false', 'data-aud': a }, icon('check', 'ic-on'), el('span', { text: AUDIENCE_LABELS[a] })),
    );
  }

  const confirmed = el('input', { type: 'checkbox', role: 'switch', class: 'switch', 'aria-describedby': `${id}-confirmed-hint` });
  const confirmedHint = el('span', { class: 'switch-hint', id: `${id}-confirmed-hint` });
  const confirmedRow = el(
    'label',
    { class: 'switch-row' },
    el('span', { class: 'switch-text' }, el('span', { class: 'switch-label', text: 'Only deals that clearly include me' }), confirmedHint),
    confirmed,
  );
  const done = el('button', { type: 'button', class: 'btn btn-secondary' }, 'Done');

  const panel = el(
    'div',
    { class: 'status-panel', id: panelId, hidden: true },
    el('p', { class: 'panel-title', text: 'Show deals and perks for' }),
    el('p', { class: 'panel-hint', text: 'Pick every group you qualify for.' }),
    cells,
    tagGroup,
    clearSwitch ? confirmedRow : null,
    done,
  );
  const root = el('div', { class: 'status' }, el('div', { class: 'status-line' }, text, change), panel);

  function setOpen(open) {
    panel.hidden = !open;
    change.setAttribute('aria-expanded', String(open));
  }

  function update(next) {
    current = next;
    const clearOnly = next.confirmedOnly && next.statuses.length > 0;
    // Seen: "Showing: Veterans and Retirees", or "3 groups". Heard: every group by name.
    text.replaceChildren(
      el('span', { 'aria-hidden': 'true' }, 'Showing: ', el('strong', { text: `${statusSummary(next.statuses)}${clearOnly ? ', clear matches only' : ''}` })),
      el('span', { class: 'visually-hidden', text: `Showing deals for ${statusSpoken(next.statuses)}${clearOnly ? ', clear matches only' : ''}` }),
    );
    for (const box of cells.querySelectorAll('input')) {
      box.checked = box.value ? next.statuses.includes(box.value) : next.statuses.length === 0;
    }
    for (const b of tagBox.querySelectorAll('button')) b.setAttribute('aria-pressed', String(next.audiences.includes(b.dataset.aud)));
    const picked = next.statuses.length > 0;
    confirmed.disabled = !picked;
    confirmed.checked = next.confirmedOnly;
    confirmedRow.classList.toggle('disabled', !picked);
    confirmedHint.textContent = picked ? 'Hides deals where the business does not say.' : 'Pick who the deals are for above first.';
  }

  change.addEventListener('click', () => setOpen(panel.hidden));
  done.addEventListener('click', () => {
    setOpen(false);
    change.focus();
  });
  cells.addEventListener('change', (e) => {
    const key = e.target.value;
    let statuses = [];
    if (key) {
      const next = e.target.checked ? [...current.statuses, key] : current.statuses.filter((k) => k !== key);
      statuses = options.map((o) => o.key).filter((k) => next.includes(k));
    }
    // "All" clears the groups; picking none leaves the clear-matches switch off, like the app.
    onChange({ ...current, statuses, confirmedOnly: statuses.length ? current.confirmedOnly : false });
  });
  tagBox.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const a = b.dataset.aud;
    const next = current.audiences.includes(a) ? current.audiences.filter((x) => x !== a) : [...current.audiences, a];
    onChange({ ...current, audiences: tags.filter((x) => next.includes(x)) });
  });
  confirmed.addEventListener('change', () => onChange({ ...current, confirmedOnly: confirmed.checked }));

  update(who);
  return { root, update };
}

// ---------------------------------------------------------------------------
// Long lists, a numbered page at a time
// ---------------------------------------------------------------------------

/**
 * Shows a long list a page at a time: 25, 50 or 100 to a page (the visitor picks), a "Showing 1 to
 * 25 of 6,944 deals" line with that choice above the list, and numbered page buttons under it (outlined
 * in gold, the open page filled gold). Opening a page changes only the list; `href(page)` gives each
 * button a real address, so a page can also be opened in a new tab, and `onPage(page, how)` lets the
 * caller keep the page address up to date ("push" when the visitor picks a page, "replace" when the
 * list moves by itself: a link to one deal, or a new number per page).
 *
 * opts: list (the <ul>), bar (the box above the list for the "Showing" line), nav (the <nav> for the
 * buttons), render(deal) (one list item), noun ("deals", "free perks"), label (the nav's name for screen
 * readers), href(page), onPage(page, how), focusTarget (where keyboard focus goes after a page change),
 * size (the starting number per page).
 */
export function pager({ list, bar, nav, render, noun, label, href, onPage, focusTarget, size: startSize = PAGE_SIZES[0] }) {
  let items = [];
  let page = 1;
  let size = startSize;
  const total = () => pageCount(items.length, size);

  // On narrow phones the pages next to the open one drop out, so the row of numbers always fits.
  const narrow = matchMedia('(max-width: 440px)');
  const showing = el('p', { class: 'showing', role: 'status' });
  const perId = `per-page-${noun.replace(/\W+/g, '-')}`;
  const per = el(
    'select',
    { class: 'per-page', id: perId },
    ...PAGE_SIZES.map((n) => el('option', { value: String(n), text: String(n) })),
  );
  bar.replaceChildren(showing, el('label', { class: 'per-label', for: perId }, el('span', { text: 'Per page' }), per));
  const status = el('p', { class: 'pager-status' });
  const row = el('div', { class: 'pager-row' });
  nav.replaceChildren(status, row);
  nav.setAttribute('aria-label', label);

  function step(kind, to, text) {
    const inner = [kind === 'prev' ? icon('chevron') : null, el('span', { text }), kind === 'next' ? icon('chevron') : null];
    // No page before the first or after the last: the space stays so the other buttons don't move.
    if (to < 1 || to > total()) return el('span', { class: `pg pg-step pg-${kind} pg-off`, 'aria-hidden': 'true' }, ...inner);
    return el('a', { class: `pg pg-step pg-${kind}`, rel: kind, href: href(to), 'data-page': to }, ...inner);
  }

  function numbers() {
    const ol = el('ol', { class: 'pager-nums' });
    for (const item of pageWindow(page, total(), narrow.matches ? 0 : 1)) {
      if (item === 'gap') {
        ol.append(el('li', { class: 'pg-gap', 'aria-hidden': 'true', text: '…' }));
        continue;
      }
      ol.append(
        el(
          'li',
          null,
          item === page
            ? el('span', { class: 'pg pg-current', 'aria-current': 'page', 'aria-label': `Page ${item}, the page you are on`, text: String(item) })
            : el('a', { class: 'pg', href: href(item), 'data-page': item, 'aria-label': `Page ${item}`, text: String(item) }),
        ),
      );
    }
    return ol;
  }

  function draw() {
    const count = total();
    const first = (page - 1) * size;
    const last = Math.min(first + size, items.length);
    const n = (x) => x.toLocaleString('en-US');
    list.replaceChildren(...items.slice(first, last).map(render));
    // A list that fits on one page needs neither the choice nor the buttons.
    const paged = items.length > PAGE_SIZES[0];
    bar.hidden = !paged;
    nav.hidden = !paged || count <= 1;
    per.value = String(size);
    showing.textContent = items.length ? `Showing ${n(first + 1)} to ${n(last)} of ${n(items.length)} ${noun}` : '';
    status.textContent = count > 1 ? `Page ${n(page)} of ${n(count)}` : '';
    row.replaceChildren(step('prev', page - 1, 'Previous'), numbers(), step('next', page + 1, 'Next'));
  }

  /** Opens a page. `how` says what to tell the address bar: "push", "replace" or nothing. */
  function go(next, how) {
    page = Math.min(Math.max(next, 1), total());
    draw();
    if (how && onPage) onPage(page, how);
  }

  narrow.addEventListener('change', draw);
  per.addEventListener('change', () => {
    // Stay near the same deals: the page that now holds the first deal on this one.
    const firstShown = (page - 1) * size;
    size = Number(per.value);
    go(Math.floor(firstShown / size) + 1, 'replace');
  });
  nav.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-page]');
    // Let a click with Ctrl, Cmd or Shift (a new tab or window) work as a normal link.
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go(Number(a.dataset.page), 'push');
    // Back to the top of the list, and keep keyboard and screen reader users there.
    (focusTarget ?? list).scrollIntoView({ block: 'start' });
    (focusTarget ?? list).focus({ preventScroll: true });
  });

  return {
    get items() {
      return items;
    },
    get page() {
      return page;
    },
    get size() {
      return size;
    },
    /** Starts a new list on `startPage` (the first page unless told), and `newSize` to a page if given. The address bar is left alone. */
    set(next, startPage = 1, newSize = size) {
      items = next;
      size = newSize;
      go(startPage);
      // A page number past the last page lands on the last one: the address then says so too.
      if (page !== startPage && onPage) onPage(page, 'replace');
    },
    /** Opens the page that holds the deal at this place in the list (a link to one deal). */
    reveal(at) {
      const wanted = Math.floor(at / size) + 1;
      if (wanted !== page) go(wanted, 'replace');
    },
    /** Puts one deal above the rest (a link to a deal that ended, which the list hides), on the first page. */
    prepend(item) {
      items = [item, ...items];
      go(1, 'replace');
    },
  };
}

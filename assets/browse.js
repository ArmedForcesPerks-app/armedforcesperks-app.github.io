// Shared by the Deals and Free pages: loading the deal list, the "Showing: ... Change" box (the app's
// "Your status"), the "who is it for" choices in the page address, and showing a long list a page
// at a time. Everything runs in the browser: nothing is sent anywhere. The choices live only in
// the page address, so a link carries them and closing the page forgets them.

import { checkDealsFile, STATUS_OPTIONS, statusSpoken, statusSummary } from './deals-lib.js';
import { icon } from './icons.js';
import { el } from './ui.js';

export const PAGE_SIZE = 40;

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
// Long lists, a page at a time
// ---------------------------------------------------------------------------

/**
 * Shows a long list PAGE_SIZE deals at a time, with a "Show more" button. `render(deal)` makes one list
 * item; `noun` is what the button counts ("deals", "free perks").
 */
export function pager({ list, button, render, noun }) {
  let items = [];
  let shown = 0;

  function showButton() {
    const left = items.length - shown;
    button.hidden = left <= 0;
    button.textContent = `Show more ${noun} (${left.toLocaleString('en-US')} more)`;
  }

  return {
    get items() {
      return items;
    },
    /** Starts a new list. keepShown keeps what was already open (a deal was saved, a switch flipped). */
    set(next, keepShown = false) {
      items = next;
      shown = Math.min(keepShown ? Math.max(shown, PAGE_SIZE) : PAGE_SIZE, items.length);
      list.replaceChildren(...items.slice(0, shown).map(render));
      showButton();
    },
    more() {
      const first = shown;
      shown = Math.min(shown + PAGE_SIZE, items.length);
      list.append(...items.slice(first, shown).map(render));
      showButton();
      // Keep keyboard and screen reader users in place: move focus to the first new deal.
      list.children[first]?.querySelector('summary')?.focus();
    },
    /** Makes sure the deal at this place in the list is on the page. */
    reveal(at) {
      if (at < shown) return;
      list.append(...items.slice(shown, at + 1).map(render));
      shown = at + 1;
      showButton();
    },
    /** Puts one deal above the rest (a link to a deal that ended, which the list hides). */
    prepend(item) {
      items = [item, ...items];
      list.prepend(render(item));
      shown += 1;
      showButton();
    },
  };
}

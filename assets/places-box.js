// "Military places near me" on the Near me page: the website's copy of the app's box (src/components/military-places.tsx).
// One folded box with four tiles (Bases, Base stores, VA, Veteran groups). On a wide screen it sits beside the map and its own
// header opens and closes it; below 960 px the header is hidden and the "Military Places" button in the page's category row
// (assets/near.js, setOpen below) does that instead, with every group on the first time. Each tile that is on adds its places to the map
// (rings with a dot, drawn by near.js) and to this list, closest first. A place with no spot on the map is listed without a
// distance. Every card says who can shop (stores), has the phone and the official page, directions when the place has a
// position, the date we checked, and links to the deals on this website that go with it.
//
// Privacy (see the Privacy Policy, "The Near Me map on the Website"):
//  - The list is one public file for the whole country, the same for everyone: /data/places.json. The page first asks whether
//    it exists (a HEAD request, which downloads nothing) and shows the box only if it does. It downloads the file itself only
//    when the box is first opened. Neither request carries a location, a cookie or anything typed.
//  - Which places are closest is worked out here, in the browser, from the middle of the map (or the place you searched for,
//    or your own rounded area). Nothing about it is saved or sent.
//  - The groups you pick are kept only in this page's memory.
//
// Every text in the file is put on the page as plain text, never as HTML, and every link in it is https (assets/places-lib.js
// checks each row and skips one that doesn't pass). There are no logos: these are places, not deals or endorsements.

import { formatDate, isExpired } from './deals-lib.js';
import { icon } from './icons.js';
import { directionsLinks, distanceMiles, formatMiles } from './locations-lib.js';
import {
  cityLine,
  groupNotes,
  groupsWithContent,
  linksForGroup,
  listOnlyPlaces,
  MAX_PLACES_CHARS,
  nearestPlaces,
  parseMilitaryPlaces,
  pinsFor,
  relatedDealIds,
  sentenceList,
  siteOf,
  telNumber,
  whoCanShop,
} from './places-lib.js';
import { announce, el } from './ui.js';

/** The website's published copy of the places file (the same address the app downloads). */
export const PLACES_URL = '/data/places.json';

/** The first few places of a group, and how many more each "Show more" adds. */
const FIRST = 5;
const STEP = 10;
/** The most places of one group on screen at once (the closest ones); the rest stay a map pin away. */
const MAX_SHOWN = 50;
const MAX_NO_POSITION = 100;
const PROBE_TIMEOUT_MS = 8_000;
const LOAD_TIMEOUT_MS = 20_000;

const GROUP_ICONS = { base: 'flag', store: 'store', va: 'health', vetgroup: 'handshake' };

/** Says that the list is not deals or endorsements, if the file has no such line of its own. */
const FALLBACK_NOTE = 'This is a list of places, not deals or endorsements.';

const TEXT = {
  pick: 'Select one or all that apply',
  none: 'Pick a group above to see its places here and on the map.',
  loading: 'Loading places…',
  failed: 'Couldn’t load the list of military places. Check your internet connection.',
  unusable: 'The list of military places isn’t available right now. Please try again later.',
  zoom: 'Zoom the map in to your area, or search for a city, ZIP code, or state at the top, to see the closest ones here. Every one is on the map.',
  noMap: 'Search for a city, ZIP code, or state at the top, or use your location, to see the closest ones here.',
  noSpot: 'These have no spot on the map, so they are listed without a distance.',
};

/**
 * Builds the box inside `host` (an empty element) and returns what the page needs from it.
 *
 * @param {object} o
 * @param {HTMLElement} o.host where the box goes. It stays empty (so it takes no room) until the list is known to exist.
 * @param {() => { from: {lat: number, lon: number} | null, fromMap: boolean, hasMap: boolean, label: string }} o.where
 *   the point "closest" is measured from (null when the map is zoomed out and no area is known), whether that is the middle
 *   of the map, whether there is a map at all, and the name of the place that was searched for (or '').
 * @param {() => Map<string, object> | null} o.deals the website's deals by ID, or null until they have loaded.
 * @param {string} o.today today's date (YYYY-MM-DD), for leaving out deals that have ended.
 * @param {() => void} o.onChange the pins or the picked place changed, so the map must be drawn again.
 * @param {(place: object) => void} o.onPick a place's card was pressed (the page picks it and shows it on the map).
 */
export function createPlacesBox({ host, where, deals, today, onChange, onPick }) {
  /** The list exists on the website (so the box shows). */
  let available = false;
  let probing = false;
  let open = false;
  let load = 'idle'; // 'idle' | 'loading' | 'failed' | 'unusable' | 'done'
  let data = null;
  /** The picked groups' keys, in the file's order. */
  let picked = [];
  /** The button opened the box before the list arrived: every group goes on as soon as it does. */
  let pickAllOnLoad = false;
  let selectedId = null;
  /** How many more places each group has been asked to show (steps of STEP), and the same for the unplaced ones. */
  const more = new Map();
  const moreListed = new Map();
  /** The folded sections the visitor opened or closed (key -> open). A section that isn't here has its own default. */
  const folds = new Map();
  /** What the box on screen was drawn from, so a map that moved a hair doesn't redraw it. */
  let drawn = '';
  /** The control that should have keyboard focus once the box is drawn again. */
  let pendingFocus = null;

  // ---------------------------------------------------------------------------
  // Is the list on the website, and getting it
  // ---------------------------------------------------------------------------

  /** Asks whether the file exists, without downloading it. A missing file (or no answer) means no box. */
  async function probe() {
    if (available || probing) return;
    probing = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
    try {
      const res = await fetch(PLACES_URL, { method: 'HEAD', credentials: 'omit', signal: controller.signal });
      if (res.ok) {
        available = true;
        draw();
        // The page's "Military Places" button only shows once the list is known to exist.
        onChange();
      }
    } catch {
      // No answer: no box this time.
    } finally {
      clearTimeout(timer);
      probing = false;
    }
  }

  /** Downloads the list. Only called when the box is opened (or "Try again" is pressed). */
  async function download() {
    if (load === 'loading' || load === 'done') return;
    load = 'loading';
    draw();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), LOAD_TIMEOUT_MS);
    try {
      const res = await fetch(PLACES_URL, { credentials: 'omit', signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const length = Number(res.headers.get('content-length'));
      if (Number.isFinite(length) && length > MAX_PLACES_CHARS * 2) throw new Error('File too big');
      const body = await res.text();
      if (body.length > MAX_PLACES_CHARS) throw new Error('File too big');
      const parsed = parseMilitaryPlaces(JSON.parse(body));
      data = parsed;
      load = parsed ? 'done' : 'unusable';
      if (parsed && pickAllOnLoad && !picked.length) picked = groups().map((g) => g.key);
      pickAllOnLoad = false;
    } catch (err) {
      console.error('Near me: military places', err);
      load = 'failed';
    } finally {
      clearTimeout(timer);
    }
    draw();
    if (load !== 'done') announce(load === 'unusable' ? TEXT.unusable : TEXT.failed);
    onChange();
  }

  // ---------------------------------------------------------------------------
  // What the page asks of the box
  // ---------------------------------------------------------------------------

  const groups = () => (data ? groupsWithContent(data) : []);
  const shownGroups = () => groups().filter((g) => picked.includes(g.key));

  /** The places that get a pin: only while the box is open, for the picked groups, and only ones with a position. */
  function pins() {
    if (!open || !data) return [];
    return pinsFor(data, picked).map((p) => ({ id: p.id, lat: p.lat, lon: p.lon }));
  }

  /**
   * Opens or closes the box. The header on a wide screen calls this as it is; the page's "Military Places" button (on a
   * narrow screen, where the header is hidden) passes `allGroups`, so the first time it shows every group, not none.
   */
  function setOpen(next, allGroups = false) {
    if (!available || next === open) return;
    open = next;
    // Closing the box takes its pins off the map and clears the place that was picked (the groups stay picked).
    if (!open) selectedId = null;
    else if (allGroups && !picked.length) {
      if (data) picked = groups().map((g) => g.key);
      else pickAllOnLoad = true;
    }
    draw();
    onChange();
    if (open && load === 'idle') void download();
  }

  /** The place that was tapped, while the box is open and its group is still picked. */
  function selected() {
    if (!open || !data || !selectedId) return null;
    const p = data.byId.get(selectedId);
    return p && picked.includes(p.group) ? p : null;
  }

  /** Picks a place (or clears the pick with null). */
  function select(id) {
    const next = id && data?.byId.has(id) ? id : null;
    if (next === selectedId) return;
    selectedId = next;
    draw();
    onChange();
  }

  /** The map moved, an area was searched for, or the deals arrived: draw the box again, but only if that changes what it shows. */
  function refresh() {
    if (available && signature() !== drawn) draw();
  }

  function signature() {
    const w = where();
    const lists = open && data && picked.length > 0;
    const at = lists && w.from ? `${w.from.lat.toFixed(3)},${w.from.lon.toFixed(3)}` : '-';
    return [available, open, load, picked.join(), selectedId, at, lists && w.fromMap, lists && w.hasMap, lists && w.label, deals() ? 1 : 0].join('|');
  }

  // ---------------------------------------------------------------------------
  // Drawing
  // ---------------------------------------------------------------------------

  function draw() {
    if (!available) return;
    const focusKey = host.contains(document.activeElement) ? (document.activeElement.dataset?.fk ?? null) : null;
    host.replaceChildren(build());
    drawn = signature();
    const key = pendingFocus ?? focusKey;
    pendingFocus = null;
    if (key) host.querySelector(`[data-fk="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  }

  function statusText() {
    const shown = shownGroups();
    return shown.length === 0 ? TEXT.none : `Showing ${sentenceList(shown.map((g) => g.label))}.`;
  }

  function build() {
    return el(
      'section',
      // "pl-closed" lets a narrow screen hide the empty shell while the box is closed (its header is hidden there).
      { class: open ? 'pl' : 'pl pl-closed', 'aria-labelledby': 'pl-title' },
      el(
        'h2',
        { class: 'pl-h' },
        el(
          'button',
          {
            type: 'button',
            class: 'pl-toggle',
            id: 'pl-toggle',
            'aria-expanded': String(open),
            'aria-controls': 'pl-body',
            'data-act': 'toggle',
            'data-fk': 'head',
          },
          icon('gov', 'pl-ic'),
          el(
            'span',
            { class: 'pl-head-text' },
            el('span', { class: 'pl-title', id: 'pl-title', text: 'Military places near me' }),
            // The button is named by everything it shows (WCAG 2.5.3, "label in name"): the title, then the line under it
            // while it is closed. The plain space between the two keeps their words apart for checkers that read the text.
            ...(open ? [] : [' ', el('span', { class: 'pl-sub', id: 'pl-sub', text: 'Bases, base stores, VA places, and veteran groups' })]),
          ),
          icon('expand', 'pl-chev'),
        ),
      ),
      el('div', { class: 'pl-body', id: 'pl-body', hidden: !open }, ...(open ? body() : [])),
    );
  }

  function body() {
    if (!data) {
      if (load === 'failed' || load === 'unusable') {
        return [
          el(
            'div',
            { class: 'notice' },
            el('p', { text: load === 'unusable' ? TEXT.unusable : TEXT.failed }),
            el('button', { type: 'button', class: 'btn btn-secondary', 'data-act': 'retry', 'data-fk': 'retry' }, icon('reset'), 'Try again'),
          ),
        ];
      }
      return [el('p', { class: 'near-status', role: 'status' }, el('span', { class: 'spinner', 'aria-hidden': 'true' }), TEXT.loading)];
    }

    const w = where();
    const selectedPlace = selected();
    const shown = shownGroups();
    const note = data.sectionNotes
      .map((id) => data.notes.get(id)?.text)
      .filter(Boolean)
      .join(' ');
    return [
      // Below 960 px the box has no header (the page's "Military Places" button opens it), so its title sits at the top of the body,
      // and the headings stay in order (page title, this, each group). A wide screen has the header and hides this (style.css).
      el('h2', { class: 'pl-title-narrow', text: 'Military places near me' }),
      el('p', { class: 'visually-hidden', id: 'pl-hint-show', text: 'Shows this place on the map.' }),
      selectedPlace ? el('div', { class: 'pl-selected', id: 'pl-selected' }, placeCard(selectedPlace, milesTo(w.from, selectedPlace), true)) : null,
      el(
        'div',
        { class: 'pl-pick' },
        el('p', { class: 'near-pick-title', id: 'pl-pick-title', text: TEXT.pick }),
        el(
          'div',
          { class: 'tiles pl-tiles', role: 'group', 'aria-labelledby': 'pl-title pl-pick-title' },
          ...groups().map((g) => tile(g)),
        ),
        ...groups().filter((g) => g.about).map((g) => el('span', { class: 'visually-hidden', id: `pl-about-${g.key}`, text: g.about })),
      ),
      el('p', { class: 'pl-status', text: statusText() }),
      ...shown.map((g) => groupSection(g, w, selectedPlace?.id ?? null)),
      el('p', { class: 'pl-foot', text: note || FALLBACK_NOTE }),
    ];
  }

  /** One of the four tiles. A picked tile has a fill AND a check mark, so it never relies on color alone. */
  function tile(g) {
    return el(
      'button',
      {
        type: 'button',
        class: 'tile',
        'aria-pressed': String(picked.includes(g.key)),
        'aria-describedby': g.about ? `pl-about-${g.key}` : null,
        'data-act': 'tile',
        'data-key': g.key,
        'data-fk': `tile:${g.key}`,
      },
      icon(GROUP_ICONS[g.key] ?? 'location', 'pic'),
      el('span', { text: g.label }),
      icon('check', 'tile-check'),
    );
  }

  /** One picked group: its notes, its link cards, the closest places, and the ones with no spot on the map. */
  function groupSection(g, w, selectedPlaceId) {
    const notes = groupNotes(data, g.key);
    const links = linksForGroup(data, g.key);
    const total = data.places.filter((p) => p.group === g.key).length;
    const hasPlaced = data.places.some((p) => p.group === g.key && p.lat !== null && p.lon !== null);
    // The selected place is shown once, at the top of the box, so it is left out of the lists.
    const placed = w.from ? nearestPlaces(data, g.key, w.from, distanceMiles).filter((n) => n.place.id !== selectedPlaceId) : [];
    const listOnly = listOnlyPlaces(data, g.key, w.from, distanceMiles).filter((p) => p.id !== selectedPlaceId);
    const cap = Math.min(MAX_SHOWN, placed.length);
    const count = Math.min(FIRST + (more.get(g.key) ?? 0), cap);
    const closest = w.fromMap ? 'Closest first, measured from the middle of the map.' : w.label ? `Closest first, measured from ${w.label}.` : 'Closest first, measured from your area.';

    const placedPart = [];
    if (hasPlaced) {
      if (w.from) {
        placedPart.push(
          el('p', { class: 'pl-small', text: closest }),
          el('ul', { class: 'pl-cards' }, ...placed.slice(0, count).map((n) => placeCard(n.place, n.miles, false))),
        );
        if (count < cap) {
          placedPart.push(moreButton('more', g.key, Math.min(STEP, cap - count), placed[count].place.id));
        } else if (placed.length > MAX_SHOWN) {
          placedPart.push(el('p', { class: 'pl-small', text: `Showing the ${MAX_SHOWN} closest. Move the map or search for another place to see others.` }));
        }
      } else {
        placedPart.push(el('p', { class: 'pl-small', text: w.hasMap ? TEXT.zoom : TEXT.noMap }));
      }
    }

    return el(
      'section',
      { class: 'pl-group', 'aria-labelledby': `pl-g-${g.key}` },
      el(
        'div',
        { class: 'pl-group-head' },
        el('h3', { class: 'pl-group-title', id: `pl-g-${g.key}`, text: total > 0 ? `${g.label} (${total.toLocaleString('en-US')})` : g.label }),
        g.about ? el('p', { class: 'pl-small', text: g.about }) : null,
      ),
      ...notes.own.map((n) =>
        n.id === 'crisis'
          ? el('div', { class: 'notice notice-info pl-crisis' }, icon('info'), el('p', { text: n.text }))
          : el('p', { class: 'pl-small', text: n.text }),
      ),
      notes.kinds.length ? goodToKnow(g.key, notes.kinds) : null,
      g.key !== 'store' && links.length ? linkCards(links) : null,
      ...placedPart,
      listOnly.length ? listedFold(g.key, listOnly, w, !hasPlaced) : null,
      g.key === 'store' && links.length ? el('div', { class: 'pl-finders' }, el('p', { class: 'pl-small', text: 'Official store finders' }), linkCards(links)) : null,
    );
  }

  /** A section that opens and closes (a native <details>); what the visitor chose is kept when the box is drawn again. */
  function fold(key, defaultOpen, title, iconName, ...content) {
    const isOpen = folds.has(key) ? folds.get(key) : defaultOpen;
    return el(
      'details',
      { class: 'fold pl-fold', open: isOpen ? true : null, 'data-fold': key },
      el(
        'summary',
        { 'data-fk': `fold:${key}` },
        iconName ? icon(iconName, 'fold-ic') : null,
        el('span', { class: 'fold-title', text: title }),
        icon('expand', 'fold-chev'),
      ),
      el('div', { class: 'fold-body' }, ...content),
    );
  }

  /** The notes that go with the kinds of places in the group (who can come in, who can shop), folded until asked for. */
  function goodToKnow(group, notes) {
    return fold(
      `good:${group}`,
      false,
      'Good to know',
      'info',
      ...notes.map((n) =>
        el(
          'div',
          { class: 'pl-note' },
          el('p', { text: n.text }),
          ...n.sources.map((url) =>
            el(
              'a',
              { class: 'icon-link', href: url, target: '_blank', rel: 'noopener' },
              icon('open'),
              `Source: ${siteOf(url)}`,
              el('span', { class: 'visually-hidden', text: ' (opens in a new tab)' }),
            ),
          ),
        ),
      ),
    );
  }

  /** The places that have no position on the map: listed, never pinned, and with no distance. */
  function listedFold(group, places, w, startOpen) {
    const cap = Math.min(MAX_NO_POSITION, places.length);
    const count = Math.min(FIRST + (moreListed.get(group) ?? 0), cap);
    return fold(
      `list:${group}`,
      startOpen,
      `Not on the map yet (${places.length.toLocaleString('en-US')})`,
      null,
      el('p', { class: 'pl-small', text: `${TEXT.noSpot} ${w.from ? 'The ones near you come first.' : 'They are in order by state.'}` }),
      el('ul', { class: 'pl-cards' }, ...places.slice(0, count).map((p) => placeCard(p, null, false))),
      count < cap ? moreButton('more-listed', group, Math.min(STEP, cap - count), places[count].id) : null,
      places.length > MAX_NO_POSITION && count >= cap ? el('p', { class: 'pl-small', text: `Showing the first ${MAX_NO_POSITION}.` }) : null,
    );
  }

  function moreButton(act, group, n, firstNewId) {
    return el(
      'button',
      { type: 'button', class: 'text-btn', 'data-act': act, 'data-group': group, 'data-first': firstNewId, 'data-fk': `${act}:${group}` },
      icon('expand'),
      `Show ${n} more`,
    );
  }

  /** The line under a place's name: what kind it is, and its branch when that adds something. */
  function kindLine(p) {
    const kind = data.kinds.get(p.kind)?.label ?? '';
    const branch = p.branch && !kind.toLowerCase().includes(p.branch.toLowerCase()) ? p.branch : '';
    return [kind, branch].filter(Boolean).join(' · ');
  }

  const hidden = (text) => el('span', { class: 'visually-hidden', text });

  /** The deals on this website that go with a place or a link card, by the website's own list (nothing is copied from the places file). */
  function dealChips(ids) {
    const all = deals();
    const list = all ? ids.map((id) => all.get(id)).filter((d) => d && !isExpired(d, today)).slice(0, 3) : [];
    if (!list.length) return null;
    return el(
      'div',
      { class: 'pl-deals' },
      el('p', { class: 'pl-small', text: 'Related deals' }),
      el('div', { class: 'wrap-chips' }, ...list.map((d) => el('a', { class: 'tag', href: `/deals.html#${d.id}` }, icon('deals'), el('span', { text: d.name })))),
    );
  }

  /** One place: name, kind, address, distance, who can shop, phone, official page, directions, the date checked, related deals. */
  function placeCard(place, miles, isSelected) {
    const kind = data.kinds.get(place.kind);
    const who = whoCanShop(kind?.access ?? null);
    const placed = place.lat !== null && place.lon !== null;
    const address = [place.address, cityLine(place)].filter(Boolean).join(', ');
    const sub = kindLine(place);
    const comma = () => hidden(', ');
    const text = el(
      'span',
      { class: 'pl-card-text' },
      isSelected ? el('h3', { class: 'pl-name', id: 'pl-sel-name', tabindex: '-1', text: place.name }) : el('span', { class: 'pl-name', text: place.name }),
      sub ? comma() : null,
      sub ? el('span', { class: 'pl-line', text: sub }) : null,
      address ? comma() : null,
      address ? el('span', { class: 'pl-line', text: address }) : null,
    );
    const away = miles !== null ? [comma(), el('span', { class: 'pl-miles', text: formatMiles(miles) })] : [];
    // Only a place with a position can be shown on the map, so only its card is a button.
    const head =
      placed && !isSelected
        ? el(
            'button',
            { type: 'button', class: 'pl-card-main', 'data-act': 'pick', 'data-id': place.id, 'data-fk': `card:${place.id}`, 'aria-describedby': 'pl-hint-show' },
            text,
            ...away,
          )
        : el('div', { class: 'pl-card-main' }, text, ...away);
    const card = [
      el('div', { class: 'pl-card-top' }, head, isSelected ? el('button', { type: 'button', class: 'icon-btn', 'data-act': 'close', 'data-fk': 'close', 'aria-label': 'Close' }, icon('close')) : null),
      who ? el('p', { class: 'pl-who', text: who }) : null,
      el(
        'div',
        { class: 'pl-actions' },
        place.phone ? el('a', { class: 'icon-link', href: `tel:${telNumber(place.phone)}` }, icon('phone'), `Call ${place.phone}`, hidden(` for ${place.name}`)) : null,
        el('a', { class: 'icon-link', href: place.url, target: '_blank', rel: 'noopener' }, icon('open'), 'Official page', hidden(` for ${place.name} (opens in a new tab)`)),
        // Only the place's own position goes into the link, never yours.
        placed
          ? el(
              'a',
              { class: 'icon-link', href: directionsLinks({ lat: place.lat, lon: place.lon, label: cityLine(place) }, place.name).web, target: '_blank', rel: 'noopener' },
              icon('location'),
              'Directions',
              hidden(` to ${place.name} (opens Google Maps in a new tab)`),
            )
          : null,
      ),
      place.phone && place.phoneNote ? el('p', { class: 'pl-small', text: place.phoneNote }) : null,
      place.checked ? el('p', { class: 'pl-small', text: `Checked ${formatDate(place.checked)}` }) : null,
      dealChips(relatedDealIds(data, place)),
    ];
    // The picked place's card sits above the tiles, not in a list, so it is a plain box (a list item has to be in a list).
    return el(isSelected ? 'div' : 'li', { class: isSelected ? 'pl-card pl-card-sel' : 'pl-card', 'data-id': place.id }, ...card);
  }

  /** Cards that only link out to an official finder (the veteran groups, and the two exchanges' store finders). No pin, no logo. */
  function linkCards(links) {
    return el(
      'ul',
      { class: 'pl-cards' },
      ...links.map((l) =>
        el(
          'li',
          { class: 'pl-card' },
          el(
            'a',
            { class: 'pl-link-head', href: l.url, target: '_blank', rel: 'noopener' },
            el(
              'span',
              { class: 'pl-card-text' },
              el('span', { class: 'pl-name pl-name-link', text: l.name }),
              l.org ? hidden(', ') : null,
              l.org ? el('span', { class: 'pl-line', text: l.org }) : null,
            ),
            icon('open'),
            hidden(' (opens in a new tab)'),
          ),
          dealChips(l.dealIds),
        ),
      ),
    );
  }

  function milesTo(from, p) {
    return from && p.lat !== null && p.lon !== null ? distanceMiles(from, { lat: p.lat, lon: p.lon }) : null;
  }

  // ---------------------------------------------------------------------------
  // Presses
  // ---------------------------------------------------------------------------

  host.addEventListener('click', (e) => {
    const t = e.target.closest?.('[data-act]');
    if (!t || !host.contains(t)) return;
    switch (t.dataset.act) {
      case 'toggle':
        setOpen(!open);
        break;
      case 'retry':
        load = 'idle';
        void download();
        break;
      case 'tile': {
        const key = t.dataset.key;
        const next = picked.includes(key) ? picked.filter((k) => k !== key) : [...picked, key];
        // The file's order, so picks compare equal however they were pressed.
        picked = groups().map((g) => g.key).filter((k) => next.includes(k));
        draw();
        onChange();
        announce(statusText());
        break;
      }
      case 'pick': {
        const place = data?.byId.get(t.dataset.id);
        if (place) onPick(place);
        break;
      }
      case 'close': {
        // Keyboard focus goes back to the place's own card in the list, or to the first tile when it isn't shown there.
        pendingFocus = `card:${selectedId}`;
        select(null);
        if (document.activeElement === document.body) host.querySelector('[data-fk^="tile:"]')?.focus({ preventScroll: true });
        break;
      }
      case 'more':
      case 'more-listed': {
        const map = t.dataset.act === 'more' ? more : moreListed;
        map.set(t.dataset.group, (map.get(t.dataset.group) ?? 0) + STEP);
        // Keyboard focus goes to the first of the new cards, so reading can carry on from there.
        pendingFocus = t.dataset.act === 'more' ? `card:${t.dataset.first}` : null;
        draw();
        break;
      }
      default:
        break;
    }
  });

  // A <details> tells the page when it opens or closes (the event doesn't bubble, so it is caught on the way down).
  host.addEventListener(
    'toggle',
    (e) => {
      const key = e.target?.dataset?.fold;
      if (key) folds.set(key, e.target.open);
    },
    true,
  );

  return {
    probe,
    refresh,
    pins,
    selected,
    select,
    setOpen,
    get: (id) => data?.byId.get(id) ?? null,
    isOpen: () => open,
    isAvailable: () => available,
  };
}

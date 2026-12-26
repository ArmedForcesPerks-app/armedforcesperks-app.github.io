// "Show at the register": the app's plain, large-print screen (src/app/register/[id].tsx) as a dialog,
// to hold up at the counter so the cashier and the person can see in a few seconds what the offer is,
// which ID to bring and where the business says so. It shows only what the deal's own record says
// (taken from the business's official page) and links to that page, never to a paid link.
//
// It is deliberately NOT built like an ID or a coupon: just words, with no seal, badge, barcode, QR
// code, code to scan or logo, and it says plainly that it is not one. The cashier still decides.
// Nothing is stored or sent anywhere.

import { formatDate, hostOf, qualifyingGroups, todayIso } from './deals-lib.js';
import { icon } from './icons.js';
import { bringFor } from './register-lib.js';
import { el } from './ui.js';

let dialog = null;
let returnFocus = null;

function build() {
  const d = el('dialog', { class: 'sheet register', 'aria-labelledby': 'reg-name' });
  // Escape key: close the same way as the Close button.
  d.addEventListener('cancel', (e) => {
    e.preventDefault();
    close();
  });
  // A click on the dimmed area around the box closes it. Only when the press also started there.
  let downOutside = false;
  d.addEventListener('pointerdown', (e) => {
    downOutside = e.target === d;
  });
  d.addEventListener('click', (e) => {
    if (e.target === d && downOutside) close();
    downOutside = false;
  });
  d.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) close();
  });
  document.body.append(d);
  return d;
}

function close() {
  if (!dialog?.open) return;
  dialog.close();
  if (returnFocus?.isConnected) returnFocus.focus();
  returnFocus = null;
}

/** Opens the screen for one deal. */
export function openRegister(deal) {
  dialog ??= build();
  returnFocus = document.activeElement;

  const bring = bringFor(deal.verification);
  const groups = qualifyingGroups(deal);
  const host = hostOf(deal.sourceUrl);
  const ends = deal.expires && deal.expires >= todayIso() ? deal.expires : null;
  const where = deal.where === 'Both' ? 'In store and online' : deal.where === 'In store' ? 'In store' : null;
  const bringIcon = bring.kind === 'id' ? 'doc' : bring.kind === 'online' ? 'web' : 'info';
  const title = (text) => el('h3', { class: 'sec-title', text });

  const body = el(
    'div',
    { class: 'reg-body' },
    el(
      'div',
      { class: 'reg-head' },
      el('p', { class: 'sec-title', text: 'At the register' }),
      el('button', { type: 'button', class: 'icon-btn', 'data-close': '', 'aria-label': 'Close' }, icon('close')),
    ),
    el('h2', { class: 'reg-name', id: 'reg-name', text: deal.name }),
    el('p', { class: 'reg-offer', text: deal.summary }),
  );

  // Only the groups the business's page marks Yes, with a check. The deal's details list every group.
  if (groups.length) {
    body.append(
      title('Who qualifies'),
      el('ul', { class: 'reg-groups' }, ...groups.map((g) => el('li', null, icon('yes'), el('span', { text: g }), el('span', { class: 'visually-hidden', text: ': Yes' })))),
      el('p', { class: 'reg-fact', text: 'These are the groups the business’s page names. If yours isn’t checked, ask the cashier.' }),
    );
  }

  body.append(
    title('Which ID to bring'),
    el('div', { class: 'reg-bring' }, icon(bringIcon), el('div', null, el('p', { class: 'reg-bring-title', text: bring.title }), el('p', { class: 'reg-text', text: bring.text }))),
    title('How it works'),
    el('p', { class: 'reg-text', text: deal.howToClaim || 'The business’s official page has the steps.' }),
  );
  if (where) body.append(el('p', { class: 'reg-fact', text: where }));
  if (deal.scope) body.append(el('p', { class: 'reg-fact', text: deal.scope }));
  if (ends) body.append(el('p', { class: 'reg-fact', text: `Ends ${formatDate(ends)}` }));

  body.append(
    title('The business’s own page'),
    el('p', { class: 'reg-text', text: host }),
    el(
      'a',
      { class: 'btn btn-primary btn-block', href: deal.sourceUrl, target: '_blank', rel: 'noopener' },
      'Open the official page ',
      el('span', { 'aria-hidden': 'true', text: '↗' }),
      el('span', { class: 'visually-hidden', text: ` at ${host} (opens in a new tab)` }),
    ),
    el('p', {
      class: 'reg-small',
      text: `Last checked ${formatDate(deal.lastConfirmed)}. This is a plain summary of the business’s own page. It is not a coupon, a code, or proof of anything, and the business decides who qualifies. Offers can change, so the cashier’s answer wins.`,
    }),
    el('button', { type: 'button', class: 'btn btn-secondary btn-block', 'data-close': '' }, 'Close'),
  );

  dialog.replaceChildren(body);
  dialog.showModal();
  dialog.scrollTop = 0;
}

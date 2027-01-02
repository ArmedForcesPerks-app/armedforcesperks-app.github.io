// Deal cards for the website, shared by the Deals, Free and Saved pages. They look and read like the
// app's deal cards (src/components/deal-card.tsx), and "Details and how to get it" opens what the
// app shows on a deal's own page (src/app/deal/[id].tsx), with Save, "I used this", "Show at the
// register" and "Deal not honored?".
//
// Every value from the deal list is put on the page as plain text (textContent), never as HTML,
// and only plain https:// links are used (checked by parseDeal in deals-lib.js).

import {
  eligibilityFor,
  eligibilityOf,
  endsParts,
  formatDate,
  formatMonth,
  groupOfCategory,
  headlineOf,
  hostOf,
  isExpired,
  isVaClaimRelated,
  STATUS_OPTIONS,
  STATUS_TAG,
  todayIso,
} from './deals-lib.js';
import { copyToClipboard } from './clipboard.js';
import { categoryIcon, icon } from './icons.js';
import { groupIcon } from './phosphor.js';
import { openRegister } from './register-dialog.js';
import { hasRegister } from './register-lib.js';
import { formatMoney } from './savings-lib.js';
import { canRemind, downloadReminder } from './reminder.js';
import { openSavingsDialog } from './savings-dialog.js';
import { dealShareText, reportProblemUrl } from './share.js';
import { addSaving, savedIds, toggleSaved } from './store.js';
import { announce, el } from './ui.js';

const PAID_LINK_BADGE = 'Paid link';
const PAID_LINK_NOTICE = 'Paid link: we may earn a commission or other compensation if you buy. You pay nothing extra.';
const GOVERNMENT_NOTICE =
  'Armed Forces Perks is not a government website and does not represent any government agency. This summary is based on the official government source linked below. Check that source for the full, current rules.';
const FINANCIAL_NOTICE =
  'Financial or insurance product. Shown as a plain link to the official site for information only. We do not recommend, compare, or earn money from financial products.';
// Legal notes on every deal and benefit, worded the same as the app (src/constants/site.ts).
const LEGAL_NOTES = [
  'Armed Forces Perks is independent and not affiliated with the VA, the DoD, or any branch of the military.',
  'This is general information, not legal, financial, tax, medical, or official benefits advice.',
  'The business or agency decides who qualifies. Check the official source before you rely on it.',
];
// VA benefits and perks that depend on a VA rating (isVaClaimRelated). Same wording as the app.
const VA_CLAIMS_NOTICE =
  'Armed Forces Perks doesn’t help with VA disability claims or ratings and takes no responsibility for them. We only share public information and point you to official sources. Filing a VA claim is free. For free help, use VA.gov or a VA-accredited representative, such as a Veterans Service Organization (VSO).';
const VA_ACCREDITED_HELP = 'https://www.va.gov/get-help-from-accredited-representative/';
// "Report a problem" and "Suggest a deal" go where the app's Suggestion Box sends them (same
// address and subject prefix, so the same Gmail filter files both).
export const SUGGESTIONS_EMAIL = 'armedforcesperks+suggestions@gmail.com';
const ELIG_TEXT = { yes: 'Yes', no: 'No', unknown: 'Not stated' };
const ELIG_ICON = { yes: 'yes', no: 'no', unknown: 'unknown' };
const SAVINGS_PAGE = '/saved.html?view=savings';

// ---------------------------------------------------------------------------
// Wording shared with the app
// ---------------------------------------------------------------------------

/** "Up to 15 percent off", for screen readers. */
function headlineLabel(h) {
  if (!h) return '';
  // Every "%" becomes a word (a string pattern would only change the first one).
  const big = h.big.replace(/%\+/g, ' percent or more').replace(/%/g, ' percent');
  if (h.small === 'UP TO') return `Up to ${big}`;
  return [big, h.small.toLowerCase()].filter(Boolean).join(' ');
}

/** Button text, the same as the app: "Get 15% off at nike.com". */
function ctaLabel(deal, host) {
  if (deal.government) return `Open official source at ${host}`;
  const h = headlineOf(deal);
  if (!h) return `Get this deal at ${host}`;
  if (h.big === 'FREE') return `Get it free at ${host}`;
  const amount = h.small === 'UP TO' ? `up to ${h.big}` : h.big;
  const rest = h.small && h.small !== 'UP TO' ? ` ${h.small.toLowerCase()}` : '';
  return `Get ${amount}${rest} at ${host}`;
}

/**
 * "Deal not honored?": the visitor's own email app, addressed to the suggestions inbox, with the deal's
 * name and number already filled in, so the only thing left to write is what happened. Worded like the
 * app's (src/lib/suggestion.ts). Nothing about the visitor is added, and the site sends nothing.
 */
function notHonoredMailto(deal) {
  const name = deal.name.replace(/\s+/g, ' ').trim().slice(0, 120);
  const subject = `[AFP Suggestion] Deal not honored (${deal.id})`;
  const body = [
    'Type: Deal not honored',
    `Deal: ${name} (${deal.id})`,
    `Last verified on the website: ${deal.lastConfirmed}`,
    '',
    'What happened? (Which store or website, what they said, and when.)',
    '',
    '',
    '—',
    'Sent from the deal page on armedforcesperks.com',
  ].join('\n');
  return `mailto:${SUGGESTIONS_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

// Paid links on the website. A deal's data can carry a paid link (an affiliate or ambassador link) in
// `affiliateUrl`. The website uses it only while this switch is on. It is off: every deal button goes
// straight to the business's own page, even when the deal list has a paid link for the app.
//
// When it is on, a deal that has such a link is labeled "Paid link" on its card, with the line above its
// button (PAID_LINK_NOTICE), and its button gets rel="sponsored". No page wording changes: the footers,
// the home page, the Deals page, the disclosures, the privacy policy and the terms already cover paid
// links, and they do not say whether any link is paid today.
//
// Before turning it on:
//  1. GitHub Pages is not meant for sites built around commercial transactions (GitHub's "Usage limits"
//     page), which is why the app repo's docs/LEGAL-COMPLIANCE.md (rule 7) kept paid links off the site.
//     Move the site to a host that allows it, or decide to accept the risk.
//  2. Recheck every "No ads" line on the site (listed in .github/SECURITY.md) and the privacy policy.
const WEBSITE_AFFILIATE_LINKS = false;

function usesAffiliate(deal) {
  // Financial brands always get the plain official link (parseDeal already enforces this too).
  return WEBSITE_AFFILIATE_LINKS && !!deal.affiliateUrl && !deal.financial;
}

// ---------------------------------------------------------------------------
// Deal card
// ---------------------------------------------------------------------------

/**
 * The discount, white on the navy block, like the app. A deal with no clear number shows its category
 * group's picture (a burger for restaurants), or a government building for programs, instead of a
 * misleading figure.
 */
function discountBlock(deal) {
  const h = headlineOf(deal);
  const block = el('div', { class: 'deal-amt', 'aria-hidden': 'true' });
  if (!h) {
    const group = deal.government ? null : groupOfCategory(deal.category);
    block.append((group && groupIcon(group)) || icon(deal.government ? 'gov' : categoryIcon(deal.category)));
    return block;
  }
  const top = h.small === 'UP TO';
  if (top) block.append(el('span', { class: 'amt-small', text: 'UP TO' }));
  // Longer amounts step down in size so they fit, like the app ("$1,000", "$10,000").
  const size = h.big.length <= 4 ? '' : h.big.length <= 6 ? ' amt-mid' : ' amt-long';
  block.append(el('span', { class: `amt-big${size}`, text: h.big }));
  if (h.small && !top) block.append(el('span', { class: 'amt-small', text: h.small }));
  return block;
}

/** Icon and words, never color alone. */
function badge(tone, iconName, text) {
  return el('li', { class: `badge badge-${tone}` }, iconName ? icon(iconName) : null, el('span', { text }));
}

/** Quiet gray words with a small icon, no colored label: how the app's cards say "Verified". */
function quiet(iconName, ...parts) {
  return el('li', { class: 'badge badge-quiet' }, icon(iconName), ...parts);
}

/**
 * The bookmark, like the app's: an outline when not saved, a solid gold bookmark when saved (the
 * shape changes too, so it never depends on color alone). Screen readers hear "Save <name>,
 * toggle button, pressed" or "not pressed".
 */
function bookmark(deal, saved) {
  return el(
    'button',
    { type: 'button', class: 'save-btn', 'data-save': deal.id, 'aria-pressed': String(saved), 'aria-label': `Save ${deal.name}` },
    el('span', { class: 'save-halo' }, icon('save', 'ic-off'), icon('saved', 'ic-on')),
  );
}

/**
 * One deal card.
 * opts: level (heading level of the deal's name), statuses (the "Show deals for" picks), today,
 * saved (true or false; leave out when this browser can't store anything, to hide Save and
 * "I used this"), dealLink (the address of "Link to this deal"), showEnds (adds the last day, for the
 * Ending soon list).
 */
export function dealCard(deal, opts) {
  const { level, statuses, today } = opts;
  const elig = eligibilityFor(deal, statuses);
  // One pick: "Veterans: not stated". Several: they all go unmentioned.
  const notStated =
    elig === 'unknown'
      ? statuses.length === 1
        ? `${STATUS_OPTIONS.find((o) => o.key === statuses[0]).short}: not stated`
        : 'Your picks: not stated'
      : null;
  const h = headlineOf(deal);
  const headingId = `${deal.id}-name`;
  const canSave = typeof opts.saved === 'boolean';

  // Like the app's cards: quiet gray "Verified Nov 2026". Color only for something that needs a second look
  // (an ended deal on the Saved page). Only the Ending soon list adds the last day, with its date in gold.
  const badges = el('ul', { class: 'badges', 'aria-label': 'Deal labels' });
  if (opts.showEnds && deal.expires) {
    const { lead, when } = endsParts(deal.expires, today);
    badges.append(quiet('calendar', el('span', null, `${lead} `, el('b', { class: 'gold', text: when }))));
  }
  badges.append(quiet('check', el('span', { text: `Verified ${formatMonth(deal.lastConfirmed)}` })));
  if (deal.expires && isExpired(deal, today)) badges.append(badge('warn', 'calendar', `Ended ${formatDate(deal.expires)}`));
  if (notStated) badges.append(badge('neutral', 'unknown', notStated));
  if (usesAffiliate(deal)) badges.append(badge('neutral', null, PAID_LINK_BADGE));

  const details = el(
    'details',
    { class: 'deal-more' },
    el('summary', { 'aria-describedby': headingId }, el('span', { text: 'Details and how to get it' }), icon('expand')),
  );
  details.addEventListener('toggle', () => {
    if (details.open && !details.dataset.built) {
      details.dataset.built = '1';
      details.append(dealDetails(deal, level + 1, opts));
    }
  });

  return el(
    'div',
    { class: canSave ? 'deal' : 'deal no-save', id: deal.id },
    el(
      'div',
      { class: 'deal-main' },
      discountBlock(deal),
      el(
        'div',
        { class: 'deal-body' },
        el(`h${level}`, { class: 'deal-name', id: headingId }, deal.name),
        h ? el('p', { class: 'visually-hidden', text: headlineLabel(h) }) : null,
        el('p', { class: 'deal-sum', text: deal.summary }),
        badges,
      ),
      canSave ? bookmark(deal, opts.saved) : null,
    ),
    details,
  );
}

/** The deal's details: what the app shows on a deal's own page. */
function dealDetails(deal, level, opts) {
  const { today } = opts;
  const heading = (text) => el(`h${Math.min(level, 6)}`, { class: 'sec-label', text });
  const fact = (iconName, text) => el('li', null, icon(iconName), el('span', { text }));
  const host = hostOf(deal.sourceUrl);
  const affiliate = usesAffiliate(deal);
  const url = affiliate ? deal.affiliateUrl : deal.sourceUrl;
  const box = el('div', { class: 'deal-detail' });

  // When it was checked and where, right under the offer. Only Live deals are on the site.
  box.append(
    el(
      'div',
      { class: 'trust' },
      icon('verified'),
      el(
        'div',
        null,
        el('p', { class: 'trust-title', text: `Verified ${formatDate(deal.lastConfirmed)}` }),
        el('p', { class: 'trust-body', text: `Last checked against ${host}, the official page. Offers can change, so confirm before you buy.` }),
      ),
    ),
  );

  if (deal.expires && isExpired(deal, today)) {
    box.append(
      el(
        'p',
        { class: 'notice notice-warn' },
        icon('calendar'),
        el('span', {
          text: `This deal ended ${formatDate(deal.expires)}, so it’s hidden from the deal list. Check the business’s page in case it came back.`,
        }),
      ),
    );
  }
  if (deal.details) box.append(el('p', { class: 'deal-text', text: deal.details }));

  // Who qualifies
  const table = el('table', { class: 'elig' });
  table.append(el('caption', { class: 'visually-hidden', text: 'Who qualifies' }));
  const body = el('tbody');
  for (const o of STATUS_OPTIONS) {
    // The five groups from the sheet always show. Gold Star and EFMP show only on a deal made for them.
    const tag = STATUS_TAG[o.key];
    if (tag && !deal.audience.includes(tag)) continue;
    const e = eligibilityOf(deal, o.key);
    body.append(
      el('tr', null, el('th', { scope: 'row', text: o.label }), el('td', { class: `elig-${e}` }, icon(ELIG_ICON[e]), ELIG_TEXT[e])),
    );
  }
  table.append(body);
  box.append(
    heading('Who qualifies'),
    el(
      'div',
      { class: 'panel' },
      el('div', { class: 'table-scroll' }, table),
      el('p', { class: 'small muted', text: '"Not stated" means the business’s page doesn’t say. The business decides who qualifies.' }),
    ),
  );

  // How to get it
  const facts = el('ul', { class: 'facts' });
  if (deal.where) facts.append(fact(deal.where === 'Online' ? 'web' : 'store', deal.where === 'Both' ? 'Online and in store' : deal.where));
  if (deal.scope) facts.append(fact('location', deal.scope));
  if (deal.verification && deal.verification !== 'Unknown') {
    facts.append(fact('verified', deal.verification === 'None' ? 'No proof needed' : `Proof: ${deal.verification}`));
  }
  if (deal.expires) facts.append(fact('calendar', `Ends ${formatDate(deal.expires)}`));
  if (deal.seasonal) facts.append(fact('calendar', 'Seasonal offer'));
  box.append(
    heading('How to get it'),
    el(
      'div',
      { class: 'panel' },
      el('p', { class: deal.howToClaim ? 'deal-text' : 'deal-text muted', text: deal.howToClaim || "See the business’s page." }),
      facts.childElementCount ? facts : null,
      // A plain, large-print page for the counter: the offer, which ID to bring and the business's own page.
      hasRegister(deal)
        ? el('button', { type: 'button', class: 'btn btn-secondary btn-block', 'data-register': deal.id, 'aria-haspopup': 'dialog' }, icon('store'), 'Show at the register')
        : null,
      // A deal with a last day can go in the visitor's own calendar: a small file downloads, nothing is sent.
      canRemind(deal, today)
        ? el(
            'div',
            { class: 'remind' },
            el('button', { type: 'button', class: 'btn btn-secondary btn-block', 'data-remind': deal.id, 'aria-describedby': `${deal.id}-remind-hint` }, icon('calendar'), 'Remind me'),
            el('p', { class: 'small muted', id: `${deal.id}-remind-hint`, text: 'Downloads a small calendar file with the last day of this deal, so you can add it to your phone or computer’s calendar. Nothing is sent anywhere.' }),
          )
        : null,
    ),
  );

  if (deal.notes) box.append(heading('Good to know'), el('p', { class: 'deal-text', text: deal.notes }));

  if (deal.government) {
    box.append(
      el(
        'div',
        { class: 'notice notice-info' },
        el('p', { class: 'notice-title' }, icon('gov'), 'Government program'),
        el('p', { text: GOVERNMENT_NOTICE }),
      ),
    );
  }
  if (deal.financial) box.append(el('div', { class: 'notice' }, el('p', { class: 'muted', text: FINANCIAL_NOTICE })));
  if (isVaClaimRelated(deal)) {
    box.append(
      el(
        'div',
        { class: 'notice notice-va' },
        el('p', { class: 'notice-title' }, icon('info'), 'VA claims and ratings'),
        el('p', { text: VA_CLAIMS_NOTICE }),
        el(
          'p',
          null,
          el(
            'a',
            { class: 'icon-link', href: VA_ACCREDITED_HELP, target: '_blank', rel: 'noopener' },
            icon('open'),
            'Find free, VA-accredited help',
            el('span', { class: 'visually-hidden', text: ' (opens in a new tab)' }),
          ),
        ),
      ),
    );
  }

  // The link. FTC: the paid-link disclosure sits right above the button, before the click.
  const cta = el('div', { class: 'cta' });
  if (affiliate) cta.append(el('p', { class: 'paid', text: PAID_LINK_NOTICE }));
  cta.append(
    el(
      'a',
      {
        class: 'btn btn-primary btn-block btn-deal',
        href: url,
        target: '_blank',
        rel: affiliate ? 'sponsored noopener' : 'noopener',
      },
      `${ctaLabel(deal, host)} `,
      el('span', { 'aria-hidden': 'true', text: '↗' }),
      el('span', { class: 'visually-hidden', text: ' (opens in a new tab)' }),
    ),
  );
  cta.append(
    el('p', {
      class: 'small muted center',
      text: affiliate ? `Opens ${host} in a new tab, through a tracking link.` : `Opens ${host} in a new tab.`,
    }),
  );
  // Save and "I used this", under the button like in the app.
  if (typeof opts.saved === 'boolean') {
    const saved = savedIds().has(deal.id);
    cta.append(
      el(
        'div',
        { class: 'deal-pair' },
        el(
          'button',
          // Says Save or Saved, like the app, and screen readers also hear "pressed" when saved.
          { type: 'button', class: 'btn btn-secondary save-pair', 'data-save': deal.id, 'aria-pressed': String(saved) },
          icon('save', 'ic-off'),
          icon('saved', 'ic-on'),
          el('span', { class: 'save-word', text: saved ? 'Saved' : 'Save' }),
        ),
        el(
          'button',
          { type: 'button', class: 'btn btn-secondary', 'data-used': deal.id, 'aria-describedby': `${deal.id}-used-hint` },
          icon('check'),
          'I used this',
        ),
      ),
      el('p', { class: 'visually-hidden', id: `${deal.id}-used-hint`, text: 'Add how much you saved to My savings' }),
      // Always in the page, so screen readers hear "Added ..." when it appears.
      el('p', { class: 'added', 'aria-live': 'polite' }),
    );
  }
  box.append(cta);

  // Legal notes, on every deal and benefit.
  const notes = el('ul', { class: 'legal-notes' });
  for (const n of LEGAL_NOTES) notes.append(el('li', { text: n }));
  box.append(heading('Legal notes'), notes, el('p', null, el('a', { class: 'icon-link', href: '/terms.html' }, icon('doc'), 'Terms of Use')));

  box.append(
    el(
      'div',
      { class: 'deal-actions' },
      // Puts the business, the deal and a link to it on this website on the clipboard, to send to a friend.
      el(
        'button',
        { type: 'button', class: 'btn btn-secondary', 'data-copy': deal.id, 'aria-describedby': `${deal.id}-copy-hint` },
        icon('copy'),
        el('span', { class: 'copy-word', text: 'Copy' }),
      ),
      // Opens the visitor's own email app with the deal filled in. The site sends and stores nothing.
      el('a', { class: 'btn btn-secondary', href: notHonoredMailto(deal) }, icon('mail'), 'Deal not honored?'),
      // Opens the contact form with this deal's name filled in; its number goes along behind the scenes.
      el('a', { class: 'btn btn-secondary', href: reportProblemUrl(deal) }, icon('flag'), 'Report a problem'),
      el('a', { href: opts.dealLink }, 'Link to this deal'),
    ),
    el('p', { class: 'visually-hidden', id: `${deal.id}-copy-hint`, text: 'Copies the business, the deal, and a link to it, to send to a friend' }),
    el('p', {
      class: 'small muted',
      text: 'Business names belong to their owners and do not by themselves mean the business endorses or partners with us. A link we earn money from is marked "Paid link".',
    }),
  );
  return box;
}

// ---------------------------------------------------------------------------
// Save and "I used this"
// ---------------------------------------------------------------------------

/** Brings every Save button inside root up to date with what this browser has saved. */
export function syncSaveButtons(root) {
  const ids = savedIds();
  for (const b of root.querySelectorAll('[data-save]')) {
    const saved = ids.has(b.dataset.save);
    b.setAttribute('aria-pressed', String(saved));
    const word = b.querySelector('.save-word');
    if (word) word.textContent = saved ? 'Saved' : 'Save';
  }
}

/**
 * Handles the Save buttons, "I used this" and "Show at the register" on every card inside root.
 * dealById: the deal for an ID. onToggle(deal, savedNow, button): optional, after a save or unsave.
 */
/** "Copy": the business, the deal and a link to it on this website, to paste into a message to a friend. */
async function copyDeal(deal, button) {
  const word = button.querySelector('.copy-word');
  const ok = await copyToClipboard(dealShareText(deal, location.origin));
  if (word) word.textContent = ok ? 'Copied' : "Couldn’t copy";
  announce(ok ? `Copied ${deal.name}. Paste it into a message to send it to a friend.` : "Couldn’t copy. Your browser didn’t allow it.");
  clearTimeout(button.copyTimer);
  button.copyTimer = setTimeout(() => {
    if (word) word.textContent = 'Copy';
  }, 2500);
}

export function wireDealActions(root, { dealById, onToggle }) {
  root.addEventListener('click', (e) => {
    const copy = e.target.closest('[data-copy]');
    if (copy) {
      const deal = dealById(copy.dataset.copy);
      if (deal) copyDeal(deal, copy);
      return;
    }
    const remind = e.target.closest('[data-remind]');
    if (remind) {
      const deal = dealById(remind.dataset.remind);
      if (deal && downloadReminder(deal)) announce(`A calendar file for ${deal.name} is downloading. Open it to add the last day to your calendar.`);
      return;
    }
    const register = e.target.closest('[data-register]');
    if (register) {
      const deal = dealById(register.dataset.register);
      if (deal) openRegister(deal);
      return;
    }
    const save = e.target.closest('[data-save]');
    if (save) {
      const deal = dealById(save.dataset.save);
      if (!deal) return;
      const now = toggleSaved(deal.id);
      if (now === null) {
        announce("Couldn’t save it. This browser isn’t letting the site store anything.");
        return;
      }
      onToggle?.(deal, now, save);
      return;
    }
    const used = e.target.closest('[data-used]');
    if (!used) return;
    const deal = dealById(used.dataset.used);
    if (!deal) return;
    const added = used.closest('.cta')?.querySelector('.added');
    openSavingsDialog({
      title: 'How much did you save?',
      subtitle: `${deal.name} · ${deal.summary}`,
      today: todayIso(),
      onSubmit: (d) => addSaving({ dealId: deal.id, dealName: deal.name, ...d }),
      onClose: (cents) => {
        if (cents === null || !added) return;
        added.replaceChildren(
          icon('check'),
          el('span', null, `Added ${formatMoney(cents)} to My savings. `, el('a', { href: SAVINGS_PAGE }, 'View')),
        );
      },
    });
  });
}

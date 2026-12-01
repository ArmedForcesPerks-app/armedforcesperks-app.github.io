// Deal cards for the website, shared by the Deals and Saved pages. They look and read like the
// app's deal cards (src/components/deal-card.tsx), and "Details and how to get it" opens what the
// app shows on a deal's own page (src/app/deal/[id].tsx), with Save and "I used this".
//
// Every value from the deal list is put on the page as plain text (textContent), never as HTML,
// and only plain https:// links are used (checked by parseDeal in deals-lib.js).

import {
  eligibilityFor,
  formatDate,
  formatMonth,
  headlineOf,
  hostOf,
  isExpired,
  isVaClaimRelated,
  STATUS_OPTIONS,
  todayIso,
} from './deals-lib.js';
import { categoryIcon, icon } from './icons.js';
import { formatMoney } from './savings-lib.js';
import { openSavingsDialog } from './savings-dialog.js';
import { addSaving, savedIds, toggleSaved } from './store.js';
import { announce, el } from './ui.js';

const PAID_LINK_BADGE = 'Paid link';
const PAID_LINK_NOTICE = 'Paid link: we earn a commission if you buy. You pay nothing extra.';
const GOVERNMENT_NOTICE =
  'Armed Forces Perks is not a government website and does not represent any government agency. This summary is based on the official government source linked below. Check that source for the full, current rules.';
const FINANCIAL_NOTICE =
  'Financial or insurance product. Shown as a plain link to the official site for information only. We do not recommend, compare or earn money from financial products.';
// Legal notes on every deal and benefit, worded the same as the app (src/constants/site.ts).
const LEGAL_NOTES = [
  'Armed Forces Perks is independent and not affiliated with the VA, the DoD or any branch of the military.',
  'This is general information, not legal, financial, tax, medical or official benefits advice.',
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

// The website never uses affiliate links: every deal button goes straight to the business's own
// page, even when the deal list has an affiliate link for the app. GitHub Pages isn't meant for
// sites built around commercial transactions, so affiliate links stay in the app (rule 7 in
// the app repo's docs/LEGAL-COMPLIANCE.md). Before turning this on, move the site to a host
// that allows commercial sites and update the privacy policy, terms, disclosures and footers.
const WEBSITE_AFFILIATE_LINKS = false;

function usesAffiliate(deal) {
  // Financial brands always get the plain official link (parseDeal already enforces this too).
  return WEBSITE_AFFILIATE_LINKS && !!deal.affiliateUrl && !deal.financial;
}

// ---------------------------------------------------------------------------
// Deal card
// ---------------------------------------------------------------------------

/**
 * The discount, white on the blue block, like the app. A deal with no clear number shows its
 * category's icon (a government building for programs) instead of a misleading figure.
 */
function discountBlock(deal) {
  const h = headlineOf(deal);
  const block = el('div', { class: 'deal-amt', 'aria-hidden': 'true' });
  if (!h) {
    block.append(icon(deal.government ? 'gov' : categoryIcon(deal.category)));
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
 * "I used this"), dealLink (the address of "Link to this deal").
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

  const badges = el('ul', { class: 'badges', 'aria-label': 'Deal labels' });
  if (deal.status === 'live') badges.append(badge('ok', 'check', `Verified ${formatMonth(deal.lastConfirmed)}`));
  else badges.append(badge('warn', 'warning', 'Needs review'));
  if (deal.expires && isExpired(deal, today)) badges.append(badge('warn', 'calendar', `Ended ${formatDate(deal.expires)}`));
  else if (deal.expires) badges.append(badge('neutral', 'calendar', `Ends ${formatDate(deal.expires)}`));
  if (notStated) badges.append(badge('neutral', 'unknown', notStated));
  if (deal.seasonal) badges.append(badge('neutral', 'calendar', 'Seasonal'));
  if (deal.government) badges.append(badge('info', 'gov', 'Government program'));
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
  const live = deal.status === 'live';
  const host = hostOf(deal.sourceUrl);
  const affiliate = usesAffiliate(deal);
  const url = affiliate ? deal.affiliateUrl : deal.sourceUrl;
  const box = el('div', { class: 'deal-detail' });

  // When it was checked and where, right under the offer.
  box.append(
    el(
      'div',
      { class: live ? 'trust' : 'trust trust-warn' },
      icon(live ? 'verified' : 'warning'),
      el(
        'div',
        null,
        el('p', { class: 'trust-title', text: live ? `Verified ${formatDate(deal.lastConfirmed)}` : 'Needs review' }),
        el('p', {
          class: 'trust-body',
          text: live
            ? `Checked against ${host}. Offers can change, so confirm before you buy.`
            : `We couldn't confirm every detail on ${host} (last checked ${formatDate(deal.lastConfirmed)}). Check with the business before you rely on it.`,
        }),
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
          text: `This deal ended ${formatDate(deal.expires)}, so it's hidden from the deal list. Check the business's page in case it came back.`,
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
    const e = deal.eligibility[o.key];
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
      el('p', { class: 'small muted', text: '"Not stated" means the business\'s page doesn\'t say. The business decides who qualifies.' }),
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
      el('p', { class: deal.howToClaim ? 'deal-text' : 'deal-text muted', text: deal.howToClaim || "See the business's page." }),
      facts.childElementCount ? facts : null,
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

  const subject = `[AFP Suggestion] Deal fix (${deal.id})`;
  const mailBody =
    `Type: Fix a deal\nDeal: ${deal.id}\nWhat's wrong (ended, different amount, broken link, who qualifies): \n\n` +
    `${deal.name} (deal ${deal.id}, last verified ${deal.lastConfirmed}): `;
  box.append(
    el(
      'div',
      { class: 'deal-actions' },
      el(
        'a',
        { class: 'btn btn-secondary', href: `mailto:${SUGGESTIONS_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(mailBody)}` },
        icon('flag'),
        'Report a problem',
      ),
      el('a', { href: opts.dealLink }, 'Link to this deal'),
    ),
    el('p', {
      class: 'small muted',
      text: `Business names belong to their owners and don't mean they endorse us. Deal ID ${deal.id}.`,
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
 * Handles the Save buttons and "I used this" on every card inside root.
 * dealById: the deal for an ID. onToggle(deal, savedNow, button): optional, after a save or unsave.
 */
export function wireDealActions(root, { dealById, onToggle }) {
  root.addEventListener('click', (e) => {
    const save = e.target.closest('[data-save]');
    if (save) {
      const deal = dealById(save.dataset.save);
      if (!deal) return;
      const now = toggleSaved(deal.id);
      if (now === null) {
        announce("Couldn't save it. This browser isn't letting the site store anything.");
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

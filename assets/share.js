// The words and addresses behind a deal's "Copy" and "Report a problem" buttons. Plain functions with no
// page code in them, so tests can run them (tools/site-logic/test.mjs).

/** The address of one deal on this website: the Home page, opened at that deal. (Old links to /deals.html#AFP-0001 still work: that page forwards here.) */
export function dealPageUrl(deal, origin) {
  return `${origin}/#${deal.id}`;
}

/** What "Copy" puts on the clipboard: the business, the deal and a link to it on this website. */
export function dealShareText(deal, origin) {
  const name = deal.name.replace(/\s+/g, ' ').trim();
  const summary = deal.summary.replace(/\s+/g, ' ').trim();
  return [name, summary, dealPageUrl(deal, origin)].filter(Boolean).join('\n');
}

/**
 * The contact form, already set to "A deal is wrong or wasn't honored" with the deal's name filled in. The
 * deal's number rides along in the address (ref), so it reaches the email without anyone looking it up.
 */
export function reportProblemUrl(deal) {
  const name = deal.name.replace(/\s+/g, ' ').trim().slice(0, 100);
  return `/contact.html?topic=wrong&deal=${encodeURIComponent(name)}&ref=${encodeURIComponent(deal.id)}#suggestion-box`;
}

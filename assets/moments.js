// The life moments the website uses: the app's own rules (moments-lib.js, copied from the app) plus a few
// search words the app has added for some deals that the published deal list (data/deals.json) does not
// carry yet. Those words reach the list at the next deal update. After that, delete EXTRA_WORDS (the
// deals will say it themselves) and the app's rules do the whole job. Nothing else in the rules is changed.

import { belongsToMoment, MIN_MOMENT_DEALS, MOMENTS, momentOf } from './moments-lib.js';

export { MIN_MOMENT_DEALS, MOMENTS, momentOf };

/** Deal number -> search words the app already has for it. */
const EXTRA_WORDS = new Map([
  ['AFP-1858', ['engagement rings', 'wedding bands']],
  ['AFP-1883', ['engagement rings', 'wedding bands']],
  ['AFP-1920', ['engagement rings', 'wedding bands']],
  ['AFP-4244', ['engagement rings', 'wedding bands']],
  ['AFP-0448', ['adoption']],
  ['AFP-0712', ['child care']],
  ['AFP-0909', ['child care']],
  ['AFP-7958', ['couples retreats']],
]);

/** The deal as the moment rules should see it: its own search words plus the app's extra ones. */
function asSeen(deal) {
  const extra = EXTRA_WORDS.get(deal.id);
  return extra ? { ...deal, keywords: [...deal.keywords, ...extra] } : deal;
}

export function dealBelongsToMoment(deal, moment) {
  return belongsToMoment(asSeen(deal), moment);
}

/** The deals that help with a moment, in the order they came in. */
export function dealsForMoment(deals, moment) {
  return deals.filter((d) => dealBelongsToMoment(d, moment));
}

/** The moments that have enough deals behind them, for the buttons on Home. */
export function momentsWithDeals(deals) {
  return MOMENTS.filter((m) => dealsForMoment(deals, m).length >= MIN_MOMENT_DEALS);
}

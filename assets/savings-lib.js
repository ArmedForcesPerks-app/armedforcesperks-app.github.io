// GENERATED, do not edit by hand. Copied from the app repo's src/lib/savings.ts (commit d280500)
// with only the TypeScript types removed, so the website uses exactly the same rules as the app.
/**
 * "My savings": a personal tally of what someone saved with deals. Amounts are whatever
 * the person types in. Stored on this phone only; never sent anywhere. No imports, so
 * Node can run it directly in tests.
 */

                            
             
                 
                                                                                        
                   
                                               
                
                   
               
               
  

export const MAX_CENTS = 10_000_000; // $100,000: anything bigger is almost certainly a typo
export const MAX_NOTE = 60;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** "$42", "42.5", "1,250.00" -> cents. Returns null for empty, zero, negative or silly amounts. */
export function parseAmount(text        )                {
  const t = text.replace(/[$,\s]/g, '');
  if (!/^\d+(\.\d{0,2})?$|^\.\d{1,2}$/.test(t)) return null;
  const cents = Math.round(Number(t) * 100);
  if (!Number.isFinite(cents) || cents <= 0 || cents > MAX_CENTS) return null;
  return cents;
}

export function formatMoney(cents        )         {
  const dollars = Math.floor(cents / 100);
  const rest = String(cents % 100).padStart(2, '0');
  return `$${dollars.toLocaleString('en-US')}.${rest}`;
}

/** For the edit box: 4200 -> "42.00". */
export function amountText(cents        )         {
  return (cents / 100).toFixed(2);
}

                                                                                                                  

export function savingsTotals(entries                , today        )                {
  const year = today.slice(0, 4);
  const month = today.slice(0, 7);
  let all = 0;
  let y = 0;
  let m = 0;
  let since                = null;
  for (const e of entries) {
    all += e.cents;
    if (e.date.startsWith(year)) y += e.cents;
    if (e.date.startsWith(month)) m += e.cents;
    if (!since || e.date < since) since = e.date;
  }
  return { all, year: y, month: m, dealsUsed: new Set(entries.map((e) => e.dealId)).size, since };
}

/** Newest first; same day keeps the most recently added first. */
export function sortEntries(entries                )                 {
  return [...entries].sort((a, b) => (a.date === b.date ? b.id.localeCompare(a.id) : b.date.localeCompare(a.date)));
}

/** Validates what was loaded from storage; drops anything malformed. */
export function parseEntries(raw         )                 {
  if (!Array.isArray(raw)) return [];
  const out                 = [];
  const seen = new Set        ();
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    const o = r                           ;
    if (typeof o.id !== 'string' || seen.has(o.id)) continue;
    if (typeof o.dealId !== 'string' || typeof o.dealName !== 'string') continue;
    if (typeof o.cents !== 'number' || !Number.isInteger(o.cents) || o.cents <= 0 || o.cents > MAX_CENTS) continue;
    if (typeof o.date !== 'string' || !ISO_DATE.test(o.date)) continue;
    seen.add(o.id);
    out.push({
      id: o.id,
      dealId: o.dealId,
      dealName: o.dealName.slice(0, 120),
      cents: o.cents,
      date: o.date,
      note: typeof o.note === 'string' ? o.note.slice(0, MAX_NOTE) : '',
    });
  }
  return out;
}

/** Sortable, unique enough for one person's phone. */
export function newEntryId(now = Date.now())         {
  return `${now.toString(36).padStart(9, '0')}-${Math.random().toString(36).slice(2, 7)}`;
}

/** Date one day before an ISO date. */
export function dayBefore(iso        )         {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d - 1));
  return dt.toISOString().slice(0, 10);
}

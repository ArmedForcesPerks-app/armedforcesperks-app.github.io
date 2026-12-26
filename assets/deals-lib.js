// GENERATED, do not edit by hand. Copied from the app repo's src/lib/deals.ts (commit e490bf9 with the app's next-build patches 0015, 0016, 0017, 0019 and 0031 applied, not merged there yet, sha256 540f381f0263)
// with only the TypeScript types removed, so the website uses exactly the same rules as the app.
/**
 * Deal data model, validation, compliance text filters and search/filter logic.
 *
 * This file is shared by the app AND by the Node import script
 * (scripts/import-deals.mjs) and tests, so it must:
 *   - have no imports, and
 *   - use only "erasable" TypeScript (no enums, namespaces or parameter properties),
 *     so Node can run it directly with type stripping.
 */

                                                   

/** The five groups the master sheet has a Yes / No / Unknown column for. */
                                                                                              

/**
 * Everything a person can pick under "Your status". The last two have no column in the sheet: a
 * deal is for them when it carries the audience tag "Gold Star" or "EFMP" (see STATUS_TAG).
 */
                                                             

                                                                                           

                    
             
               
                   
                  
                  
                                                   
                     
                                               
                                                    
                    
                              
                                                                                     
                        
     
                                                                                                     
                                                                                             
     
                            
                    
                          
                         
                              
                          
                                                                                          
                       
                                                                                          
                     
                                                                                                                           
                      
                                                                                       
                     
                                                                            
                           
  

/**
 * How often a listing is re-checked by hand against its official page (docs/RECHECKS.md).
 * The sheet's optional recheck_tier column sets it; when that's blank it follows the listing's
 * group (defaultRecheckTier): VA and federal benefits monthly, state and local benefits every
 * 3 months, store deals every 6 months (3 for seasonal ones).
 */
                                                                        
export const RECHECK_DAYS                              = { monthly: 30, quarterly: 91, normal: 182, stable: 365 };
export const RECHECK_LABEL                              = {
  monthly: 'monthly',
  quarterly: 'every 3 months',
  normal: 'every 6 months',
  stable: 'yearly',
};

/** Words the sheet may use. "Volatile" is the older name for every 3 months. */
export function parseRecheckTier(value         )                     {
  const t = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (t === 'monthly' || t === 'month' || t === '1 month') return 'monthly';
  if (t === 'quarterly' || t === 'volatile' || t === '3 months' || t === 'every 3 months') return 'quarterly';
  if (t === 'normal' || t === '6 months' || t === 'every 6 months' || t === 'twice a year') return 'normal';
  if (t === 'stable' || t === 'yearly' || t === 'annual' || t === 'annually' || t === '12 months') return 'stable';
  return null;
}

/** Date the deal is due for its next check, YYYY-MM-DD. */
export function recheckDue(deal                                             )         {
  const [y, m, d] = deal.lastConfirmed.split('-').map(Number);
  const days = RECHECK_DAYS[deal.recheckTier] ?? RECHECK_DAYS.normal;
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Which list a listing's recheck falls under. */
                                                            
export const RECHECK_GROUP_LABEL                               = {
  federal: 'VA and federal benefits',
  state: 'State and local benefits',
  business: 'Store and business deals',
};

const STATE_NAMES = [
  'Alabama', 'Alaska', 'Arizona', 'Arkansas', 'California', 'Colorado', 'Connecticut', 'Delaware', 'Florida',
  'Georgia', 'Hawaii', 'Idaho', 'Illinois', 'Indiana', 'Iowa', 'Kansas', 'Kentucky', 'Louisiana', 'Maine',
  'Maryland', 'Massachusetts', 'Michigan', 'Minnesota', 'Mississippi', 'Missouri', 'Montana', 'Nebraska', 'Nevada',
  'New Hampshire', 'New Jersey', 'New Mexico', 'New York', 'North Carolina', 'North Dakota', 'Ohio', 'Oklahoma',
  'Oregon', 'Pennsylvania', 'Rhode Island', 'South Carolina', 'South Dakota', 'Tennessee', 'Texas', 'Utah',
  'Vermont', 'Virginia', 'Washington', 'West Virginia', 'Wisconsin', 'Wyoming', 'Washington, DC', 'Washington DC',
  'District of Columbia', 'DC', 'Puerto Rico', 'Guam', 'U.S. Virgin Islands', 'US Virgin Islands', 'Virgin Islands',
  'American Samoa', 'Northern Mariana Islands',
];
/** Escapes every character that has a special meaning in a regular expression, backslash included. */
function escapeRegExp(text        )         {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** State benefit rows are named like "Texas: free hunting and fishing license". */
const STATE_NAME_PREFIX = new RegExp(`^(${STATE_NAMES.map(escapeRegExp).join('|')})\\s*:`, 'i');

const STATE_LABELS = new RegExp(
  '^(al|ak|az|ar|ca|co|ct|de|fl|ga|hi|id|il|in|ia|ks|ky|la|me|md|ma|mi|mn|ms|mo|mt|ne|nv|nh|nj|nm|ny|nc|nd|oh|ok|' +
    'or|pa|ri|sc|sd|tn|tx|ut|vt|wa|wv|wi|wy|dc|pr|vi|' +
    'alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|florida|myflorida|georgia|hawaii|' +
    'idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maine|maryland|mass|massachusetts|michigan|minnesota|' +
    'mississippi|missouri|montana|nebraska|nevada|newhampshire|newjersey|newmexico|newyork|northcarolina|' +
    'northdakota|ohio|oklahoma|oregon|pennsylvania|rhodeisland|southcarolina|southdakota|tennessee|texas|utah|' +
    'vermont|virginia|washington|westvirginia|wisconsin|wyoming|wyo|guam|' +
    // State agencies with their own .gov name.
    'azdor|ksrevenue|mtrevenue|ncparks)$',
);

/**
 * True for a state, territory, county or city government site (dmv.ca.gov, revenue.state.mn.us,
 * laramiecountywy.gov). va.gov is the U.S. Department of Veterans Affairs, not Virginia.
 */
export function isStateOrLocalHost(host        )          {
  const h = host.toLowerCase().replace(/^www\./, '');
  if (/(^|\.)(state\.)?[a-z]{2}\.us$/.test(h)) return true;
  const m = /(?:^|\.)([a-z0-9-]+)\.gov$/.exec(h);
  if (!m || m[1] === 'va') return false;
  return STATE_LABELS.test(m[1]) || /(county|city|parish|borough|township)/.test(m[1]);
}

export function recheckGroup(deal                                               )               {
  if (STATE_NAME_PREFIX.test(deal.name) || isStateOrLocalHost(hostOf(deal.sourceUrl))) return 'state';
  if (isGovernmentUrl(deal.sourceUrl) || deal.category === 'Government Benefits') return 'federal';
  return 'business';
}

/** The recheck tier used when the sheet's recheck_tier column is blank. */
export function defaultRecheckTier(deal                                                            )              {
  const group = recheckGroup(deal);
  if (group === 'federal') return 'monthly';
  if (group === 'state') return 'quarterly';
  return deal.seasonal ? 'quarterly' : 'normal';
}

/** Highest deals-file format this version of the app understands. */
export const DEALS_SCHEMA = 1;
/** A downloaded list smaller than this is treated as a mistake (e.g. a half-finished upload). */
export const MIN_REMOTE_DEALS = 25;
/**
 * Largest deal list file the app reads, in characters (about the same as bytes: the list is
 * almost all plain English text). Phones ignore a bigger file and keep the list they have, and
 * the nightly sync won't publish one. Dec 5, 2026: 2,490 deals were about 3 MB, so this leaves
 * room for roughly 16,000 deals. The sync's weekly reminder warns once the list passes three
 * quarters of it: raise it in an app update well before the list gets there, because phones
 * that haven't updated still use the old limit.
 */
export const MAX_DEALS_FILE_CHARS = 20_000_000;

/**
 * Checks a downloaded (or cached) deals file. Returns null if it shouldn't replace the list
 * the phone already has: unknown newer format, bad date, older than `notOlderThan`, or too small.
 */
export function checkDealsFile(raw         , notOlderThan        )                                              {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw                           ;
  const schema = o.schema ?? 1;
  if (typeof schema !== 'number' || schema > DEALS_SCHEMA) return null;
  if (typeof o.generated !== 'string' || !ISO_DATE.test(o.generated)) return null;
  if (o.generated < notOlderThan) return null;
  if (!Array.isArray(o.deals)) return null;
  const deals = parseDeals(o.deals);
  if (deals.length < MIN_REMOTE_DEALS) return null;
  return { deals, generated: o.generated };
}

                         
                  
                                                      
                    
                
  

/**
 * "Your status" choices, in the same order as all the app's, website's and store listing's
 * wording: active duty, Guard and Reserve, veterans, retirees, then spouses and families, with
 * Gold Star families and survivors last. Button labels use title case so every option reads the
 * same way. In sentences they are all lowercase, guard and reserve included, so no group stands
 * out from the rest.
 */
export const STATUS_OPTIONS                                                     = [
  { key: 'activeDuty', label: 'Active Duty', short: 'Active Duty' },
  { key: 'guardReserve', label: 'Guard & Reserve', short: 'Guard & Reserve' },
  { key: 'veteran', label: 'Veterans', short: 'Veterans' },
  { key: 'retiree', label: 'Retirees', short: 'Retirees' },
  { key: 'family', label: 'Spouses & Families', short: 'Spouses & Families' },
  { key: 'goldStar', label: 'Gold Star & Survivors', short: 'Gold Star & Survivors' },
  { key: 'efmp', label: 'EFMP Family', short: 'EFMP Family' },
];

/** The two choices that go by an audience tag instead of a sheet column. */
export const STATUS_TAG                                          = { goldStar: 'Gold Star', efmp: 'EFMP' };

/** Every audience tag the sheet may use. The importer and the app accept exactly these. */
export const AUDIENCE_TAGS                = ['Deployed', 'Kids', 'Spouse', 'Family', 'Gold Star', 'EFMP'];

/** The tags that are "More filters" chips. Gold Star and EFMP are "Your status" choices instead. */
export const FILTER_TAGS                = ['Deployed', 'Kids', 'Spouse', 'Family'];

/** Reads one audience cell word ("gold star", "EFMP") as the exact tag, or null when it isn't one. */
export function parseAudienceTag(word         )                     {
  const w = typeof word === 'string' ? word.trim().replace(/\s+/g, ' ').toLowerCase() : '';
  return AUDIENCE_TAGS.find((t) => t.toLowerCase() === w) ?? null;
}

// ---------------------------------------------------------------------------
// The eight category groups on Home (Chris picked 8 icons in two rows)
// ---------------------------------------------------------------------------

                                                                                                           

/**
 * The 24 sheet categories in eight groups, in the order they show on Home. A category that is in
 * no group still shows under "All" (nothing is ever lost), and tests/deals.test.mjs fails when a
 * category the sheet uses has no group, so a new one is never forgotten.
 */
export const CATEGORY_GROUPS                                                           = [
  { key: 'food', label: 'Food', categories: ['Food and Restaurants'] },
  {
    key: 'shopping',
    label: 'Shopping',
    categories: ['Clothing and Shoes', 'Electronics', 'Jewelry and Watches', 'Retail'],
  },
  { key: 'travel', label: 'Travel', categories: ['Travel'] },
  {
    key: 'fun',
    label: 'Fun',
    categories: ['Entertainment', 'Sports and Event Tickets', 'Theme Parks and Attractions'],
  },
  { key: 'health', label: 'Health & Fitness', categories: ['Health', 'Outdoors and Fitness'] },
  {
    key: 'homeAuto',
    label: 'Home & Auto',
    categories: ['Home', 'Auto', 'Moving and Storage', 'Pets', 'Phone and Internet'],
  },
  {
    // Named "Benefits & Aid" by Chris (Dec 26), because VA and state benefits are the biggest part of it, then banking
    // and insurance, then aid. Only the button's name changed: the key stays `money` and the deals inside are the same.
    key: 'money',
    label: 'Benefits & Aid',
    categories: ['Government Benefits', 'Money and Insurance', 'Aid and Grants'],
  },
  {
    key: 'family',
    label: 'Family, School & Work',
    categories: [
      'Baby and Kids',
      'Child Care and Family',
      'Education and Scholarships',
      'Career and Jobs',
      'Deployment Support',
    ],
  },
];

/** The group a category belongs to, or null for a category that isn't in any (it shows under All). */
export function groupOfCategory(category        )                  {
  return CATEGORY_GROUPS.find((g) => g.categories.includes(category))?.key ?? null;
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const DEAL_ID = /^AFP-\d{4,}$/;

function str(value         , max = 2000)         {
  if (typeof value !== 'string') return '';
  // Strip control characters (keeps normal whitespace) and trim.
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);
}

/**
 * Only allow plain https links to a real host. Blocks javascript:, intent:, file:,
 * http:, data:, credentials in the URL and anything malformed.
 *
 * The host name may only use letters, digits, hyphens and dots (punycode "xn--" names are
 * fine), and a backslash isn't allowed anywhere, so the website the app shows for a link
 * (hostOf) is always the one the browser opens. Browsers read "\" as "/", so
 * "https://evil.example\.va.gov" would look like an official .gov source but open
 * evil.example, and letters from other alphabets ("exаmple.com" with a Cyrillic "а") can
 * pass for a real site.
 */
const SAFE_HTTPS_URL =
  /^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})(?::\d{1,5})?(?:[/?#][^\s\\]*)?$/i;

export function safeHttpsUrl(value         )                {
  const s = str(value, 2048);
  if (!SAFE_HTTPS_URL.test(s)) return null;
  return s;
}

export function hostOf(url        )         {
  const m = /^https:\/\/([^/?#:]+)/i.exec(url);
  return m ? m[1].toLowerCase().replace(/^www\./, '') : url;
}

/**
 * Official military program sites that don't end in .gov or .mil: the Exchanges, commissaries
 * and MWR, the Veterans Crisis Line, and the military's own colleges and academies.
 */
const OFFICIAL_PROGRAM_HOSTS =
  /(^|\.)(aafes\.com|shopmyexchange\.com|mynavyexchange\.com|shopcgx\.com|usmc-mccs\.org|commissaries\.com|armymwr\.com|myairforcelife\.com|veteranscrisisline\.net|usncc\.edu|af\.edu|afit\.edu|usna\.edu|westpoint\.edu|nps\.edu|usuhs\.edu|uscga\.edu)$/;

/** A government or official military program source (shown with the "not a government app" notice). */
export function isGovernmentUrl(url        )          {
  const host = hostOf(url);
  return /\.(gov|mil)$/.test(host) || host === 'uscode.house.gov' || OFFICIAL_PROGRAM_HOSTS.test(host);
}

// ---------------------------------------------------------------------------
// Store-compliance text filters (applied at import AND re-checked by tests)
// ---------------------------------------------------------------------------

/**
 * Google Play does not allow apps that facilitate the sale of firearms or ammunition.
 * Some retailers' military discounts mention firearms; we remove that wording from
 * what the app shows (the master sheet is never changed).
 */
export const RESTRICTED_WORDS = /\b(fire ?arms?|ammo|ammunition|guns?|handguns?|rifles?|pistols?|shotguns?)\b/i;

/** Brand names that contain a restricted word but are not about weapons. */
const RESTRICTED_NAME_ALLOWLIST = /\bBlack Rifle Coffee\b/gi;

export function containsRestricted(text                           )          {
  if (!text) return false;
  return RESTRICTED_WORDS.test(text.replace(RESTRICTED_NAME_ALLOWLIST, ''));
}

function splitSentences(text        )           {
  return text.split(/(?<=[.!?])\s+/).filter(Boolean);
}

export function stripRestricted(text        )         {
  if (!containsRestricted(text)) return text;
  // "10% off most items, 5% off firearms and ammo" -> "10% off most items"
  // The spaces and digits are counted ({1,3}) so a long run of spaces in downloaded text
  // can't make this slow (an unlimited \s* here took time that grew with the square of it).
  let out = text.replace(
    /[,;]?\s{0,3}(and\s{1,3})?(up to\s{1,3})?\d{1,3}%\s{1,3}off\s{1,3}(on\s{1,3})?(fire ?arms?|guns?|ammo|ammunition)(\s{1,3}(and|&)\s{1,3}(ammo|ammunition|fire ?arms?))?/gi,
    '',
  );
  // Drop any remaining sentence that still mentions restricted items.
  out = splitSentences(out)
    .filter((s) => !containsRestricted(s))
    .join(' ');
  return out.trim();
}

// ---------------------------------------------------------------------------
// The notes column: our own research remarks never reach "Good to know"
// ---------------------------------------------------------------------------

/**
 * The master sheet's notes column is where whoever researched a deal writes down how: when and with what a
 * page was read, what its footer said, how the Yes / No / Unknown columns were filled in, which map pins to
 * add, when to look again. The app used to show that column almost whole as "Good to know". People never
 * need it, so publicNotes() hides a sentence (or one "; " part of a sentence) that matches a list below and
 * keeps the rest: terms, who qualifies, legal notes, dates. The sheet itself is never changed.
 *
 * One thing is never hidden: a price or percent that the deal's own text (name, summary, details, how to claim)
 * and the notes that are kept do not say anywhere else. A remark that holds one is cut down to the part that
 * stands on its own ("A, and B, so C is Unknown" keeps "A, and B") or, when it cannot be cut cleanly, kept
 * whole. Remarks about something that is not this deal (a public sale, an offer that "isn't military", another
 * listing, an old copy of the page) and a reading log stay hidden, prices and all.
 *
 * It is applied when the deal list is built (scripts/lib/deal-rows.mjs, so the published list is clean) and
 * again by parseDeal, so a list that still holds the remarks is cleaned on the phone. Add a pattern when a new
 * kind of remark shows up in "Good to know". Any change here changes what parseDeal returns, so raise
 * DEALS_CHECK_VERSION (tests/deals-checked.test.mjs fails until you do).
 */

/**
 * Remarks about the research itself (any capitals). Every pattern here starts at the start of a word: the
 * `\b` is put in front of all of them at once below, which makes scanning a long sentence twice as fast.
 */
const NOTE_PARTS           = [
  // Notes to whoever keeps the sheet and the importer.
  /FLAG FOR|Master already|master sheet|plain link|Don't describe|Do not describe|Source (?:is|page|URL|used)\b|before publishing|Checked in (?:the )?browser|Rechecked|didn't load|wouldn't load|didn't show|did not load|Linked from|Confirm details|decide whether|drop it if/,
  // When and how a page was read, what was and wasn't opened.
  /built-in browser\b|page reader\b|page fetch tool\b|deal scout\b|(?:saved|stored)[- ]cop(?:y|ies)\b|read (?:live|twice)\b|re-?read\b|(?:first|second|third|fourth) (?:live )?read\b|live read\b|when read\b|browser (?:was )?offline\b|minutes apart\b|\d{1,2}:\d{2} ?UTC\b|(?:AM|PM) Pacific\b/,
  /(?:not|never|n.t) (?:been )?(?:opened|read)\b|(?:was|were)(?:n.t| not) (?:read|checked|opened)\b|(?:was|were) read\b|not checked\b|nothing was submitted\b|not copied\b|(?:isn|aren).t copied\b|none are copied\b|no [\w ]{1,30} (?:is|are) copied\b/,
  /judgment call\b|for Chris\b|(?:names?|shows?|lists?|mentions?) no (?:hunting|shooting|live[- ]fire)\b/,
  // The researcher's own steps: "the scout first found a 2021 blog post", "I opened the panel in the browser", "which I read from a screenshot".
  /(?:the|our) scout(?:.s\b| (?:first |also |only |then )?(?:found|saw|noticed|read|flagged|listed|reported)\b)|I (?:opened|read|clicked|expanded|scrolled|searched|looked|tried|saw)\b|read from (?:a|the) screenshots?\b/,
  // What the page's own footer, dates and metadata showed, and where its address or prices came from.
  /(?:page|site|its|the|both|their)\s+footers?\b|footers? (?:year|date|says|shows|reads?|lists|text|line)\b|no footer\b|site ?map\b|metadata\b|description tag\b|modified\b|last updated\b|copyright (?:line|year|\d{4})\b/,
  /page\b[^.;]{0,40}\b(?:isn.t|is not|never) dated\b|page (?:shows?|has|carries|gives) no (?:update |offer )?(?:date|dates|year)\b/,
  /(?:page|article|FAQ|post|listing)\b[^.;]{0,50}\b(?:updated|published|created)\b[^.;]{0,15}\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|\d{1,2}\/|20\d\d)/,
  /(?:address|phone|number|hours|prices?)(?: and \w+)? (?:is|are|come|comes|came|taken|copied) (?:from|off)\b/,
  // The sheet itself: rows, map pins, rechecks, what the summary says, the Yes / No columns, a price list copied from a booking page.
  /rows?\b(?<!\b(?:front|back|first|second|third|fourth|fifth|top|bottom|last|next|in a) rows?)(?! of\b)|AFP-\d{4}\b/,
  /map pins?\b|pin candidates?\b|no single pin\b|pin needs\b|20-mile rule\b|within (?:about )?20 miles of\b/,
  /recheck\b|Needs review\b/,
  /the summary\b|summary (?:starts|says|doesn.t say|leads|avoids)\b|free label\b|app card\b|app.s (?:verification types|free label)\b/,
  /spreadsheet\b|(?:verification|audience|scope) column\b|out of the cell\b|marked (?:Yes|No|Unknown|Seasonal)\b|year-round is\b|so Seasonal\b|is Seasonal\b|those flags\b|the military flags\b|service member flags\b|for the flags\b|family flag\b/,
];
const INTERNAL_NOTE = new RegExp('\\b(?:' + NOTE_PARTS.map((r) => r.source).join('|') + ')', 'i');

/** A price list copied from a booking page ("Its Booksy page lists Military at $30 next to Haircut at $35"). */
const NOTE_PRICE_LIST =
  /Its (?:Booksy|Squire|Square|Vagaro|GlossGenius|Fresha|StyleSeat|MassageBook|Setmore|Acuity)\b[^.]{0,40}\b(?:page|site|profile)\b[^.]{0,45}\b(?:lists?|shows?)\b/;

/** Remarks that are recognised by how they begin: "Look again ...", a note that only repeats a tag, a price list. */
const INTERNAL_NOTE_START = new RegExp('^(?:Look (?:again|monthly|weekly|back)\\b|(?:EFMP|Gold Star)\\.?$|' + NOTE_PRICE_LIST.source + ')', 'i');
const NOTE_PRICE_LIST_START = new RegExp('^' + NOTE_PRICE_LIST.source, 'i');

/** The sheet's Yes / No / Unknown columns, written out ("so active duty is Yes and the rest Unknown"). The capital letters matter, so this one is its own pattern. */
const INTERNAL_NOTE_FLAGS =
  /\b(?:Unknown\b|(?:is|are|so|they.re|those are) (?:all )?(?:Yes|No)\b|(?:retirees|veterans?|family|families|active duty|Guard and Reserve) (?:Yes|No)\b|verification is\b|retirees follow\b|family follows\b)|\((?:Yes|No|Unknown)\)|\(Yes with\b/;

/** A sentence that starts the way a reading log does ("Read live Dec 18, 2026 in the built-in browser (...); ..."): all of it is research. */
const READING_LOG =
  /^(?:Read (?:live|twice|three times|four times|again|fresh|in)\b|Read [A-Z][a-z]{2,8}\.? \d{1,2}\b|Re-?read\b|Found by\b|A (?:first|second|third) (?:live )?read\b|Quotes?:|The (?:home )?(?:page|site)s? (?:was|were) read\b)/;

/** A bracket that only says when or how a page was read or dated, or which other row has it: "(modified Nov 6, 2026)", "(AFP-0199)". */
const RESEARCH_PAREN =
  /\s*\((?:see (?:the )?(?:[\w-]+ ){0,3}rechecks?\b|read|re-?read|checked|modified|last modified|(?:the )?(?:page|file|pdf|article|post)(?: was)?(?: last)? (?:modified|updated|published|dated)|updated|last updated|published|created|retrieved|copyright|a saved copy|no saved-copy|page (?:data|footer|metadata)|the page (?:footer|shows no|is not dated|isn.t dated)|its (?:footer|page data)|[^()]{0,40}\bsaved copy\b)[^()]*\)/gi;
const ROW_PAREN = /\s*\((?:[^()]*\b)?AFP-\d{4}\b[^()]*\)/g;

function isInternalNote(text        )          {
  return INTERNAL_NOTE_START.test(text) || INTERNAL_NOTE.test(text) || INTERNAL_NOTE_FLAGS.test(text);
}

function countOf(text        , ch        )         {
  return text.split(ch).length - 1;
}

const NOTE_INITIALISM_END = /(?:^|[\s("'])(?:[A-Za-z]\.){2,}$/;
const NOTE_ABBREVIATION_END = /\b(?:St|Mt|Dr|Mr|Mrs|Ms|Jr|Sr|Inc|Corp|Co|Ltd|vs|Mil|Gen|Col|Lt|Sgt|Capt|Ft|Rev|incl|approx|esp)\.$/;
const NOTE_MONTH_END = /\b(?:Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.$/;

/** True when `piece` goes on with the sentence `prev` (a full stop after "U.S." or "Dec.", inside a quotation or a bracket, before a lower-case word). */
function continuesNoteSentence(prev        , piece        , quoted         , bracketed         )          {
  const first = piece.charCodeAt(0);
  if (first >= 97 && first <= 122) return true;
  // Only the end of `prev` matters for the next three; the "x" keeps a cut-off start from looking like the start of a word.
  const tail = prev.length > 14 ? 'x' + prev.slice(-14) : prev;
  if (NOTE_INITIALISM_END.test(tail) || NOTE_ABBREVIATION_END.test(tail)) return true;
  if (first >= 48 && first <= 57 && NOTE_MONTH_END.test(tail)) return true;
  if (quoted && countOf(prev, '"') % 2 === 1) return true;
  return bracketed && countOf(prev, '(') > countOf(prev, ')');
}

/**
 * The sentences of a notes cell. Unlike splitSentences, "U.S. military", "Dec. 5", "Rev. 09/26", text in
 * brackets and a quotation with full stops inside it stay in one piece, so hiding one sentence never leaves
 * half of another behind.
 */
function splitNoteSentences(text        )           {
  const quoted = text.indexOf('"') !== -1 && countOf(text, '"') % 2 === 0;
  const bracketed = text.indexOf('(') !== -1 && countOf(text, '(') === countOf(text, ')');
  const out           = [];
  for (const piece of text.split(/(?<=[.!?])\s+/)) {
    if (!piece) continue;
    if (out.length && continuesNoteSentence(out[out.length - 1], piece, quoted, bracketed)) out[out.length - 1] += ' ' + piece;
    else out.push(piece);
  }
  return out;
}

/** The "; " parts of a sentence, not counting a "; " inside brackets or a quotation. */
function splitNoteClauses(sentence        )           {
  if (sentence.indexOf(';') === -1) return [sentence];
  const bits = sentence.split(/(;\s+)/); // text, separator, text, separator, ...
  const out           = [bits[0]];
  for (let i = 1; i < bits.length; i += 2) {
    const prev = out[out.length - 1];
    if (countOf(prev, '(') > countOf(prev, ')') || countOf(prev, '"') % 2 === 1) out[out.length - 1] = prev + bits[i] + bits[i + 1];
    else out.push(bits[i + 1]);
  }
  return out;
}

/** A price or percent as a note writes it: "$30", "$1,200.50", "15%", "15 percent". */
const NOTE_FIGURE = /\$\s?\d[\d,]*(?:\.\d+)?|\d+(?:\.\d+)?\s?(?:%|percent\b)/gi;

/** The prices and percents in `text`, each in one spelling ("$30.00" is "$30", "15 percent" is "15%"). "$0" only says free, so it is left out. */
function noteFigures(text        )           {
  const found = text.match(NOTE_FIGURE);
  if (!found) return [];
  const out           = [];
  for (const figure of found) {
    const n = parseFloat(figure.replace(/[^\d.]/g, ''));
    if (n > 0) out.push(figure.indexOf('$') === -1 ? n + '%' : '$' + n);
  }
  return out;
}

function holdsFigures(text        , wanted          )          {
  const have = noteFigures(text);
  return wanted.every((figure) => have.indexOf(figure) !== -1);
}

/**
 * A remark about something that is not this deal: a public sale, free shipping or another offer on the page, a
 * discount that "isn't military", another listing, a saved copy of the page. Its prices stay hidden with it.
 */
const NOTE_OTHER_OFFER =
  /\bnot part of this\b|\bpublic\b[^.;]{0,60}\b(?:sales?|offers?|shipping|discounts?|promotions?|banners?|prices?|pricing)\b|\b(?:isn.t|aren.t|is not|are not|not) (?:a |an )?(?:military|veteran)\b|\b(?:sales?|banners?|promotions?|sitewide|site-wide|store-wide|storewide|clearance)\b|\bbigger than (?:this|the military)\b|\bother listings?\b|\bown row\b|\bis not used\b|\bsaved copy\b|\b(?:the|our) scout(?:.s\b| (?:first |also |only |then )?(?:found|saw|noticed|read)\b)/i;

/** Notes to whoever keeps the sheet and the importer ("FLAG FOR CHRIS: ..."): never shown, whatever they mention. */
const NOTE_STAFF = new RegExp('\\b(?:' + NOTE_PARTS[0].source + ')', 'i');

const NOTE_NO_DESCRIPTION = /\s*\(no descriptions?\)/g;

/** The parts of a sentence at ", so ...", ", and ...", ", but ...", ", which ...", ", while ..." and ", because ...", each with its comma in front. */
function splitNoteTail(text        )           {
  if (text.indexOf(',') === -1) return [text];
  const bits = text.split(/(,\s+)(?=(?:so|and|but|which|while|because)\b)/i); // text, separator, text, separator, ...
  const out           = [bits[0]];
  for (let i = 1; i < bits.length; i += 2) {
    const prev = out[out.length - 1];
    if (countOf(prev, '(') > countOf(prev, ')') || countOf(prev, '"') % 2 === 1) out[out.length - 1] = prev + bits[i] + bits[i + 1];
    else out.push(bits[i] + bits[i + 1]);
  }
  return out;
}

/**
 * What to show of a hidden sentence (or "; " part) that holds a price or percent the deal does not show anywhere
 * else (`lost`): a price list as it is, else the part before or after the research remark when that part stands on
 * its own and holds the figures, else all of it. null leaves it hidden: a remark about another offer or listing,
 * a note to whoever keeps the sheet, or a reading log with nothing to cut out.
 */
function savePriceInNote(piece        , lost          , log         )                                                           {
  if (NOTE_PRICE_LIST_START.test(piece)) return { text: piece.replace(NOTE_NO_DESCRIPTION, ''), whole: true, dropped: '' };
  if (NOTE_OTHER_OFFER.test(piece) || NOTE_STAFF.test(piece)) return null;
  // A reading log still has its full stop; a part cut out of it gets a new one.
  const parts = splitNoteTail(log ? piece.replace(/[.!?]+$/, '') : piece);
  if (parts.length > 1) {
    const alone = parts.map((part, i) => !isInternalNote(i ? part.replace(/^,\s+/, '') : part));
    let head = 0;
    while (head < parts.length && alone[head]) head++;
    if (head > 0 && head < parts.length) {
      const text = parts.slice(0, head).join('');
      if (holdsFigures(text, lost)) return { text, whole: false, dropped: parts.slice(head).join('').replace(/^,\s+/, '') };
    }
    let tail = parts.length;
    while (tail > 0 && alone[tail - 1]) tail--;
    // The part after it, from the first part that does not lean on the one before ("which ...").
    for (let start = tail; tail > 0 && start < parts.length; start++) {
      const text = parts.slice(start).join('').replace(/^,\s+(?:(?:and|but|so)\s+)?/i, '');
      if (/^(?:which|while|because)\b/i.test(text)) continue;
      if (holdsFigures(text, lost)) {
        return { text: text[0].toUpperCase() + text.slice(1), whole: false, dropped: parts.slice(0, start).join('') };
      }
      break;
    }
  }
  return log ? null : { text: piece, whole: true, dropped: '' };
}

                    
                                                                   
                                                                         
                                           
                                              
 
/** A sentence with something hidden in it (a sentence that is kept as it is stays a plain string). */
                    
                    
                                                                   
                                                                   
                    
 

/**
 * What the app shows as "Good to know": the notes without our research remarks (`removed` lists what was hidden).
 * `beside` is the rest of the deal's text (see textBesideNotes): a price or percent the notes hold that it does not
 * repeat is kept, with as little of the remark around it as can be cut away.
 */
export function publicNotes(raw        , beside = '')                                             {
  const units                        = [];
  const cut           = []; // the brackets cut out of the sentence being read
  const hide = (found        )         => {
    cut.push(found.trim());
    return '';
  };
  for (let sentence of splitNoteSentences(raw)) {
    if (READING_LOG.test(sentence)) {
      units.push({ slots: [{ text: sentence, shown: null, whole: false, log: true }], clauses: false, end: '', removed: [] });
      continue;
    }
    cut.length = 0;
    if (sentence.indexOf('AFP-') !== -1) sentence = sentence.replace(ROW_PAREN, hide);
    if (sentence.indexOf('(') !== -1) sentence = sentence.replace(RESEARCH_PAREN, hide);
    if (!isInternalNote(sentence)) {
      if (!cut.length) units.push(sentence);
      else units.push({ slots: [{ text: sentence, shown: sentence, whole: true, log: false }], clauses: false, end: '', removed: cut.slice() });
      continue;
    }
    // Keep the useful half of "Useful fact; internal remark." sentences.
    const last = sentence.charCodeAt(sentence.length - 1);
    const bare = last === 46 || last === 33 || last === 63 ? sentence.slice(0, -1) : sentence;
    const clauses = splitNoteClauses(bare);
    const unit           = { slots: [], clauses: clauses.length > 1, end: sentence.slice(bare.length), removed: cut.slice() };
    for (const clause of clauses) {
      const hidden = clauses.length === 1 || isInternalNote(clause);
      unit.slots.push({ text: clause, shown: hidden ? null : clause, whole: !hidden, log: false });
    }
    units.push(unit);
  }

  // What is left hidden is final, unless it holds a price or percent that nothing else people see repeats.
  let seen                     = null;
  for (const unit of units) {
    if (typeof unit === 'string') continue;
    for (const slot of unit.slots) {
      if (slot.shown !== null) continue;
      const figures = noteFigures(slot.text);
      if (figures.length) {
        if (!seen) {
          seen = new Set(noteFigures(beside));
          for (const other of units) {
            if (typeof other === 'string') for (const f of noteFigures(other)) seen.add(f);
            else for (const s of other.slots) if (s.shown !== null) for (const f of noteFigures(s.shown)) seen.add(f);
          }
        }
        const known = seen;
        const lost = figures.filter((f) => !known.has(f));
        const saved = lost.length ? savePriceInNote(slot.text, lost, slot.log) : null;
        if (saved) {
          slot.whole = saved.whole;
          slot.shown = unit.clauses ? saved.text : saved.text + (saved.whole ? unit.end : '.');
          for (const f of noteFigures(saved.text)) known.add(f);
          if (saved.dropped) unit.removed.push(saved.dropped);
          continue;
        }
      }
      unit.removed.push(slot.text);
    }
  }

  const kept           = [];
  const removed           = [];
  for (const unit of units) {
    if (typeof unit === 'string') {
      kept.push(unit);
      continue;
    }
    for (const r of unit.removed) removed.push(r);
    if (unit.clauses) {
      const shown = unit.slots.filter((slot) => slot.shown !== null).map((slot) => slot.shown          );
      if (shown.length) {
        const joined = shown.join('; ');
        kept.push(joined[0].toUpperCase() + joined.slice(1) + '.');
      }
    } else if (unit.slots[0].shown !== null) {
      kept.push(unit.slots[0].shown);
    }
  }
  const text = kept.join(' ').trim();
  return { kept: text.length ? text : null, removed };
}

/**
 * The text of a deal that publicNotes compares its notes with (name, summary, details, how to claim), cut to the
 * lengths parseDeal keeps. parseDeal has cut them already and joins them itself; this is for text that comes straight
 * from the sheet (the importer, the deal scout), so both read the same text.
 */
export function textBesideNotes(name        , summary        , details        , howToClaim        )         {
  return [str(name, 120), str(summary, 300), str(details, 2000), str(howToClaim, 1000)].join(' ');
}

const FINANCIAL_NAME =
  /\b(USAA|Navy Federal|PenFed|Pentagon Federal|American Express|Amex|Chase|Capital One|Citi(bank)?|Wells Fargo|Bank of America|Discover|Synchrony|Credit Union|Bank|Insurance|GEICO|Progressive|Allstate|State Farm|Liberty Mutual|Armed Forces Bank|Andrews Federal|Service Credit Union)\b/i;

export function looksFinancial(name        , category        , rawNotes        )          {
  return (
    FINANCIAL_NAME.test(name) ||
    /^(Financial|Banking|Insurance)/i.test(category) ||
    /plain link|financial (brand|product)|insurance:/i.test(rawNotes)
  );
}

// ---------------------------------------------------------------------------
// VA claims: the app never helps with, or points people to paid help with, VA claims or ratings
// ---------------------------------------------------------------------------

/**
 * Wording that means a listing is selling help with VA claims or ratings. Only VA-accredited
 * people may help prepare, present or prosecute a claim (38 U.S.C. 5901, 38 CFR 14.629), no one
 * may charge for an initial claim (38 CFR 14.636(c)), and several states penalize paid "claim
 * consultants". The app lists none of these, paid or "free consultation", and takes no affiliate
 * money from them. Free help comes only from VA.gov and VA-accredited representatives.
 */
const CLAIM_HELP = new RegExp(
  [
    '\\bclaims?\\s+(consultants?|consulting|coach(es|ing)?|preparation\\s+services?|experts?\\s+for\\s+hire)',
    '\\b(maximi[sz]e|raise|increase|boost|upgrade)\\s+(your\\s+)?(va\\s+)?(disability\\s+)?(rating|claims?|compensation)\\b',
    '\\b(get|reach|win)\\s+(a\\s+|to\\s+)?100\\s?%\\s+(va\\s+)?(rating|disability)',
    '\\bnexus\\s+letters?',
    '\\bindependent\\s+medical\\s+opinions?',
    '\\bDBQs?\\b',
    '\\bdisability\\s+benefits\\s+questionnaires?',
    '\\bc\\s?&\\s?p\\s+exams?\\s+(prep|preparation|coaching|help|training)',
    '\\bva\\s+(disability\\s+)?(claims?|appeals?)\\s+(lawyers?|attorneys?|law\\s+firms?)',
    '\\bva\\s+claims\\s+insider\\b',
    '\\btrajector\\b',
    '\\bveterans?\\s+guardian\\b',
    '\\bveterans?\\s+benefits?\\s+guide\\b',
    '\\bree\\s+medical\\b',
  ].join('|'),
  'i',
);

/** Sites of companies that sell help with VA claims or ratings. */
const CLAIM_HELP_HOSTS =
  /(^|\.)(vaclaimsinsider\.com|trajector\.com|trajectormedical\.com|veteransguardian\.com|veteranguardian\.com|vbg\.com|reemedical\.com)$/i;

/** Why a listing looks like paid VA claim help, or null if it doesn't. */
export function claimHelpReason(deal   
                
                   
                   
                      
                        
                            
                               
 )                {
  for (const url of [deal.sourceUrl, deal.affiliateUrl]) {
    if (url && CLAIM_HELP_HOSTS.test(hostOf(url))) return `links to ${hostOf(url)}, a company that sells help with VA claims`;
  }
  const text = [deal.name, deal.summary, deal.details, deal.howToClaim, deal.notes].filter(Boolean).join(' ');
  const m = CLAIM_HELP.exec(text);
  return m ? `mentions "${m[0]}"` : null;
}

const VA_RATING_WORDS =
  /\b(VA (disability )?(rating|claims?|compensation)|disability (rating|compensation)|service[- ]connected|rated (at )?\d{1,3}\s?%|\d{1,3}\s?%\s*(or higher |or more |\+ ?)?(disabled|disability|service-connected|rating|rated)|permanent and total|P&T\b|TDIU|IU[- ]rated|unemployab)/i;

/**
 * True when a listing is a VA benefit or depends on a VA disability rating. These get the
 * "we don't help with VA claims or ratings" notice.
 */
export function isVaClaimRelated(
  deal                                                                                                     ,
)          {
  const host = hostOf(deal.sourceUrl);
  if (host === 'va.gov' || host.endsWith('.va.gov')) return true;
  return VA_RATING_WORDS.test([deal.name, deal.summary, deal.details, deal.howToClaim, deal.notes ?? ''].join(' '));
}

// ---------------------------------------------------------------------------
// Validation: used for the bundled file in tests and for any remote data at runtime
// ---------------------------------------------------------------------------

function elig(v         )                     {
  return v === 'yes' || v === 'no' || v === 'unknown' ? v : null;
}

/** Returns a clean Deal, or null if anything is missing or unsafe. Never throws. */
export function parseDeal(input         )              {
  if (!input || typeof input !== 'object') return null;
  const o = input                           ;
  const e = (o.eligibility ?? {})                           ;

  const id = str(o.id, 20);
  const name = str(o.name, 120);
  const category = str(o.category, 60);
  const summary = str(o.summary, 300);
  const sourceUrl = safeHttpsUrl(o.sourceUrl);
  const lastConfirmed = str(o.lastConfirmed, 10);
  const status = o.status === 'live' || o.status === 'review' ? o.status : null;

  const eligibility = {
    activeDuty: elig(e.activeDuty),
    guardReserve: elig(e.guardReserve),
    veteran: elig(e.veteran),
    retiree: elig(e.retiree),
    family: elig(e.family),
  };

  if (
    !DEAL_ID.test(id) ||
    !name ||
    !category ||
    !summary ||
    !sourceUrl ||
    !ISO_DATE.test(lastConfirmed) ||
    !status ||
    Object.values(eligibility).some((v) => v === null)
  ) {
    return null;
  }

  const where = o.where === 'Online' || o.where === 'In store' || o.where === 'Both' ? o.where : null;
  const scope = o.scope === 'Nationwide' || o.scope === 'Regional' || o.scope === 'Local' ? o.scope : null;
  const expires = typeof o.expires === 'string' && ISO_DATE.test(o.expires) ? o.expires : null;
  const audience = Array.isArray(o.audience)
    ? (o.audience.filter((a) => (AUDIENCE_TAGS             ).includes(a))                 )
    : [];
  const financial = o.financial === true;
  const government = isGovernmentUrl(sourceUrl);
  const details = str(o.details, 2000);
  const howToClaim = str(o.howToClaim, 1000);
  // The notes column also holds our research remarks; people only see the rest (publicNotes).
  const notes = publicNotes(str(o.notes, 1000), [name, summary, details, howToClaim].join(' ')).kept;
  const keywords = Array.isArray(o.keywords)
    ? [
        ...new Set(
          o.keywords
            .filter((k)              => typeof k === 'string')
            .map((k) => k.trim().toLowerCase().slice(0, 40))
            .filter((k) => k && !containsRestricted(k)),
        ),
      ].slice(0, 40)
    : [];

  const deal       = {
    id,
    name,
    category,
    summary,
    details,
    eligibility: eligibility                                  ,
    howToClaim,
    where,
    scope,
    sourceUrl,
    // Financial brands and government programs never use affiliate links.
    affiliateUrl: financial || government ? null : safeHttpsUrl(o.affiliateUrl),
    lastConfirmed,
    status,
    seasonal: o.seasonal === true,
    expires,
    verification: str(o.verification, 60) || null,
    audience,
    notes,
    financial,
    government,
    keywords,
    recheckTier: parseRecheckTier(o.recheckTier) ?? 'normal',
  };

  // Never list paid help with VA claims or ratings, even if it arrives in remote data.
  if (claimHelpReason(deal)) return null;

  // Defense in depth: never show restricted (weapons) wording, even from remote data.
  for (const field of ['name', 'summary', 'details', 'howToClaim', 'notes']         ) {
    const value = deal[field];
    if (typeof value === 'string' && containsRestricted(value)) {
      const cleaned = stripRestricted(value);
      if (field === 'name' || field === 'summary') {
        if (!cleaned) return null;
      }
      (deal                           )[field] = field === 'notes' ? cleaned || null : cleaned;
    }
  }
  return deal;
}

/**
 * Valid deals from a list, without duplicates. Only Live deals come through: "Needs review" rows stay
 * in the master sheet (until they are checked) but are never shown in the app, whatever list the
 * phone has, even an older one that still holds them.
 */
export function parseDeals(list         )         {
  if (!Array.isArray(list)) return [];
  const seen = new Set        ();
  const out         = [];
  for (const item of list) {
    const d = parseDeal(item);
    if (d && d.status === 'live' && !seen.has(d.id)) {
      seen.add(d.id);
      out.push(d);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Search and filters
// ---------------------------------------------------------------------------

                           
                
                                                                                       
                          
                                                                    
                         
                                                                                                                       
                        
                                                                                  
                           
                                                          
                    
                                                                                       
                         
  

export const EMPTY_FILTERS              = {
  query: '',
  category: null,
  group: null,
  statuses: [],
  audiences: [],
  freeOnly: false,
  confirmedOnly: false,
};

export function isExpired(deal      , today        )          {
  return deal.expires !== null && deal.expires < today;
}

export function todayIso(now = new Date())         {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * What one status says about a deal. The five sheet groups use the sheet's Yes / No / Unknown
 * column. Gold Star and EFMP have no column: a deal is "yes" for them only when it carries that
 * audience tag, and "no" otherwise, so picking one shows just the deals made for that group.
 */
export function eligibilityOf(deal      , status           )              {
  const tag = STATUS_TAG[status];
  if (tag) return deal.audience.includes(tag) ? 'yes' : 'no';
  return deal.eligibility[status                  ];
}

/**
 * For several picked statuses, the best answer wins: someone who is both a veteran and a
 * military spouse qualifies if either one does. "yes" beats "unknown" beats "no".
 */
export function eligibilityFor(deal      , statuses             )                     {
  if (!statuses.length) return null;
  let best              = 'no';
  for (const k of statuses) {
    const e = eligibilityOf(deal, k);
    if (e === 'yes') return 'yes';
    if (e === 'unknown') best = 'unknown';
  }
  return best;
}

/**
 * The groups a deal's own record marks "Yes", in the app's usual order (active duty first), for the
 * short checklist on the "Show at the register" screen. "No" and "Not stated" are left out, and
 * Gold Star and EFMP appear only on a deal that carries that tag. The deal page still lists every
 * group with Yes / No / Not stated.
 */
export function qualifyingGroups(deal      )           {
  return STATUS_OPTIONS.filter((o) => eligibilityOf(deal, o.key) === 'yes').map((o) => o.label);
}

/** True when the deal's headline is FREE (free items, free admission, free services...). */
export function isFree(deal                       )          {
  return headlineOf(deal)?.big === 'FREE';
}

/**
 * Applies the filter choices. Deals whose end date has passed are hidden automatically
 * (they still show in Saved, marked "Ended"). Search words are handled by lib/search.ts.
 */
export function filterDeals(deals        , filters             , today        )         {
  return deals.filter((d) => {
    if (isExpired(d, today)) return false;
    if (filters.category && d.category !== filters.category) return false;
    if (filters.group && groupOfCategory(d.category) !== filters.group) return false;
    if (filters.audiences.length && !filters.audiences.some((a) => d.audience.includes(a))) return false;
    if (filters.freeOnly && !isFree(d)) return false;
    const e = eligibilityFor(d, filters.statuses);
    if (e === 'no') return false;
    if (filters.confirmedOnly && e === 'unknown') return false;
    return true;
  });
}

/** The tags that are "More filters" chips and have at least one deal. Empty tags stay hidden. */
export function audiencesOf(deals        )                {
  return FILTER_TAGS.filter((a) => deals.some((d) => d.audience.includes(a)));
}

/**
 * The "Your status" choices to show: the five sheet groups always, then Gold Star and EFMP once at
 * least one deal carries that tag (a choice with no deals behind it would only lead to an empty list).
 */
export function statusChoicesOf(deals        )              {
  return STATUS_OPTIONS.map((o) => o.key).filter((k) => {
    const tag = STATUS_TAG[k];
    return !tag || deals.some((d) => d.audience.includes(tag));
  });
}

/**
 * The words on the "Showing: ..." line under the search box: all deals, one group, two groups
 * ("Veterans and Retirees") or, for three or more, the count ("3 groups"; the full list is read
 * aloud and shows in the picker). Short enough for one line on the narrowest phone.
 */
export function statusSummary(statuses             )         {
  const names = STATUS_OPTIONS.filter((o) => statuses.includes(o.key)).map((o) => o.short);
  if (names.length === 0) return 'All deals';
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.length} groups`;
}

/** The same picks as a sentence for screen readers: "Veterans, Retirees and Spouses & Families". */
export function statusSpoken(statuses             )         {
  const names = STATUS_OPTIONS.filter((o) => statuses.includes(o.key)).map((o) => o.short);
  if (names.length === 0) return 'All deals';
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** The date `days` days after an ISO date (YYYY-MM-DD), as an ISO date. */
export function addDaysIso(iso        , days        )         {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** How many days Home's "Ending soon" row looks ahead (Chris: the next 14 days). */
export const ENDING_SOON_DAYS = 14;

/**
 * Deals that end today or within the next `days` days, soonest first (A to Z on the same day).
 * The caller passes the already filtered deals (the person's status applies; ended ones are gone).
 */
export function endingSoon(deals        , today        , days = ENDING_SOON_DAYS)         {
  const last = addDaysIso(today, days);
  return deals
    .filter((d) => d.expires !== null && d.expires >= today && d.expires <= last)
    .sort((a, b) => (a.expires          ).localeCompare(b.expires          ) || compareNames(a.name, b.name));
}

let nameCollator                                  ;

/**
 * A to Z by name, ignoring case and accents. One shared Intl.Collator is many times faster than
 * localeCompare with options, which sets up a new one for every pair it compares.
 */
function compareNames(a        , b        )         {
  if (nameCollator === undefined) {
    try {
      nameCollator = new Intl.Collator('en', { sensitivity: 'base' });
    } catch {
      nameCollator = null;
    }
  }
  return nameCollator ? nameCollator.compare(a, b) : a.localeCompare(b, 'en', { sensitivity: 'base' });
}

/**
 * What Home's "Ending soon" row and its See all page show: the deals ending in the next 14 days
 * for the groups the person picked (their "Your status" choices and family tags apply; search
 * words, a category and "Free only" don't, so the row stays the same while they browse).
 */
export function endingSoonFor(deals        , filters             , today        )         {
  return endingSoon(filterDeals(deals, whoFilters(filters), today), today);
}

/**
 * Only the "who is it for" part of the filters: the person's status picks, the clear-matches-only
 * switch and the family tags. Search words, a category and "Free only" are left out, so a list that is
 * about something else (Ending soon, a life moment) still follows the groups the person picked.
 */
export function whoFilters(filters             )              {
  return {
    ...EMPTY_FILTERS,
    statuses: filters.statuses,
    confirmedOnly: filters.confirmedOnly,
    audiences: filters.audiences,
  };
}

/** A to Z, with ended deals last (Saved still shows them, marked "Ended"). */
export function sortDeals(deals        , today        )         {
  return [...deals].sort((a, b) => {
    const ea = isExpired(a, today) ? 1 : 0;
    const eb = isExpired(b, today) ? 1 : 0;
    if (ea !== eb) return ea - eb;
    return compareNames(a.name, b.name);
  });
}

/**
 * How far a deal's offer reaches, widest first, read from the sheet's scope column: "nationwide" (anyone can
 * use it), "regional" (one state or area, like a state benefit) and "local" (one city or place). A deal with no
 * scope counts as regional, the way the search ranking treats it. A Local deal that is bought online (a ski pass,
 * theme park tickets) stays local, because it is still tied to one place: this never reads the Online / In store
 * column.
 */
                                                             

/** The small title above the first deal of each group, like the groups in Most % off and Most $ off. */
export const REACH_TITLES                             = {
  nationwide: 'NATIONWIDE',
  regional: 'REGIONAL',
  local: 'LOCAL',
};

const REACH_RANK                             = { nationwide: 0, regional: 1, local: 2 };

export function reachOf(deal                     )             {
  return deal.scope === 'Nationwide' ? 'nationwide' : deal.scope === 'Local' ? 'local' : 'regional';
}

/**
 * "Nationwide first", the order the full deal list and the Free tab open in (Chris, Dec 26, 2026; the design
 * review's item 2): Nationwide deals, then Regional, then Local, A to Z inside each group, ended deals last. It
 * takes a list already in sortDeals order and only moves deals between groups in one pass (no second sort), so
 * each group keeps the A to Z order. It goes by the scope and the name only: never by a paid link, a category
 * or the size of a discount.
 */
export function byReach(sorted        , today        )         {
  const buckets           = [[], [], [], [], [], []];
  for (const d of sorted) buckets[(isExpired(d, today) ? 3 : 0) + REACH_RANK[reachOf(d)]].push(d);
  return buckets[0].concat(buckets[1], buckets[2], buckets[3], buckets[4], buckets[5]);
}

/** sortDeals, then byReach: A to Z with Nationwide deals first, then Regional, then Local. */
export function sortByReach(deals        , today        )         {
  return byReach(sortDeals(deals, today), today);
}

/**
 * Where each group starts in a list in this order: the first deal's id of each group, with the group, so a screen
 * can put the group's title above it. Null when the whole list is one group (nothing to tell apart, so no titles).
 * Meant for lists with no ended deals, which is every list that comes out of filterDeals.
 */
export function reachStarts(ordered        )                                 {
  const starts = new Map                    ();
  let last                    = null;
  for (const d of ordered) {
    const group = reachOf(d);
    if (group === last) continue;
    starts.set(d.id, group);
    last = group;
  }
  return starts.size > 1 ? starts : null;
}

export function categoriesOf(deals        )           {
  return [...new Set(deals.map((d) => d.category))].sort((a, b) => a.localeCompare(b));
}

export function formatDate(iso        )         {
  const [y, m, d] = iso.split('-').map(Number);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (!y || !m || !d) return iso;
  return `${months[m - 1]} ${d}, ${y}`;
}

/** "Dec 31", with no year: the short end date on Ending soon cards. */
export function formatShortDate(iso        )         {
  const [y, m, d] = iso.split('-').map(Number);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (!y || !m || !d) return iso;
  return `${months[m - 1]} ${d}`;
}

/**
 * The two halves of the "Ends ..." line: the word "Ends" and when ("today", "tomorrow" or "Dec 31"),
 * so a screen can color the date alone.
 */
export function endsParts(expires        , today        )                                 {
  if (expires === today) return { lead: 'Ends', when: 'today' };
  if (expires === addDaysIso(today, 1)) return { lead: 'Ends', when: 'tomorrow' };
  return { lead: 'Ends', when: formatShortDate(expires) };
}

/** "Ends today", "Ends tomorrow" or "Ends Dec 31": when a deal's last day is, relative to today. */
export function endsLabel(expires        , today        )         {
  const { lead, when } = endsParts(expires, today);
  return `${lead} ${when}`;
}

/** "Nov 2026" */
export function formatMonth(iso        )         {
  const [y, m] = iso.split('-').map(Number);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (!y || !m) return iso;
  return `${months[m - 1]} ${y}`;
}

// ---------------------------------------------------------------------------
// Headline: the short "30% OFF" / "FREE" / "$500 CASH BACK" shown first on each deal
// ---------------------------------------------------------------------------

                                                      

/**
 * What a deal's headline number is, for the "Most % off" and "Most $ off" orders. A percent and a
 * dollar amount can't be compared without the price, which we don't know ($500 off a car is a
 * small part of it, $10 off a $60 order a big one), so each order ranks one kind and never turns
 * one into the other.
 */
                                                          
                             
                     
                                                                                       
                 
                                                                  
                                          
     
                                                                                                  
                                                                                            
     
                
  

                                                            

const LEGAL = /\b(law|interest|cap|lease|hiring|relief act)\b/i;

/** "$5,000", or "$10K" from ten thousand up so it fits the deal card. */
function dollars(n        )         {
  return n >= 10000 ? `$${Math.round(n / 1000)}K` : `$${n.toLocaleString('en-US')}`;
}

function freeReading()          {
  return { headline: { big: 'FREE', small: '' }, value: { kind: 'free', amount: 0, qualifier: 'exact', paid: false } };
}

/**
 * Words near a dollar amount that make it money off a price or a bill: "$500 military rebate",
 * "$1,000 toward a new Audi", "$500 Customer Cash", "Tax credit up to $1,100", "$701 to $4,000
 * yearly credit", "Registration fee waived (up to $150 per child)". Not "$250 per credit hour".
 */
const MONEY_OFF =
  /\b(rebates?|bonus|toward a new|(customer|bonus|sam['’]s) cash|(tax|yearly|annual|onboard|parts|statement) credits?|credits? (for|toward|on)\b|waived|discount)\b/i;

/** Tax-free pay or shopping isn't a free item, service or ticket. */
const NOT_FREE = /\b(tax|duty|toll)[- ]free\b/gi;

function mentionsFree(s        )          {
  return /\bfree\b|\bno cost\b/i.test(s.replace(NOT_FREE, ''));
}

/** "30% off", "up to 30%", "10% to 15% off", "at least 10%", "15% or more off". */
const PERCENT = /\b(up to |at least |extra )?(\d{1,2})%(\s+to\s+(\d{1,2})%)?(\s+(or more\s+)?off)?/gi;

/**
 * The first percent in a summary that is a discount. The card must never show one that isn't as
 * if it were: VA ratings ("rated 50% or more", "30%+ disabled", "70-99%", "$400 at 10%"), shares
 * ("55% of retired pay") and the end of a decimal ("46.7%", "1.25%").
 */
function discountPercent(s        )                                                {
  PERCENT.lastIndex = 0;
  for (let m = PERCENT.exec(s); m; m = PERCENT.exec(s)) {
    const at = m.index + (m[1]?.length ?? 0); // where the number starts
    const before = s.slice(Math.max(0, at - 12), at);
    const after = s.slice(m.index + m[0].length, m.index + m[0].length + 30);
    if (/\d[.,]$/.test(before)) continue;
    // "20-30% off" is a range like "20% to 30% off".
    const range = /\d\s?[-–]\s?$/.test(before);
    if (m[1] || m[5] || /^\s*(\+|or (more|higher))?\s*off\b/i.test(after)) return { m, range };
    if (range) continue;
    if (/\b(rated|rating|rating of|at)\s+$/i.test(before)) continue;
    if (/^\s*(\+|or (more|higher|above)\b|and (up|above)\b|of\b)/i.test(after)) continue;
    if (/^\s*(disabled|disability|service[- ]connected|rating|rated|p&t)\b/i.test(after)) continue;
    return { m, range };
  }
  return null;
}

/**
 * Pulls the most important number out of a deal summary. Returns null when there isn't
 * a clear one (the app then shows an icon instead), so we never show a misleading number.
 */
function readSummary(s        )                 {
  if (/^free\b/i.test(s)) return freeReading();
  if (LEGAL.test(s) && !/\boff\b/i.test(s)) return null;

  const found = discountPercent(s);
  const pct = found ? found.m : null;
  const usd = /(up to |from |for |as low as )?\$(\d[\d,]*)(\.\d{2})?(\s+to\s+\$(\d[\d,]*))?(\s*\/|\s+(off|cash back|cash|onboard credit|credit|rebate|bonus|gift card|annual fee|fee|movie tickets|tickets|matinees))?/i.exec(s);
  const usePct = !!pct && (!usd || pct.index <= usd.index);

  if (usePct && pct) {
    const q = (pct[1] ?? '').trim().toLowerCase();
    const percent = (big        , small        , amount        , qualifier                            )          => ({
      headline: { big, small },
      value: { kind: 'percent', amount: Number(amount), qualifier, paid: false },
    });
    // "10% to 15% off" -> "UP TO 15%"
    if (pct[4]) return percent(`${pct[4]}%`, 'UP TO', pct[4], 'upTo');
    if (q === 'up to' || found?.range) return percent(`${pct[2]}%`, 'UP TO', pct[2], 'upTo');
    if (q === 'at least' || /or more/i.test(pct[5] ?? '')) return percent(`${pct[2]}%+`, 'OFF', pct[2], 'atLeast');
    return percent(`${pct[2]}%`, pct[5] || /\boff\b/i.test(s) ? 'OFF' : '', pct[2], 'exact');
  }
  if (usd) {
    const q = (usd[1] ?? '').trim().toLowerCase();
    const tail = (usd[6] ?? '').trim().toLowerCase();
    const word = (usd[7] ?? '').toLowerCase();
    const before = s.slice(0, usd.index);
    const after = s.slice(usd.index + usd[0].length);
    // A price or a fee ("for $25", "$7.99/month", "$325 annual fee", "$8.50 movie tickets")
    // is not a saving, so don't headline it.
    // Also a price: "$28 a month", "$278 season pass", "Ikon Pass ($899)". Not "Up to $4,500 a year",
    // which is money you get.
    const isPrice =
      q !== 'up to' &&
      (/^\s*(a|per|each)\s+(month|year|night|day|week)\b/i.test(after) ||
        /^\s*((season|annual|day)\s+)?pass(es)?\b/i.test(after) ||
        s[usd.index - 1] === '(');
    if (
      q === 'for' ||
      q === 'from' ||
      q === 'as low as' ||
      tail === '/' ||
      usd[3] ||
      /fee|tickets|matinees/.test(word) ||
      isPrice
    ) {
      return mentionsFree(s) ? freeReading() : null;
    }
    // More prices: "Military Gold Pass $59", "$12 for 3 years of hunting and fishing",
    // "$20 hunting and fishing license (normally $100)".
    if (
      !word &&
      q !== 'up to' &&
      (/\bpass(es)?\s*$/i.test(before) ||
        /^\s*for\s+(\d+|a|an|one|two|three)\s+(years?|months?|weeks?|days?|nights?)\b/i.test(after) ||
        /^[^;(.]{0,60}?\b(licen[cs]es?|permits?)\b/i.test(after) ||
        /\b(normally|regularly|usually)\s+\$\d|\breg\.\s*\$\d/i.test(after))
    ) {
      return null;
    }
    // Part of a home's value, income or purchases that a tax break covers, or an amount of insurance,
    // isn't money off: "$445,000 off your home's assessed value", "exclude up to $31,110",
    // "life insurance up to $40,000". What a tax break saves depends on the local tax rate.
    if (
      /^\s*(exemption\s+)?((off|of)\s+)?(the\s+)?(first\s+)?(your\s+)?(home['’]?s?\s+)?((assessed|taxable|market)\s+)?value\b/i.test(after) ||
      /^\s*(property\s+tax\s+)?exemption\b/i.test(after) ||
      /^\s*of\s+(purchases|income|pay|retired pay)\b/i.test(after) ||
      /\b(exclude[sd]?|deduct(s|ed)?|insurance|coverage)\s+$/i.test(before)
    ) {
      return null;
    }
    // Off a price or a bill ("$500 off", "$100 onboard credit", "$500 bonus toward a new Hyundai"),
    // or aid and payments (grants, scholarships, pensions, money paid back).
    const near = s.slice(Math.max(0, usd.index - 25), usd.index + usd[0].length + 40);
    const paid = !word && !MONEY_OFF.test(near);
    // "$500 to $5,000" -> "UP TO $5,000"
    if (usd[5]) {
      const top = Number(usd[5].replace(/,/g, ''));
      return {
        headline: { big: dollars(top), small: 'UP TO' },
        value: { kind: 'dollars', amount: top, qualifier: 'upTo', paid },
      };
    }
    let small = '';
    if (word === 'off') small = 'OFF';
    else if (word.startsWith('cash')) small = 'CASH BACK';
    else if (word.includes('credit')) small = 'CREDIT';
    else if (word === 'rebate') small = 'REBATE';
    else if (word === 'bonus') small = 'BONUS';
    else if (word === 'gift card') small = 'GIFT CARD';
    if (q === 'up to') small = 'UP TO';
    const n = Number(usd[2].replace(/,/g, ''));
    if (!Number.isFinite(n) || n <= 0) return null;
    return {
      headline: { big: dollars(n), small },
      value: { kind: 'dollars', amount: n, qualifier: q === 'up to' ? 'upTo' : 'exact', paid },
    };
  }
  if (mentionsFree(s)) return freeReading();
  return null;
}

export function headlineOf(deal                       )                  {
  return readSummary(deal.summary)?.headline ?? null;
}

/** The headline's number and kind, or null when the card shows no number (an icon instead). */
export function discountOf(deal                       )                       {
  return readSummary(deal.summary)?.value ?? null;
}

// ---------------------------------------------------------------------------
// "Most % off" and "Most $ off" orders
// ---------------------------------------------------------------------------

/** "percent": Most % off. "dollars": Most $ off. */
                                                 

/**
 * The groups these orders show, in order: percents off (Most % off); dollars off a price or bill,
 * then grants, aid and payments (Most $ off); then everything else, in the list's own order.
 */
                                                                          
const RANK_GROUPS              = ['percent', 'dollarsOff', 'dollarsPaid', 'rest'];

const QUALIFIER_ORDER                                             = { atLeast: 0, exact: 1, upTo: 2 };

function rankGroup(v                      , by              )            {
  if (v && by === 'percent' && v.kind === 'percent') return 'percent';
  if (v && by === 'dollars' && v.kind === 'dollars') return v.paid ? 'dollarsPaid' : 'dollarsOff';
  return 'rest';
}

/**
 * Most % off or Most $ off, going only by the number on each card (never by whether a deal has
 * a paid link). The ranked deals come first, biggest number first; on a tie a sure amount comes
 * before an "up to" one ("30%+", then "30%", then "UP TO 30%"), then confirmed ("live") before
 * "Needs review". Everything else (free things, the other kind, deals with no number) follows in
 * the order it came in: Nationwide first (see byReach), or best match first while searching. The
 * order it came in also breaks a tie between equal numbers, so a deal anyone can use shows before a
 * local one. Ended deals go last.
 * Returns each deal with its group, so the list can show where each group starts.
 */
export function rankDeals(deals        , by              , today        )                                     {
  const keyed = deals.map((deal, index) => {
    const v = discountOf(deal);
    const group = rankGroup(v, by);
    const ranked = group !== 'rest' && v !== null;
    return {
      deal,
      group,
      index,
      expired: isExpired(deal, today) ? 1 : 0,
      order: RANK_GROUPS.indexOf(group),
      amount: ranked ? v.amount : 0,
      qualifier: ranked ? QUALIFIER_ORDER[v.qualifier] : 0,
      review: ranked && deal.status !== 'live' ? 1 : 0,
    };
  });
  keyed.sort(
    (a, b) =>
      a.expired - b.expired ||
      a.order - b.order ||
      b.amount - a.amount ||
      a.qualifier - b.qualifier ||
      a.review - b.review ||
      a.index - b.index,
  );
  return keyed.map(({ deal, group }) => ({ deal, group }));
}

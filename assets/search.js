// GENERATED, do not edit by hand. Copied from the app repo's src/lib/search.ts (commit e490bf9)
// with only the TypeScript types removed, so the website uses exactly the same rules as the app.
/**
 * On-device deal search. Runs entirely on the phone with no network and nothing logged.
 *
 * What it does, in plain words:
 * - Matches business names, keywords (products and needs, e.g. "coolers" -> YETI), audience tags,
 *   categories, the state or city a deal is in, and deal text, ranked in that order.
 * - Knows everyday word families ("dentist" = "dental", "haircut" = "barber", "oil change" = "lube"),
 *   military short forms ("PCS", "EFMP", "Gold Star", "TRICARE"), state names and codes ("tx" = "Texas")
 *   and nicknames ("nyc", "Fort Bragg" = "Fort Liberty" = Fayetteville).
 * - Forgives small typos ("addidas", "verison") by checking words that are one or two letters off from
 *   words that really appear in the deals. A word that simply isn't in the app ("wendys") is never
 *   turned into a different real word ("windy").
 * - Never invents a match: every result contains every searched word, a word that means the same
 *   thing, or a close spelling. When nothing matches, it can suggest categories to browse instead.
 * - The order never depends on affiliate links, payment or a deal's status.
 *
 * No imports, so Node can run it directly in tests.
 */

                              
             
               
                   
                  
                  
                     
                       
                     
                     
                                                                                                                          
                        
  

                           
               
                                           
                                                                                                                         
                             
                                                                           
                                         
                                                                  
                                               
                                                                      
                                                                                        
                                                                                                      
                                                                          
                                                                          
                    
                                                                                                   
                                                                                                     
                       
  

                            
                                       
                
                                                                   
                                    
                                                                         
                      
                                                            
                        
  

// How strongly a deal matches, by where the word is found. categoryPart: one half of a two-part
// category like "Clothing and Shoes", weaker so "shoes" lists shoe brands, not every clothing store.
// place: the state or city a local deal is in, read from its name and address.
const W = { name: 10, keyword: 7, audience: 6, place: 5, category: 5, summary: 3, categoryPart: 2, body: 1 }         ;

// How much a different way of saying it counts, compared with the exact word (1).
const SAME_MEANING = 0.85; // dentist -> dental
const RELATED_NEED = 0.7; // back pain -> chiropractor
const NEARBY_PLACE = 0.85; // fort hood -> killeen: a deal in the town next to the base is a deal near the base
const MISSPELLED = 1; // verison -> verizon: the screen says what it was read as, so it lists what that word lists
const STILL_TYPING_NEAR = 0.8; // cool -> cooler
const STILL_TYPING_FAR = 0.5; // res -> restaurant
const STILL_TYPING_WHOLE = 1; // dentis -> dentist: the only word it can be, so it finds all that finds
// Results weaker than this share of the best result are dropped (a word that only shows up in
// a deal's fine print shouldn't put it in the list), but a word in the deal's one-line summary
// (3) or the same thing said another way (0.85 of 3) always counts, so the floor never goes above this per word.
const CUTOFF = 0.3;
const FLOOR_PER_WORD = 2.5;
// Only ordering: an exact name, or the whole phrase in the name or summary, comes first.
const BONUS_EXACT_NAME = 12;
const BONUS_NAME_PHRASE = 4;
const BONUS_SUMMARY_PHRASE = 1.5;

// Words that never help find a deal and aren't worth storing.
const FUNCTION_WORDS = new Set([
  'a', 'an', 'and', 'the', 'for', 'of', 'at', 'on', 'in', 'to', 'my', 'me', 'i', 'with', 'or', 'is',
  'are', 'be', 'by', 'from', 'do', 'does', 'can', 'what', 'where', 'how', 'who',
]);
// Words left out of a search (but still stored, so a name like "Best Buy" works).
const STOP_WORDS = new Set([
  ...FUNCTION_WORDS,
  'deal', 'deals', 'discount', 'discounts', 'military', 'off', 'offer', 'offers', 'perk', 'perks', 'sale',
  'near', 'nearby', 'around', 'best', 'get', 'any', 'some', 'cheap', 'cheapest', 'affordable', 'good', 'great',
  'find', 'looking', 'look', 'need', 'needs', 'want', 'wants', 'show', 'search', 'please',
  'stuff', 'thing', 'things', 'item', 'items', 'place', 'places', 'shop', 'shops', 'store', 'stores', 'local',
  'promo', 'promos', 'coupon', 'coupons', 'price', 'prices', 'pricing', 'percent', 'percentage',
  'anything', 'something', 'available', 'all',
  'discounted', 'discounting', 'recommended', 'popular', 'top',
  // the chatter of a full sentence: "does Lowe's give a military discount", "what's the best hotel", "is there a ..."
  'give', 'gives', 'giving', 'there', 'much', 'many', 'have', 'has', 'got', 'getting', 'gets', 'this', 'that', 'you', 'your',
  'they', 'their', 'we', 'our', 'just', 'would', 'could', 'should', 'when', 'which', 'why', 'if', 'been', 'was', 'were', 'am',
  'im', 'ive', 'dont', 'cant', 'wont', 'isnt', 'arent', 'doesnt', 'didnt', 'whats', 'wheres', 'hows', 'thats', 'theres', 'lets',
  'youre', 'theyre', 'anyone', 'anybody', 'someone', 'somebody', 'everyone', 'everybody', 'about',
  // asking: "tell me about hotels", "do you know any dentist", "can you suggest a gym"
  'tell', 'know', 'knows', 'recommend', 'recommends', 'recommendation', 'recommendations', 'suggest', 'suggests', 'suggestion',
  'suggestions', 'wondering', 'curious',
]);

// The filler words that are about the deal or the kind of business, never a part of what is wanted ("golf discount",
// "military tuition", "museum store"). Next to a name that has the same two words side by side they only put that
// name first. (The others ("best", "great", "our") are more likely part of a name: "Best Western" is just that.)
const DEAL_WORDS = new Set([
  'deal', 'deals', 'discount', 'discounts', 'military', 'off', 'offer', 'offers', 'perk', 'perks', 'sale', 'promo', 'promos',
  'coupon', 'coupons', 'price', 'prices', 'pricing', 'shop', 'shops', 'store', 'stores', 'cheap', 'cheapest', 'affordable',
  'discounted', 'discounting', 'popular', 'recommended',
]);

// What a person says about doing the search rather than about what they want: "buy tires", "where to buy a mattress",
// "information about dental", "a lawyer asap", "save money on hotels". A perk can say them too, so they count as usual
// first; when that finds only a few perks, what was asked for without them follows (see searchDeals).
const REQUEST_WORDS = new Set([
  'buy', 'buying', 'purchase', 'purchasing', 'order', 'ordering', 'shopping', 'sell', 'sells', 'selling', 'online',
  'info', 'information', 'help', 'helping', 'finding', 'list', 'lists', 'asap', 'now', 'today', 'tonight',
  'save', 'saving', 'savings', 'money',
]);
// Fewer perks than this is "only a few": the person has not been shown enough yet.
const FEW_PERKS = 10;

// Words about where, left out of a search made only of filler words.
const NEARBY_WORDS = new Set(['near', 'nearby', 'around', 'local']);

// Words that describe a perk without naming one ("luxury hotels", "low cost dentist", "highly rated"). A deal can
// still name them ("Budget" car rental, "Upscale Furniture Rental"), so they count as usual; they are only set
// aside when no deal has them together with the rest, so the rest still finds something.
const SOFT_WORDS = new Set([
  'budget', 'luxury', 'luxurious', 'upscale', 'fancy', 'nice', 'cool', 'easy', 'quick', 'fast', 'famous', 'trusted',
  'reliable', 'decent', 'reasonable', 'expensive', 'inexpensive', 'economical', 'low', 'lowest', 'cost', 'costs',
  'rated', 'highly', 'reviewed', 'closest', 'nearest', 'trending', 'newest', 'latest', 'lowcost', 'save', 'saving', 'money',
]);
// "top rated hotels", "highly rated gyms": deals do not list star ratings, so the praise is left out. ("rated" on
// its own still counts: "100% rated" is a disability rating.)
const PRAISE = new Set(['top', 'best', 'highly', 'well', 'most', 'higher', 'better', 'good', 'great']);

// What people add beside a store or program name when they are really asking about its deal ("lowes promo code",
// "adidas website", "apple veteran discount"). Used only when nothing was found: if the name is all that is left once
// these (and the filler words) are taken away, the name is searched on its own.
const INFO_WORDS = new Set([
  'website', 'websites', 'site', 'online', 'web', 'hours', 'hour', 'open', 'phone', 'number', 'numbers', 'address',
  'location', 'locations', 'contact', 'email', 'code', 'codes', 'id', 'ids', 'card', 'app', 'program', 'programs',
  'benefit', 'benefits', 'rate', 'rates', 'eligibility', 'eligible', 'qualify', 'requirements', 'requirement', 'how',
  'claim', 'sign', 'up', 'signup', 'apply', 'application', 'verify', 'verification', 'link', 'official', 'veteran',
  'veterans', 'vet', 'vets', 'active', 'duty', 'retiree', 'retirees', 'retired', 'spouse', 'spouses', 'family',
  'families', 'dependent', 'dependents', 'reserve', 'reserves', 'guard', 'member', 'members', 'details', 'info',
  'information', 'accept', 'accepts', 'accepted', 'honor', 'honors', 'honored', 'worth', 'save', 'saving', 'savings',
  'money', 'special', 'specials', 'discounted', 'student', 'students', 'employee', 'employees',
]);

// The filler words a slip can land on ("neer me", "cheep hotels", "luxry hotels"): left out like the word itself.
const FILLER_WORDS = [...STOP_WORDS, ...[...SOFT_WORDS].filter((w) => w.length >= 5)].filter((w) => w.length >= 4);

// ---------------------------------------------------------------------------------------------
// Words and spelling
// ---------------------------------------------------------------------------------------------

export function normalize(s        )         {
  let t = s.toLowerCase();
  if (/[^\x00-\x7f]/.test(t)) t = t.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  // Each rule runs only when its character is there: this is called on every word of every deal.
  if (t.includes("'") || t.includes('\u2019')) t = t.replace(/[\u2019']/g, '');
  if (t.includes('.')) t = t.replace(/\b([a-z])\.(?=[a-z]\b)/g, '$1'); // g.i. -> gi, d.c. -> dc, u.s. -> us
  if (t.includes('&')) t = t.replace(/([a-z0-9])&([a-z0-9])/g, '$1$2').replace(/&/g, ' and '); // at&t -> att, h&r -> hr
  if (t.includes('+')) t = t.replace(/\+/g, ' plus '); // disney+ -> disney plus
  t = t.replace(/[^a-z0-9]+/g, ' ');
  if (t.includes('dd214')) t = t.replace(/\bdd214\b/g, 'dd 214');
  if (t.includes('space a')) t = t.replace(/\bspace a\b/g, 'spacea'); // Space-A flights
  if (t.includes('at t')) t = t.replace(/\bat t\b(?! (?:mobile|shirts?|tees?)\b)/g, 'att'); // AT&T with the & left out ("at t-mobile" is a store)
  if (t.includes(' and ')) t = t.replace(/\b([a-z]{1,2}) and ([a-z])\b|\b([a-z]) and ([a-z]{1,2})\b/g, (_m, a, b, c, d) => (a ?? c) + (b ?? d)); // at & t, h & r block
  return t.trim();
}

function words(s        )           {
  const n = normalize(s);
  return n ? n.split(' ') : [];
}

// Words that end in "s" but aren't plurals.
const STEM_KEEP = new Set(['glasses', 'lens', 'news', 'texas', 'kansas', 'arkansas', 'christmas', 'canvas', 'atlas', 'vegas', 'dallas']);

/** Very light plural folding: coolers -> cooler, glass stays, batteries -> battery. */
export function stem(w        )         {
  if (w.length <= 3 || STEM_KEEP.has(w)) return w;
  if (w.endsWith('ies') && w.length > 4) return w.slice(0, -3) + 'y';
  if (/(ss|us|is)$/.test(w)) return w;
  if (/(ches|shes|xes|sses)$/.test(w)) return w.slice(0, -2);
  if (w.endsWith('s')) return w.slice(0, -1);
  return w;
}

const formsMemo = new Map                  ();
/** Forms to store or look up: "movies" -> movy and movie, so either spelling meets. */
function forms(w        )           {
  let f = formsMemo.get(w);
  if (!f) {
    const s = stem(w);
    f = w.endsWith('ies') && w.length > 4 ? [s, w.slice(0, -1)] : [s];
    formsMemo.set(w, f);
  }
  return f;
}

/** Stemmed words of a name or summary, as " word word ", so a whole phrase can be found. */
function phraseOf(toks          )         {
  const keep = toks.filter((t) => !FUNCTION_WORDS.has(t)).map(stem);
  return keep.length ? ` ${keep.join(' ')} ` : ' ';
}

/** Damerau-Levenshtein distance, stopping early once it passes `max`. */
export function editDistance(a        , b        , max        )         {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const rows             = [];
  for (let i = 0; i <= a.length; i++) {
    rows.push(new Array(b.length + 1).fill(0));
    rows[i][0] = i;
  }
  for (let j = 0; j <= b.length; j++) rows[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    let rowMin = Infinity;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, rows[i - 2][j - 2] + 1);
      rows[i][j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
  }
  return rows[a.length][b.length];
}

const LOOK_ALIKE = ['aeiou', 'sz', 'ck', 'cs', 'dt', 'bp', 'fv'];

/** True when the one letter that differs is one people mix up: a vowel for a vowel, "s" for "z", "c" for "k". */
function soundsAlike(a        , b        )          {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return LOOK_ALIKE.some((set) => set.includes(a[i]) && set.includes(b[i]));
}

// Where each letter sits on the keyboard (each row is shifted a little from the one above).
const KEY_AT = new Map                          ();
['qwertyuiop', 'asdfghjkl', 'zxcvbnm'].forEach((row, r) => {
  [...row].forEach((c, i) => KEY_AT.set(c, [i + [0, 0.25, 0.75][r], r]));
});

/** True when the one letter that differs sits next to the right one on the keyboard: a thumb that slipped ("pljmber"). */
function nextKey(a        , b        )          {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const p = KEY_AT.get(a[i]);
  const q = KEY_AT.get(b[i]);
  return p !== undefined && q !== undefined && (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 <= 1.7;
}

/** What kind of single slip turns `b` into `a` (a is what was typed). */
function slip(a        , b        )                                              {
  let i = 0;
  if (a.length === b.length) {
    while (i < a.length && a[i] === b[i]) i++;
    if (i === a.length) return null;
    if (a[i + 1] === b[i] && a[i] === b[i + 1] && a.slice(i + 2) === b.slice(i + 2)) return 'swap';
    return a.slice(i + 1) === b.slice(i + 1) ? 'sub' : null;
  }
  if (a.length === b.length + 1) {
    while (i < b.length && a[i] === b[i]) i++;
    return a.slice(i + 1) === b.slice(i) ? 'extra' : null;
  }
  if (a.length + 1 === b.length) {
    while (i < a.length && a[i] === b[i]) i++;
    return a.slice(i) === b.slice(i + 1) ? 'missing' : null;
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// What words mean. Plain lists, written the way a person would say them.
// ---------------------------------------------------------------------------------------------

/**
 * Words that mean the same thing to a shopper: any of them finds the others (a bit lower).
 * One group per line, "|" between the ways of saying it. Two or more words are fine
 * ("oil change"). Order never matters, and nothing here is about who pays us.
 */
const SAME_MEANING_GROUPS = `
# ---- shopping and everyday ----
phone | cell | cellphone | cell phone | wireless | smartphone | cellular | phone plan | cell plan | phone service | cell service
tv | television
movie | movies | cinema | theater | theatre | film | movie theater | movie tickets
car | auto | vehicle | automobile
hotel | motel | lodging | inn | suites | accommodation | accommodations | lodge
flight | flights | airline | airfare | plane | airplane | air travel | plane ticket
shoe | shoes | sneaker | sneakers | footwear
clothes | clothing | apparel
restaurant | restaurants | dining | eatery | diner
kid | kids | child | children
baby | infant | newborn
glasses | eyeglasses | eyewear | spectacles
laptop | computer | pc | notebook
mattress | bed | bedding
gym | fitness | workout | exercise | health club | fitness center
school | college | education | tuition | university | degree
job | jobs | career | careers | employment | hiring | job search | job fair
pet | pets | pet owner
dog | dogs | puppy | puppies | canine
cat | cats | kitten | kittens | feline
daycare | childcare | day care | child care | preschool | after school care | cdc | child development center | child development centers
internet | wifi | wi fi | broadband | fiber | home internet
tax preparation | tax prep | tax filing | file taxes | tax return | tax help | tax service | tax software | turbotax | h&r block
counseling | therapy | counselor | therapist | mental health | psychologist | psychiatrist | behavioral health
jewelry | jewellery
moving | move | pcs | relocation | movers | mover | moving company | permanent change of station
headphones | headphone | earbuds | earphones | headset
holiday | holidays | christmas | xmas
hunt | hunting | hunter
kayak | kayaks | canoe | paddleboard
dumbbells | dumbbell | barbell | barbells | kettlebell | kettlebells
wedding | engagement | bridal | bride | groom
stroller | strollers | pram
sunglasses | shades
groceries | grocery | supermarket | grocery store
free | freebie | freebies | complimentary | no cost | no charge | free of charge | gratis
furniture | couch | sofa | sectional | loveseat | recliner
bike | bicycle | bicycles | cycling
camping | campground | campsite | rv park
hiking | hike | hiker | backpacking
fishing | angling | tackle
surf | surfing | surfboard
ski | skiing | snowboard | snowboarding | lift ticket | ski pass | slopes
boat | boating | yacht | sailing
bowling | bowling alley
zoo | zoos | aquarium | aquariums
theme park | amusement park | water park | waterpark
concert | concerts | live music
ice cream | gelato | frozen yogurt | froyo | custard
pizza | pizzeria
coffee | cafe | coffee shop | espresso
bbq | barbecue | barbeque
donut | doughnut
bakery | pastry | pastries
brewery | brewpub | taproom | craft beer | beer
winery | vineyard | wine tasting | wine
flower | flowers | florist | bouquet
perfume | cologne | fragrance | fragrances
makeup | cosmetics
skincare | skin care | facial
nail salon | nails | manicure | pedicure
salon | hair salon | hairstylist | stylist | hairdresser
haircut | hair cut | barber | barbers | barbershop | barber shop | barbering
laundry | laundromat | dry cleaning | dry cleaner | wash and fold
uniform | uniforms | military clothing
watch | watches | timepiece
video game | video games | gaming
book | books | bookstore | ebook | audiobook
photography | photographer | photo studio | portrait
luggage | baggage | suitcase
tutor | tutoring | tutors | homework help | test prep
birthday | birthdays | bday
# ---- health ----
dentist | dental | dentistry | dds | dmd | orthodontist | orthodontic | orthodontics | endodontist | periodontist | oral surgeon | teeth | tooth
optometrist | optician | ophthalmologist | eye doctor | eye exam | eye care | eyecare | vision care | vision | optical
hearing | hearing aid | hearing aids | audiologist | hearing test
chiropractor | chiropractic | chiro | chiropractors
massage | massage therapy | spa | day spa | masseuse | bodywork
acupuncture | acupuncturist | acupressure
physical therapy | physiotherapy | physical therapist | rehab | rehabilitation | sports medicine
ptsd | post traumatic stress | trauma
tbi | traumatic brain injury | brain injury
pharmacy | pharmacies | drugstore | drugstores | drug store
medication | medications | meds
vitamin | supplement | supplements
doctor | physician | clinic | urgent care | primary care
maternity | pregnancy | pregnant | expecting | prenatal | postpartum
martial arts | karate | taekwondo | judo | jiu jitsu | bjj | mma | boxing | kickboxing | muay thai | krav maga | self defense
yoga | pilates | barre
# ---- cars ----
oil change | oil changer | oil changers | lube | lube service | oil service | oil and filter
tire | tyre | tire shop | tire store
mechanic | auto repair | car repair | auto service | automotive repair | vehicle repair
brake | brakes | brake service
car wash | carwash | auto wash | car washes
detailing | car detailing | auto detailing
car rental | rental car | rent a car | car rentals | auto rental | vehicle rental | car hire
car insurance | auto insurance | vehicle insurance
windshield | auto glass | windshield repair
towing | tow truck | roadside assistance | roadside
gas | gasoline | fuel | gas station
motorcycle | motorbike
rv | camper | motorhome | recreational vehicle
truck rental | moving truck | moving van | u haul | uhaul | penske
# ---- home ----
apartment | apartments | apt | multifamily | multi family | rental housing | rental homes
real estate | realtor | realty | real estate agent | home buying | homebuyer | house hunting
mortgage | home loan | va loan | va home loan | refinance | refi | home financing | housing loan
storage | self storage | storage unit | mini storage
plumber | plumbing | plumbers
electrician | electrical contractor
hvac | heating | air conditioning | air conditioner | furnace | heating and cooling | ac repair
roofing | roofer | roofers | roof repair
house cleaning | maid | maids | housekeeping | home cleaning | cleaning service | janitorial
pest control | exterminator | termite | termites
lawn | lawn care | landscaping | landscaper | mowing | yard work
paint | painting | painter
handyman | home repair | contractor | remodeling | renovation | home improvement
solar | solar panels | solar energy
home security | alarm system | security system | burglar alarm
utility | utilities | electric bill | power bill | electricity
computer repair | laptop repair | pc repair | tech support | it support | geek squad
renters insurance | renter insurance | rental insurance | tenant insurance
homeowners insurance | home insurance | homeowner insurance
life insurance | sgli | vgli | life coverage | term life
travel insurance | trip insurance
cabin | cabins | cabin rental | cabin rentals
vacation rental | airbnb | vrbo
# ---- money ----
credit card | credit cards | creditcard
bank | banking | credit union | checking account | savings account | checking
loan | loans | lending | lender | financing
auto loan | car loan | vehicle loan | car financing
student loan | student debt | loan forgiveness
student loan | college loan | education loan | educational loan
identity theft | identity protection | identity monitoring | id theft | credit monitoring | fraud protection | fraud alert | identity restoration | identity fraud
credit report | credit score | credit check
financial planning | financial planner | financial advisor | financial counseling | money management
debt | debt relief | debt help | credit counseling
cpa | accountant | accounting | bookkeeping
tsp | thrift savings plan
invest | investing | investment | brokerage | stocks
scholarship | scholarships | grant | grants
property tax | homestead exemption | tax exemption
legal | lawyer | attorney | legal help | legal aid | legal assistance | legal services | jag | legal office
estate planning | power of attorney | poa | last will and testament | will writing
notary | notary public | notarize
citizenship | naturalization | immigration | uscis
passport | passports | passport photo
driver license | drivers license | dmv
license plate | plates | vehicle registration
# ---- travel ----
vacation | getaway | trip | travel
timeshare | vacation club | vacation ownership | resort club
cruise | cruises | cruiseline | cruising
train | rail | railroad | amtrak
bus | greyhound | bus ticket
rideshare | ride share | uber | lyft | taxi | cab
airport parking | park and fly
national park | national parks | america the beautiful | interagency pass | federal recreation pass | park pass | parks pass
# ---- funeral, family history ----
funeral | funerals | burial | cremation | cemetery | cemeteries | headstone | gravestone | grave | gravesite | casket | urn | mortuary | memorial service | interment | funeral home
genealogy | ancestry | family history | family tree | genealogist | ancestors | familysearch | myheritage
dna test | dna testing | dna kit | ancestrydna | 23andme
# ---- races ----
5k | 5k run | 5k race
10k | 10k run | 10k race
marathon | half marathon | full marathon
triathlon | duathlon
fun run | mud run | obstacle race | obstacle course race | spartan race | tough mudder
race | races | race entry | race registration | road race
# ---- military short forms and families ----
widow | widows | widower | survivor | survivors | surviving | surviving spouse | gold star | goldstar | gold star family | gold star spouse | gold star parent | gold star child | fallen | bereaved
efmp | exceptional family member program | exceptional family member
family member | family members | military family
dependent | dependents | dependant | dependants
spouse | milspouse | mil spouse | military spouse | wife | husband
national guard | guard | guardsman | reserve | reserves | reservist | reservists | guard and reserve | guard reserve
retiree | retirees | retired | retired military | military retiree
disabled | disability | disabilities | service connected | handicapped
servicemember | service member
deploy | deployed | deploying | deployment
va | veterans affairs | department of veterans affairs
scra | servicemembers civil relief act | service members civil relief act | civil relief act
bah | basic allowance for housing | housing allowance
sbp | survivor benefit plan
dic | dependency and indemnity compensation
mwr | morale welfare and recreation | morale welfare recreation
px | bx | nex | mcx | aafes | base exchange | post exchange | navy exchange | marine corps exchange | exchange
commissary | decc | defense commissary agency
spacea | space available
dd 214 | discharge papers | separation papers | dd form 214
rotc | reserve officers training corps | reserve officer training corps
gi bill | gibill | post 911 | post 9 11 | chapter 33 | montgomery gi bill | mgib
voc rehab | vocational rehabilitation | vre | chapter 31
usmc | marine corps | marine
usaf | air force
uscg | coast guard
ussf | space force
aer | army emergency relief
nmcrs | navy marine corps relief society | navy and marine corps relief society
afas | air force aid society
first responder | first responders | emergency responder
resume | resume help | resume writing
homeless | homelessness | shelter | transitional housing | emergency housing | supportive housing | vash | hud vash
food bank | food pantry | pantry | food assistance | food stamps | snap benefits
veterans day | veteran day | vets day
# ---- short names ----
amex | american express
nfcu | navy federal | navy federal credit union
bofa | bank of america
kfc | kentucky fried chicken
bk | burger king
dq | dairy queen
dunkin | dunkin donuts
disney | disneyland | disney world | walt disney world | wdw
ft | fort
st | saint
afb | air force base
`;

/**
 * Needs and everyday phrases that point to words, one way only: "back pain" finds chiropractors,
 * but "chiropractor" doesn't find every back-pain mention. "@xx" means a state ("@ga" = a deal in Georgia).
 * End a line with "@0.6" to count the new words less.
 */
const POINTS_TO = `
back pain | neck pain | sciatica | sore back | joint pain | muscle pain | pain relief | sore muscles | stiff neck > chiropractor | chiropractic | massage | physical therapy | acupuncture
special needs | special need | special education | autism | respite | respite care > efmp | exceptional family member
glasses | eyeglasses | eyewear | spectacles | contacts | contact lenses > optical | optometrist | eye exam | eye care | vision care
prescription | prescriptions | refill | refills > medication | medications | pharmacy | pharmacies | drugstore
medication | medications | meds > pharmacy | pharmacies | drugstore
pharmacy | pharmacies | drugstore | drugstores | drug store > medication | medications | prescription drugs | prescription medication | pharmacist | cvs | walgreens | rite aid
toothache | teeth cleaning | dental cleaning | braces | invisalign | root canal | dentures | tooth pain | cavity | cavities | wisdom teeth | teeth whitening | dental implants | dental implant | dental insurance > dentist | dentistry | dental | orthodontist
checkup | check up | physical exam | annual physical > doctor | clinic | primary care
stress | anxiety | depression | grief > counseling | therapy | mental health
hair > haircut | barber | salon | hairstylist
martial arts | self defense > karate | taekwondo | judo | jiu jitsu | mma | boxing | kickboxing | muay thai | krav maga
tire change | flat tire | tire repair | tire rotation | wheel alignment | alignment > tires | tire shop
car trouble | check engine | breakdown | stranded | dead battery | jump start | jumpstart | locked out | repair shop | tune up | inspection | state inspection > mechanic | auto repair | towing
leak | clogged drain | water heater > plumber | plumbing
bugs | ants | roaches | rodents | mice > pest control | exterminator
moving boxes | packing boxes | packing | moving day | moving out | move out > movers | moving company | moving truck | storage
rent | renting | lease | leasing | landlord > apartment | rental housing
rent | renting > rental | rentals @0.6
cleaning > house cleaning | maid | cleaning service
things to do | activities | attractions | sightseeing | tourist attractions | day trip | family fun | fun > attraction | theme park | zoo | aquarium | museum | tour | tickets | entertainment
kids activities | kid friendly | family friendly > kids | family | zoo | museum | theme park | aquarium
food | eat | eating | hungry | lunch | dinner | breakfast | brunch | meal | meals | snack | snacks | takeout | take out | delivery | dine in | fast food | quick service | drive thru | drive through | qsr > restaurant | dining
babysitter | babysitting | nanny | sitter | childminder > child care | daycare
pet store | pet supplies | pet food > petco | petsmart | chewy
pet boarding | dog boarding | kennel | dog walking | pet sitting | doggy daycare > pet | dog
pet | pets | pet owner > dog | dogs | cat | cats @0.8
dog | dogs | puppy | puppies | canine | cat | cats | kitten | kittens | feline > pet | pets @0.8
veterinarian | veterinary | animal hospital | pet hospital | vet clinic > pet | dog | cat
vet > veterinarian | veterinary @0.7
vet | vets > veteran | veterans @0.8
milspouse | milspouses > spouse | military spouse
tax | taxes > tax preparation | turbotax | h&r block
military health insurance | military health plan | military health care | military medical > tricare
haircut | haircuts | hair cut | barber | barbers | barbershop | barber shop | barbering > great clips | supercuts | sport clips | hair cuttery | cost cutters @0.8
sitter > babysitter
streaming | streaming service > netflix | hulu | disney plus | peacock | paramount plus | spotify | youtube tv
hardware | home improvement | tools > lowes | home depot | ace hardware | harbor freight | menards
auto parts | car parts > autozone | oreilly | advance auto | napa auto parts
car rental | rental car | rent a car | rent car | auto rental | vehicle rental | car hire > hertz | avis | sixt
legal | will | wills > legal assistance | lawyer | attorney
dependent | dependents | dependant | dependants > family member | spouse | child @0.7
race | races | road race | running race | race entry | race registration > 5k | 10k | marathon | half marathon | triathlon | fun run | mud run | obstacle race @0.8
race | races | racing > raceway | speedway | nascar
`;

/**
 * Places that go by another name, or that deals are listed under a nearby town for. One way:
 * the base name finds the towns around it. Both of a base's names are listed (many were renamed
 * back in 2025), because deals may use either.
 */
const PLACE_NAMES = `
fort hood | fort cavazos > fort hood | fort cavazos | killeen | copperas cove | harker heights
fort bragg | fort liberty > fort bragg | fort liberty | fayetteville | spring lake | hope mills | raeford
fort benning | fort moore > fort benning | fort moore | columbus @ga | phenix city
fort gordon | fort eisenhower > fort gordon | fort eisenhower | augusta @ga | grovetown | martinez @ga
fort stewart | hunter army airfield > hinesville | savannah | pooler
fort campbell > clarksville | oak grove | hopkinsville
fort knox > radcliff | elizabethtown | vine grove
fort carson > colorado springs | fountain | security widefield
fort drum > watertown @ny | evans mills
fort sill > lawton
fort riley > junction city | manhattan @ks | ogden @ks
fort leavenworth > leavenworth | lansing @ks
fort leonard wood > waynesville | st robert | saint robert
fort bliss > el paso
fort huachuca > sierra vista
fort irwin > barstow
fort polk | fort johnson > fort polk | fort johnson | leesville
fort rucker | fort novosel > fort rucker | fort novosel | enterprise @al | daleville | ozark @al | dothan
fort lee | fort gregg adams > fort lee | fort gregg adams | petersburg @va | hopewell | colonial heights
fort pickett | fort barfoot > fort pickett | fort barfoot | blackstone @va
fort a p hill | fort ap hill | fort walker > fort ap hill | fort walker | bowling green @va
fort eustis | joint base langley eustis | langley > newport news | hampton @va | fort eustis
fort belvoir > alexandria @va | springfield @va | lorton | woodbridge @va
fort meade > odenton | glen burnie | laurel @md
fort detrick > frederick @md
aberdeen proving ground > aberdeen @md | bel air | havre de grace | edgewood @md
joint base mcguire dix lakehurst | fort dix | jbmdl > wrightstown | lakehurst | trenton @nj
fort wainwright | eielson > fairbanks | north pole
jber | joint base elmendorf richardson | elmendorf | fort richardson > anchorage | eagle river
schofield barracks | fort shafter | tripler | pearl harbor | hickam | joint base pearl harbor hickam | jbphh | oahu > honolulu | aiea | pearl city | wahiawa | kaneohe | kapolei
fort lewis | joint base lewis mcchord | jblm | mcchord > tacoma | lakewood @wa | dupont | steilacoom | lacey | olympia @wa
camp pendleton > oceanside | carlsbad | san clemente | fallbrook | vista @ca
twentynine palms | 29 palms > twentynine palms | joshua tree | yucca valley
miramar | mcas miramar > san diego | mira mesa | scripps ranch
naval base san diego | naval base point loma | naval base coronado | north island > san diego | coronado | chula vista | national city | imperial beach
camp lejeune | new river > camp lejeune | jacksonville @nc | swansboro | hubert | richlands | sneads ferry
cherry point | mcas cherry point > havelock | new bern | cherry point
quantico > quantico | stafford @va | dumfries | triangle @va | woodbridge @va | fredericksburg
parris island | mcas beaufort > beaufort @sc | port royal | burton @sc | parris island
naval station norfolk | hampton roads | tidewater | 757 > norfolk | virginia beach | chesapeake @va | portsmouth @va | hampton @va | newport news | suffolk @va
little creek | fort story | joint expeditionary base little creek fort story | oceana | nas oceana > virginia beach
nas jax | naval air station jacksonville | mayport | jax > jacksonville @fl | orange park | jacksonville beach
kings bay > st marys | kingsland
nas pensacola | naval air station pensacola > pensacola | gulf breeze | milton @fl | perdido
eglin | hurlburt field | eglin afb > fort walton beach | niceville | destin | crestview | navarre | shalimar | valparaiso @fl
tyndall > panama city | panama city beach | lynn haven | callaway
macdill > tampa | st petersburg | clearwater
patrick sfb | patrick space force base | cape canaveral | kennedy space center > cocoa beach | melbourne @fl | satellite beach | titusville | cape canaveral | merritt island
moody afb > valdosta
robins afb > warner robins | macon
shaw afb > sumter @sc
joint base charleston | charleston afb | naval weapons station charleston > north charleston | charleston @sc | goose creek | summerville @sc
seymour johnson > goldsboro
maxwell afb | maxwell gunter > montgomery @al
keesler afb > biloxi | gulfport | ocean springs
barksdale afb > bossier city | shreveport
little rock afb > jacksonville @ar | sherwood @ar | north little rock | little rock
tinker afb > midwest city | oklahoma city | del city | moore @ok
vance afb > enid
sheppard afb > wichita falls
dyess afb > abilene @tx
goodfellow afb > san angelo
laughlin afb > del rio
joint base san antonio | jbsa | lackland | randolph afb | fort sam houston > san antonio | universal city | schertz | converse @tx
whiteman afb > knob noster | warrensburg
offutt afb > bellevue @ne | omaha | papillion
scott afb > belleville @il | o fallon @il | shiloh @il
wright patterson afb | wpafb > dayton | fairborn | beavercreek
minot afb > minot
grand forks afb > grand forks
ellsworth afb > rapid city | box elder @sd
f e warren afb | warren afb > cheyenne
malmstrom afb > great falls
hill afb > ogden @ut | layton | clearfield @ut | roy @ut | salt lake city
mountain home afb > mountain home @id
fairchild afb > spokane | airway heights | cheney @wa
nellis afb | creech afb > las vegas | north las vegas | henderson @nv
luke afb > glendale @az | phoenix | peoria @az | surprise @az
davis monthan afb > tucson
kirtland afb > albuquerque
holloman afb > alamogordo
cannon afb > clovis @nm
peterson afb | peterson sfb | schriever | cheyenne mountain | air force academy | usafa > colorado springs
buckley sfb | buckley afb > aurora @co | denver
travis afb > fairfield @ca | vacaville | suisun city
beale afb > marysville @ca | yuba city
edwards afb > lancaster @ca | palmdale | rosamond
vandenberg > lompoc | santa maria
naval station great lakes | great lakes > north chicago | waukegan | lake forest @il
naval station newport > newport @ri | middletown @ri | portsmouth @ri
naval submarine base new london | groton > groton | new london | mystic
portsmouth naval shipyard | kittery > kittery | portsmouth @nh
nas whidbey island | whidbey island > oak harbor | coupeville
puget sound naval shipyard | naval base kitsap | bangor > bremerton | silverdale | poulsbo | port orchard
naval station everett > everett @wa | marysville @wa
nas lemoore > lemoore | hanford
naval base ventura county | point mugu | port hueneme > oxnard | port hueneme | camarillo | ventura
china lake > ridgecrest
nyc | new york city | big apple > new york city | new york ny | manhattan | brooklyn | queens | bronx | staten island | long island city
la | l a > los angeles | hollywood | santa monica | pasadena | burbank | long beach
sf | san fran | frisco > san francisco
bay area | silicon valley > san francisco | oakland | san jose | berkeley | alameda | palo alto | fremont | hayward | sunnyvale | santa clara | vallejo
philly > philadelphia
vegas | sin city > las vegas
nola > new orleans
atl > atlanta
okc > oklahoma city
dfw | metroplex > dallas | fort worth | arlington @tx | plano | irving | grand prairie
pdx > portland @or
abq > albuquerque
slc > salt lake city
kc > kansas city
stl > st louis | saint louis
sac > sacramento
sd > san diego
tampa bay > tampa | st petersburg | clearwater
twin cities > minneapolis | st paul | saint paul
inland empire > riverside @ca | san bernardino | temecula | fontana
orange county > anaheim | irvine | santa ana | huntington beach | newport beach | costa mesa
`;

/** States: code, how often the code is also an everyday word (A: never, B: sometimes, C: often), then names. */
const STATE_LIST = `
AL B Alabama
AK A Alaska
AZ A Arizona
AR B Arkansas
CA A California
CO B Colorado
CT A Connecticut
DE B Delaware
DC A District of Columbia ; Washington DC
FL A Florida
GA A Georgia
HI B Hawaii
ID C Idaho
IL A Illinois
IN C Indiana
IA A Iowa
KS A Kansas
KY A Kentucky
LA B Louisiana
ME C Maine
MD B Maryland
MA B Massachusetts
MI B Michigan
MN A Minnesota
MS B Mississippi
MO B Missouri
MT B Montana
NE A Nebraska
NV A Nevada
NH A New Hampshire
NJ A New Jersey
NM A New Mexico
NY A New York
NC A North Carolina
ND A North Dakota
OH B Ohio
OK B Oklahoma
OR C Oregon
PA B Pennsylvania
RI A Rhode Island
SC A South Carolina
SD B South Dakota
TN A Tennessee
TX A Texas
UT A Utah
VT A Vermont
VA C Virginia
WA A Washington State
WV A West Virginia
WI B Wisconsin
WY A Wyoming
PR B Puerto Rico
GU B Guam
VI B Virgin Islands
`;

/** What people call a state when they type fast ("cali", "penn"). Code first, then the short names. */
const STATE_ALIASES = `
CA cali calif
FL fla
PA penn penna
TN tenn
WI wisc
MN minn
OK okla
AZ ariz
`;

/**
 * Words that stand for a whole category. "restaurant" finds every deal in "Food and Restaurants", but
 * "shoes" doesn't find every deal in "Clothing and Shoes" (a clothing store isn't a shoe store).
 */
const CATEGORY_TOPIC_WORDS                           = {
  'Food and Restaurants': ['food', 'restaurant'],
  'Theme Parks and Attractions': ['attraction'],
  'Career and Jobs': ['career', 'job'],
  'Baby and Kids': ['baby', 'kid'],
  'Moving and Storage': ['moving', 'storage'],
  'Phone and Internet': ['phone', 'internet'],
  'Sports and Event Tickets': ['ticket'],
  'Clothing and Shoes': ['clothing'],
};

/** Only used to suggest categories when nothing matches. Never used to pick results. */
const CATEGORY_HINTS                           = {
  Home: ['furniture', 'couch', 'sofa', 'decor', 'kitchen', 'appliance', 'appliances', 'tools', 'garden', 'bedding', 'grill', 'lamp', 'rug', 'vacuum', 'lawn', 'apartment', 'apartments', 'rent', 'lease', 'landlord', 'real estate', 'realtor', 'plumber', 'roofing', 'hvac', 'house cleaning', 'pest control', 'landscaping', 'solar', 'paint', 'flooring', 'handyman', 'home improvement', 'home security'],
  'Clothing and Shoes': ['clothes', 'clothing', 'shirt', 'dress', 'jacket', 'hat', 'pants', 'shoes', 'boots', 'sneakers', 'pajamas', 'swimsuit', 'uniform'],
  'Jewelry and Watches': ['jewelry', 'ring', 'necklace', 'earrings', 'bracelet', 'watch', 'diamond', 'wedding', 'engagement'],
  Retail: ['gift', 'groceries', 'makeup', 'crafts', 'office', 'school supplies', 'luggage', 'shopping', 'store', 'flowers', 'florist', 'books'],
  'Baby and Kids': ['baby', 'toys', 'toy', 'stroller', 'crib', 'diapers', 'formula', 'kids', 'newborn', 'nursery', 'maternity'],
  'Child Care and Family': ['childcare', 'daycare', 'babysitter', 'nanny', 'tutor', 'camp', 'family', 'kids', 'efmp', 'special needs', 'respite', 'autism', 'gold star', 'spouse', 'milspouse'],
  Electronics: ['tv', 'laptop', 'tablet', 'camera', 'headphones', 'speaker', 'console', 'gaming', 'printer', 'computer', 'drone', 'video games'],
  'Outdoors and Fitness': ['camping', 'fishing', 'hiking', 'bike', 'bicycle', 'golf', 'gym', 'yoga', 'running', 'kayak', 'tent', 'ski', 'surf', 'hunting', 'weights', 'marathon', '5k', '10k', 'race', 'races', 'triathlon', 'martial arts', 'jiu jitsu', 'karate', 'crossfit', 'pilates', 'boxing'],
  Travel: ['flight', 'hotel', 'cruise', 'vacation', 'rental', 'trip', 'luggage', 'airport', 'resort', 'train', 'bus', 'timeshare', 'vacation club', 'car rental', 'vacation rental', 'airbnb', 'cabin'],
  'Theme Parks and Attractions': ['theme', 'park', 'amusement', 'rides', 'museum', 'zoo', 'aquarium', 'waterpark', 'tour'],
  'Sports and Event Tickets': ['tickets', 'football', 'baseball', 'basketball', 'hockey', 'soccer', 'concert', 'game', 'nfl', 'nba', 'mlb', 'nhl', 'race', 'marathon'],
  Entertainment: ['movie', 'streaming', 'music', 'games', 'bowling', 'arcade', 'theater', 'netflix', 'show'],
  'Food and Restaurants': ['food', 'pizza', 'burger', 'coffee', 'lunch', 'dinner', 'breakfast', 'restaurant', 'tacos', 'wings', 'snacks', 'bakery', 'ice cream', 'bbq', 'donut'],
  Auto: ['car', 'truck', 'tires', 'oil change', 'repair', 'motorcycle', 'parts', 'battery', 'wash', 'brakes', 'mechanic', 'car wash', 'towing', 'roadside', 'auto repair', 'car insurance'],
  Health: ['glasses', 'contacts', 'dental', 'dentist', 'orthodontist', 'braces', 'vitamins', 'skincare', 'doctor', 'pharmacy', 'therapy', 'vision', 'hearing', 'ptsd', 'medical', 'optometrist', 'eye exam', 'chiropractor', 'massage', 'acupuncture', 'physical therapy', 'mental health', 'counseling', 'efmp', 'special needs', 'autism', 'urgent care', 'hearing aid'],
  'Phone and Internet': ['phone', 'cell', 'internet', 'wifi', 'cable', 'plan', 'carrier'],
  'Money and Insurance': ['insurance', 'bank', 'tax', 'taxes', 'credit', 'budget', 'finance', 'investing', 'credit card', 'loan', 'mortgage', 'identity theft', 'identity protection', 'credit monitoring', 'credit report', 'life insurance', 'car insurance', 'renters insurance', 'funeral', 'burial', 'cremation', 'cemetery'],
  'Aid and Grants': ['emergency', 'loan', 'grant', 'help', 'rent', 'bills', 'disaster', 'gold star', 'homeless'],
  'Education and Scholarships': ['scholarship', 'college', 'school', 'tuition', 'degree', 'class', 'gi', 'course', 'tutor', 'gi bill'],
  'Career and Jobs': ['job', 'jobs', 'career', 'resume', 'hiring', 'license', 'certification'],
  'Deployment Support': ['deployment', 'deployed', 'care', 'package', 'letters', 'support'],
  'Moving and Storage': ['moving', 'storage', 'pcs', 'movers', 'boxes'],
  'Government Benefits': ['legal', 'lawyer', 'lease', 'scra', 'benefits', 'commissary', 'funeral', 'burial', 'cemetery', 'license plate', 'property tax', 'gold star', 'va loan'],
  Pets: ['pet', 'dog', 'cat', 'puppy', 'kitten', 'veterinarian'],
};

// ---------------------------------------------------------------------------------------------
// The lists above, read once into lookups
// ---------------------------------------------------------------------------------------------

                                           // all of these words (or "@xx" states), counted at f
                                                               
               
                                                                          
                    
                                                                                        
                                                                    
                                                                                                                             
                                                                                                                   
                                                       
                                                      
                                                                                                                   
                                                                                                                                          
                              
  

let tablesMemo                = null;

function tables()         {
  if (tablesMemo) return tablesMemo;
  const info = new Map              ();
  const known = new Set        ();
  const stateByName = new Map                ();
  const stateKeys = new Map                  ();
  const stateWords = new Map                    ();
  const tier = new Map                ();
  const curatedSet = new Set        ();
  let maxPhrase = 2;

  const rows = (src        ) => src.split('\n').map((l) => l.trim()).filter((l) => l && l[0] !== '#');
  const parse = (member        )           =>
    member
      .split(/\s+/)
      .filter(Boolean)
      .flatMap((p) => (p[0] === '@' ? [p.toLowerCase()] : words(p)));
  const keyOf = (toks          ) => toks.map((t) => (t[0] === '@' ? t : stem(t))).join(' ');
  const keysFor = (toks          ) => (toks.length === 1 && toks[0][0] !== '@' ? forms(toks[0]) : [keyOf(toks)]);
  const ensure = (key        )       => {
    let i = info.get(key);
    if (!i) info.set(key, (i = { alts: [], states: [] }));
    return i;
  };
  const altWords = (toks          ) => toks.filter((t) => t[0] === '@' || !FUNCTION_WORDS.has(t));
  const addAlt = (key        , words          , f        ) => {
    if (!words.length || keyOf(words) === key) return;
    const i = ensure(key);
    const sig = words.join(' ');
    if (!i.alts.some((a) => a.words.join(' ') === sig)) i.alts.push({ words, f });
  };
  const noteWords = (toks          ) => {
    for (const t of toks) {
      if (t[0] === '@') continue;
      known.add(stem(t));
      if (t.length >= 4 && !/\d/.test(t)) curatedSet.add(stem(t));
    }
    if (toks.length > maxPhrase) maxPhrase = toks.length;
  };

  for (const line of rows(SAME_MEANING_GROUPS)) {
    const members = line.split('|').map(parse).filter((m) => m.length);
    members.forEach((m, a) => {
      noteWords(m);
      for (const key of keysFor(m)) {
        ensure(key);
        members.forEach((o, b) => {
          if (a !== b) addAlt(key, altWords(o), SAME_MEANING);
        });
      }
    });
  }

  const placeLines = new Set(rows(PLACE_NAMES));
  for (const line of [...rows(POINTS_TO), ...rows(PLACE_NAMES)]) {
    const [left, rest] = line.split('>');
    if (rest === undefined) continue;
    let f = placeLines.has(line) ? NEARBY_PLACE : RELATED_NEED;
    let right = rest;
    const fm = right.match(/@(\d(?:\.\d+)?)\s*$/);
    if (fm && fm.index !== undefined) {
      f = parseFloat(fm[1]);
      right = right.slice(0, fm.index);
    }
    const sources = left.split('|').map(parse).filter((m) => m.length);
    const targets = right.split('|').map(parse).filter((m) => m.length);
    for (const s of sources) {
      noteWords(s);
      for (const key of keysFor(s)) {
        if (placeLines.has(line)) ensure(key).place = true;
        for (const t of targets) addAlt(key, altWords(t), f);
      }
    }
    for (const t of targets) noteWords(t);
  }

  for (const line of rows(STATE_LIST)) {
    const m = line.match(/^([A-Z]{2}) ([ABC]) (.+)$/);
    if (!m) continue;
    const code = m[1].toLowerCase();
    tier.set(code, m[2]);
    const names = m[3].split(';').map((n) => n.trim());
    names.forEach((name) => {
      const toks = words(name);
      noteWords(toks);
      const key = keyOf(toks);
      ensure(key).states.push(code);
      // "washington" alone could be the state or the city, so only the longer names are read from deal text.
      stateByName.set(key, code);
      stateKeys.set(code, [...(stateKeys.get(code) ?? []), phraseOf(toks).trim()]);
      stateWords.set(code, [...(stateWords.get(code) ?? []), toks.filter((x) => !FUNCTION_WORDS.has(x))]);
    });
  }
  // Short names people type for a state. Used for searching only, never to read a deal's text.
  for (const line of rows(STATE_ALIASES)) {
    const [code, ...names] = line.split(/\s+/);
    for (const name of names) ensure(keyOf(words(name))).states.push(code.toLowerCase());
  }
  stateByName.set('washington dc', 'dc');
  stateKeys.set('wa', [...(stateKeys.get('wa') ?? []), 'washington']);
  ensure('washington').states.push('wa', 'dc');
  ensure('carolina').states.push('nc', 'sc');
  ensure('dakota').states.push('nd', 'sd');
  ensure('jersey').states.push('nj');
  ensure('hampshire').states.push('nh');
  ensure('mexico').states.push('nm');
  ensure('washington dc').states.push('dc');

  const curated = new Map                  ();
  for (const w of curatedSet) {
    const list = curated.get(w[0]) ?? [];
    list.push(w);
    curated.set(w[0], list);
  }

  const hints                       = Object.entries(CATEGORY_HINTS).map(([cat, hs]) => [cat, hs.map((h) => keyOf(words(h)))]);
  const stateStarts = new Set([...stateByName.keys()].map((k) => k.split(' ')[0]));
  const listed = new Map                  ();
  for (const w of known) {
    if (w.length < 3 || /\d/.test(w) || w[0] === '@') continue;
    const list = listed.get(w[0]) ?? [];
    list.push(w);
    listed.set(w[0], list);
  }
  tablesMemo = { info, maxPhrase, stateByName, stateStarts, stateKeys, stateWords, tier, known, curated, listed, hints };
  return tablesMemo;
}

// ---------------------------------------------------------------------------------------------
// Building the index
// ---------------------------------------------------------------------------------------------

// Names that run a trade into a person's name or handle ("Josedabarber", "baddpizza").
const NAME_ENDINGS = ['barber', 'barbershop', 'pizza', 'salon', 'massage', 'yoga', 'fitness', 'coffee', 'bakery', 'chiropractic'];

const ZIP_ADDRESS = /([A-Z][A-Za-z.'’-]+(?: [A-Z][A-Za-z.'’-]+){0,2}),\s*([A-Z]{2})\s+\d{5}/g;
const CITY_STATE = /([A-Z][a-z][A-Za-z.'’-]*(?: [A-Z][a-z][A-Za-z.'’-]*){0,2}),\s*([A-Z]{2})\b/g;
// Two or more state codes in a row: "MD, DE, GA and VA".
const STATE_LIST_IN_TEXT = /\b[A-Z]{2}(?:(?:,\s*|\s+and\s+|\s*&\s*|,\s*and\s+)[A-Z]{2}\b)+/g;
const CITY_CODE_NAME = /\b[A-Z][a-z]{2,}\s+([A-Z]{2})\b/g;
// Words in front of a city in an address that aren't part of its name ("123 Main St Killeen, TX").
const ROAD_WORDS = new Set(['st', 'street', 'ave', 'avenue', 'rd', 'road', 'blvd', 'boulevard', 'dr', 'drive', 'ln', 'lane', 'way', 'pkwy', 'parkway', 'hwy', 'highway', 'ct', 'court', 'cir', 'circle', 'plaza', 'pl', 'place', 'suite', 'ste', 'unit', 'fl', 'floor', 'bldg', 'building', 'sq', 'square', 'trl', 'trail', 'pike']);

/** The name before ":", " (" or " - ": "Texas: free tuition" -> "Texas". */
function coreOf(name        )         {
  const m = name.match(/^(.*?)(?::|\s\(|\s[-–|]\s)/);
  const core = (m ? m[1] : name).trim();
  return core || name;
}

/** Which states a deal is in, and which towns (read from addresses in its text). */
function placesOf(d                , T        , nameToks          , sumToks          , core        )                                          {
  const codes = new Set        ();
  const towns           = [];
  const nationwide = d.scope === 'Nationwide';
  const valid = (c        ) => T.tier.has(c.toLowerCase());

  // A state named in the deal's name or summary ("Texas: ...", "... in Georgia").
  const scanNames = (toks          ) => {
    for (let i = 0; i < toks.length; i++) {
      const first = stem(toks[i]);
      if (!T.stateStarts.has(first)) continue;
      for (let len = Math.min(3, toks.length - i); len >= 1; len--) {
        const code = T.stateByName.get(len === 1 ? first : keyOf3(toks.slice(i, i + len)));
        if (code) {
          codes.add(code);
          i += len - 1;
          break;
        }
      }
    }
  };
  const coreKey = keyOf3(words(core));
  const coreState = T.stateByName.get(coreKey) ?? (coreKey === 'washington' ? 'wa' : undefined);
  if (coreState) codes.add(coreState);
  if (!nationwide) scanNames(nameToks);
  scanNames(sumToks);

  // "(Austin, TX)" in the name says where it is, even for a deal anyone can use.
  for (const m of d.name.matchAll(CITY_STATE)) if (valid(m[2])) codes.add(m[2].toLowerCase());
  // "(AL, GA, SC and TN)": a list of states.
  for (const m of `${d.name} ${d.summary}`.matchAll(STATE_LIST_IN_TEXT)) {
    for (const c of m[0].match(/[A-Z]{2}/g) ?? []) if (valid(c)) codes.add(c.toLowerCase());
  }
  if (!nationwide) {
    for (const m of d.name.matchAll(CITY_CODE_NAME)) if (T.tier.get(m[1].toLowerCase()) === 'A') codes.add(m[1].toLowerCase());
    for (const m of d.summary.matchAll(CITY_STATE)) if (valid(m[2])) codes.add(m[2].toLowerCase());
    const fine = `${d.details} ${d.howToClaim} ${d.notes ?? ''}`;
    for (const m of fine.matchAll(ZIP_ADDRESS)) {
      if (!valid(m[2])) continue;
      codes.add(m[2].toLowerCase());
      const ws = words(m[1]);
      let from = 0;
      ws.forEach((w, i) => {
        if (ROAD_WORDS.has(w)) from = i + 1;
      });
      for (const w of ws.slice(from)) if (w.length > 1) towns.push(w);
    }
  }
  return { codes, towns };
}

function keyOf3(toks          )         {
  return toks.map(stem).join(' ');
}

export function buildIndex(deals                  )              {
  const T = tables();
  const n = deals.length;
                                                                                           
  const entries = new Map               ();
  const add = (key        , i        , weight        , surf         ) => {
    let e = entries.get(key);
    if (!e) entries.set(key, (e = { ids: [], w: [], last: -1, surf: '', strong: false }));
    if (e.last === i) {
      const k = e.w.length - 1;
      if (weight > e.w[k]) e.w[k] = weight;
    } else {
      e.ids.push(i);
      e.w.push(weight);
      e.last = i;
    }
    if (surf !== undefined && (!e.surf || (weight >= W.keyword && !e.strong))) {
      e.surf = surf;
      e.strong = weight >= W.keyword;
    }
  };
  const addWords = (toks          , i        , weight        ) => {
    for (const t of toks) {
      if (FUNCTION_WORDS.has(t)) continue;
      const fs = forms(t);
      for (let k = 0; k < fs.length; k++) add(fs[k], i, weight, t);
    }
  };
  // Joined words so "bootbarn", "tmobile" or "carwash" find "Boot Barn", "T-Mobile" and "Car Wash". Little words
  // ("and", "for") are left out of the pairs, so "veterans and" is never a joined word and "Barnes & Noble" is
  // "barnesnoble"; the whole name is also joined as written ("chickfila" for "Chick-fil-A", "bankofamerica").
  const addJoins = (toks          , i        , weight        , limit        ) => {
    const real = toks.filter((t) => !FUNCTION_WORDS.has(t));
    const last = Math.min(real.length - 1, limit);
    for (let a = 0; a < last; a++) add(`_${real[a]}${real[a + 1]}`, i, weight);
    for (const list of toks.length === real.length ? [toks] : [real, toks]) {
      if (list.length >= 3 && list.length <= 4) add(`_${list.join('')}`, i, weight);
      else if (list.length > 4) add(`_${list.slice(0, 3).join('')}`, i, weight);
    }
  };

  const dealIds           = new Array(n);
  const nameStem           = new Array(n);
  const coreStem           = new Array(n);
  const sumStem           = new Array(n);
  const nameWordCount = new Int32Array(n);
  const categories = new Set        ();

  for (let i = 0; i < n; i++) {
    const d = deals[i];
    dealIds[i] = d.id;
    categories.add(d.category);

    const nameToks = words(d.name);
    const core = coreOf(d.name);
    const coreToks = core === d.name ? nameToks : words(core);
    addWords(nameToks, i, W.name);
    for (const t of nameToks) {
      if (t.length < 8) continue;
      for (const e of NAME_ENDINGS) if (t.length >= e.length + 3 && t.endsWith(e)) addWords([e], i, W.name);
    }
    addJoins(nameToks, i, W.name, 5);
    if (coreToks !== nameToks) addJoins(coreToks, i, W.name, 5); // "Bank of America (military benefits)" is also "bankofamerica"
    // Also "bj" for "BJ's", in case someone types the name without the s.
    if (/[’']/.test(d.name)) addWords(words(d.name.replace(/[’']/g, ' ')), i, W.name);
    for (const k of d.keywords) {
      const kt = words(k);
      addWords(kt, i, W.keyword);
      addJoins(kt, i, W.keyword, 3);
    }
    for (const a of d.audience) addWords(words(a), i, W.audience);
    const topic = CATEGORY_TOPIC_WORDS[d.category];
    if (topic) {
      // "Food and Restaurants": every deal in it is a restaurant or food deal, so either word finds all of them.
      const ct = words(d.category);
      addWords(ct.filter((x) => topic.includes(stem(x))), i, W.category);
      addWords(ct.filter((x) => !topic.includes(stem(x))), i, W.categoryPart);
    } else addWords(words(d.category), i, / and /i.test(d.category) ? W.categoryPart : W.category);
    const sumToks = words(d.summary);
    addWords(sumToks, i, W.summary);
    addWords(words(`${d.details} ${d.howToClaim} ${d.notes ?? ''}`), i, W.body);

    const { codes, towns } = placesOf(d, T, nameToks, sumToks, core);
    for (const c of codes) add(`@${c}`, i, W.place);
    for (const t of towns) for (const f of forms(t)) add(f, i, W.place, t);

    nameStem[i] = phraseOf(nameToks);
    coreStem[i] = phraseOf(coreToks).trim();
    sumStem[i] = phraseOf(sumToks);
    nameWordCount[i] = nameToks.length;
  }

  // Flatten into typed arrays: far less memory than a Map of Maps.
  const slots = new Map                ();
  let total = 0;
  for (const [key, e] of entries) {
    slots.set(key, slots.size);
    total += e.ids.length;
  }
  const start = new Int32Array(slots.size + 1);
  const ids = new Int32Array(total);
  const w = new Uint8Array(total);
  const maxW = new Uint8Array(slots.size);
  const surface = new Map                ();
  let p = 0;
  let s = 0;
  const vocab           = [];
  for (const [key, e] of entries) {
    start[s] = p;
    let mx = 0;
    for (let k = 0; k < e.ids.length; k++) {
      ids[p] = e.ids[k];
      w[p] = e.w[k];
      if (e.w[k] > mx) mx = e.w[k];
      p++;
    }
    maxW[s] = mx;
    if (e.surf) surface.set(key, e.surf);
    if (key[0] !== '_' && key[0] !== '@') vocab.push(key);
    s++;
  }
  start[s] = p;
  vocab.sort();

  // A misspelling may be fixed toward names, keywords, and everyday words that many deals use.
  const targets = new Map                  ();
  for (const v of vocab) {
    if (v.length < 3 || /\d/.test(v)) continue;
    const slot = slots.get(v) ?? 0;
    const df = start[slot + 1] - start[slot];
    if (v.length === 3 ? df >= 30 : maxW[slot] >= W.keyword || (df >= 6 && maxW[slot] >= W.summary)) {
      const list = targets.get(v[0]) ?? [];
      list.push(v);
      targets.set(v[0], list);
    }
  }

  // Among equal matches, a deal anyone can use comes before one for a single area, then short names, then A to Z.
  const reach = (d                ) => (d.scope === 'Nationwide' ? 0 : d.scope === 'Local' ? 2 : 1);
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => {
    const ra = reach(deals[a]);
    const rb = reach(deals[b]);
    if (ra !== rb) return ra - rb;
    if (nameWordCount[a] !== nameWordCount[b]) return nameWordCount[a] - nameWordCount[b];
    if (nameStem[a] !== nameStem[b]) return nameStem[a] < nameStem[b] ? -1 : 1;
    return a - b;
  });
  const tie = new Int32Array(n);
  order.forEach((deal, rank) => {
    tie[deal] = rank;
  });
  // Searching a place ("vegas", "fort hood"): the deals in that area first, then the ones for a wider area.
  const here = (d                ) => (d.scope === 'Local' ? 0 : d.scope === 'Nationwide' ? 2 : 1);
  const tieLocal = new Int32Array(n);
  Array.from({ length: n }, (_, i) => i)
    .sort((a, b) => here(deals[a]) - here(deals[b]) || tie[a] - tie[b])
    .forEach((deal, rank) => {
      tieLocal[deal] = rank;
    });

  return {
    size: n,
    dealIds,
    slots,
    start,
    ids,
    w,
    maxW,
    vocab,
    targets,
    surface,
    nameStem,
    coreStem,
    sumStem,
    tie,
    tieLocal,
    categories: [...categories],
  };
}

// ---------------------------------------------------------------------------------------------
// Searching
// ---------------------------------------------------------------------------------------------

/** One thing the person typed (a word, or a few words that go together) and every way a deal can match it. */
             
                
                                                  
                                                                                                                 
                                                                                                           
                                                                                       
                                                                                                        
                                                                                                       
                                                                                                                        
  

function dfOf(index             , key        )         {
  const s = index.slots.get(key);
  return s === undefined ? 0 : index.start[s + 1] - index.start[s];
}

function newUnit(typed        , toks          )       {
  return { typed, toks, simple: [], multi: [], states: [] };
}

/** Everything else a word or phrase means (see the lists above), counted at `scale` of its usual value. */
function addMeanings(unit      , T        , keys          , scale        )       {
  for (const key of keys) {
    const info = T.info.get(key);
    if (!info) continue;
    if (info.place || info.states.length) unit.place = true;
    for (const alt of info.alts) {
      if (alt.words.length === 1) {
        for (const k of alt.words[0][0] === '@' ? [alt.words[0]] : forms(alt.words[0])) unit.simple.push([k, alt.f * scale]);
      } else {
        unit.multi.push({ keys: alt.words.map((x) => (x[0] === '@' ? [x] : forms(x))), f: alt.f * scale });
      }
    }
    for (const code of info.states) addState(unit, T, code, scale, true);
  }
}

/** "tx", "Texas" and the deals tagged Texas all mean the same place. */
function addState(unit      , T        , code        , scale        , byName         )       {
  unit.place = true;
  unit.simple.push([`@${code}`, scale]);
  if (!unit.states.includes(code)) unit.states.push(code);
  if (byName) {
    if (T.tier.get(code) === 'A') unit.simple.push([code, scale]);
    return;
  }
  for (const ws of T.stateWords.get(code) ?? []) {
    if (ws.length === 1) for (const f of forms(ws[0])) unit.simple.push([f, scale]);
    else if (ws.length > 1) unit.multi.push({ keys: ws.map((x) => forms(x)), f: scale });
  }
}

/** Several typed words that the lists above know as one thing ("gold star", "oil change", "new york"). */
function phraseUnit(T        , toks          , key        )       {
  const unit = newUnit(toks.join(' '), toks);
  // The words as typed ("l a" for Los Angeles has only one real word, and one word alone would match far too much).
  const real = toks.filter((t) => !FUNCTION_WORDS.has(t));
  if (real.length >= 2) unit.multi.push({ keys: real.map((t) => forms(t)), f: 1 });
  addMeanings(unit, T, [key], 1);
  return unit;
}

/** True when some deal's name (the part before a ":" or "(") has these two words side by side: "att military" is not
 *  a name just because one deal is called "AT&T (military cancel or hold)". */
function pairIsInName(index             , key        , a        , b        )          {
  const slot = index.slots.get(key);
  if (slot === undefined) return false;
  const phrase = ` ${stem(a)} ${stem(b)} `;
  for (let k = index.start[slot], e = index.start[slot + 1]; k < e; k++) if (` ${index.coreStem[index.ids[k]]} `.includes(phrase)) return true;
  return false;
}

/** "wal mart", "t mobile", "sea world", "best western": two typed words that the deals write as one word or as a name. */
function joinUnit(index             , T        , a        , b        , wide         )              {
  const joined = a + b;
  const jk = `_${joined}`;
  const own = forms(joined).filter((f) => index.slots.has(f));
  // A single letter ("t mobile") or a filler word ("best western", "discount tire") would be dropped from the
  // search, so for those the pair is looked up as a name. Two ordinary words that a name happens to have side by
  // side ("veterans families") are searched as two words, so they find the same deals as "veterans and families".
  const odd = [a, b].some((t) => (t.length < 2 && !/\d/.test(t)) || STOP_WORDS.has(t));
  const byName = odd && pairIsInName(index, jk, a, b);
  // (Typed as a plural, "discount tires" is the name "Discount Tire" too.)
  const jks = `_${stem(a)}${stem(b)}`;
  const named = byName || (odd && jks !== jk && pairIsInName(index, jks, a, b));
  // "50% off" is a number and the word "off" together, whether or not a deal is named that.
  const numberOff = b === 'off' && /^\d+$/.test(a);
  if (!byName && !numberOff && !own.length) return null;
  const unit = newUnit(`${a} ${b}`, [a, b]);
  if (byName) unit.simple.push([jk, 1]);
  for (const f of own) unit.simple.push([f, 1]);
  addMeanings(unit, T, forms(joined), 1);
  // Or both words apart, the phrase counting as much as its weaker word ("$2.97" is "2" and "97" in a long name).
  if (!FUNCTION_WORDS.has(a) && !FUNCTION_WORDS.has(b)) unit.multi.push({ keys: [forms(a), forms(b)], f: 1 });
  // A word about the deal beside a word says nothing about what is wanted, so a name that has them side by side only
  // comes first: "golf discount" finds the deal named so, and then every other golf deal ("ticket discount" is
  // tickets, not a deal called that). The name is searched first, then once more with the word alone (see searchDeals).
  const filler = STOP_WORDS.has(a) === STOP_WORDS.has(b) ? null : STOP_WORDS.has(a) ? a : b;
  const other = filler === a ? b : a;
  // ("military" makes no name with another word: every deal here is military, so "military childcare" is childcare.)
  const withMilitary = own.length > 0 && (a === 'military' || b === 'military');
  if ((named || withMilitary) && !numberOff && filler !== null && DEAL_WORDS.has(filler) && (other.length > 1 || /\d/.test(other))) {
    if (!wide) unit.wider = true;
    else {
      const alone = tokenUnit(index, T, other, false, {});
      unit.simple.push(...alone.simple);
      unit.multi.push(...alone.multi);
      for (const code of alone.states) if (!unit.states.includes(code)) unit.states.push(code);
      if (alone.place) unit.place = true;
    }
  }
  return unit;
}

/** True when some deal's name or summary has these two words side by side ("car wash"). */
function wordsMeet(index             , a        , b        )          {
  const phrase = ` ${stem(a)} ${stem(b)} `;
  for (let i = 0; i < index.size; i++) if (index.nameStem[i].includes(phrase) || index.sumStem[i].includes(phrase)) return true;
  return false;
}

/** "carwash" -> "car wash": one typed word that is really two words the deals write side by side. */
function splitWord(index             , t        )                          {
  if (t.length < 6 || /\d/.test(t)) return null;
  let best                          = null;
  let bestDf = 0;
  for (let k = 3; k <= t.length - 3; k++) {
    const a = t.slice(0, k);
    const b = t.slice(k);
    if (STOP_WORDS.has(a) || STOP_WORDS.has(b)) continue;
    const da = Math.max(...forms(a).map((f) => dfOf(index, f)));
    const db = Math.max(...forms(b).map((f) => dfOf(index, f)));
    const both = Math.min(da, db);
    if (both >= 3 && both > bestDf && wordsMeet(index, a, b)) {
      best = [a, b];
      bestDf = both;
    }
  }
  return best;
}

/** True when `a` is `b` with one doubled letter ("gymm" -> "gym"). */
function dropsDouble(a        , b        )          {
  for (let i = 1; i < a.length; i++) if (a[i] === a[i - 1] && a.slice(0, i) + a.slice(i + 1) === b) return true;
  return false;
}

/**
 * A first letter that never got typed ("entist") or a key next to the right one ("sentist"): the one word it can
 * only be, or null. Only long words, only words the lists above know, and only when exactly one fits ("ental" is
 * dental or rental: no guess).
 */
function firstLetterSlip(index             , T        , t        )                {
  const base = stem(t);
  const sure = (v        ) => v.length >= 6 && T.known.has(v);
  const beside = KEY_NEIGHBORS.get(t[0]) ?? [];
  const found = new Set        ();
  for (const c of 'abcdefghijklmnopqrstuvwxyz') {
    if (sure(c + base)) found.add(c + base);
    if (beside.includes(c) && sure(c + base.slice(1))) found.add(c + base.slice(1));
  }
  return found.size === 1 ? [...found][0] : null;
}

/** The word a misspelling most likely meant, or null. Careful on purpose: a wrong fix is worse than none. */
function findTypo(index             , T        , t        , near           = [])                {
  const len = t.length;
  if (len < 4 || /\d/.test(t) || T.known.has(stem(t))) return null;
  const base = stem(t);
  // A key held down at the end ("hotelss", "flightss"): the word without the extra letter, when that is a word.
  if (len >= 5 && t[len - 1] === t[len - 2]) {
    const once = stem(t.slice(0, -1));
    if (once !== base && (T.known.has(once) || dfOf(index, once) >= 3)) return once;
  }
  const fixes                                                                                      = [];
  const consider = (v        ) => {
    if (v.length < 3 || v === t || v === base) return;
    const slot = index.slots.get(v);
    const df = slot === undefined ? 0 : index.start[slot + 1] - index.start[slot];
    const mx = slot === undefined ? 0 : index.maxW[slot];
    // A word the lists above know ("plumber") is a fair target even when few deals use it.
    const listed = T.known.has(v);
    // One slip, in the word as typed or, for a plural, in its singular: "diapes" is a wrong letter in "diapers", and also
    // a forgotten letter in "diaper" with an "s" after it. Both readings are tried.
    const accept = (typed        , kind                                      )          => {
      // The shorter the word, the surer we must be: "couch" -> "coach" and "dicks" -> "ducks" are different
      // words, but "shoos" -> "shoes" is a slip, because "shoes" is a word many deals use.
      const L = typed.length;
      if (kind === 'swap') {
        if (L < 4 || (L === 4 && df < 5)) return false;
      } else if (kind === 'extra') {
        // An extra letter inside a word, or a doubled one at the end ("gymm"); not a new last letter ("directv").
        const lastOnly = typed.slice(0, -1) === v && typed[L - 1] !== typed[L - 2];
        // ...except a key next to "s" after a word that deals use ("ticketa", "hotelw"): a plural with a slipped thumb.
        const slippedPlural = lastOnly && L >= 6 && 'awedxz'.includes(typed[L - 1]) && (df >= 3 || listed);
        if (L < 4 || (lastOnly && !slippedPlural) || (L === 4 && !(dropsDouble(typed, v) && df >= 10))) return false;
      } else if (kind === 'missing') {
        if (L < 5 || (L === 5 && df < 3 && !listed) || (L < 6 && typed === t && v.slice(0, -1) === typed)) return false;
      } else {
        // A wrong letter: surest when it is one people mix up (a vowel for a vowel), or the key next to the right one.
        const alike = soundsAlike(typed, v);
        const slipped = alike || nextKey(typed, v);
        if (L >= 7) {
          if (df < 3 && !alike && !(slipped && (df >= 1 || listed))) return false;
        } else if (L === 6) {
          if (!slipped || (df < 3 && !listed)) return false;
        } else if (L === 5) {
          if (!slipped || (df < (alike ? 30 : 100) && !listed)) return false;
        } else if (typed === t || !alike || df < 100) return false; // four letters: only a plural's stem ("shoos")
      }
      // A forgotten letter is the commonest slip, then two swapped letters, a wrong letter, an extra letter.
      fixes.push({ key: v, d: 1, rank: { missing: 0, swap: 1, sub: 2, extra: 3 }[kind], df, mx, listed });
      return true;
    };
    const kind = Math.abs(v.length - len) <= 1 ? slip(t, v) : null;
    if (kind && accept(t, kind)) return;
    const kindOfBase = base !== t && base.length >= 5 && Math.abs(v.length - base.length) <= 1 ? slip(base, v) : null;
    if (kindOfBase && accept(base, kindOfBase)) return;
    if (kind || kindOfBase) return;
    // Two slips: only in long words, and only toward a long word.
    if (len >= 9 && v.length >= 7 && Math.abs(v.length - len) <= 2 && editDistance(t, v, 2) === 2) fixes.push({ key: v, d: 2, rank: 4, df, mx, listed });
  };
  const targets = index.targets.get(t[0]) ?? [];
  for (const v of targets) consider(v);
  // Words the lists above know ("pharmacy") are fair targets even when few deals use them.
  for (const v of T.curated.get(t[0]) ?? []) if (!targets.includes(v)) consider(v);
  if (!fixes.length) return len >= 6 ? firstLetterSlip(index, T, t) : null;
  // Closest first; a word a few deals use before a one-off name ("pirces" is prices, not Pierce); then the likelier
  // slip, then the word more deals use, then names and keywords.
  const common = (f                                 ) => (f.df >= 3 || f.listed ? 0 : 1);
  fixes.sort((x, y) => x.d - y.d || common(x) - common(y) || x.rank - y.rank || y.df - x.df || y.mx - x.mx);
  // A word the lists above know beats one they don't when the slip is about as likely ("carreers" is careers, not
  // carriers; "detal" is dental), and so does a word far more deals use ("freee" is free, not freeze).
  const lead = fixes[0];
  const better = fixes.findIndex(
    (f) => f !== lead && f.d === lead.d && f.listed && ((!lead.listed && f.rank - lead.rank <= 1) || (f.df >= 100 && f.df >= 30 * lead.df)),
  );
  if (better > 0) fixes.unshift(...fixes.splice(better, 1));
  // Two equally likely words ("interet" -> internet or interest): don't guess, unless the word typed next to it
  // is only ever seen with one of them ("oil chage" is "oil change", not "oil charge").
  const [best, next] = fixes;
  if (next && next.d === best.d && next.rank === best.rank && stem(next.key) !== stem(best.key) && best.df < 3 * next.df && !(best.listed && !next.listed)) {
    const tied = fixes.filter((f) => f.d === best.d && f.rank === best.rank).slice(0, 8);
    const beside = (f                 ) => near.some((w) => T.info.has(`${w} ${stem(f.key)}`) || T.info.has(`${stem(f.key)} ${w}`) || wordsMeet(index, w, f.key) || wordsMeet(index, f.key, w));
    const fits = tied.filter(beside);
    return fits.length === 1 ? fits[0].key : null;
  }
  return best.key;
}

/** First position in the sorted list that is >= `prefix`. */
function lowerBound(list          , prefix        )         {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid] < prefix) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function hasMatches(index             , unit      )          {
  for (const [k, , minW = 0] of unit.simple) {
    const slot = index.slots.get(k);
    if (slot !== undefined && index.maxW[slot] >= minW) return true;
  }
  for (const m of unit.multi) if (m.keys.every((ks) => ks.some((k) => dfOf(index, k) > 0))) return true;
  return false;
}

/** The one word that what was typed so far can only be the start of ("dentis" is "dentist", "restau" is "restaurant"). */
function soleCompletion(index             , T        , t        )                {
  const only = (words          )                => {
    if (!words.length) return null;
    const shortest = words.reduce((a, b) => (b.length < a.length ? b : a));
    return words.every((v) => v.startsWith(shortest)) ? shortest : null;
  };
  // A word the lists above know ("mechani" -> mechanic) is the one people mean, even if a name or two starts the same way.
  const listed = (T.curated.get(t[0]) ?? []).filter((v) => v.startsWith(t) && v !== t);
  if (listed.length) return only(listed);
  // Otherwise a word that deals use, when nothing else starts that way.
  if (t.length < 5) return null;
  const found           = [];
  for (let k = lowerBound(index.vocab, t); k < index.vocab.length; k++) {
    const v = index.vocab[k];
    if (!v.startsWith(t)) break;
    if (v !== t) found.push(v);
    if (found.length > 30) return null;
  }
  const word = only(found);
  return word !== null && dfOf(index, word) >= 3 ? word : null;
}

// Misspellings too far off for the letter rules (more than two letters wrong), written out.
const FIXED_SPELLINGS = new Map                (
  Object.entries({
    restraunt: 'restaurant', resteraunt: 'restaurant', restaraunt: 'restaurant', restuarant: 'restaurant',
    restaurent: 'restaurant', resturaunt: 'restaurant', restraurant: 'restaurant', restruant: 'restaurant',
    restraunts: 'restaurant', resteraunts: 'restaurant', restaraunts: 'restaurant',
    vetran: 'veteran', vetrans: 'veteran', vetern: 'veteran',
    pcsing: 'pcs', pcsed: 'pcs', pcsd: 'pcs',
  }),
);

function tokenUnit(index             , T        , t        , stillTyping         , corrected                        , near           = [])       {
  const unit = newUnit(t, [t]);
  const fs = forms(t);
  let exact = 0;
  for (const f of fs) {
    unit.simple.push([f, 1]);
    exact += dfOf(index, f);
  }
  const jk = `_${t}`;
  if (index.slots.has(jk)) {
    unit.simple.push([jk, 1]);
    exact += dfOf(index, jk);
  }
  addMeanings(unit, T, fs, 1);

  if (t.length === 2) {
    const tier = T.tier.get(t);
    if (tier === 'A') addState(unit, T, t, 1, false);
    else if (tier === 'B') unit.soloState = t;
  }

  // Still typing the last word: "cool" should already find "cooler". Not when one exact word already has plenty of deals.
  if (stillTyping && t.length >= 3 && exact < 8) {
    const base = fs[0];
    for (let k = lowerBound(index.vocab, t); k < index.vocab.length; k++) {
      const v = index.vocab[k];
      if (!v.startsWith(t)) break;
      if (v !== base) unit.simple.push([v, v.length <= t.length + 2 ? STILL_TYPING_NEAR : STILL_TYPING_FAR, W.audience]);
    }
    // Only one word can follow ("dentis", "restau"): it is that word, and it finds what that word finds. A dropped last
    // letter looks the same, so this also catches "dentis" typed in a hurry.
    let whole = exact === 0 && t.length >= 4 ? soleCompletion(index, T, t) : null;
    // ...unless the letters are more likely a slip in a word many deals use ("collage" is college, not collagen).
    if (whole && !T.known.has(whole)) {
      const slipped = findTypo(index, T, t, near);
      if (slipped && stem(slipped) !== stem(whole) && dfOf(index, slipped) > dfOf(index, whole)) whole = null;
    }
    if (whole) {
      for (const f of forms(whole)) unit.simple.push([f, STILL_TYPING_WHOLE]);
      addMeanings(unit, T, forms(whole), STILL_TYPING_WHOLE);
    }
  }
  if (hasMatches(index, unit)) return unit;

  // Nothing yet: a misspelling, or two words run together.
  const fix = FIXED_SPELLINGS.get(t) ?? findTypo(index, T, t, near);
  if (fix) {
    unit.simple.push([fix, MISSPELLED]);
    addMeanings(unit, T, [fix], MISSPELLED);
    const shown = index.surface.get(fix) ?? fix;
    if (shown !== t) corrected[t] = shown;
    return unit;
  }
  const split = splitWord(index, t);
  if (split) {
    unit.multi.push({ keys: [forms(split[0]), forms(split[1])], f: 0.9 });
    corrected[t] = `${split[0]} ${split[1]}`;
  }
  return unit;
}

/** True when some word the deals or the lists use starts with these letters. */
function startsAWord(index             , T        , t        )          {
  const k = lowerBound(index.vocab, t);
  if (k < index.vocab.length && index.vocab[k].startsWith(t)) return true;
  return (T.curated.get(t[0]) ?? []).some((v) => v.startsWith(t));
}

/** The letters next to each letter on the keyboard. */
const KEY_NEIGHBORS = new Map                  ();
for (const [c, [x, y]] of KEY_AT) {
  KEY_NEIGHBORS.set(c, [...KEY_AT].filter(([d, [u, v]]) => d !== c && (x - u) ** 2 + (y - v) ** 2 <= 1.7).map(([d]) => d));
}

/**
 * A word with one slip in it that sits beside a word it goes with ("oil chnage", "car wsah", "hoe insurance").
 * The neighbor is the evidence, so even a short word can be fixed. Two possible words, or none, means no guess.
 * `strongOnly`: only a phrase the lists above know counts as evidence (an unfinished last word has to be sure).
 */
function fitsBeside(index             , T        , t        , before                    , after                    , strongOnly = false)                {
  if (before === undefined && after === undefined) return null;
  const base = stem(t);
  const slipped = (v        ) => v.length >= 3 && v !== t && v !== base && (slip(t, v) !== null || slip(base, v) !== null);
  const strong = (v        ) => {
    const k = stem(v);
    return (before !== undefined && T.info.has(`${before} ${k}`)) || (after !== undefined && T.info.has(`${k} ${after}`));
  };
  // The first letters may be the slip too ("eepair", "ofod"), so the words that start next to it are looked at as well.
  const starts = new Set([t[0], ...(t[1] ? [t[1]] : []), ...(KEY_NEIGHBORS.get(t[0]) ?? []), ...LOOK_ALIKE.filter((set) => set.includes(t[0])).join('')]);
  const sure           = [];
  for (const c of starts) for (const v of T.listed.get(c) ?? []) if (slipped(v) && strong(v) && !sure.includes(v)) sure.push(v);
  if (sure.length) return sure.length === 1 ? sure[0] : null;
  if (strongOnly || t.length < 3) return null;
  // Not a phrase the lists know, but the two words are side by side in some deal ("home loan"). Filler words
  // ("military", "off") sit beside everything, so they say nothing.
  const left = before !== undefined && !STOP_WORDS.has(before) ? before : undefined;
  const right = after !== undefined && !STOP_WORDS.has(after) ? after : undefined;
  if (left === undefined && right === undefined) return null;
  // Only a word a person might really mean: one the lists know, or one that names or keywords use, not a word deals
  // happen to say now and then.
  const worthy = (v        ) => {
    if (STOP_WORDS.has(v)) return false;
    if (T.known.has(v)) return true;
    const slot = index.slots.get(v);
    return v.length >= 4 && slot !== undefined && index.maxW[slot] >= W.keyword && index.start[slot + 1] - index.start[slot] >= 3;
  };
  const side           = [];
  for (const c of starts) {
    for (const list of [index.targets.get(c) ?? [], T.listed.get(c) ?? []]) {
      for (const v of list) {
        if (!slipped(v) || side.includes(v) || !worthy(v)) continue;
        if ((left !== undefined && wordsMeet(index, left, v)) || (right !== undefined && wordsMeet(index, v, right))) side.push(v);
      }
    }
  }
  return side.length === 1 ? side[0] : null;
}

/** Fixes the misspelled words before phrases are read, so "oil chnage" is "oil change" and finds all that finds. */
function repairWords(index             , T        , raw          , stillTyping         , corrected                        , back                     , rescue         )           {
  const out = raw.slice();
  const usable = (w                    ) => (w !== undefined && !FUNCTION_WORDS.has(w) ? stem(w) : undefined);
  for (let i = 0; i < raw.length; i++) {
    const t = raw[i];
    if (t.length < 2 || STOP_WORDS.has(t) || /\d/.test(t) || T.known.has(stem(t)) || T.tier.has(t)) continue;
    // A word some deal has is left alone, unless nothing was found and the word is a rare one ("gold sar").
    const seen = forms(t).reduce((n, f) => n + dfOf(index, f), 0) + (index.slots.has(`_${t}`) ? 1 : 0);
    if (rescue ? seen > 3 : seen > 0) continue;
    const before = usable(out[i - 1]);
    const after = usable(raw[i + 1]);
    // The last word may only be unfinished: then only a phrase the lists know can say it is a slip.
    const unfinished = stillTyping && i === raw.length - 1 && startsAWord(index, T, t);
    let fix = fitsBeside(index, T, t, before, after, unfinished || rescue);
    if (!fix && !unfinished && !rescue) fix = FIXED_SPELLINGS.get(t) ?? findTypo(index, T, t, [before, after].filter((w)              => w !== undefined));
    if (!fix) {
      // A slip in a filler word, beside a word that says what is wanted ("dentists neer me"): left out like the filler.
      if (seen === 0 && t.length >= 4 && raw.some((w, j) => j !== i && !STOP_WORDS.has(w))) {
        const filler = FILLER_WORDS.find((f) => slip(t, f) !== null);
        if (filler !== undefined) out[i] = filler;
      }
      continue;
    }
    // Put back the way a person writes it ("braces", not its stem "brace"), so it reads exactly like the right spelling.
    const shown = index.surface.get(fix) ?? fix;
    const word = stem(shown) === fix ? shown : fix;
    out[i] = word;
    back.set(word, t);
    corrected[t] = shown;
  }
  return out;
}

function parseQuery(index             , T        , typed          , stillTyping         , corrected                        , back                     , rescue         , setAside                 , wide = false)         {
  const raw = repairWords(index, T, typed, stillTyping, corrected, back, rescue);
  const stems = raw.map(stem);
  const units         = [];
  const worthSearching = (t        ) => !STOP_WORDS.has(t) && (t.length > 1 || /\d/.test(t));
  // A set-aside word is left out only while another word is left to search for.
  const spare = (t        ) => setAside !== null && SOFT_WORDS.has(t) && raw.some((w) => w !== t && worthSearching(w) && !SOFT_WORDS.has(w));
  let i = 0;
  while (i < raw.length) {
    let took = 0;
    for (let len = Math.min(T.maxPhrase, raw.length - i); len >= 2 && !took; len--) {
      const key = stems.slice(i, i + len).join(' ');
      if (T.info.has(key)) {
        units.push(phraseUnit(T, raw.slice(i, i + len), key));
        took = len;
      }
    }
    if (took) {
      i += took;
      continue;
    }
    // (Two words that would each be dropped, like "military discount" or "t military" in "AT&T military discount", are
    // no name: "lowes military discount" is Lowe's.)
    const dropped = (w        ) => STOP_WORDS.has(w) || (w.length < 2 && !/\d/.test(w));
    const bothDropped = dropped(raw[i]) && i + 1 < raw.length && dropped(raw[i + 1]) && (STOP_WORDS.has(raw[i]) || STOP_WORDS.has(raw[i + 1]));
    // (A word about the deal in front of a phrase the lists know, "military child care", is no name with its first word.)
    let phraseNext = false;
    if (DEAL_WORDS.has(raw[i])) {
      for (let len = Math.min(T.maxPhrase, raw.length - i - 1); len >= 2 && !phraseNext; len--) phraseNext = T.info.has(stems.slice(i + 1, i + 1 + len).join(' '));
    }
    if (i + 1 < raw.length && !FUNCTION_WORDS.has(raw[i]) && !FUNCTION_WORDS.has(raw[i + 1]) && !bothDropped && !phraseNext) {
      const joined = joinUnit(index, T, raw[i], raw[i + 1], wide);
      if (joined) {
        units.push(joined);
        i += 2;
        continue;
      }
    }
    if (PRAISE.has(raw[i]) && raw[i + 1] === 'rated' && raw.some((w, j) => j !== i && j !== i + 1 && worthSearching(w) && !PRAISE.has(w))) {
      i += 2;
      continue;
    }
    if (spare(raw[i])) {
      setAside?.push(raw[i]);
    } else if (worthSearching(raw[i])) {
      const near = [raw[i - 1], raw[i + 1]].filter((w)              => w !== undefined && !FUNCTION_WORDS.has(w)).map(stem);
      units.push(tokenUnit(index, T, raw[i], stillTyping && i === raw.length - 1, corrected, near));
    }
    i++;
  }
  // Only filler words ("military discount"): search for them as typed. The little words ("for", "me") never
  // match anything, so they are left out ("for military" is "military").
  // ("near me" is not something to look for: "military discounts near me" is "military discounts".)
  if (!units.length) {
    const typedWords = raw.filter((t) => !FUNCTION_WORDS.has(t));
    const withoutNear = typedWords.filter((t) => !NEARBY_WORDS.has(t));
    const left = withoutNear.length ? withoutNear : typedWords;
    left.forEach((t, k) => units.push(tokenUnit(index, T, t, stillTyping && k === left.length - 1, corrected)));
  }
  return units;
}

function addList(index             , key        , f        , out              , sum                     , minW = 0)          {
  const s = index.slots.get(key);
  if (s === undefined) return false;
  const { start, ids, w } = index;
  for (let k = start[s], e = start[s + 1]; k < e; k++) {
    if (w[k] < minW) continue;
    const v = w[k] * f;
    const id = ids[k];
    if (v > out[id]) out[id] = v;
    if (sum) sum[id] += v;
  }
  return true;
}

// A deal that matches in several different words ("PCS" and "relocation" and "moving") ranks a little above one that
// matches in one; the extra is small and capped so it never beats a clearly better match.
const SEVERAL_WAYS = 0.15;
const SEVERAL_WAYS_MAX = 2;

/** How well each deal matches one typed thing (0 = not at all), and whether any deal does. */
function scoreUnit(index             , unit      )                                      {
  const n = index.size;
  const out = new Float32Array(n);
  const sum = new Float32Array(n);
  const once = new Map                          ();
  for (const [key, f, minW = 0] of unit.simple) {
    const id = `${key}|${minW}`;
    if (f > (once.get(id)?.[0] ?? 0)) once.set(id, [f, minW]);
  }
  for (const [id, [f, minW]] of once) addList(index, id.slice(0, id.lastIndexOf('|')), f, out, sum, minW);
  // What is left once the best single word is taken out: the other words that also match.
  for (let i = 0; i < n; i++) sum[i] = Math.max(0, sum[i] - out[i]);
  for (const m of unit.multi) {
    const per                 = [];
    for (const ks of m.keys) {
      const dense = new Float32Array(n);
      let found = false;
      for (const k of ks) if (addList(index, k, 1, dense, null)) found = true;
      if (!found) break;
      per.push(dense);
    }
    if (per.length !== m.keys.length) continue;
    // Every word has to be there, and the phrase counts as much as its weakest word, so "auto" in a name and
    // "service" in the fine print doesn't pass for "auto service".
    const boost = (1 + 0.1 * (per.length - 1)) * m.f;
    for (let i = 0; i < n; i++) {
      let lo = Infinity;
      for (const d of per) {
        if (d[i] < lo) lo = d[i];
        if (lo === 0) break;
      }
      if (lo > 0) {
        const v = lo * boost;
        if (v > out[i]) out[i] = v;
      }
    }
  }
  let any = false;
  for (let i = 0; i < n; i++) {
    if (out[i] > 0) {
      any = true;
      out[i] += Math.min(SEVERAL_WAYS_MAX, SEVERAL_WAYS * sum[i]);
    }
  }
  return { out, any };
}

let stateNamesMemo                     = null;

/** Every way the states are named, as they are stored (stemmed, one space between words). */
function stateNames()              {
  if (!stateNamesMemo) {
    stateNamesMemo = new Set();
    for (const list of tables().stateKeys.values()) for (const name of list) stateNamesMemo.add(name);
  }
  return stateNamesMemo;
}

// A name that this few deals have is a store or a program ("Apple", "Amtrak"). A name that more deals have is an agency
// with a deal for each of its services ("VA", "TRICARE"): "tricare benefits" is all of those, in the order they were found.
const MAX_NAMED = 6;

/**
 * "apple veteran discount", "amtrak military rate": the deal with that name comes first. As typed, the search finds only
 * the perks that say "apple" and "veteran" somewhere ("Minnesota Zoo (Apple Valley, MN)"), and the Apple deal itself may
 * not use the word "veteran" or "rate". Only for a name with nothing but words about its deal beside it (see
 * nameBesideInfo); the rest of the perks follow in the order they were found.
 */
function nameFirst(index             , query        , result              )               {
  if (!result.ids.length) return result;
  // (A name with a slip in it is the name once it is fixed: "amtrk military rate".)
  const typed = words(query).map((w) => result.corrected[w] ?? w);
  const named = nameBesideInfo(index, typed.join(' '));
  if (named === null) return result;
  // The perk that came first may already say every word in its name: "hilton program" is "Hilton Honors Military Program".
  const top = ` ${index.coreStem[index.dealIds.indexOf(result.ids[0])]} `;
  const said = words(typed.join(' ')).filter((w) => !STOP_WORDS.has(w)).map(stem);
  if (said.length && said.every((w) => top.includes(` ${w} `))) return result;
  const key = phraseOf(words(named)).trim();
  // A state is not a store: "utah veterans" is the deals in Utah that are for veterans, not the ones called "Utah: ...".
  if (stateNames().has(key)) return result;
  const rows = rowsNamed(index, key);
  // One word is a name only when it is the whole name ("fallen" is not a deal's name just because "Children of Fallen
  // Patriots" has it); two words may be the middle of a longer one ("disney world").
  const list = rows.exact.length ? rows.exact : words(named).filter((w) => !FUNCTION_WORDS.has(w)).length >= 2 ? rows.part : [];
  if (!list.length || list.length > MAX_NAMED) return result;
  const theirs = new Set(list.map((i) => index.dealIds[i]));
  // The ones that were found keep the order they were found in; the ones that were not follow, in the order the name
  // alone finds them.
  const found = result.ids.filter((id) => theirs.has(id));
  const left = new Set(found);
  const first = [...found, ...runSearch(index, named, false, false).ids.filter((id) => theirs.has(id) && !left.has(id))];
  if (!first.length || first.every((id, k) => result.ids[k] === id)) return result;
  const shown = new Set(first);
  return { ...result, ids: [...first, ...result.ids.filter((id) => !shown.has(id))] };
}

export function searchDeals(index             , query        )               {
  return nameFirst(index, query, searchOnce(index, query));
}

function searchOnce(index             , query        )               {
  const wider = { found: false };
  const result = runSearch(index, query, false, false, false, wider);
  const bare = withoutRequestWords(query);
  if (result.ids.length) {
    // "golf discount" found the deal named so (and the ones with both words); the other golf deals follow it.
    if (wider.found) {
      const shown = new Set(result.ids);
      for (const id of runSearch(index, query, false, false, true).ids) if (!shown.has(id)) result.ids.push(id);
    }
    // "where to buy a mattress" found 2 perks that happen to say "buy": all the mattress perks, in the order "mattress"
    // lists them, with those two among them. (Not when what was typed is the name of the perk that came first.)
    if (bare !== null && result.ids.length < FEW_PERKS && !typedAsName(index, query, result.ids[0])) {
      const plain = searchOnce(index, bare);
      if (plain.ids.length) {
        const shown = new Set(plain.ids);
        for (const id of result.ids) if (!shown.has(id)) plain.ids.push(id);
        return plain;
      }
    }
    return result;
  }
  // Nothing found with "buy" or "asap" in it: a name with words about its deal beside it ("ua online veteran discount"),
  // or else what was asked for without those words.
  if (bare !== null) {
    const named = nameBesideInfo(index, query);
    if (named !== null) {
      const alone = runSearch(index, named, false, false);
      if (alone.ids.length) return alone;
    }
    const plain = searchOnce(index, bare);
    if (plain.ids.length) return plain;
  }
  // Nothing found: a rare word that is really a slip ("gold sar") may be what stopped it.
  const again = runSearch(index, query, true, false);
  if (again.ids.length) return again;
  // Still nothing: a word that only describes the perk ("luxury hotels", "low cost dentist") may be what stopped it.
  // (It needs another word beside it, so a single word is not tried again.)
  if (/\S\s+\S/.test(query)) {
    const lean = runSearch(index, query, false, true);
    if (lean.ids.length) return lean;
    // Or a name with only words about its deal beside it ("lowes promo code").
    const named = nameBesideInfo(index, query);
    if (named !== null) {
      const alone = runSearch(index, named, false, false);
      if (alone.ids.length) return alone;
    }
  }
  return result;
}

/** "buy tires" -> "tires". Null when there is no such word, or nothing is left that says what kind of perk is wanted. */
function withoutRequestWords(query        )                {
  const t = words(query);
  if (!t.some((w) => REQUEST_WORDS.has(w))) return null;
  const rest = t.filter((w) => !REQUEST_WORDS.has(w));
  // "help for veterans" is not "veterans": a word that says who or how much is not a kind of perk.
  if (!rest.some((w) => !STOP_WORDS.has(w) && !INFO_WORDS.has(w) && !/^\d+$/.test(w))) return null;
  return rest.join(' ') + (/\s$/.test(query) ? ' ' : '');
}

/**
 * Is what was typed (but for the little words and the words about the deal) the name of this deal, in a row?
 * "money cuts military discount" is the perk "Money Cuts", "buy buy baby" is "Buy Buy Baby": a request word in a
 * name is part of the name. ("information about restaurants" is not a perk called "... Information ...".)
 */
function typedAsName(index             , query        , id        )          {
  const at = index.dealIds.indexOf(id);
  const typed = words(query).filter((w) => !FUNCTION_WORDS.has(w) && !STOP_WORDS.has(w) && !(INFO_WORDS.has(w) && !REQUEST_WORDS.has(w)));
  return at >= 0 && typed.length > 0 && index.nameStem[at].includes(` ${typed.map(stem).join(' ')} `);
}

const coreNamesOf = new WeakMap                          ();
const rowsNamedOf = new WeakMap                                                               ();

/** The deals whose name (before a ":" or "(") is exactly this, and the ones that have it side by side with other words. */
function rowsNamed(index             , key        )                                      {
  let cache = rowsNamedOf.get(index);
  if (!cache) {
    cache = new Map();
    rowsNamedOf.set(index, cache);
  }
  let rows = cache.get(key);
  if (!rows) {
    rows = { exact: [], part: [] };
    const phrase = ` ${key} `;
    for (let i = 0; i < index.size; i++) {
      const c = index.coreStem[i];
      if (c === key) rows.exact.push(i);
      else if (` ${c} `.includes(phrase)) rows.part.push(i);
    }
    if (cache.size >= 64) cache.clear();
    cache.set(key, rows);
  }
  return rows;
}

/** "lowes promo code" -> "lowes": part of the query is the name of a deal and every other word is about its deal. */
function nameBesideInfo(index             , query        )                {
  const t = words(query);
  if (t.length < 2) return null;
  let names = coreNamesOf.get(index);
  if (!names) {
    names = new Set(index.coreStem);
    coreNamesOf.set(index, names);
  }
  const about = (w        ) => STOP_WORDS.has(w) || INFO_WORDS.has(w) || /^\d+$/.test(w);
  for (let n = t.length - 1; n >= 1; n--) {
    for (let s = 0; s + n <= t.length; s++) {
      if (!t.every((w, j) => (j >= s && j < s + n) || about(w))) continue;
      const part = t.slice(s, s + n);
      if (part.every((w) => STOP_WORDS.has(w) || INFO_WORDS.has(w))) continue;
      const key = part.filter((w) => !FUNCTION_WORDS.has(w)).map(stem).join(' ');
      if (!key) continue;
      // one word must be a whole name ("lowes"); two or more may be the middle of a longer one ("disney world")
      if (names.has(key)) return part.join(' ');
      if (n >= 2 && rowsNamed(index, key).part.length) return part.join(' ');
    }
  }
  return null;
}

function runSearch(index             , query        , rescue         , soft         , wide = false, wider                     )               {
  const T = tables();
  const result               = { ids: [], corrected: {}, unmatched: [], suggestions: [] };
  const raw = words(query);
  if (!raw.length) return result;
  // "broke down" and "broken down" are "breakdown". (Not a line in the table: a lone "broke" is a common slip for
  // "brake", and "broken" would then be a word the app knows.)
  for (let i = 0; i + 1 < raw.length; i++) if ((raw[i] === 'broke' || raw[i] === 'broken') && raw[i + 1] === 'down') raw.splice(i, 2, 'breakdown');

  const back = new Map                ();
  const setAside                  = soft ? [] : null;
  const units = parseQuery(index, T, raw, !/\s$/.test(query), result.corrected, back, rescue, setAside, wide);
  if (wider && units.some((u) => u.wider)) wider.found = true;
  if (setAside) {
    if (!setAside.length) return result;
    // A word that was set aside is not part of what is shown, so its spelling fix is not announced either.
    for (const w of setAside) {
      const typedWord = back.get(w);
      if (typedWord !== undefined) delete result.corrected[typedWord];
    }
  }
  const solo = units.length === 1 ? units[0].soloState : undefined;
  if (solo) {
    addState(units[0], T, solo, 1, false);
    units[0].simple = units[0].simple.filter(([k]) => k !== solo);
  }
  const used = units.flatMap((u) => u.toks);

  const n = index.size;
  let total                      = null;
  let dead = false;
  for (const u of units) {
    const { out, any } = scoreUnit(index, u);
    if (!any) {
      result.unmatched.push(u.typed.split(' ').map((w) => back.get(w) ?? w).join(' '));
      dead = true;
      continue;
    }
    if (!total) total = out;
    else for (let i = 0; i < n; i++) total[i] = total[i] > 0 && out[i] > 0 ? total[i] + out[i] : 0;
  }
  if (dead || !total) {
    result.corrected = {};
    result.suggestions = suggestCategories(index, used);
    return result;
  }

  let top = 0;
  for (let i = 0; i < n; i++) if (total[i] > top) top = total[i];
  const candidates           = [];
  if (top > 0) {
    const floor = Math.min(top * CUTOFF, FLOOR_PER_WORD * units.length);
    for (let i = 0; i < n; i++) if (total[i] > 0 && total[i] >= floor) candidates.push(i);
  }

  // Order: how well it matches, then a bonus when the name is exactly what was typed (or has the whole
  // phrase), then short names, then A to Z. Never anything to do with who pays us.
  const queryKey = used.filter((t) => !FUNCTION_WORDS.has(t)).map(stem).join(' ');
  const queryPhrase = ` ${queryKey} `;
  const exactNames = new Set        ([queryKey]);
  if (units.length === 1) for (const code of units[0].states) for (const name of T.stateKeys.get(code) ?? []) exactNames.add(name);
  const score = new Float64Array(n);
  for (const i of candidates) {
    let s = total[i];
    if (exactNames.has(index.coreStem[i])) s += BONUS_EXACT_NAME;
    if (queryKey && index.nameStem[i].includes(queryPhrase)) s += BONUS_NAME_PHRASE;
    else if (queryKey && index.sumStem[i].includes(queryPhrase)) s += BONUS_SUMMARY_PHRASE;
    score[i] = s;
  }
  const tie = units.every((u) => u.place) ? index.tieLocal : index.tie;
  candidates.sort((a, b) => score[b] - score[a] || tie[a] - tie[b]);
  result.ids = candidates.map((i) => index.dealIds[i]);
  if (!result.ids.length) {
    result.corrected = {};
    result.suggestions = suggestCategories(index, used);
  }
  return result;
}

/** Categories to browse when a search finds nothing. Hints only, never results. */
export function suggestCategories(index             , terms          )           {
  const T = tables();
  const stems = terms.map(stem);
  const phrase = ` ${stems.join(' ')} `;
  // Also what each word means ("orthodontist" -> "dentist"), so a hint for one finds the other.
  const extra = new Set        ();
  for (const s of stems) for (const alt of T.info.get(s)?.alts ?? []) if (alt.words.length === 1) extra.add(stem(alt.words[0]));
  const found           = [];
  for (const [cat, keys] of T.hints) {
    if (!index.categories.includes(cat)) continue;
    const hit = keys.some((h) => {
      if (h.includes(' ')) return phrase.includes(` ${h} `);
      if (stems.includes(h) || extra.has(h)) return true;
      // A near miss on a longer hint ("dentst"), never on a short one.
      return h.length >= 6 && stems.some((s) => s.length >= 6 && s[0] === h[0] && editDistance(s, h, 1) <= 1);
    });
    if (hit) found.push(cat);
  }
  return found;
}

// GENERATED, do not edit by hand. Copied from the app repo's src/lib/moments.ts (the finished Dec 25 version, sha256 05ac8b294499)
// with only the TypeScript types removed, so the website uses exactly the same rules as the app.
/**
 * Life moments: the buttons on Home ("I'm PCSing", "I'm deploying", "Getting married", "Starting a
 * family", "I'm getting out", "Going to school") that open every perk helping with that moment.
 *
 * Nothing new goes in the master sheet for this. A deal belongs to a moment by what the sheet already
 * says about it: its category, its search words (the keywords column) and a few plain words in its name
 * or summary. So a deal added later shows up by itself when its words fit.
 *
 * Shared with the Node tests (tests/moments.test.mjs), so this file has no imports and uses only
 * "erasable" TypeScript (see lib/deals.ts).
 */

                                                                                       

                                       

/** The part of a deal a moment looks at (every Deal has all of it). */
                             
               
                  
                   
                     
                                                    
                                                       
  

                      
                 
                                                       
                
                                                             
               
                                                   
                
                                                                           
                       
                                                                                                         
                     
                                                                     
                    
     
                                                                                                   
                                                 
     
                               
     
                                                                                                        
                                                                                                              
     
                                 
                                                               
                                          
  

/**
 * The moments, in the order of the buttons. Each one starts from words people use, then checks the
 * data: tests/moments.test.mjs fails when a moment has fewer than three deals, or when one picks up a
 * deal that has nothing to do with it (a gaming PC for "PCS", a doll for "Starting a family").
 */
export const MOMENTS           = [
  {
    key: 'pcs',
    label: 'I’m PCSing',
    hint: 'Shows perks that help when you move to a new base',
    about: 'Movers, storage, a room on the way, child care during the move, and your right to end a lease or contract.',
    categories: ['Moving and Storage'],
    keywords: ['pcs', 'moving', 'moving truck', 'relocation', 'break lease', 'cancel contract'],
    // Capitals only: "PCS" is a move, "gaming PCs" is not.
    phrases: [/\bPCS\b/, /\bpermanent change of station\b/i],
  },
  {
    key: 'deploying',
    label: 'I’m deploying',
    hint: 'Shows perks that help before, during, and after a deployment',
    about: 'Pausing your phone, care packages, support for the family at home, and your right to end contracts.',
    categories: ['Deployment Support'],
    keywords: ['deployment', 'deployed', 'deploying', 'suspend', 'care packages', 'cancel contract'],
    phrases: [/\bdeploy(ed|ing|ment|ments)?\b/i],
  },
  {
    key: 'marriage',
    label: 'Getting married',
    hint: 'Shows perks for weddings, rings, newlyweds, and couples',
    about: 'Wedding rings and bands, gowns, tuxedos, and flowers, plus marriage counseling and retreats for couples.',
    categories: [],
    keywords: [
      'wedding',
      'weddings',
      'wedding rings',
      'wedding bands',
      'engagement rings',
      'bridal',
      'wedding dress',
      'wedding gown',
      'tuxedo',
      'tuxedos',
      'honeymoon',
      'newlyweds',
      'marriage counseling',
      'couples retreats',
    ],
    phrases: [
      /\bweddings?\b/i,
      /\bbrid(al|es?|esmaids?)\b/i,
      /\bengagement (rings?|bands?)\b/i,
      /\bnewlyweds?\b/i,
      /\bhoneymoons?\b/i,
      /\bpre-?marital\b/i,
      /\bmarriage\b/i,
      /\btuxedos?\b/i,
    ],
  },
  {
    key: 'family',
    label: 'Starting a family',
    hint: 'Shows perks for expecting parents, new parents, adoption, and child care',
    about: 'Baby gear and car seats, classes and home visits for new parents, help with feeding, adoption costs and grants, and child care.',
    categories: [],
    keywords: [
      'baby',
      'baby gear',
      'baby care',
      'baby monitor',
      'baby shower',
      'new baby',
      'newborn',
      'infant',
      'nursery',
      'layette',
      'diapers',
      'car seat',
      'pregnancy',
      'maternity',
      'new parents',
      'breastfeeding',
      'breast pump',
      'breast milk',
      'adoption',
      'child care',
      'childcare',
      'daycare',
      'babysitting',
      'preschool',
      'fertility',
      'ivf',
    ],
    phrases: [
      // "BABY-G" is a watch line, not a baby.
      /\b(baby|babies)\b(?!-g\b)/i,
      /\b(newborn|maternity|new parents?)\b/i,
      /\badopt(ion|ive|ing)\b/i,
      /\b(lactation|breastfeeding|breast ?pump|breast ?milk)\b/i,
      /\bfertility\b/i,
      /\bpregnan(t|cy)\b/i,
    ],
    // Pet adoption and pet daycare are not this.
    excludeCategories: ['Pets'],
  },
  {
    key: 'out',
    label: 'I’m getting out',
    hint: 'Shows perks that help when you leave the military',
    about: 'Jobs and careers, and the perks that start when you become a veteran.',
    categories: ['Career and Jobs'],
    keywords: [
      'transition',
      'transitioning',
      'separating',
      'separation',
      'skillbridge',
      'resume',
      'veteran id',
      'va loan',
      'va home loan',
      'va health care',
    ],
    phrases: [
      /\btransition(ing)?\b/i,
      /\bseparating\b/i,
      /\b(newly|recently) separated\b/i,
      /\bleaving the (military|service)\b/i,
      /\bhonorably discharged\b/i,
    ],
    categoryNeedsVeteran: true,
    // Federal benefits that come with being a veteran, not with serving (active duty doesn't have them).
    also: (d) => d.category === 'Government Benefits' && d.eligibility.veteran === 'yes' && d.eligibility.activeDuty !== 'yes',
  },
  {
    key: 'school',
    label: 'Going to school',
    hint: 'Shows perks that help with college, training, and school',
    about: 'Tuition help, scholarships, free tutoring, and school supplies, for you, your spouse, and your kids.',
    categories: ['Education and Scholarships'],
    keywords: [
      'college',
      'tuition',
      'tuition assistance',
      'scholarship',
      'tutoring',
      'school supplies',
      'back to school',
      'degree',
      'ged',
      'test prep',
    ],
    phrases: [],
  },
];

/** A moment's button only shows when at least this many deals are behind it (it never opens a nearly empty page). */
export const MIN_MOMENT_DEALS = 3;

export function momentOf(key        )                {
  return MOMENTS.find((m) => m.key === key) ?? null;
}

/**
 * True when the deal helps with the moment. Deals tied to one state, city or park (the sheet's
 * Regional and Local ones) are left out: this list is for everyone, and search finds those by place.
 */
export function belongsToMoment(deal               , moment        )          {
  if (deal.scope === 'Local' || deal.scope === 'Regional') return false;
  if (moment.excludeCategories?.includes(deal.category)) return false;
  if (moment.categories.includes(deal.category) && !(moment.categoryNeedsVeteran && deal.eligibility.veteran === 'no')) {
    return true;
  }
  if (deal.keywords.some((k) => moment.keywords.includes(k))) return true;
  const text = `${deal.name} ${deal.summary}`;
  if (moment.phrases.some((p) => p.test(text))) return true;
  return moment.also ? moment.also(deal) : false;
}

/** The deals that help with a moment, in the order they came in. */
export function dealsForMoment                         (deals     , moment        )      {
  return deals.filter((d) => belongsToMoment(d, moment));
}

/** The moments that have enough deals behind them, for the buttons on Home. */
export function momentsWithDeals                         (deals     )           {
  return MOMENTS.filter((m) => dealsForMoment(deals, m).length >= MIN_MOMENT_DEALS);
}

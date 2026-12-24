// GENERATED, do not edit by hand. Copied from the app repo's src/lib/register.ts (commit e490bf9)
// with only the TypeScript types removed, so the website uses exactly the same rules as the app.
/**
 * "Show at the register": what the screen says about proof. Only what the deal's own record says
 * (its "verification" column and its how-to-claim text, both read from the business's official page).
 * The screen never looks like an ID card or a coupon: plain words, no seal, barcode or QR code.
 *
 * Pure (no imports) so Node can unit test it.
 */

                                                             

                     
                  
                                                 
                
                                             
               
  

/** Which ID the business asks for, from the deal's verification value. */
export function bringFor(verification               )        {
  switch (verification) {
    case 'Military ID':
      return { kind: 'id', title: 'Military ID', text: 'Bring your military ID card, and have it ready if the cashier asks.' };
    case 'DD-214':
      return { kind: 'id', title: 'DD-214', text: 'Bring a copy of your DD-214 (your discharge papers) for this offer.' };
    case 'VA card':
      return { kind: 'id', title: 'VA ID card', text: 'Bring your VA ID card, and have it ready if the cashier asks.' };
    case 'ID.me':
    case 'SheerID':
    case 'GovX':
      return {
        kind: 'online',
        title: `${verification} check`,
        text: `The business checks through ${verification}. Get verified there first, then follow the steps below.`,
      };
    case 'None':
      return { kind: 'none', title: 'No proof listed', text: 'The business’s page doesn’t ask for proof. Ask the cashier to be sure.' };
    default:
      return { kind: 'unknown', title: 'Not listed', text: 'The business’s page doesn’t say what to show. Ask before you shop.' };
  }
}

/** Whether a deal can be used at a register: in stores, not online only, and not a government program. */
export function hasRegister(deal                                               )          {
  return !deal.government && (deal.where === 'In store' || deal.where === 'Both');
}

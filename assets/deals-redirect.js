// The old address of the Deals page. Its deals now live on the Home page, so anyone who opens an old link
// (a shared deal like /deals.html#AFP-0001, a category, a search, a life moment, Ending soon) is sent to the
// same view on Home. The whole ?part and #part of the address are kept. Nothing is stored or sent anywhere.
location.replace('/' + location.search + location.hash);

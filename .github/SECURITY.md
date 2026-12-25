# Security policy

This covers armedforcesperks.com and the Armed Forces Perks app, run by Armed Forces Perks LLC.

## Reporting a security problem

Please email **armedforcesperks@gmail.com** with what you found, where, and how to see it. Please
don't open a public issue for a security problem, and don't access anyone else's data or disrupt
the site while testing. We'll reply within a few business days and keep you posted until it's fixed.

The same contact is in [/.well-known/security.txt](https://armedforcesperks.com/.well-known/security.txt).

## How the site stays safe (for anyone changing it)

- The site has no accounts, ads, trackers or outside scripts, and nothing typed or saved on it is
  sent anywhere (the one near-exception is the Near Me city, ZIP code, or state search, below: only the first two
  characters typed end up in the name of a public file). Every page uses only the site's own files,
  with one exception: the Near me page
  (`near.html`) downloads map images from OpenFreeMap (`tiles.openfreemap.org`) as data, never as
  code. `OUTSIDE_SOURCES` in `tools/site-security/check.mjs` allows that one address for that
  one page's `connect-src`, and nothing else.
- Only the homepage (`index.html`) may link to a tip site such as Ko-fi. The Android app opens the
  Privacy, Terms, Disclosures and Contact pages, and Google Play's Payments policy doesn't let a
  page an app opens lead to another way to pay. `TIP_SITES` and `TIP_PAGES` in
  `tools/site-security/check.mjs` make the check fail if any other page links to one. Naming Ko-fi
  in plain text is fine; don't link it.
- GitHub Pages can't send security headers, so every page starts its `<head>` with a Content
  Security Policy tag and a referrer tag. Copy both from `index.html` for a new page (pages with a
  script also need `script-src 'self'`, like `deals.html`). Inline scripts, `<style>` blocks,
  `style=""` and `onclick=""` are blocked by the policy, so use files in `/assets/`.
- `assets/deals-lib.js`, `assets/savings-lib.js`, `assets/locations-lib.js`, `assets/search.js`,
  `assets/moments-lib.js` and `assets/register-lib.js` are generated from the app's own rules (only
  the TypeScript types removed). Don't edit them by hand. `assets/moments.js` is the small
  hand-written wrapper around `moments-lib.js` (its `EXTRA_WORDS` can go once the deal list carries
  the new "Getting married" and "Starting a family" deals).
- The pictures on the Deals and Free pages are Phosphor Icons (MIT license), kept as inline SVG
  paths in `assets/phosphor.js`. The home page (`index.html`) carries the same drawings inline, so
  they show before any script runs. The license text is `assets/Phosphor-Icons-LICENSE.txt`.
- Searching the deal list runs in a Web Worker (`assets/search-worker.js`, used through
  `assets/search-client.js`), so a slow phone doesn't freeze while the search index is built.
  `deals.html` allows it with `worker-src 'self'`: files from this site only, never a `blob:` or
  outside worker. The deal list is still downloaded by the page, and nothing typed leaves the browser.
- The home page (`index.html`) works as plain links without a script. Its script (`assets/home.js`)
  adds search (which opens the Deals page), the "Showing" box and the live Ending soon row. The
  deal list for that row is downloaded and read in its own Web Worker (`assets/home-worker.js`),
  only once Ending soon is on screen and never on a data saver or a very slow connection, so the
  page needs `script-src`, `connect-src` and `worker-src` `'self'`, like `deals.html`. It keeps
  nothing and sends nothing; the "who is it for" choices live only in the page address.
- Looks: `assets/look.js` (a blocking script in every `<head>`) and `assets/site.js` (deferred, every
  page) apply and change the color scheme (Colorful, Navy and gold, Bright blue) and Light, Dark or
  Match my device. The choice lives only in `localStorage` under `afp.look.v1`: no cookie, nothing
  sent. `tools/site-look/test.mjs` checks every scheme in light and dark for readable contrast, and
  that `look.js`, `site.js` and `style.css` agree on the names.
- Email: every `mailto:` link opens a "Before you email us" box first (`assets/site.js`) that says
  not to send an ID or Social Security number. The Contact page form (`assets/contact.js`,
  `assets/mail-form.js`) only fills in the visitor's own email app, so there is no Submit to a
  server and no outside form service. Don't add one: `form-action 'none'` and the privacy
  page both say it never happens. Suggestion-type topics go to the `+suggestions` address.
- Calendar, copy and share on a deal card (`assets/reminder.js`, `assets/clipboard.js`,
  `assets/share.js`) work in the browser: the calendar file is made on the spot and downloaded,
  nothing is sent or stored.
- Paid links: `WEBSITE_AFFILIATE_LINKS` in `assets/deal-card.js` is `false`, so no deal shows a
  "Paid link" yet. `tools/site-logic/test.mjs` fails if the switch changes without its message
  being updated. Before turning it on, read that message: GitHub Pages is not meant for
  sites built around commercial transactions, and every "No ads" line on the pages (search for
  `no ads`, `no banner`, `advertis`) must be rechecked, and the app's own wording kept in step.
- Near Me city, ZIP code, or state search: `assets/place-search.js` (pure functions) and `assets/near.js` read
  small public files in `data/place-search/` (`zip/NN.json` by the first two digits, `name/xx.json`
  by the first two letters). Only the file for what was typed is requested, so the typed words
  themselves never leave the browser, and the page never contacts the Census Bureau. A state typed in
  the box needs no file of its own: its map view is the `STATE_VIEWS` table in `place-search.js` (the
  same table as `src/lib/places.ts` in the app; change both together), and the file asked for is still
  the one named by the first two letters. The files are
  built by hand (rarely, about once a year) with `tools/place-search/build.mjs` from the Census
  Bureau's Gazetteer files (public domain) plus a short list of military bases. That list mirrors
  `INSTALLATIONS` in the app's `scripts/build-places.mjs`; change both together. Never hand-edit
  `data/place-search/`. `tools/site-logic/test.mjs` runs the search against the real files and
  fails if the script gains a network call, a storage call or a typed-text address.
- `tools/site-logic/test.mjs` (plain `node --test`, no package to install) also covers the contact
  form's email text, the deal page numbers, the life moments, the calendar file and the share
  links. It runs with the color checks in the "Site security check" workflow.
- `assets/vendor/maplibre-gl/` is the map library MapLibre GL JS, copied unchanged from its npm
  package with its license (BSD 3-Clause). `assets/vendor/maplibre-gl/README.md` says which
  version and how to update it.
- The "Site security check" workflow (`tools/site-security/check.mjs`) checks all of this on every
  pull request, plus the workflows (zizmor). CodeQL also scans the code.
- The "Near me map check" workflow (`tools/near-map-check/check.mjs`) opens the Near me page with
  the real map in Chrome on GitHub's computers when a pull request changes the page or its map
  library or the city search, checks that the security policy blocks nothing, that the page
  reaches no other website and that a typed city asks only for its one place file, and saves
  pictures. Its one package, playwright-core, is pinned to an exact version and
  hash in `tools/near-map-check/package-lock.json`. It never runs on a schedule, because
  OpenFreeMap's terms don't allow collecting its map data automatically.
- `/.well-known/security.txt` has to be renewed every year: the check fails 30 days before its
  `Expires:` date. Move the date forward by up to a year.
- Workflows: pin every action to a full commit hash with a `# v4`-style comment, give each job only
  the `permissions:` it needs, and use `persist-credentials: false` on checkout unless the job pushes.

# Security policy

This covers armedforcesperks.com and the Armed Forces Perks app, run by Armed Forces Perks LLC.

## Reporting a security problem

Please email **armedforcesperks@gmail.com** with what you found, where, and how to see it. Please
don't open a public issue for a security problem, and don't access anyone else's data or disrupt
the site while testing. We'll reply within a few business days and keep you posted until it's fixed.

The same contact is in [/.well-known/security.txt](https://armedforcesperks.com/.well-known/security.txt).

## How the site stays safe (for anyone changing it)

- The site has no accounts, ads, trackers or outside scripts, and nothing typed or saved on it is
  sent anywhere. Every page uses only the site's own files, with one exception: the Near me page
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
  the TypeScript types removed). Don't edit them by hand.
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
- `assets/vendor/maplibre-gl/` is the map library MapLibre GL JS, copied unchanged from its npm
  package with its license (BSD 3-Clause). `assets/vendor/maplibre-gl/README.md` says which
  version and how to update it.
- The "Site security check" workflow (`tools/site-security/check.mjs`) checks all of this on every
  pull request, plus the workflows (zizmor). CodeQL also scans the code.
- The "Near me map check" workflow (`tools/near-map-check/check.mjs`) opens the Near me page with
  the real map in Chrome on GitHub's computers when a pull request changes the page or its map
  library, checks that the security policy blocks nothing and that the page reaches no other
  website, and saves pictures. Its one package, playwright-core, is pinned to an exact version and
  hash in `tools/near-map-check/package-lock.json`. It never runs on a schedule, because
  OpenFreeMap's terms don't allow collecting its map data automatically.
- `/.well-known/security.txt` has to be renewed every year: the check fails 30 days before its
  `Expires:` date. Move the date forward by up to a year.
- Workflows: pin every action to a full commit hash with a `# v4`-style comment, give each job only
  the `permissions:` it needs, and use `persist-credentials: false` on checkout unless the job pushes.

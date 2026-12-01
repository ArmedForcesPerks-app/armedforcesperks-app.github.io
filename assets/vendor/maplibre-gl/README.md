# MapLibre GL JS 6.19.0

The map library for the Near me page (`/near.html`). Free and open source, BSD 3-Clause license
(`LICENSE.txt`). The libraries it includes are listed with their licenses in
`THIRD-PARTY-LICENSES.txt`.

These files are copied unchanged from the npm package `maplibre-gl@6.19.0` (its `dist/` folder and
`LICENSE.txt`). The package matched npm's published hash
`sha512-3bOrnfddggUYudLGJFsYFvqulUyvSxy4iQzd/uURI7ZhgYEZifdSrECujRSghaCpc+v/ZsFI0Y6ZsGSilEtE+w==`
on 2026-12-01, and `npm audit` found no known problems in it.

SHA-256 of each file:

```
01590c9875ea5bb0e8cdc534479f607f7d1695ca5debbccaf730edf5fa5f39e5  maplibre-gl.mjs
c8564c4a4147326a587c9cc4c2a871c4b02a6c37c3f1ea51da55be3220d4b112  maplibre-gl-worker.mjs
a90798a1953017790e590f7e1bd35ff103a8a4263972cb47290b78adf86f8c20  maplibre-gl.css
ee5fc05a0677eaf69601d2c7db0d9ecd6cc27c3abc1d0733bc9ed34707cf8ef2  LICENSE.txt
```

How the page uses it: `assets/near.js` loads `maplibre-gl.mjs` only after "Use my location" or
"Browse the map without location", and the library starts its helper (`maplibre-gl-worker.mjs`,
next to it) from this site. The map's own buttons, logo and credits box aren't used: the page has
its own zoom buttons and shows the map credits under the map. The map images come from OpenFreeMap
(`tiles.openfreemap.org`), the one outside address the page's security policy allows.

To update: run `npm pack maplibre-gl@<version>` and check that `npm view maplibre-gl@<version>
dist.integrity` matches the file's SHA-512, run `npm audit` on it, copy the same four files here,
rebuild `THIRD-PARTY-LICENSES.txt` from its dependencies, update this note, and test the Near me
page in light and dark, on a phone and a computer.

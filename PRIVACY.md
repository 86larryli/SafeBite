# Privacy Policy

_Last updated: 2026-07-03_

SafeBite is a browser extension that shows a restaurant's health-inspection
result on its Google Maps listing. **It does not collect, transmit, sell, or
share any personal data.** Everything runs locally in your browser.

## What the extension accesses

- **The Google Maps place page you're viewing** — SafeBite reads the restaurant's
  name, address, and coordinates from the page in order to identify the facility
  and pick the right county.
- **Public county health-inspection data** — to fetch the inspection result, it
  queries the relevant county's data source:
  - **San Francisco** and **Santa Clara County** — their public open-data APIs
    (`data.sfgov.org`, `data.sccgov.org`) are queried automatically when you view
    a restaurant there.
  - **San Mateo County** — its inspection portal (`smcehs.my.site.com`) is
    queried **only when you tap** "Check San Mateo inspection." That request
    sends the restaurant's name and city to the county portal to search for the
    facility. If it can't confidently find a match, SafeBite shows a link to the
    county portal instead.

These are the same public inspection records you could look up yourself on each
county's website.

## What it does with that data

- The restaurant identity and the returned inspection data are used **only** to
  build and display the inspection card, in your browser, during that session.
- Nothing is sent to any server operated by SafeBite. It has **no backend**, no
  analytics, and makes no network requests beyond the county lookups described
  above.
- The extension does not read, store, or transmit your Google account, location,
  payment information, browsing history, or any other personal data. It does not
  use the `storage` permission and keeps no database.

## Permissions

- **Host permissions** are limited to the three county data hosts listed in
  `manifest.json` (`data.sfgov.org`, `data.sccgov.org`, `smcehs.my.site.com`),
  used solely to read public inspection data.
- **`declarativeNetRequestWithHostAccess`** is used for a single, narrowly scoped
  rule: it sets the `Origin`/`Referer` headers on the San Mateo County portal
  request so the county's server accepts it. It does not block, redirect, or
  read any other traffic.

## Contact

Questions about privacy: **86larryli@gmail.com** or open an issue at
<https://github.com/86larryli/SafeBite/issues>.

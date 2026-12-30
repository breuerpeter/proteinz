# Development, release and recovery

## Run locally

Use Node 24 and npm. From the repository root, run `npm ci`, then `npm run dev` for the UI. Use the production build on localhost for service workers and camera tests. No account or API is needed for comparisons.

```sh
npm run typecheck
npm test
npm run build
npx playwright install chromium --only-shell
npm run e2e
```

Playwright starts a static preview at 127.0.0.1:4173 or reuses an existing server there. Run `npm run preview` to explore that build. The default locale is en-IE for deterministic euro fixtures. The [locale tests](e2e/locale.spec.ts) override it explicitly. The suite uses disposable profiles, generated camera frames and mocked provider responses. The visual tests write screenshots to the test output directory, or set `SCREENSHOTS` to keep them elsewhere. To check a full WebKit restart on a supported host, install Playwright WebKit and run `COLD_WEBKIT=1 npm run e2e -- --grep 'entire browser'`.

For an integrated Pages preview, copy `.dev.vars.example` to `.dev.vars`, then run `npm run pages -- --ip 127.0.0.1 --port 4173` after building. Keep that server open while running the same browser suite. The optional lookup uses the public project URL as its contact. See [lookup configuration, live checks and licensing](LOOKUP.md).

## How it works

Use the [product decisions](DECISIONS.md) to review trade-offs and the [specification](SPEC.md) for formulas and expected values.

- [Home](src/Offer.tsx) keeps the stage, the list and the dock beneath one sheet. Scan, the label form, the [keypad](src/Keypad.tsx) and the product sheet replace each other in that sheet.
- [The list](src/Results.tsx) shows every product in view with its one ranked amount. [Row swipes](SPEC.md#row-actions) act on the swiped ID, which can differ from the selected one. The last selected product ID is a local preference outside the collection. In the code, **selected** means that reference product, and the rows picked while [selecting several](SPEC.md#selecting-several-products) are **ticked**.
- [A shared link](src/shareLink.ts) carries its products after the `#`, so opening it sends no product data. The app reads the link at launch and whenever the address changes, and keeps it there until the recipient decides. [The comparison](src/proposals.ts) runs once more on the latest stored list before anything is saved. Links stay in chats for years. The [unit tests](src/shareLink.test.ts) hold a version 1 link made without the app. If that test fails, fix the reader and leave the link alone.
- [The upgrade](src/upgrade.ts) moves packs from an unexpired trip of an earlier version into the list once. It removes the old localStorage entry only after IndexedDB has the packs.
- [Storage](src/storage.ts) upgrades an older collection while reading it and stores the result with the next change. If the row cannot be opened at all, [the app](src/Unreadable.tsx) looks for an update and applies it at once.
- [The worker](src/sw.ts) of a new version takes over as soon as it has stored its files. Open copies keep running their own version, so the worker also serves the files of earlier versions. Several versions can therefore write to the same collection at once.
- [Each copy](src/offline.ts) asks the worker with `CHECK` whether it still belongs to the current version. It does so on a launch, a new connection, a change of worker and whenever its window appears or gains or loses the focus. Never infer that from browser events. A copy that is behind reloads when it is next idle and [continues at the same place](src/place.ts). It sends nothing to the old worker while a new one is waiting, because Chromium then puts the new one off by half a minute. Every later worker must keep answering `CHECK`, and `CHECK_SHELL` for copies of b226287 and earlier. The workers of those releases, after a rollback, wait for `APPLY_UPDATE`.
- Turning the [wheel](src/ProteinWheel.tsx) updates the displayed target for all rows. Releasing commits one choice. Key repeats, stars and deletions can outpace IndexedDB, so writes run one after another and each one changes the latest stored data. A failed write restores the committed state.
- [The product sheet](src/ProductEditor.tsx) shows and edits a product. Only a new or changed price or currency sets its date. Preserve the exact original for a label-only edit.
- `src/math.ts` uses exact decimal ratios and BigInt cross-products. For target T and pack protein A, cost is price × T / A. Use the same printed unit for energy and protein. Multiply pack, serving or 100 g values by the corresponding count. Omit comparisons requiring unknown inputs. A difference smaller than one display-currency increment for T is a cost tie. Compare each product with the true leader when marking ties. Use the separate [break-even calculation](SPEC.md#break-even-pack-price) for the read-only pack limit. It depends only on protein per pack and the converted price of the cheapest other pack in view.
- Best balance orders by the weighted geometric mean of protein per unit of display currency, protein per 100 kcal and (DIAAS / 100) raised to confidence / 100. The weights are fixed at 40/40/20. Missing quality contributes 1. Ties use relative tolerance 10⁻¹² of the larger utility. Leucine and optional nutrients are informational. The target is a unit of comparison.
- [Category data](src/catalog.json) and the [historical product fixture](e2e/fixtures/catalog.json) have separate roles. Keep the fixture out of the app bundle. Preserve stable category IDs and [quality provenance](CATALOG.md). A known energy below 3.8 kcal per gram of protein triggers one plausibility warning before save.
- The revision check in `src/storage.ts` runs in the same transaction as the write. Reapply a star, deletion or setting to the newer data. A copy that stays open reads the list again when it comes back to the front. When two tabs edit the same pack, resolve the conflict explicitly before writing. Verify that a stale editor cannot silently overwrite a deletion.
- `src/sw.ts` precaches the production shell, category definitions, local font, icons and decoder. API calls bypass the cache. Readiness requires a controlling worker, a complete cache with the files of this very copy, and working storage. A forced reload goes past the worker, so the worker claims that page when it asks. Retry repairs missing files online. Keep asset bodies unchanged at the edge for integrity checks. Workbox uses a patched glob override for the build. Retest precaching when updating dependencies.

### Shared controls

The [local components](src/components/ui) come from the official shadcn registry at `https://ui.shadcn.com/r/styles/new-york-v4/{name}.json` for `item`, `native-select`, `button`, `input` and `separator`. When refreshing them, preserve the local theme, direct Radix package imports and [license](src/components/ui/LICENSE.md). [Tailwind](src/registry.css) scans only that directory and omits Preflight. Plain CSS owns the dial and page layout.

Use `appearance: base-select` to style the open picker on supported desktops. Keep the system picker on touch devices and in browsers without support.

## Region and currency

[Device preferences](src/locale.ts) supply the locale for number formatting, up to two primary language codes plus English for name lookup, and the explicit region for the initial [supported currency](src/money.ts). If the region is absent or unsupported, ask once on the keypad before the first price. The user can set the currency independently in Settings. Country tags affect the order of [search results](LOOKUP.md#international-labels) locally. Keep imported barcodes exact.

## Exchange rates

The browser reads [one ECB table](https://api.frankfurter.dev/v2/providers/ecb/rates) from [Frankfurter](https://frankfurter.dev/) when it needs conversion. No key or Pages Function is involved. Keep the specific connect-src origin in public/_headers. No collection fields or prices go in the request.

Use [ECB publication dates](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html) when checking freshness. Daily reference rates can remain unchanged over weekends and holidays. The app validates one EUR-based observation date, then stores that public table under `protein-compare:eur-rates` in localStorage. It stays outside IndexedDB revisions and exports. A missing pair disables dependent comparisons. Keep a saved ISO currency readable even if a provider drops the quote.

## Install and recover

Open [proteinz](https://protei.nz/) online. In Android Chrome, use the menu to install the app. In iPhone Safari, use Share → Add to Home Screen → Open as Web App. Launch from the icon once online. Automated checks wait for `main[data-offline="ready"]`. On the phone verify a cold start in airplane mode.

Updates load automatically on a fresh launch, when you return to the idle list or when you switch from its window to another one. You can start working immediately, even offline. An open sheet, focused input, ticked product or **Undo** message defers the switch in that copy only. Other open copies update by themselves. If one of them then changes how the products are stored, the older copy updates at once and drops an unfinished entry, because it could not save it any more. An unfinished form ends when you close the app yourself. The last line of **Settings** shows the version and whether an update is ready.

Use **Settings → Export backup** to save `proteinz-YYYY-MM-DD.json` before clearing browser data. Anyone using the profile or reading the unencrypted file can see the collection. Separate devices, profiles, installed apps and preview URLs may have separate stores. To recover your data, use **Choose backup**, check the product count, export the current collection, then confirm **Restore backup**. Restoring a validated UTF-8 JSON backup replaces the collection atomically. The current size limit is 6 MiB. Unsaved edits are excluded. Backups from earlier versions restore, and each category favorite becomes a star. An earlier version of the app cannot read a new backup. There is no sync. In a temporary session, export before closing.

## Release to Cloudflare Pages Free

1. Confirm the account and project identity. Use [Pages Git integration](https://developers.cloudflare.com/pages/configuration/git-integration/) with only `breuerpeter/proteinz`. Use project `protein-compare`, root directory, production branch `main`, Node 24, build command `npm run build` and output `dist`. Set `OFF_CONTACT` in both environments as documented above. Keep secrets outside Git. The project serves `protei.nz` through [Pages custom domains](https://developers.cloudflare.com/pages/configuration/custom-domains/). The proxied apex CNAME points to `protein-compare.pages.dev`. Routine releases need no DNS changes.
2. Verify the origin and GitHub login with `GH_REPO=breuerpeter/proteinz gh api user --jq .login`. The [Pages branch preview](https://developers.cloudflare.com/pages/configuration/preview-deployments/) must pass the checks below before promoting the exact commit. Use a disposable profile for smoke tests. Preview URLs have separate local storage.
3. For an authorized release fast-forward main to the verified commit. Pushing main triggers production. Check the Cloudflare Pages deployment against that commit and [the canonical site](https://protei.nz/). Compare index.html, its hashed asset paths and sw.js against the preview. `public/_routes.json` limits Functions to `/api/off/*`. All core paths are static. Verify HTTPS, root service-worker scope, manifest and all icon requests, immutable hashed assets, revalidated HTML and worker, and uncached lookup POSTs.
4. On both preview and production, open the site in a fresh browser profile. Confirm the stylesheet loads as CSS and the worker finishes installing. Request `/static/missing-release-check.css` and expect HTTP 404 without `immutable`. The top-level `public/404.html` prevents Pages from serving the app for unknown assets. The build writes exact cache rules to `dist/_headers` for each hashed file. A wildcard once allowed an old HTML response to be cached for a year at a new stylesheet URL during rollout. If this happens again, publish fresh asset URLs so existing browsers can recover without losing saved products.
5. To recover a release, first verify that the replacement can read the current collection schema. Check a counted label, missing energy, a missing price, the display currency and a 26 g target. A build that only reads schema 2 cannot open a schema 3 collection. Builds up to `b226287` then start an empty temporary session. Later ones say that they cannot open the products and wait for an update. Both leave the stored data untouched. Builds limited to 10–60 g in five-gram steps can reject a valid current collection even with the same schema version. Prefer a forward fix if incompatible. For a compatible release, select a previous successful production deployment in Pages and [roll back](https://developers.cloudflare.com/pages/configuration/rollbacks/). Revert the faulty source change before the next deployment. Keep the hostname stable and never clear personal storage as an update step.

## First-shop checks

Run the [first shop](SPEC.md#first-shop) in a disposable en-IE profile. Verify the one-price case in both entry orders. The unpriced pack must show its limit without filling its price. Delete every product and check that the opening screen returns with **Undo**. Restore an export and expect every product and star.

Repeat a manual 20 g pack as 10 g × 2 servings and 40 g per 100 g × 0.05 kg. At €1.20 expect €1.50 for 25 g protein each time. Complete a counted label without a weight or calories. Open its price, close without finishing and relaunch. Check that the printed basis is retained.

### International checks

- Start clean profiles with de-CH, fr-CA, en-NZ and ja-JP. Expect CHF, CAD, NZD and JPY. In French Canada type 3.5 and expect a comma in the displayed amount. With en or es-AR, keep the wheel usable and require a supported currency before the first price.
- In USD with EUR 1 = USD 1.25, check that €1.10 displays as $1.38. Open the product and **More** to verify the original price and its date. Change only the name and check the exact original survives. Disconnect before switching to an uncached currency. Verify dependent costs are unavailable and calories still compare. Reconnect for recovery.
- Verify whole yen and large rupiah amounts and long currency codes on a narrow phone. Check that full amounts remain available in the product sheet.

### Saved collection fixture

For the regression checks below, set EUR and add these [test labels](e2e/fixtures/catalog.json) on a clean profile. Use the same names to distinguish packs. A fresh installation has no retail product catalog.

| ID | Name | Category | Pack (g) | Protein (g/100 g) | kcal/100 g | Price |
|---|---|---|---:|---:|---:|---:|
| p01 | ja! Skyr Natur | Skyr | 500 | 10.6 | 65 | €1.29 |
| p03 | Arla Der Cremige Natur | Skyr | 400 | 9.6 | 102 | €1.99 |
| p04 | ja! Speisequark Magerstufe | Low-fat quark | 500 | 11.8 | 68 | €1.19 |
| p02 | Arla Skyr Natur | Skyr | 450 | 11 | 63 | €1.10 |


Star p01. The [browser fixture](e2e/labels.ts) also exercises loading an existing saved collection.

## Vernier UI checks

1. Build, run `npm run e2e -- e2e/vernier.spec.ts e2e/vernier-results.spec.ts e2e/row-actions.spec.ts e2e/select.spec.ts e2e/visual.spec.ts` and inspect the screenshots. Check 320, 390, 430, 768 and 1440 CSS px, light and dark. Confirm a fixed pointer, unobscured Settings gear and legible selected and leading rows. Use [the worked example](SPEC.md#comparing-several-products) as the numeric reference.
2. With the four products visible, tap a mark and drag 150 px, which is ten grams, each way. Flick, and touch the wheel while it rolls. Use Home, End, arrows and Page keys. Cancel a drag. Expect 1–100 g in whole steps, no shelf price or limit change and no persisted change on cancellation. Reload after a successful change. The target must survive.
   At 320 px offline, set 22 g. The digits and **g** should share a baseline, with the wordmark centered below and the scale on both sides. The accessibility tree should show one heading named “22 g protein”. Switch between 1 and 100 g. The wordmark should stay in place and the amount centered, clear of both corner buttons.
3. Switch references repeatedly. Check that **less** and **more** swap, calorie and cost directions are independent, and row boxes, numeric right edges, scroll offset and the dock stay fixed. Filter to Skyr and change the sort. The dock limit follows the category.
4. Set p02 to €1.19 and p01 to €1.29 in Skyr. Select p01. At 25 g expect **same** on p02, both rows lime and only the first one taller. At 50 g expect a saving with every row in the same place. The limit on p02 stays €1.20. Check missing energy, unpriced rows, large conversions, long names and equal products.
5. On touch, open a product and tap its price. Type an amount, close and reopen. Expect the original. Repeat and finish. Copy for another size and expect a blank barcode and price and a required weight. The keyboard stays closed until an input is tapped.
6. Create a new category in a product and close without saving. Check no category was stored.

### Row actions

Use the [fixture](#saved-collection-fixture) with p02 selected and p01 starred.

1. Swipe p01 right. Its star rolls out. Swipe right again. It rolls in from the left and settles with the same tilt. p02 stays selected throughout. Star all four products, including two in one category.
2. Swipe right by less than 76 px, scroll diagonally, cancel a swipe and turn the wheel. Expect no change and no new selection.
3. Swipe p01 left. It disappears with **Undo** and no browser prompt. Undo restores its star. Delete p01 and p03 in a row, then undo once. Both return.
4. Delete the selected p02. The leader becomes selected. Undo restores p02 and its selection.
5. Select a starred row between two starred rows. Its whole star turns a deeper shade, tips included. No tip of a neighboring star shows inside the highlight. Check light, dark and 320 px.
6. Repeat both actions from the product sheet with a keyboard. Turn on reduced motion and repeat the swipes.
7. Hold p01 until it ticks, then tap p03 and p02. Expect **3 selected**, no highlight and every amount in place. Swipes change nothing. Delete, then undo once. All three return and p02 is selected again. In an installed Android app the back gesture ends selecting without closing the app.
8. Delete a product in a second tab, then star it in the first. Expect the list to update without bringing it back. Edit a product in both tabs. Expect a choice before the second save.

### Sharing between phones

The [browser tests](e2e/share.spec.ts) cover the link, the offer and offline use. Only real phones show what a chat app does with the message. Install the version under test on an Android phone and an iPhone. Send test products, because a link contains prices and shops. Preview and production links open different apps.

1. Share one product from its sheet through WhatsApp. Then hold a row, tick ten and share those. Expect the whole link to be tappable up to its last character. If WhatsApp folds the message behind **Read more**, tap the link before and after unfolding it. Expect the same offer. A cut link must show **This link is incomplete or damaged** and save nothing.
2. On Android tap the link while proteinz is closed. Expect **Shared products** in the installed app or [in the browser](DECISIONS.md#9-pass-on-a-price-in-the-chat). If the app opened, half-enter a label, switch to WhatsApp and tap the link again. Expect the label unchanged with **Save or close this first. Then the shared products open.** Close the label and expect the offer.
3. On the iPhone, and on Android if the browser opened, expect **Copy link** above the products. Copy it, open proteinz from the Home Screen, tap the scan button and paste into **Name or barcode**. Expect the same offer. Save, close the app and reopen it in airplane mode. The product remains. On Android also save another product in the browser while the app stays open, then return to the app. Expect that product on its list.
4. Tap the preview card above the link, if WhatsApp shows one. Expect the same offer. If proteinz opens without it, the card has dropped the products.
5. Tick two rows, open the share menu and cancel. Expect the same ticks.

## Manual release checks

- Use [the live lookup checks](LOOKUP.md#release-check). Confirm camera fallback, manual completion and cancellation of late results. On an actual phone measure a repeat scan through shelf-price entry with camera permission already granted. Aim for under ten seconds, logging setup time separately.
- Install on Android and iPhone. Launch online, export, enable airplane mode and close the app fully. Reopen, scan a known code, enter an unfamiliar label manually and restore a backup offline. Check keyboard behavior, 200% zoom, file selection and camera shutdown on backgrounding.
- Deploy during editing in a disposable profile. Expect no interruption, update prompt or lost changes. Open a second copy and expect the new version there, in the last line of Settings. Save in the first copy, leave it and return. Expect the same place in the list and the new version. On a computer repeat this with two windows side by side, only clicking from one to the other. Check new assets and products, then a cold offline relaunch. Test incomplete-cache recovery through Settings.
- Before a release that stores anything differently, raise `schemaVersion`, also for a wider or narrower range of values. Add the row that the last release stored to `e2e/fixtures/stored-vN.json`, written by its own code. Never change an earlier row to make [its test](src/storage.test.ts) pass. Consider keeping the old row beside the new one, in case the upgrade is faulty. Versions that cannot read the new row cannot reset it either, so they leave no such copy behind.
- For icon changes edit `public/mark.svg`, run `node scripts/icons.mjs`, inspect all PNGs and rebuild. Verify the browser and installed icons including a circular Android mask.

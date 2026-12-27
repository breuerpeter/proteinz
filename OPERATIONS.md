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

- The dial stays beneath one task sheet. Add defaults to Scan. If the camera is unavailable, the next Add reuses the successful Search or [Manual](SPEC.md#manual-entry) path this trip. Keep all three paths available. Full label continues inside Add. [The example](src/draft.ts) supplies one interactive fictional comparison only on an empty profile.
- [This trip](src/trip.ts) keeps complete temporary labels and a camera fallback in localStorage. A future launch after 24 hours of inactivity expires it. Only saved items enter the IndexedDB collection and backups. The last selected product ID is a separate local preference.
- [The ranked list](src/Results.tsx) combines saved and trip items, or shows the two examples. It supplies navigation, scope, local search and comparison. [Row actions](SPEC.md#row-actions) can target a different ID from the selected reference.
- A [ruler drag](src/ProteinRuler.tsx) updates the displayed target for all rows. Releasing commits one choice. Key repeats can outpace IndexedDB, so apply the last pending choice to the latest revision. A failed write restores the committed setting.
- [Edit](src/ProductEditor.tsx) handles both label and price. Only a new or changed price or currency sets its date. Preserve the exact original for a label-only edit.
- `src/math.ts` uses exact decimal ratios and BigInt cross-products. For target T and pack protein A, cost is price × T / A. Use the same printed unit for energy and protein. Multiply pack, serving or 100 g values by the corresponding count. Omit comparisons requiring unknown inputs. A difference smaller than one display-currency increment for T is a cost tie. Count each product at least one increment cheaper when ranking. Use the separate [break-even calculation](SPEC.md#break-even-pack-price) for the read-only pack guidance. It depends only on protein per pack and the converted reference price.
- Balanced ranks by the weighted geometric mean of protein per unit of display currency, protein per 100 kcal and (DIAAS / 100) raised to confidence / 100. Weights start at 40/40/20 and are divided by their sum. Missing quality contributes 1. Balanced ties use relative tolerance 10⁻¹² of the larger utility. The direct index sets the selected reference to 100. Leucine and optional nutrients are informational. The target is a unit of comparison.
- [Category data](src/catalog.json) and the [historical product fixture](e2e/fixtures/catalog.json) have separate roles. Keep the fixture out of the app bundle. Preserve stable category IDs and [quality provenance](CATALOG.md). A known energy below 3.8 kcal per gram of protein triggers a plausibility check before save.
- The revision check in `src/storage.ts` runs in the same transaction as the write. When two tabs edit the same pack, resolve the conflict explicitly before writing. Verify that a stale editor cannot silently overwrite a deletion.
- `src/sw.ts` precaches the production shell, example and category definitions, local font, icons and decoder. API calls bypass the cache. Readiness requires a controlling worker, a complete cache and working storage. Retry repairs missing files online. Keep asset bodies unchanged at the edge for integrity checks. Workbox uses a patched glob override for the build. Retest precaching when updating dependencies.

### Shared controls

The [local components](src/components/ui) come from the official shadcn registry at `https://ui.shadcn.com/r/styles/new-york-v4/{name}.json` for `item`, `native-select`, `button`, `input` and `separator`. When refreshing them, preserve the local theme, direct Radix package imports and [license](src/components/ui/LICENSE.md). [Tailwind](src/registry.css) scans only that directory and omits Preflight. Plain CSS owns the dial and page layout.

Use `appearance: base-select` to style the open picker on supported desktops. Keep the system picker on touch devices and in browsers without support.

## Region and currency

[Device preferences](src/locale.ts) supply the locale for number formatting, up to two primary language codes plus English for name lookup, and the explicit region for the initial [supported currency](src/money.ts). If the region is absent or unsupported, ask once before the first real price. Keep the example available in EUR. The user can set the currency independently in Settings. Country tags affect the order of [search results](LOOKUP.md#international-labels) locally. Keep imported barcodes exact.

## Exchange rates

The browser reads [one ECB table](https://api.frankfurter.dev/v2/providers/ecb/rates) from [Frankfurter](https://frankfurter.dev/) when it needs conversion. No key or Pages Function is involved. Keep the specific connect-src origin in public/_headers. No collection fields or prices go in the request.

Use [ECB publication dates](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html) when checking freshness. Daily reference rates can remain unchanged over weekends and holidays. The app validates one EUR-based observation date, then stores that public table under `protein-compare:eur-rates` in localStorage. It stays outside IndexedDB revisions and exports. A missing pair disables dependent comparisons. Keep a saved ISO currency readable even if a provider drops the quote.

## Install and recover

Open [proteinz](https://protei.nz/) online. In Android Chrome, use the menu to install the app. In iPhone Safari, use Share → Add to Home Screen → Open as Web App. Launch from the icon once online. Automated checks wait for `main[title="Ready offline"]`. On the phone verify a cold start in airplane mode.

Updates load automatically on a fresh launch or when you return to the idle dial. You can start working immediately, even offline. An open sheet, active draft, focused input or another open copy defers the switch. Use Save to retain a pack past the current trip. An unfinished form ends when you close the app yourself.

Use **Settings → Export backup** to save `proteinz-YYYY-MM-DD.json` before clearing browser data. Anyone using the profile or reading the unencrypted file can see the collection. Separate devices, profiles, installed apps and preview URLs may have separate stores. To recover your data, use **Choose backup**, check the product count, export the current collection, then confirm **Restore backup**. Restoring a validated UTF-8 JSON backup replaces the collection atomically. The current size limit is 6 MiB. Temporary products and unsaved edits are excluded. Save any temporary packs you want to keep before exporting. A successful restore clears the current trip. There is no sync. In a temporary session, export before closing.

## Release to Cloudflare Pages Free

1. Confirm the account and project identity. Use [Pages Git integration](https://developers.cloudflare.com/pages/configuration/git-integration/) with only `breuerpeter/proteinz`. Use project `protein-compare`, root directory, production branch `main`, Node 24, build command `npm run build` and output `dist`. Set `OFF_CONTACT` in both environments as documented above. Keep secrets outside Git. The project serves `protei.nz` through [Pages custom domains](https://developers.cloudflare.com/pages/configuration/custom-domains/). The proxied apex CNAME points to `protein-compare.pages.dev`. Routine releases need no DNS changes.
2. Verify the origin and GitHub login with `GH_REPO=breuerpeter/proteinz gh api user --jq .login`. The [Pages branch preview](https://developers.cloudflare.com/pages/configuration/preview-deployments/) must pass the checks below before promoting the exact commit. Use a disposable profile for smoke tests. Preview URLs have separate local storage.
3. For an authorized release fast-forward main to the verified commit. Pushing main triggers production. Check the Cloudflare Pages deployment against that commit and [the canonical site](https://protei.nz/). Compare index.html, its hashed asset paths and sw.js against the preview. `public/_routes.json` limits Functions to `/api/off/*`. All core paths are static. Verify HTTPS, root service-worker scope, manifest and all icon requests, immutable hashed assets, revalidated HTML and worker, and uncached lookup POSTs.
4. On both preview and production, open the site in a fresh browser profile. Confirm the stylesheet loads as CSS and the worker finishes installing. Request `/static/missing-release-check.css` and expect HTTP 404 without `immutable`. The top-level `public/404.html` prevents Pages from serving the app for unknown assets. The build writes exact cache rules to `dist/_headers` for each hashed file. A wildcard once allowed an old HTML response to be cached for a year at a new stylesheet URL during rollout. If this happens again, publish fresh asset URLs so existing browsers can recover without losing saved products.
5. To recover a release, first verify that the replacement can read the current collection schema. Check a counted label, missing energy, the display currency and a 26 g target. Builds limited to 10–60 g in five-gram steps can reject a valid current collection even with the same schema version. Prefer a forward fix if incompatible. For a compatible release, select a previous successful production deployment in Pages and [roll back](https://developers.cloudflare.com/pages/configuration/rollbacks/). Revert the faulty source change before the next deployment. Keep the hostname stable and never clear personal storage as an update step.

## First-trip checks

Run the [first trip](SPEC.md#first-trip) in a disposable en-IE profile. Verify the one-price case in both entry orders. Selecting the priced pack must expose the other pack’s limit, without filling its price. Verify a new real item replaces the example and one remaining item hides the favorite action. Save one pack and restore an export. Only saved packs should return.

Repeat a manual 20 g pack as 10 g × 2 servings and 40 g per 100 g × 0.05 kg. At €1.20 expect €1.50 for 25 g protein each time. Complete a counted label without a weight or calories. Edit its price, cancel and relaunch. Check that the printed basis is retained.

### International checks

- Start clean profiles with de-CH, fr-CA, en-NZ and ja-JP. Expect CHF, CAD, NZD and JPY. In French Canada type 3.5 and expect a comma in the displayed amount. With en or es-AR, keep the example usable and require a supported currency before the first real price.
- In USD with EUR 1 = USD 1.25, check that €1.10 displays as $1.38. Open the selected row to verify the original price and saved date. Change only the name in Edit and check the exact original survives. Disconnect before switching to an uncached currency. Verify dependent costs are unavailable and calories still compare. Reconnect for recovery.
- Verify whole yen and large rupiah amounts, long currency codes and signed badges on a narrow phone. Check that full amounts remain available in details.

### Saved collection fixture

For the regression checks below, set EUR and use **Add → Manual → Full label** for these [test labels](e2e/fixtures/catalog.json) on a clean profile. Use the same names to distinguish packs. A fresh installation has no retail product catalog.

| ID | Name | Category | Pack (g) | Protein (g/100 g) | kcal/100 g | Price |
|---|---|---|---:|---:|---:|---:|
| p01 | ja! Skyr Natur | Skyr | 500 | 10.6 | 65 | €1.29 |
| p03 | Arla Der Cremige Natur | Skyr | 400 | 9.6 | 102 | €1.99 |
| p04 | ja! Speisequark Magerstufe | Low-fat quark | 500 | 11.8 | 68 | €1.19 |
| p02 | Arla Skyr Natur | Skyr | 450 | 11 | 63 | €1.10 |


Save the first three, select p01 and star it. Add p02 and choose **Use label** for a temporary item or **Save product** for a permanent one. The [browser fixture](e2e/labels.ts) also exercises loading an existing saved collection.

## Vernier UI checks

1. Build, run `npm run e2e -- e2e/vernier.spec.ts e2e/vernier-results.spec.ts e2e/row-actions.spec.ts e2e/visual.spec.ts` and inspect the screenshots. Check 320, 390, 430, 768 and 1440 CSS px, light and dark. Confirm a fixed pointer, unobscured Settings gear and legible selected state. Use [the worked example](SPEC.md#comparing-with-a-saved-collection) as the numeric reference.
2. With the four products visible, tap a graduation and drag ten ticks each way. Use Home, End, arrows and Page keys. Cancel a drag. Expect 1–100 g in whole steps, no shelf price or limit change and no persisted change on cancellation. Reload after a successful change. The target must survive.
   At 320 px offline, set 22 g. The digits should reach the top of the **p** and the accessibility tree should show one heading named “22 g protein”. Switch between 1 and 100 g. The **g** and wordmark should stay in place, clear of both corner buttons.
3. Switch references repeatedly. Check sign reversals, calorie and cost directions independently, rank order, fixed button and row boxes, numeric right edges, stable empty slots and no keyboard. Scroll a long list, tap a partly visible row and verify the same scroll offset. Filter to Skyr, switch sort and search locally. Selecting a result must leave the search in place.
4. Save p02 at €1.19, then select p01. At 25 g expect Same and a €1.20 limit on p02. At 50 g expect a saving and the same €1.20 limit. Check missing energy and unpriced rows, large conversions, long names and equal products. No extra row should appear for Balanced.
5. On touch, tap the highlighted shelf price. Close the editor and reopen it with **Edit** underneath. The keyboard stays closed until an input is tapped. Replace the price, close, reopen and verify the original. Repeat and save. Check the first tap selects the amount and subsequent taps can place the caret. On a copied size, verify blank barcode and price and a focused weight field.
6. In Settings adjust Balanced weights and close immediately. Verify the last valid mix persists, all zero is rejected and Reset restores the defaults. In Edit create a new category and cancel. Check no category was stored.

### Row actions

Use the [fixture](#saved-collection-fixture) with p02 on this trip and p01 selected. Expect only **Add** in the footer.

1. Swipe p02 right. **Save & star** appears. Tap away, then repeat with Escape and vertical scrolling. Each dismissal leaves p02 temporary and p01 selected and starred. Verify a diagonal scroll, a canceled swipe and a ruler drag cause no product action.
2. Swipe p02 left. Open **Edit**, change its price and choose **Use label**. Only p02 changes. Repeat with **Remove** and cancel at the prompt naming p02. Reveal **Delete** for a saved product and cancel. Both products remain.
3. Swipe p02 right and tap **Save & star**. Reopen offline. Expect p01 still selected, p02 saved exactly once and only p02 starred in Skyr. Use the keyboard to select p02, open its nutrition details and **Unstar** it. The saved pack remains. Verify editor deletion is reachable without swiping.
4. Compare a temporary pack without a price. Select it and check **Enter price** opens Edit. No favorite action should appear until it has a price. Confirm the examples have no swipe actions.
5. Flick a row right and immediately tap its action. Expect exactly one change. Repeat with a drag back across the button. Expect dismissal without a change. Check that the list still scrolls vertically.
6. Open a saved pack’s nutrition details and delete that pack in a second tab. Try to star it in the first tab. Expect the sheet to close and **Review changes** to be visible. A storage failure while the pack still exists should show the error inside the sheet and allow a retry.

## Manual release checks

- Use [the live lookup checks](LOOKUP.md#release-check). Confirm camera fallback, remembered method, manual completion and cancellation of late results. On an actual phone measure a repeat scan through shelf-price entry with camera permission already granted. Aim for under ten seconds, logging setup time separately.
- Install on Android and iPhone. Launch online, export, enable airplane mode and close the app fully. Reopen, scan a saved code, enter an unfamiliar label manually and restore a backup offline. Check keyboard behavior, 200% zoom, file selection and camera shutdown on backgrounding.
- Deploy during editing in a disposable profile. Expect no interruption, update prompt or lost changes. Close other copies and relaunch online after saving. Check new assets and saved products, then a cold offline relaunch. Test incomplete-cache recovery through Settings.
- For icon changes edit `public/mark.svg`, run `node scripts/icons.mjs`, inspect all PNGs and rebuild. Verify the browser and installed icons including a circular Android mask.

# proteinz | Product specification

Compare grocery products for the same amount of protein on a phone, including offline. The shopper can evaluate an unfamiliar pack without saving it. The [design decisions](DECISIONS.md) explain the trade-offs. [Operations](OPERATIONS.md) covers verification, releases and recovery.

## 1. Start here — the acceptance scenario

### First trip

1. On a clean en-IE profile, show **Example** with Greek yogurt selected and a Protein bar. At 25 g protein, the €3.00 yogurt costs €1.50 per portion and the €1.50 bar costs €1.88. The bar shows +€0.38, +100 kcal and **Pay up to €1.20**. Tap the bar. The yogurt’s limit becomes €3.75. Neither example enters Search, storage or export.
2. Use **Add first product → Manual**. With **Per pack**, enter 50 g protein and €3.00. Choose **Use label**. Only Pack 1 remains. Show €1.50 and 0.5 packs. Omit calories because none are known.
3. Add a second pack containing 20 g protein and no price. It becomes selected. Show its portion as 1.25 packs. Tap Pack 1. Pack 2 now shows **Pay up to €1.20**. The app must never copy that amount into the label.
4. Select Pack 2, tap **Enter price** and enter €1.00. Choose **Use label**. Pack 1 now shows +€0.25 for 25 g protein. Choosing Pack 1 reverses the sign. Add a third product and compare all three in the same list. No extra comparison step is needed.
5. Save one priced pack in Edit. Reload offline. Both temporary and saved items can reappear in the same list. A backup contains only the saved product.

### Comparing with a saved collection

Use the [historical labels](e2e/fixtures/catalog.json) only as [test fixtures](OPERATIONS.md#saved-collection-fixture). Set Arla Skyr Natur (p02) to €1.10, select it, set 25 g protein, All and By cost. Keep p01 as category favorite.

| Product | Pack | Pay up to | Portion cost | Cost gap | Energy | Energy gap | Portion |
|---|---|---|---|---|---|---|---|
| p04 low-fat quark | €1.19 / 500 g | €1.31 | €0.50 | −€0.05 | 144 kcal | +0.9 | 212 g |
| p02 Arla Skyr Natur | €1.10 / 450 g | | €0.56 | | 143 kcal | | 227 g |
| p01 ja! Skyr Natur | €1.29 / 500 g | €1.17 | €0.61 | +€0.05 | 153 kcal | +10 | 236 g |
| p03 Arla Der Cremige | €1.99 / 400 g | €0.85 | €1.30 | +€0.74 | 266 kcal | +122 | 260 g |

The table is a numerical oracle. Display these values in the two groups described below. Independently rounded figures can differ from a displayed gap by one increment. Select p01. The p02 row shows −€0.05, −10 kcal and **Pay up to €1.20**. Filtering to Skyr makes p02 first and p01 second. Favorites never affect ordering.

## 2. One dial with task sheets

### Vernier interaction model

Use the approved **Side by side** arrangement. Keep the cobalt dial with a fixed lime pointer, Settings top right and Offline top left only when needed.

The dial has one heading. Align the live number, **g** and lowercase **proteinz** wordmark on a shared baseline. The top of **22** lines up with the top of **p**. Repeat the lime pointer over the **i** and set the **z** to 50% opacity. Reserve room for **100** so the unit and wordmark stay fixed. Give the heading the accessible name “25 g protein” at 25 g, updating the number with the ruler.

Start at 25 g unless a saved target exists. Accept 1–100 g in whole grams. Move one tick per gram, with numbered graduations every five. A leftward drag increases the target. Tapping a tick sets it. Support arrows, Page Up/Down in tens and Home/End. Preview during a drag, restore on cancellation and persist the last accepted target. A failed write must be visible and allow retry.

At 390 CSS px use the compact 152 px dial and 100 px rows. Each row has a narrow rank gutter and two aligned groups.

- **Left** contains the name with an optional favorite mark, shelf price with pack size, then the whole-pack limit if available. These values do not respond to the protein ruler. Show total protein per pack only in details.
- **Right** contains the portion cost in the strongest weight, energy, then portion mass or fraction of a pack. Place signed cost and calorie badges immediately before their corresponding absolute amounts. Teal indicates lower, raspberry higher, neutral an exact energy tie or a cost tie under the one-increment rule. Keep plus/minus signs visible.
- Keep the same tracks, heights and number anchors when a value or comparison is unavailable. Use tabular figures and right alignment. No duplicate product or portion summary above the list. Keep the ruler, rank controls and a single full-width footer button reachable while the list scrolls. Show **Add first product** with the example and **Add** thereafter. A wider screen centers the same layout.

### Launch and product selection

Show examples only with zero products. Prefer the last available personal selection, then the latest saved product, then a remaining trip item. A successful acquisition selects the product. A local barcode match reopens it without creating a duplicate. Select by ID, including for different sizes of the same product. Keep example selections out of personal history.

Tap any other row to change the reference in place. On the highlighted personal product, use the **Pay up to** line for a pencil and **Edit**, or **Enter price** if unpriced. Include the shelf price above in the same tap target. Tapping the rest of the highlighted row opens **Nutrition & sources** for its full name, basis, original price and date or trip status, nutrient values and comparison details. Use a single sheet above home for this, Add, Edit, Settings or Offline. Closing returns to the list. Keep the keyboard closed until the shopper focuses an input.

### Row actions

Swipe a saved or temporary product horizontally to reveal buttons within that row. Keep the product identifiable and the other rows still. Examples are read-only.

| Gesture | Saved product | This trip | Access without swiping |
|---|---|---|---|
| Swipe right | **Star** or **Unstar** | **Save & star** | Beside the name in **Nutrition & sources** |
| Swipe left | **Edit** and **Delete** | **Edit** and **Remove** | **Edit** or **Enter price** on the highlighted row, then the editor’s delete or discard action |

Hide favorite actions for an unpriced product, a pending currency choice or a single product. Count saved and temporary products together before filtering.

Open swipe actions on one row at a time. Tap away, press Escape or scroll to dismiss them. Preserve vertical scrolling and keep horizontal drags on the ruler independent. Even a full swipe just reveals actions. Require a separate tap to act. A canceled gesture must never select, edit, save or remove a pack.

Act on the swiped row’s ID, even when another product is selected. Keep that reference, search and scope. For **Delete** and **Remove**, show a native confirmation naming the pack. Cancel leaves the pack and its preference intact.

### This trip

A complete unsaved label is usable even with no price. Keep the latest accepted snapshot, custom category if any, and a successful camera fallback on this device. Expire the trip only on a future launch at least 24 hours after activity. Incomplete edits cannot replace the last usable snapshot. **Discard offer** in Edit removes a temporary pack. Promoting it to Saved preserves its identity once. Backups exclude temporary entries and the demo. Restoring a backup clears the trip.

### What changes the collection

- **Add** is the sole entry point for new packs. Start the camera and keep barcode entry, Search and Manual available immediately. After a camera failure remember the successful alternative for this trip. Stop capture on switch, backgrounding, dismissal or match.
- **Use label** applies a temporary label and optional price. **Save product** creates a record with a valid price and label. **Save changes** commits a saved label and price together. Cancel preserves the previous record. Preserve the original timestamp and currency for unrelated edits. Set a new confirmation time only on first save or a price or currency change. Report errors without discarding input.
- **Save & star** saves the accepted trip label once and sets it as the [category favorite](#categories-and-preferences). **Unstar** keeps the saved product. Deleting a saved product requires confirmation and clears its preference.
- For a different pack of a saved product use **Add → Scan → Copy for another size**. Reuse label data, drop the barcode, price and record identity and require a different weight.

### Rankings and comparison

The ranked list also serves as product navigation. Keep distinct saved and temporary packs together, including unpriced ones. Use the same row at every count. With one product omit redundant controls and self-comparison. With two or more provide cost, calories and Balanced sorts. Show the selected category and All when the two scopes differ. The list search filters locally by name, brand, category, retailer and barcode. Retain the reference visible when starting a search. Add search handles online discovery.

Rank the entire chosen scope before text search. Show numbers only with at least two eligible products. Keep ineligible products selectable after the ranked items. Keep exact ordering independent of the selected reference, using stable IDs to resolve exact ties. Changing target may affect rank numbers through the one-increment rule but must never reorder rows. Sort, filter, label changes or membership changes can change order. Preserve scroll on selection, even for partially visible rows.

Each alternative is the candidate and the highlighted item is the reference. Never show a self-difference. A missing candidate price still permits a pack limit from a priced reference. If the selected price or its conversion is missing, omit cost comparisons and limits until a priced reference is chosen. Compare calories independently. Show “No price” for an unpriced pack and a dash for unavailable portion cost.

### Manual entry

In **Add → Manual**, ask for the protein as printed. Start with **Per pack**, a single positive protein field and an optional shelf price in the displayed currency. Show only the additional fields the selected basis requires. A complete label enables **Use label** even with an empty price.

| Printed basis | Input for a 20 g protein pack | Other required field |
|---|---|---|
| Per pack | 20 g | None |
| Per serving | 10 g | 2 servings in pack. Fractional counts such as 2.5 are valid. |
| Per 100 g | 40 g | 50 g usable pack weight. Also accept kg, oz and lb. |

**Use label** becomes available when the basis is complete and every supplied value is valid. Use **Other** with unknown quality by default. For unnamed manual packs, assign **Pack 1**, **Pack 2** and so on, skipping names in both saved and trip lists. Preserve explicit names and never renumber earlier packs. A shopper can compare this pack and add a name, category, energy or other details later. Opening **Full label** keeps the barcode, supplied values and units, even if a required count is still missing. Validate the shelf price in place without moving it.

### Label editor

Use one continuous form in **Edit** and **Add → Manual → Full label**. Keep it inside the same task sheet. Shoppers can scroll to every field without expanding a section or opening another sheet.

1. Start with Name and Shelf price together. Follow with Category and **New**, then Usable grams alongside Weight basis.
2. Keep all eight nutrient values together in paired rows under **Per pack**, **Per serving** or **Per 100 g**. Include the serving count for counted labels. Lead with protein and optional energy, then fat and saturated fat, carbohydrate and sugars, fiber and salt. Distinguish an empty value from an optional nutrient’s zero and an upper bound such as `<0.01`.
3. Follow the label values with DIAAS and leucine estimates, each beside its confidence. Keep the estimate units distinct from the label units.
4. Include barcode, brand, retailer, source URL and notes. When a scan or lookup needs attention, bring the code and available actions into view. Allow manual correction offline.

Show errors beside the affected fields. Put the pack correction choice by the weight and duplicate warnings by the barcode. Keep the focused field and its message clear of the header and sticky actions.

With standard text and the keyboard closed, a saved Skyr at 320 × 640 CSS px must show the pack fields, protein, energy, **Save changes** and **Delete product** before scrolling. At 390 × 844 fit all eight per-100 g values too. Keep Save reachable throughout the form and validate price changes before saving.

### Categories and preferences

A product belongs to one category. The **Category** picker lists existing categories only. Integrate **New** into the same surface as a shadcn ghost button with its own 44 × 44 CSS px minimum target. It replaces the picker with a focused **Category name** field and changes to **Cancel**. Require a nonblank name after trimming, but show no error on first opening. **Cancel** restores the previous category, basis and quality inputs, preserves other edits and returns focus to the category row.

Create the category only when saving the complete product or choosing **Save changes**. Comparing a draft or cancelling an edit creates nothing. The built-in **Other** category and each custom category start with unknown quality. Changing a product’s category loads the new weight basis and quality defaults.

A star sets one preferred product per category. A second star in that category replaces its favorite. Skyr and low-fat quark can each have a favorite. Changing a favorite preserves the selected product. Filtering or selecting a row leaves the star in place.

### Settings

Keep the target on the comparison screen. Settings contains Currency, Balanced ranking, Backup & recovery, Product data, installation help when relevant and a confirmed reset. Use the same [currency choices](#currency-and-reference-rates) here and at first price entry. Changing currency does not change the search language. Make **Install this app** a visible section with Android and iPhone instructions. Link the first mention of Open Food Facts in Product data and explain what goes online in one place. Omit separate lookup and update controls.

### Visual requirements

Support light and dark themes, keyboard use, native touch selection, accessible names for ranks and directional values, visible focus and at least 44 CSS px touch targets. Long names may truncate in the row. Preserve the full label in the accessible name and details. Test large currencies and blank states on narrow screens. See [layout checks](OPERATIONS.md#vernier-ui-checks).

## 3. What counts as a comparison

Compare usable protein on the printed basis using each label’s original data. Differences read **row minus selected product**. A negative amount means the alternative costs less or has fewer calories. Never imply that the lower energy value is a nutritional recommendation. Favorites, category and Balanced weights do not change these differences.

## 4. Calculation contract

Use E for the pack price in the display currency before rounding, T for the target grams of protein and G for the usable pack mass in grams when known. P grams of protein and K kcal refer to the **same printed basis**. Set N to one for per-pack entry, the printed count for per-serving entry, or G / 100 for per-100-g entry. Preserve the package’s basis. Use drained tuna, dry pasta and lentils, raw chicken, powder without added milk, and edible peanut kernels. Never infer cooked yields.

Convert weight using 1 kg = 1,000 g, 1 oz = 28.349523125 g and 1 lb = 453.59237 g. Use the converted mass for calculation before rounding for display.

```text
packProtein = N * P
packs       = T / packProtein
cost        = E * T / packProtein
calories    = K * T / P
foodGrams   = G * packs             # when G is known
X           = packProtein / E       # g protein per unit of display currency
Y           = 100 * P / K           # g protein per 100 kcal
rawDelta    = candidate - reference
costDelta   = 0 if abs(rawDelta.cost) < increment else rawDelta.cost
costPercent = 100 * costDelta / reference.cost
```

With a counted label, missing mass leaves cost and calories calculable and the portion can be expressed in packs. Missing energy omits calorie output, Y and any score requiring Y. Missing price omits cost, X and any score requiring X. A zero-weight component does not require the missing value. Never substitute zero for missing nutrition in comparisons.

Cost is proportional. Never round up to whole packs. Calculate each difference from unrounded amounts after conversion, using exact decimal ratios. Apply the [meaningful saving rule](DECISIONS.md#4-use-a-single-definition-of-a-meaningful-saving) to the **cost for T grams of protein**. A negative costDelta means savings. Exactly one increment counts in either direction. Never classify a missing amount or rate as a tie. Keep the full original pack price even when the comparison is tied.

Use this rule for the signed cost badge, percentage difference and cost ranks. The [break-even price](#break-even-pack-price) uses the whole pack. Sort by exact cost and count meaningful wins separately for each item. For example, €0.500, €0.507 and €0.514 rank 1, 1, 2. Only the first item beats the third by a cent. Grouping by adjacent gaps would incorrectly rank all three first.

Display each currency to its supported precision. Round calorie and food quantities to whole units, pack fractions to two decimals and percentages and index to one decimal. For nonzero sub-kcal differences use signed fractional digits and a bound below 0.01. Reserve zero for equality. Calculate nonmonetary differences and percentages before rounding. Calorie ranking uses exact ratios. Balanced scores within 10⁻¹² of the larger utility, relative to that utility, tie.

### Currency and reference rates

- On a fresh profile use the **explicit region** of the primary browser locale to select a [supported currency](src/money.ts). For example, de-CH suggests CHF, fr-CA CAD, en-NZ NZD and ja-JP JPY. Use browser number formatting with ungrouped digits. Keep the interface in English. A currency selection never changes the preferred languages or region.
- When the first locale lacks a region or its currency is unsupported, use EUR only for the example until a choice is made. Let the shopper use a label without a price. Offer **Choose currency** inline at first price entry or in Settings. Block entry of real prices until an explicit selection. Do not infer the shop from language alone or request a location.
- Save the original amount, ISO currency and confirmation timestamp together. Persist a change to **Settings → Currency** immediately and respect it after a browser locale change. Convert prices, costs, gaps, parity and thresholds for display. Never rewrite a saved price or its date when switching currencies or refreshing rates.
- Enter prices as positive integer hundredths in storage. JPY, KRW and ISK require whole amounts and use a step of 100 hundredths. The other supported currencies use a step of 1. Accept comma or period for decimals. See [the supported codes](src/money.ts).
- Format converted prices without an approximation prefix. Show the original price in Nutrition & sources. A newly typed amount uses the display currency. Preserve the exact stored original when editing another field or canceling.
- Use [Frankfurter’s free ECB feed](https://api.frankfurter.dev/v2/providers/ecb/rates) only when a conversion is needed. The opening demonstration works without a rate table. Fetch the same public table for everyone. Send no price, identifier or collection. [ECB reference rates](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html) normally change on business days. Show the source, observation date, rate status and retry only in Settings.
- Use one validated observation date. Let R be the number of units for one EUR, with R(EUR) = 1. Convert with `E = (priceCents / 100) × R(display) / R(original)`. For the same currency use the original amount directly. Keep both rate factors through cost comparisons and thresholds. Round only for display. Use the same currency for all Balanced utilities in a comparison.
- Cache public rates separately on the device. Refresh on launch when needed, on reconnect and when returning after an hour. During an outage use dated cached rates when available. If a pair cannot be priced, keep the original price visible, mark dependent costs unavailable and apply the [rank visibility rule](#rankings-and-comparison). Keep those rows available after the comparable ones. Local entry, label edits, calories, same-currency calculations and saving remain available.

### Break-even pack price

How much can the shopper pay for this row’s pack to match the selected product’s protein value? Show that amount once beside the pack it applies to. Leave the slot empty when the selected price cannot be used or no positive amount qualifies.

For pack C whose limit is sought and priced pack R, measure the converted price of R in display-currency increments. One increment is €0.01 or ¥1. Preserve fractional increments during conversion and use exact protein ratios.

```text
parity = R.convertedIncrements * C.packProtein / R.packProtein
breakEven = floor(parity)
exactMatch = (breakEven == parity)
```

- Floor once, after conversion and multiplication. A limit can be an exact match or just below parity. Never promise a saving for the selected portion.
- Recalculate for changes in either pack’s total protein, the selected price, currency or rates. The candidate price, portion, calorie values, sort and Balanced weights cannot change the limit. A €3.00 pack with 50 g protein gives a 20 g pack a €1.20 limit.
- For p02 against p01, parity is `129 × 49.5 / 53` = 120.481… cents. Show **€1.20** at every target. At 25 g, €1.18 wins and €1.19–€1.22 tie. At 50 g, €1.19 wins. The one-cent rule classifies the portion difference independently.
- For two packs with 50 g protein each and a ¥200 reference, **¥200** matches exactly. ¥199 ties at 25 g because the difference is ¥0.50 per portion. At 50 g, ¥199 saves ¥1. The limit remains ¥200.

### Optional Balanced sort

Keep the default screen focused on actual costs and calories. For Balanced, preserve the original geometric weighting. Start with price 40, calorie efficiency 40, quality 20. Allow 0–100 per slider and normalize by the positive sum. Persist valid changes automatically without closing Settings. At all zero show an inline error and retain the last valid settings. Show **Reset** (accessible name **Reset weights**) only when values differ from the defaults. Reset also saves automatically. Compute the following for each item.

```text
Q = (DIAAS / 100) ** (confidence / 100)
utility = X ** priceShare * Y ** calorieShare * Q ** qualityShare
relativeScore = 100 * utility(candidate) / utility(reference)
```

Rank **comparable products by utility**. Exclude rows missing a positively weighted price or calorie input. Use the same reference for relative scores. In **Nutrition & sources**, display the relative index with the named reference at 100. Without a reference omit the relative index. Balanced sorting still works wherever ranking controls are available. This preserves the order of the old model without depending on a particular Skyr. Explain that this is a preference index. Never cap DIAAS or interpret the score as a health rating.

DIAAS is an estimate unless the exact product has documented evidence. With missing data use neutral Q = 1 and show “Unknown”. Confidence is a model input on 0–100. It pulls both low and high estimates toward neutral. Preserve per-product DIAAS and leucine overrides with separate confidences in Details. Show raw and adjusted DIAAS (100 × Q), leucine in mg/g protein and estimated grams at T (T × mg/g ÷ 1000), salt, fiber, grams of protein per pack, X, Y, a product link and import date when available. Leucine, salt and fiber never affect ranking. T has no effect on Balanced utility or calorie order. Avoid counting cost and calorie ratios twice.

In **Nutrition & sources**, group optional nutrients under one heading for the actual printed basis. Show measured values, including zeros and upper bounds. Combine missing optional nutrient names on one “Not listed” line. Show nonblank barcode, retailer and notes under **Product details**. Omit an empty section. Keep source links and import credit independent of those fields. Put the explanations next to DIAAS, its confidence, the adjusted value, leucine and its confidence. Explain where the estimates come from, the neutral fallback and which factors affect Balanced. Keep the table free of an introductory paragraph and per-field provenance list. Change estimates in the [label editor](#label-editor).

## 5. Capture and validate a product

Use the shortest path to an editable draft. The local path must work without the optional online service.

| Field | Rule |
|---|---|
| Name, category, pack | Use a nonblank editable name and a valid category, with generated defaults allowed. Require usable grams for per-100-g labels. A counted label needs a positive count up to 1,000,000, with 1 for the whole pack. When supplied, mass must cover total pack protein. Preserve original names and confirmed weight bases. |
| Pack price | Optional for evaluation, required for saving. Check currency precision and store a positive safe integer in hundredths. Never fetch retailer prices. Date only new or changed prices the shopper saves. |
| Label | Require positive protein. Per 100 g allow up to 100 g protein and 1,000 kcal. Per serving or pack allow up to 50,000 g protein and 500,000 kcal. Energy is optional. Reject malformed or nonfinite inputs and mixed bases. Confirm known energy below 3.8 kcal per g protein before saving. |
| Optional nutrients | Salt, fiber, fat, saturated fat, carbohydrate and sugars use the same basis as protein and may be absent. The upper limit in grams matches the protein limit for that basis. Preserve upper bounds such as <0.01 and real zeros. DIAAS greater than 0 through 300, leucine 0–1,000 mg/g protein, confidence 0–100. Distinguish missing from zero. |
| Provenance | Original product or source URL (HTTPS only), barcode as text, import time, confirmed basis, optional retailer and notes, per-field origin for imported, edited and estimated data. Retain field origins internally to protect edits and identify estimates. Never invent verification dates. |

### Open Food Facts lookup

- **Scan locally.** Ask for rear-camera access when **Scan** opens in Add. Feature-detect BarcodeDetector and supported formats. Bundle a fallback decoder for EAN-8, EAN-13 and UPC-A. Validate GTIN check digits, allow typed GTIN-8/12/13/14, canonicalize to 14 digits for local matches, and preserve the original code. Stop all camera tracks on match, cancel, navigation and backgrounding. No frame uploads. Always allow manual entry.
- **Look up submitted input.** Saved and temporary codes open locally. An unknown valid scan or submitted code opens Manual with its barcode and starts lookup if online. Keep the short form on failure or no match. Editing it or choosing **Full label** cancels the request. Open a partial import in the detailed editor for correction. Keep explicit retries there, preserving manual work.
- **Search by name.** Typing always filters locally. Submitting a name in **Add → Search** also requests matching products. The ranking list always filters locally. No separate checkbox, consent record or confirmation prompt. Disambiguate by brand, name, size and barcode. Return up to ten at a time. Fetch nutrition only for the selected match.
- **One optional proxy.** Implement same-origin POST routes under `/api/off/` for product and search using Cloudflare Pages Functions. Pass only a validated barcode or 2–80 character query and page in the body. Bound the language header and restrict requested fields to the label, local names and ranking metadata. Allow only specific provider HTTPS endpoints. Never accept user-supplied upstream URLs, log request bodies or send prices, favorites or the collection. Use an identifying User-Agent with version and configured owner contact. Enforce timeouts, respect provider limits and Retry-After, deduplicate scans and cancel stale requests.
- **Provider contract.** Follow the [official product guidance](https://openfoodfacts.github.io/openfoodfacts-server/api/ref-cheatsheet/). Verify normalized barcode equality on `GET /api/v2/product/{code}.json` regardless of language or country. Use Search-a-licious for full text. Prefer names in the browser’s languages and retain English and original-name fallbacks. Rank each page by matching terms, favoring products sold in the primary locale’s region, exact names and preferred-language labels. Use country tags as a hint only. Preserve imports and products with sparse tags. Verify both operations using the [lookup checks](LOOKUP.md).
- **Map carefully.** Read code, localized or main product names, brands, quantity, product_quantity, product_quantity_unit and categories_tags. From nutriments map proteins_100g, energy-kcal_100g, salt_100g, fiber_100g and available optional macros. If verified energy is only kJ, divide by 4.184 and label the conversion. Do not interpret a per-100-ml label as per 100 g. Do not infer net mass from volume, gross can weight, serving size or unclear multipacks. Require review of missing required or conflicting data. Unknown energy alone need not block an import. Use Other when the category is uncertain. Do not infer improved confidence from a barcode.
- **Local control.** The import fills a draft. No silent collection saves, price imports, background refresh or writing back to the provider. Keep edited fields intact. On permission denial, offline, timeout, quota exhaustion, bad data or missing match, preserve the draft and offer manual completion. Use one compact linked Open Food Facts and ODbL credit in search results and one in **Nutrition & sources** for an imported product. Keep the dial clear of attribution. Preserve that credit when some fields are edited manually. Keep a distinct retailer link if supplied. Manual-only entries and examples do not get an import credit. Follow [licensing guidance](https://openfoodfacts.github.io/openfoodfacts-server/api/tutorials/license-be-on-the-legal-side/) before redistributing any data. Omit product photos.

## 6. One codebase, one deployment

Use **React + TypeScript + Vite** with [shadcn registry components](OPERATIONS.md#shared-controls), plain CSS for the comparison layout, a web manifest and a service worker (vite-plugin-pwa or equivalent). Design for one phone first, with Android Chrome and iPhone Safari as primary targets. Keep the same English PWA usable on desktop. Use metric nutrition values, localized numbers and product names, and English interface text. Accept international pack weight units in Manual.

Keep calculation functions pure. Put camera access, online lookup, exchange rates, local persistence and backup file operations in small modules. Use browser implementations. Avoid a framework layer for every service, a global state library or speculative native code. Use a single page with a persistent dial and task sheets.

All comparisons run locally. Neither provider receives the collection. Keep accounts, synchronization, remote collections and native builds out of scope.

### Local data and backup

- Keep saved products, categories, settings and preferences in one revisioned IndexedDB document. The [temporary trip](#this-trip) uses a separate localStorage entry, `proteinz.trip`, with an updated timestamp and complete items. Validate on launch and ignore expired or malformed trip data without affecting saved products. If trip storage fails, keep the current tab usable and explain that temporary items may be lost. Remember the selected local ID separately in `proteinz.lastProduct`.
- Never persist selection history, raw partial input, ranking results, camera permissions or example data in a product backup. Require a deliberate save for lasting records.
- Copy each confirmed product with a stable local UUID, optional GTIN, saved price and currency, UTC confirmation date or null, label, category and quality inputs with sources. In the stored label, an absent `servings` field means per 100 g. A positive value means the number of printed servings in the pack. Use 1 for per pack. Zero `grams` on a counted item and zero `kcal` represent unknown values. Keep those distinct from a measured zero in an optional nutrient.
- Validate on load and before every commit. Handle concurrent edits with a revision check. On failure retain the previous state and draft and explain the issue. If storage is unavailable, warn that the session is temporary and keep manual use and export available. Request persistent storage when appropriate. A site-data reset can still remove records.

```ts
type BackupV2 = {
  format: "protein-compare-collection";
  schemaVersion: 2;
  exportedAt: string;                  // UTC ISO 8601
  catalogVersion: string;
  products: Product[];                 // saved snapshots include priceCents and priceCurrency
  categories: Category[];              // built-in and custom categories with stable IDs
  preferred: Record<string, string>;   // category ID -> saved product ID, optional per category
  settings: {
    currency: Currency;
    currencyPending?: boolean;          // unresolved device currency before a real price
    targetGrams: number;
    sort: "cost" | "calories" | "balanced";
    weights: { price: number; calories: number; quality: number };
  };
};
```

- Load existing schema 1 backups and IndexedDB rows as EUR. Keep IDs, dates, preferences, revisions, field sources and amounts. Upgrade in memory and persist schema 2 on the next successful write. Support 5 MiB legacy files and up to 6 MiB in schema 2 to allow for currency metadata. Validate before replacing anything.
- Browser profiles, devices, origins and installations can have separate stores. Make “Saved on this device” clear. Anyone using the same profile can see local products.
- Offer JSON export and restore offline. Create a dated, unencrypted UTF-8 file. Validate format, version, ranges, bounded size, IDs, category membership, references, URL safety and settings before previewing product counts. Reject duplicate IDs, dangling or cross-category preferences and unsupported formats. Offer an export before replacement. Confirm and restore atomically or leave everything unchanged. Recompute results. No merging, silent uploads or remote writes. Confirm before resetting personal data.

### Installation, operation and delivery

1. Serve over HTTPS at [protei.nz](https://protei.nz/). Provide a standalone manifest, 192/512 px icons, maskable and Apple touch icons. Show installation help only when relevant. On Android use the supported install prompt or menu. On iPhone explain Safari → Share → Add to Home Screen → Open as Web App. Support normal tabs.
2. Precache the complete local shell, lazy chunks, decoder, icons, local example and category defaults. Keep API calls out of navigation fallbacks and the app shell cache. An update failure must leave the previous version usable. Apply updates automatically on launch or return to an untouched dial. Do not trigger an automatic reload during a search, scan, active comparison, unsaved draft, Add product flow, open settings, pending write, temporary session or conflict. Recheck for interaction when activation completes. Defer activation while other app windows are open. Never reset IndexedDB on update. Complete temporary packs follow the separate trip lifetime.
3. Deploy with [Cloudflare Pages Git integration](https://developers.cloudflare.com/pages/configuration/git-integration/), free tier, build output `dist`. Keep the app static outside the lookup routes. For integrated builds include `{"version":1,"include":["/api/off/*"],"exclude":[]}` in dist/_routes.json and place handlers under functions/api/off. Verify [routing](https://developers.cloudflare.com/pages/functions/routing/) with an integrated local Pages preview. A static-only build must also run, offering local scan, local search and manual entry. No paid dependency, central database or live price feed.
4. Use the public [breuerpeter/proteinz repository](https://github.com/breuerpeter/proteinz) and scope Cloudflare access to that repository. Publish the tested commit on main to the `protein-compare` project on Cloudflare Pages Free. Use the public repository URL as lookup contact. Leave unrelated DNS records and projects unchanged. Keep secrets and personal data out of Git.
5. Run the locked install, type check, tests and build. Verify the Cloudflare branch preview before promoting an authorized release. Verify HTTPS, app assets, worker, offline launches, live integrations and the deployed commit on the canonical origin. Previews have independent storage. See [release and recovery](OPERATIONS.md).

## 7. Definition of done

Verify the worked cases above in a production build. [Browser checks](OPERATIONS.md#vernier-ui-checks) must cover geometry, focus, currency, missing values and the full interaction loop. Exercise failed and conflicting writes, restored backups, offline relaunch, update protection and scanner fallback. Verify the branch preview and the same commit at the production URL. Report device checks separately from emulation.

## 8. Data sources

[Category assumptions](src/catalog.json) are separate from products. Preserve stable category IDs, including zero and the reserved **Other** ID. The [historical fixture](e2e/fixtures/catalog.json) supplies reproducible names, bases, bounds, zeros, missing values and EUR amounts for the worked checks. Keep it out of application imports, search, the build and offline assets. No product price requires routine maintenance.

DIAAS, leucine and confidence defaults came from the original prototype’s category assumptions, including analogies to other proteins. They have no supplied brand-specific lab evidence. Open Food Facts supplies label data and category suggestions only. For example, Skyr starts with DIAAS 141 at 50% confidence and leucine 96 mg/g at 50%. Other and custom categories start with unknown quality.

Keep label-specific quality measurements attached to their own product. Replacing the category loads its basis and defaults. Preserve existing saved facts through releases. See [the data notes](CATALOG.md).

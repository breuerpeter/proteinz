# proteinz | Product specification

Compare grocery products for the same amount of protein on a phone, including offline. Everything a shopper adds stays in one list until they delete it. The [design decisions](DECISIONS.md) explain the trade-offs. [Operations](OPERATIONS.md) covers verification, releases and recovery.

## 1. Start here — the acceptance scenario

### First shop

1. On a clean en-IE profile show the wheel at 25 g, **What does your protein really cost?**, **Scan a pack** and **Type it in**. Show no list, dock or example product.
2. Choose **Type it in**. With **Per pack**, enter 50 g protein, continue to the keypad and enter €3.00. The list holds Pack 1 at €1.50. The dock shows 0.5 packs and no calories. With one product show no ranking controls, difference or limit.
3. Add a second pack containing 20 g protein. Before any digit the keypad shows **Best value up to €1.20** (300 × 20 ÷ 50). Choose **Skip price**. Pack 2 becomes selected with **No price** and a dash. The dock shows 1.25 packs and the same €1.20. The app must never copy that amount into the price.
4. Tap the dock, enter €1.00 and choose **Done**. Pack 2 costs €1.25 and leads. Pack 1 shows **€0.25 more**. Select Pack 1. Pack 2 shows **€0.25 less** and Pack 1’s limit is €2.50 (100 × 50 ÷ 20). The two rows never trade places.
5. Reload offline. Both packs return. A backup contains both.

### Comparing several products

Use the [historical labels](e2e/fixtures/catalog.json) only as [test fixtures](OPERATIONS.md#saved-collection-fixture). Set Arla Skyr Natur (p02) to €1.10, select it and set 25 g protein, **All products** and **Cheapest**.

| Product | Pack | Row amount | Row difference | Best value up to, all | Best value up to, Skyr | Energy | Food |
|---|---|---|---|---|---|---|---|
| p04 low-fat quark | €1.19 / 500 g | €0.50 | €0.05 less | €1.31 | | 144 kcal | 212 g |
| p02 Arla Skyr Natur | €1.10 / 450 g | €0.56 | | €0.99 | €1.20 | 143 kcal | 227 g |
| p01 ja! Skyr Natur | €1.29 / 500 g | €0.61 | €0.05 more | €1.06 | €1.17 | 153 kcal | 236 g |
| p03 Arla Der Cremige | €1.99 / 400 g | €1.30 | €0.74 more | €0.77 | €0.85 | 266 kcal | 260 g |

The table is a numerical oracle. Rows show the amount and difference. The dock shows the limit, energy and food of the selected product. Independently rounded figures can differ from a displayed difference by one increment. Under **Leanest**, p02 leads, p04 shows **<1 kcal more**, p01 **10 kcal more** and p03 **122 kcal more**. Stars never affect ordering.

## 2. One dial with task sheets

### Vernier interaction model

Keep one screen: the cobalt stage with a fixed lime pointer, the list on a sheet that overlaps it, and a dark dock within thumb reach. Settings sits top right. Show Offline beside it only when needed.

The stage is one large wheel that rises behind the list. The amount is set on its crown, and the scale runs through the middle of the numerals and down both sides, so number and scale share one line. The fixed lime pointer marks the rim. The scale opens around the amount by its width, with the same gap at 7, 12, 25 and 100 g, and no mark may touch it. Settings and Offline sit in the free corners.

The stage has one heading. Set the live number large with **g** on its baseline, centered under the pointer. Put the lowercase **proteinz** wordmark below it, much smaller, so it says what the amount is for. Repeat the lime pointer over the **i** and set the **z** to 55% opacity. The wordmark never moves. The unit moves only when the amount passes 10, 20 or 100 g, which are set in different widths. Give the heading the accessible name “25 g protein” at 25 g, updating the number with the wheel.

Before the first product the same wheel fills the stage at a larger size, with the question and both buttons on its face. It rolls into place once from five grams below, to show that it turns. When the first product arrives it shrinks to its place above the list.

Start at 25 g unless a saved target exists. Accept 1–100 g in whole grams. Turn one gram per 15 px, with a mark for each gram and printed numbers every five. A leftward drag increases the target. The wheel follows the finger between grams, and the amount changes at the half gram. On release it settles on a whole gram. A flick coasts on by 16 g for each px per ms above 0.35, counting along, and a touch stops it where it is. Tapping a mark sets it. Support arrows, Page Up/Down in tens and Home/End. Preview during a drag, restore on cancellation and persist the last accepted target. The rows show the final amount as soon as the finger lifts. With reduced motion nothing rolls or coasts. A failed write must be visible and allow retry.

- **Row** contains the name over shelf price and pack size, and on the right the one amount the list is sorted by over its difference from the selected product. Show nothing else. Words carry the direction: **less**, **more** or **same**.
- **First place** is lime. Under the one-increment rule every tied leader is lime. The first row alone is taller, with a slightly wider gap below it, whether or not another row ties with it, so turning the wheel can never change a row’s height or position.
- **Dock** contains the selected product’s name, energy, food for the target and **Best value up to**, with a scan button beside it. Under **Leanest** show its cost in place of energy.
- Keep the same tracks, heights and number anchors when a value is unavailable. Use tabular figures and right alignment. A wider screen centers the same layout.

### Launch and product selection

With no products show the stage at full height with **Scan a pack** and **Type it in**. Otherwise select the last product used, or the latest one added. Adding a product selects it. Select by ID, including for different sizes of the same product.

Tap any other row to change the reference in place. Tap the dock or the highlighted row to open the [product sheet](#product-sheet), or the [keypad](#adding-a-product) if the product has no price. Use a single sheet above home for every task. Closing returns to the list. Keep the keyboard closed until the shopper focuses an input.

### Row actions

| Gesture | Result | Without swiping |
|---|---|---|
| Swipe right past 76 CSS px | Star the product, or remove its star | **Star** in the product sheet |
| Swipe left past 40% of the row | Delete the product and offer **Undo** | **Delete** in the product sheet |
| Hold for half a second | Tick the product and [select several](#selecting-several-products) | **Select several** in the product sheet |

Act when the finger lifts. A shorter drag, a canceled gesture or a mostly vertical one changes nothing and never selects a row. Preserve vertical scrolling and keep horizontal drags on the wheel independent. The row follows the finger and shows the outcome before release.

Act on the swiped row’s ID, even when another product is selected. Keep that reference, sort and category. Deleting the selected product selects the leader of the current view. **Undo** stays for 7 seconds, and for as long as it has focus. It restores the product as it was stored, even if another tab had just changed it, with its star, its place in storage and the previous selection. Offer it again after a failed write. Deletions made while the message is open share one Undo. If a link or another scan has brought the product back meanwhile, keep that one with its label and price. Return its category, DIAAS, leucine, star and notes, and a brand, barcode or price that it lacks. Never show a browser confirmation for a deletion.

### Selecting several products

Holding a row ticks it. From then on a tap ticks or unticks a row. The number of ticked products, **Select all** and a bar with **Stop selecting**, **Share** and **Delete** take the places of the two pickers and the dock. The names move aside for the ticks. Rows, amounts, stars and the scroll position stay where they are.

- Swipes and other drags do nothing meanwhile, and no row is highlighted. Differences still compare with the product selected before.
- **Select all** ticks every product in view, then changes to **Select none**.
- **Delete** removes the ticked products at once and offers one **Undo** for all of them, like a [swipe](#row-actions). After a failed write keep the ticks and the category in view.
- **Share** sends the ticked products in [one link](#share-products). Selecting ends once they are handed over. Keep the ticks if the share menu is canceled or fails.
- **Stop selecting**, **Escape**, the back gesture of an installed Android app, Settings and opening a sheet end it. The earlier product is selected again.
- With one product, leave out the number and **Select several**, so its row does not move.
- Never store ticks.

### Stars

A star records personal preference such as taste. Any number of products can be starred, in any category, with or without a price. A star never changes order, selection or the comparison.

- Draw one solid five-pointed star behind the row’s text, between the name and the amount and clear of the difference text. Use one size in every row. Never cut it at its own row’s edges. It fits inside the taller first row and runs past the others. Give each product its own small tilt and sideways shift from its ID, so it looks the same after sorting, filtering and reloading.
- Use a deeper shade of the row’s own color. Keep text contrast at 4.5:1 or better on top of it, or keep the text clear of the star.
- Selecting a row must not trim, move or resize any star. A highlight turns its own whole star a deeper shade, tips included, and covers the tips of neighboring stars. A lime row covers them too.
- Adding a star rolls it in from the left, flashes lime and settles. Removing it rolls it out to the right. With reduced motion, change the star without animation.

### One list

Keep every complete label the shopper adds, with or without a price, until they delete it. There is no temporary pack, expiry or separate save step for a new product. On the first launch after upgrading, move packs from an unexpired trip into the list once, with their custom categories. Skip a pack whose barcode is already in the list. Remove the old entry only after the list is stored.

### What changes the collection

- **Scan** in the dock is the sole entry point for new packs once the list has a product. **Done** or **Skip price** on the keypad adds the pack.
- A star, a deletion, the target, the sort and settings save immediately. If another tab changed the collection first, apply the same change to the newer version.
- Whenever the app comes back to the front, show what another tab or the browser has saved meanwhile. Keep typed input. Select the same way [as at launch](#launch-and-product-selection), and show all products if that one is not in the category in view.
- Saving [shared products](#import-shared-products) adds or replaces all the ticked ones, or none.
- **Done** on the keypad stores the price of a product in the list at once. Label edits need **Save**. Label edits that are still open continue on top of the new price.
- Closing a sheet keeps the stored record. If something was typed, offer **Undo** to bring it back and never show a browser confirmation. **Back** and **Escape** on the keypad return to the previous view without changing the price.
- If another tab changed the product, show both choices before saving and never overwrite silently. Report errors without discarding input, and scroll a long sheet to the message.
- Preserve the original timestamp and currency for unrelated edits. Set a new confirmation time only when a price or its currency changes. A product without a price has no confirmation time.

### Rankings and comparison

Show ranking controls with two or more products: **Cheapest**, **Leanest** and **Best balance**, and a category picker when the list spans several categories. Rank the products in view. Keep products without the ranked value selectable after the others. Mark a leader only with at least two eligible products. Order by exact values, using stable IDs to resolve exact ties. Changing the target may add or remove a tied leader through the one-increment rule but must never reorder rows. Sort, category, label changes or membership changes can change order. Preserve scroll on selection, even for partially visible rows. Choosing a category that excludes the selected product selects that category’s leader.

Each row is compared with the highlighted product. Never show a self-difference. If either amount is missing, show no difference. Compare calories independently of price. Show **No price** for an unpriced pack and a dash for an unavailable amount. For a nonzero difference below 1 kcal show **<1 kcal** with its direction. Reserve **same** for equality.

### Adding a product

Scan opens the rear camera with one field for a name or barcode and **No barcode? Type the label**. Stop capture on dismissal, backgrounding, a match or when text is typed. If the camera is unavailable, say so and keep the field and the label form usable.

- A barcode already in the list selects that product and opens the keypad with its last price filled in. Never create a duplicate.
- Typing filters the list and submitting searches online. An unknown barcode starts a lookup if online. A complete result goes straight to the keypad. An incomplete one opens the product sheet with the missing fields marked. A failed lookup opens the label form and keeps the barcode.
- If the camera read a barcode that Open Food Facts does not know, show its digits grouped as on the pack and ask **Is this the number on the pack?** **Yes** opens the label form with the barcode. **No, scan again** drops it and restarts the camera. The field below stays for typing the right digits. Never ask about a typed barcode, or when the lookup itself failed.
- The **keypad** fills an amount from its last digit, like a cash register. An earlier price looks selected, because the first digit replaces it. **Backspace** edits it instead. The keys never move while the shopper types. For a product in the list the line under its name opens its label. It shows the cost for the target and whether the pack leads the list, or by how much it trails the leader. Before the first digit it shows the limit. Accept a hardware keyboard. If no currency is chosen yet, ask for it here first.

The label form asks for the protein as printed. Start with **Per 100 g**. Show only the additional field the basis requires.

| Printed basis | Input for a 20 g protein pack | Other required field |
|---|---|---|
| Per 100 g | 40 g | 50 g usable pack weight. Also accept kg, oz and lb. |
| Per serving | 10 g | 2 servings in pack. Fractional counts such as 2.5 are valid. |
| Per pack | 20 g | None |

Use **Other** with unknown quality by default. Name unnamed packs **Pack 1**, **Pack 2** and so on, skipping names in the list. Never renumber earlier packs.

### Product sheet

One sheet shows a product and edits it. There is no separate details view or edit mode.

1. Name as the title with **Star** and **Close**, and the category below it.
2. **Shelf price**, which opens the keypad, beside the pack weight.
3. Cost for the target, energy and **Best value up to**.
4. Name, category, protein and energy on the printed basis.
5. **More** holds the other nutrients, protein quality in words, weight basis, barcode, brand, retailer, source, notes, price date and import credit.
6. **Share**, **Copy for another size**, **Select several** if there are other products, and **Delete**.

Show **Save** only while something differs from the stored product, and keep it reachable. Keep the field being typed in, and its error, above **Save** and the on-screen keyboard. Distinguish an empty value from an optional nutrient’s zero and an upper bound such as `<0.01`. Show errors beside the affected fields. Warn once when known energy is below 3.8 kcal per g protein, then let the shopper save. **Copy for another size** reuses the label, drops the barcode, price and identity and requires a different weight.

### Categories

A product belongs to one category. The **Category** picker lists existing categories only. Integrate **New** into the same surface as a shadcn ghost button with its own 44 × 44 CSS px minimum target. It replaces the picker with a focused **Category name** field and changes to **Cancel**. Require a nonblank name after trimming, but show no error on first opening. **Cancel** restores the previous category, basis and quality inputs, preserves other edits and returns focus to the category row.

Create the category only when saving the product. Cancelling an edit creates nothing. The built-in **Other** category and each custom category start with unknown quality. Changing a product’s category loads the new weight basis and quality defaults.

### Share products

**Share** hands one message to the phone’s share menu, with up to three product names, the number of others and a single link. The [selection bar](#selecting-several-products) shares the ticked products and the [product sheet](#product-sheet) shares its own. Without a share menu, copy the link and say **Link copied**, leaving an open **Undo** in place. Canceling the menu is not an error. Sharing never changes a product, a star or the comparison.

The link itself carries the products, so nothing is uploaded and it never expires. Include the label with its weight basis, category, price, currency, price date, shop and any Open Food Facts credit. Leave out DIAAS, leucine, notes, stars, typed source links and settings. A product without a price can be shared too. The link holds the stored label, so disable **Share** in the product sheet while a change there or in another tab makes the two differ. A later date stored for the same price is no such change, and the link carries it.

Limit a link to 2,000 characters, about 20 complete labels. Beyond that send nothing, say how many fit and keep the ticks.

### Import shared products

Opening a link shows **Shared products** in the one sheet, online or offline. Save nothing until the recipient taps **Save product**. Match by barcode first, then by product ID. Match each product in the list only once.

| The recipient has | Show |
|---|---|
| No match | Ticked, with its price, pack, price date and shop |
| A match with other facts | Under **Already on your list**, unticked, with **Yours** beside **Shared** for each difference |
| A match with the same facts | Under **Already on your list**, with **No changes** and no tick box |

- Keep the sender’s price, currency and price date. Never date a shared price today.
- Replacing a match keeps its identity, category, DIAAS, leucine, notes, star and typed source link, and any price, brand or barcode missing from the link. A different price brings its own date and shop, even when blank. For an unchanged price keep the later date with its shop, or the known shop if only one is known. An unchanged label keeps its own source. A changed one brings its Open Food Facts credit, listed as **Source**.
- Match a new product’s custom category by name. Otherwise create it together with the product. Take DIAAS and leucine from the recipient’s category.
- Tick new products once, when the sheet opens. After that, a tick counts only for the comparison it was made for. If another tab has changed that comparison, show the new one unticked. If that comes to light only while saving, save nothing and say so.
- After saving, select the first of the saved products. A failed write changes neither the selection nor the category in view.
- Dismissing the sheet saves nothing and removes the products from the address, so a reload stays quiet. An app update, a failed write or a conflict keeps the offer. Another link, tapped or pasted, takes its place, even while it waits.
- Never cover a label with changes. The offer waits, and the open sheet shows **Save or close this first. Then the shared products open.** **Select several** there starts after the offer. Compare with the label as it was saved. Any other sheet closes at once instead, even with a scanned pack that has no typed price yet, and a barcode lookup running there stops. A lookup for the waiting label goes on. Selecting ends. **Undo** for a label or deletion waits until the offer closes. Every offer ignores taps for its first half second, so a double tap on a label or an earlier offer cannot save or dismiss products unseen.
- If a ticked product has a price and the currency is still [undecided](#currency-and-reference-rates), ask for it first. The choice is stored at once, like in Settings.
- Point out an unlikely [energy value](#5-capture-and-validate-a-product) beside its product.
- Reject a link that is cut short, altered or from a newer app version, with the next step in plain words. A changed character never brings other products. Validate the contents like a restored backup and refuse missing or extra fields.
- A tapped link can open in the browser although the app is installed. An iPhone always does this, an Android phone may. The installed app can keep its products apart from the browser, so offer **Copy link** there and say where to paste it. Pasting the link, or the whole message around it, into **Name or barcode** opens the same offer. **Copy link** never includes that message.

### Settings

Keep the target on the comparison screen. Settings contains Currency, Backup & recovery, Product data, installation help when relevant, a confirmed reset and one line with the version. That line gives the date and ID of the commit, and says whether the app is up to date, an update is ready, or neither is known because the device is offline, the check failed or the browser has no offline support. Never say up to date unless the worker has confirmed it for this copy. Opening Settings looks for an update without starting it. Use the same [currency choices](#currency-and-reference-rates) here and on the keypad. Changing currency does not change the search language. Make **Install this app** a visible section with Android and iPhone instructions. Link the first mention of Open Food Facts in Product data and explain what goes online in one place. Omit separate lookup and update controls.

### Visual requirements

Support light and dark themes, keyboard use, native touch selection, accessible names for leaders, stars and directional values, visible focus and at least 44 CSS px touch targets. Long names may truncate in the row. Preserve the full label in the accessible name and details. Test large currencies and blank states on narrow screens. See [layout checks](OPERATIONS.md#vernier-ui-checks).

## 3. What counts as a comparison

Compare usable protein on the printed basis using each label’s original data. Differences read **row minus selected product**. A negative amount means the alternative costs less or has fewer calories. Never imply that the lower energy value is a nutritional recommendation. Stars and categories do not change these differences.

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
```

With a counted label, missing mass leaves cost and calories calculable and the portion can be expressed in packs. Missing energy omits calorie output, Y and the balance score. Missing price omits cost, X and the balance score. Never substitute zero for missing nutrition in comparisons.

Cost is proportional. Never round up to whole packs. Calculate each difference from unrounded amounts after conversion, using exact decimal ratios. Apply the [meaningful saving rule](DECISIONS.md#4-use-a-single-definition-of-a-meaningful-saving) to the **cost for T grams of protein**. A negative costDelta means savings. Exactly one increment counts in either direction. Never classify a missing amount or rate as a tie. Keep the full original pack price even when the comparison is tied.

Use this rule for row differences and for marking tied leaders. The [break-even price](#break-even-pack-price) uses the whole pack. Sort by exact cost and compare every product with the true leader. For example, with €0.500, €0.507 and €0.514 only the first two are lime. Chaining adjacent gaps would incorrectly mark all three.

Display each currency to its supported precision. Round calorie and food quantities to whole units, and pack fractions to two decimals. Reserve **same** for equality. Calculate nonmonetary differences before rounding. Calorie ranking uses exact ratios. Balanced scores within 10⁻¹² of the larger utility, relative to that utility, tie.

### Currency and reference rates

- On a fresh profile use the **explicit region** of the primary browser locale to select a [supported currency](src/money.ts). For example, de-CH suggests CHF, fr-CA CAD, en-NZ NZD and ja-JP JPY. Use browser number formatting with ungrouped digits. Keep the interface in English. A currency selection never changes the preferred languages or region.
- When the first locale lacks a region or its currency is unsupported, leave the currency open until a choice is made. Let the shopper add a label without a price. Offer **Choose currency** on the keypad at first price entry or in Settings. Block entry of real prices until an explicit selection. Do not infer the shop from language alone or request a location.
- Save the original amount, ISO currency and confirmation timestamp together. Persist a change to **Settings → Currency** immediately and respect it after a browser locale change. Convert prices, costs, gaps, parity and thresholds for display. Never rewrite a saved price or its date when switching currencies or refreshing rates.
- Enter prices as positive integer hundredths in storage. JPY, KRW and ISK require whole amounts and use a step of 100 hundredths. The other supported currencies use a step of 1. Accept comma or period for decimals. See [the supported codes](src/money.ts).
- Format converted prices without an approximation prefix. Show the original price under **More** in the product sheet. A newly typed amount uses the display currency. Preserve the exact stored original when editing another field or canceling.
- Use [Frankfurter’s free ECB feed](https://api.frankfurter.dev/v2/providers/ecb/rates) only when a conversion is needed. Fetch the same public table for everyone. Send no price, identifier or collection. [ECB reference rates](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html) normally change on business days. Show the source, observation date, rate status and retry only in Settings.
- Use one validated observation date. Let R be the number of units for one EUR, with R(EUR) = 1. Convert with `E = (priceCents / 100) × R(display) / R(original)`. For the same currency use the original amount directly. Keep both rate factors through cost comparisons and thresholds. Round only for display. Use the same currency for every balance score in a comparison.
- Cache public rates separately on the device. Refresh on launch when needed, on reconnect and when returning after an hour. During an outage use dated cached rates when available. If a pair cannot be priced, keep the original price visible, mark dependent costs unavailable and apply the [rank visibility rule](#rankings-and-comparison). Keep those rows available after the comparable ones. Local entry, label edits, calories, same-currency calculations and saving remain available.

### Break-even pack price

How much can the shopper pay for the selected pack and still match the cheapest other pack in view? Show that amount in the dock, on the product sheet and on the keypad before the first digit. The reference is the priced pack in view, other than this one, with the lowest exact cost per gram of protein. Leave the slot empty when no other pack can be priced or no positive amount qualifies.

For pack C whose limit is sought and priced pack R, measure the converted price of R in display-currency increments. One increment is €0.01 or ¥1. Preserve fractional increments during conversion and use exact protein ratios.

```text
parity = R.convertedIncrements * C.packProtein / R.packProtein
breakEven = floor(parity)
exactMatch = (breakEven == parity)
```

- Floor once, after conversion and multiplication. A limit can be an exact match or just below parity. Never promise a saving for the target portion.
- Recalculate for changes in either pack’s total protein, the reference price, the category in view, currency or rates. The pack’s own price, the target, calories, sort and stars cannot change the limit. A €3.00 pack with 50 g protein gives a 20 g pack a €1.20 limit.
- For p02 against p01, parity is `129 × 49.5 / 53` = 120.481… cents. Show **€1.20** at every target. At 25 g, €1.18 wins and €1.19–€1.22 tie. At 50 g, €1.19 wins. The one-cent rule classifies the portion difference independently.
- For two packs with 50 g protein each and a ¥200 reference, **¥200** matches exactly. ¥199 ties at 25 g because the difference is ¥0.50 per portion. At 50 g, ¥199 saves ¥1. The limit remains ¥200.

### Best balance

Keep the default order focused on actual cost. **Best balance** combines price at 40, calorie efficiency at 40 and protein quality at 20. The weights are fixed. Compute the following for each item.

```text
Q = (DIAAS / 100) ** (confidence / 100)
utility = X ** 0.4 * Y ** 0.4 * Q ** 0.2
```

Order **comparable products by utility**. Only an exact tie shares the lead. Exclude products missing a price or calories. Never cap DIAAS or present the order as a health rating. T has no effect on this order or on the calorie order.

DIAAS is an estimate unless the exact product has documented evidence. With missing data use neutral Q = 1. Confidence pulls both low and high estimates toward neutral. Keep stored DIAAS, leucine and confidence values for every product, including earlier manual overrides. Never show or edit them as numbers. Under **More** describe quality in one word and name its category: **High** above Q 1.1, **Good** above 1, **Medium** below 1 and **Unknown** without data. Describe an edited value as edited.

## 5. Capture and validate a product

Use the shortest path to an editable draft. The local path must work without the optional online service.

| Field | Rule |
|---|---|
| Name, category, pack | Use a nonblank editable name and a valid category, with generated defaults allowed. Require usable grams for per-100-g labels. A counted label needs a positive count up to 1,000,000, with 1 for the whole pack. When supplied, mass must cover total pack protein. Preserve original names and confirmed weight bases. |
| Pack price | Optional. Check currency precision and store a safe integer in hundredths, with zero for no price. Never fetch retailer prices. Date only new or changed prices. |
| Label | Require positive protein. Per 100 g allow up to 100 g protein and 1,000 kcal. Per serving or pack allow up to 50,000 g protein and 500,000 kcal. Energy is optional. Reject malformed or nonfinite inputs and mixed bases. Warn about known energy below 3.8 kcal per g protein before saving. |
| Optional nutrients | Salt, fiber, fat, saturated fat, carbohydrate and sugars use the same basis as protein and may be absent. The upper limit in grams matches the protein limit for that basis. Preserve upper bounds such as <0.01 and real zeros. DIAAS greater than 0 through 300, leucine 0–1,000 mg/g protein, confidence 0–100. Distinguish missing from zero. |
| Provenance | Original product or source URL (HTTPS only), barcode as text, import time, confirmed basis, optional retailer and notes, per-field origin for imported, edited and estimated data. Retain field origins internally to protect edits and identify estimates. Never invent verification dates. |

### Open Food Facts lookup

- **Scan locally.** Ask for rear-camera access when Scan opens. Feature-detect BarcodeDetector and supported formats. Bundle a fallback decoder for EAN-8, EAN-13 and UPC-A. Validate GTIN check digits, allow typed GTIN-8/12/13/14, canonicalize to 14 digits for local matches, and preserve the original code. Stop all camera tracks on match, cancel, navigation and backgrounding. No frame uploads. Always allow manual entry.
- **Look up submitted input.** Codes in the list open locally. An unknown valid scan or submitted code starts a lookup if online. Cancelling, closing or typing the label ends the request, and a late result changes nothing. Keep the barcode through every path, except a scanned one that was not found and that the shopper has not confirmed.
- **Search by name.** Typing always filters the list locally. Submitting a name also requests matching products. No separate checkbox, consent record or confirmation prompt. Disambiguate by brand, name, size and barcode. Return up to ten at a time. Fetch nutrition only for the selected match.
- **One optional proxy.** Implement same-origin POST routes under `/api/off/` for product and search using Cloudflare Pages Functions. Pass only a validated barcode or 2–80 character query and page in the body. Bound the language header and restrict requested fields to the label, local names and ranking metadata. Allow only specific provider HTTPS endpoints. Never accept user-supplied upstream URLs, log request bodies or send prices, stars or the collection. Use an identifying User-Agent with version and configured owner contact. Enforce timeouts, respect provider limits and Retry-After, deduplicate scans and cancel stale requests.
- **Provider contract.** Follow the [official product guidance](https://openfoodfacts.github.io/openfoodfacts-server/api/ref-cheatsheet/). Verify normalized barcode equality on `GET /api/v2/product/{code}.json` regardless of language or country. Use Search-a-licious for full text. Prefer names in the browser’s languages and retain English and original-name fallbacks. Rank each page by matching terms, favoring products sold in the primary locale’s region, exact names and preferred-language labels. Use country tags as a hint only. Preserve imports and products with sparse tags. Verify both operations using the [lookup checks](LOOKUP.md).
- **Map carefully.** Read code, localized or main product names, brands, quantity, product_quantity, product_quantity_unit and categories_tags. From nutriments map proteins_100g, energy-kcal_100g, salt_100g, fiber_100g and available optional macros. If verified energy is only kJ, divide by 4.184 and label the conversion. Do not interpret a per-100-ml label as per 100 g. Do not infer net mass from volume, gross can weight, serving size or unclear multipacks. Require review of missing required or conflicting data. Unknown energy alone need not block an import. Use Other when the category is uncertain. Do not infer improved confidence from a barcode.
- **Local control.** The import fills a draft that joins the list only through the keypad or **Save**. No price imports, background refresh or writing back to the provider. Keep edited fields intact. On permission denial, offline, timeout, quota exhaustion, bad data or missing match, preserve the draft and offer manual completion. Use one compact linked Open Food Facts and ODbL credit in search results and one under **More** for an imported product. Keep the stage clear of attribution. Preserve that credit when some fields are edited manually. Keep a distinct retailer link if supplied. Manual-only entries do not get an import credit. Follow [licensing guidance](https://openfoodfacts.github.io/openfoodfacts-server/api/tutorials/license-be-on-the-legal-side/) before redistributing any data. Omit product photos.

## 6. One codebase, one deployment

Use **React + TypeScript + Vite** with [shadcn registry components](OPERATIONS.md#shared-controls), plain CSS for the comparison layout, a web manifest and a service worker (vite-plugin-pwa or equivalent). Design for one phone first, with Android Chrome and iPhone Safari as primary targets. Keep the same English PWA usable on desktop. Use metric nutrition values, localized numbers and product names, and English interface text. Accept international pack weight units in Manual.

Keep calculation functions pure. Put camera access, online lookup, exchange rates, local persistence and backup file operations in small modules. Use browser implementations. Avoid a framework layer for every service, a global state library or speculative native code. Use a single page with a persistent stage, list and dock.

All comparisons run locally. Neither provider receives the collection. Keep accounts, synchronization, remote collections and native builds out of scope.

### Local data and backup

- Keep products, categories, stars and settings in one revisioned IndexedDB document. Remember the selected local ID separately in `proteinz.lastProduct`.
- Never persist selection history, partial input, ranking results or camera permissions in a backup.
- Store each product with a stable local UUID, optional GTIN, saved price and currency, UTC confirmation date or null, label, category and quality inputs with sources. In the stored label, an absent `servings` field means per 100 g. A positive value means the number of printed servings in the pack. Use 1 for per pack. Zero `grams` on a counted item and zero `kcal` represent unknown values. Keep those distinct from a measured zero in an optional nutrient.
- Validate on load and before every commit. Handle concurrent edits with a revision check. Run writes one after another, each against the latest stored revision. On failure retain the previous state and draft and explain the issue. If storage is unavailable, warn that the session is temporary, above the first row and never on top of one, and keep manual use and export available. Request persistent storage when appropriate. A site-data reset can still remove records.

```ts
type BackupV3 = {
  format: "protein-compare-collection";
  schemaVersion: 3;
  exportedAt: string;                  // UTC ISO 8601
  catalogVersion: string;
  products: Product[];                 // priceCents is 0 for a product without a price
  categories: Category[];              // built-in and custom categories with stable IDs
  starred: string[];                   // product IDs, any number per category
  settings: {
    currency: Currency;
    currencyPending?: boolean;          // unresolved until the first real price
    targetGrams: number;
    sort: "cost" | "calories" | "balanced";
  };
};
```

- Load schema 1 and 2 backups and IndexedDB rows. Read schema 1 amounts as EUR. Turn each category favorite into a star and drop custom balance weights. Keep IDs, dates, revisions, field sources and amounts. Upgrade in memory without asking and persist schema 3 on the next successful write. If that write fails, the old row stays as it was. Keep all products in the one row `collection`. Earlier versions delete nothing else in a reset. Support 5 MiB schema 1 files and up to 6 MiB otherwise. Validate before replacing anything.
- Stored data that this version cannot open is not missing storage and never looks like a first run. Never write to it. At launch say **Your products are safe, but this version can’t open them**, look for an update and apply it at once. Look again on every launch, return and new connection. If the browser has no offline support, say that it cannot check. Offer **Save a copy**, which exports the data unchanged as a backup, or the whole row if a backup has no room for something in it. Also offer **Start an empty list for now**, which lasts only in that tab and changes nothing that is stored, neither the remembered selection nor the place an update continues at. The note about such a list covers no row and no control. While the list is empty it leaves the wheel clear on screens at least 560 px high.
- An open copy can find that a newer version has changed the stored data. It can save nothing more, so it launches again by itself, whatever is open. That opens the newer version at the same place in the list. An unfinished entry is lost. A shared link opens again. If neither the stored app nor a connection is there to launch from, the copy stays open and tries again with the next connection.
- Browser profiles, devices, origins and installations can have separate stores. Make “Saved on this device” clear. Anyone using the same profile can see local products.
- A shared link has the form `https://protei.nz/#import=<products>&v=1`. Browsers never send the part after `#` to a server. `<products>` is a JSON array, compressed with zlib and written in Base64 without padding. Each product is an array in the order given by [`Packed`](src/shareLink.ts). Keep reading version 1 links in later releases. Use a new version number for any change an older app would misread.
- Offer JSON export and restore offline. Create a dated, unencrypted UTF-8 file. Validate format, version, ranges, bounded size, IDs, category membership, references, URL safety and settings before previewing product counts. Reject duplicate IDs, stars for missing products and unsupported formats. Offer an export before replacement. Confirm and restore atomically or leave everything unchanged. Recompute results. A restore never merges. Only [an accepted link](#import-shared-products) adds to a collection. No silent uploads or remote writes. Confirm before resetting personal data.

### Installation, operation and delivery

1. Serve over HTTPS at [protei.nz](https://protei.nz/). Provide a standalone manifest, 192/512 px icons, maskable and Apple touch icons. Show installation help only when relevant. On Android use the supported install prompt or menu. On iPhone explain Safari → Share → Add to Home Screen → Open as Web App. Support normal tabs.
2. Precache the complete local shell, lazy chunks, decoder, icons and category defaults. Keep API calls out of navigation fallbacks and the app shell cache. An update failure must leave the previous version usable. Apply updates automatically on launch or return to an idle list. A window beside another one never leaves the screen, so regaining the focus counts as a return. Losing it counts as well, because a click that returns already uses the list. Do not trigger an automatic reload while a sheet is open, an input has focus, a write is pending, products are ticked, a swiped row still flies out, **Undo** is offered, the session is temporary or a conflict is open. Check all of this again right before the reload. Only stored data that a newer version has changed outranks all of it, as described [above](#local-data-and-backup). A new version takes over as soon as all its files are stored, so the next launch opens it directly. Each copy that is already open updates by itself at one of these moments and never waits for another. Until it does, it keeps working on its own version, including the scanner offline. Drop the files of earlier versions once a single copy is open and up to date. An update keeps the selected product, the category in view and the scroll position, even if a version that cannot open the data or a temporary list comes in between. An ordinary reload starts with all products. Look again with a new connection, also after a failed setup. Never announce an update on the list. Never reset IndexedDB on update.
3. Deploy with [Cloudflare Pages Git integration](https://developers.cloudflare.com/pages/configuration/git-integration/), free tier, build output `dist`. Keep the app static outside the lookup routes. For integrated builds include `{"version":1,"include":["/api/off/*"],"exclude":[]}` in dist/_routes.json and place handlers under functions/api/off. Verify [routing](https://developers.cloudflare.com/pages/functions/routing/) with an integrated local Pages preview. A static-only build must also run, offering local scan, local search and manual entry. No paid dependency, central database or live price feed.
4. Use the public [breuerpeter/proteinz repository](https://github.com/breuerpeter/proteinz) and scope Cloudflare access to that repository. Publish the tested commit on main to the `protein-compare` project on Cloudflare Pages Free. Use the public repository URL as lookup contact. Leave unrelated DNS records and projects unchanged. Keep secrets and personal data out of Git.
5. Run the locked install, type check, tests and build. Verify the Cloudflare branch preview before promoting an authorized release. Verify HTTPS, app assets, worker, offline launches, live integrations and the deployed commit on the canonical origin. Previews have independent storage. See [release and recovery](OPERATIONS.md).

## 7. Definition of done

Verify the worked cases above in a production build. [Browser checks](OPERATIONS.md#vernier-ui-checks) must cover geometry, focus, currency, missing values and the full interaction loop. Exercise failed and conflicting writes, restored backups, offline relaunch, update protection and scanner fallback. Verify the branch preview and the same commit at the production URL. Report device checks separately from emulation.

## 8. Data sources

[Category assumptions](src/catalog.json) are separate from products. Preserve stable category IDs, including zero and the reserved **Other** ID. The [historical fixture](e2e/fixtures/catalog.json) supplies reproducible names, bases, bounds, zeros, missing values and EUR amounts for the worked checks. Keep it out of application imports, search, the build and offline assets. No product price requires routine maintenance.

DIAAS, leucine and confidence defaults came from the original prototype’s category assumptions, including analogies to other proteins. They have no supplied brand-specific lab evidence. Open Food Facts supplies label data and category suggestions only. For example, Skyr starts with DIAAS 141 at 50% confidence and leucine 96 mg/g at 50%. Other and custom categories start with unknown quality.

Keep label-specific quality measurements attached to their own product. Replacing the category loads its basis and defaults. Preserve existing saved facts through releases. See [the data notes](CATALOG.md).

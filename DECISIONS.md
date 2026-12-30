# Why proteinz works this way

Use these decisions to judge a new design. The [specification](SPEC.md) gives exact behavior and worked examples.

## 1. Compare the shelf in one list

A shopper may be holding a pack in one hand. They want to know what it costs to get their protein, what they could pay for another pack, and what the calorie trade-off would be. Answer the first for every pack at once and the other two for the pack they are considering, without a network response.

The selected product is the common reference. A tap on another row chooses that pack and immediately recalculates every other row relative to it. This also works for two products. There is no separate comparison mode, pinned pair, VS label, verdict card or library dialog. Each extra destination used to make the same tap mean something different. The shopper can now read and navigate the same list.

Selection and ranking answer different questions. Lime marks the pack that wins. Blue marks the pack in hand. Keep each in its place and give both an accessible state. Omit self-comparisons. Selecting a product without a price still allows calorie comparisons. An absent value never implies equality.

A row shows only the number the list is sorted by. Earlier rows held nine facts, and the shopper had to find the one that answered the question. Say **less** or **more** in words, so color and signs carry no meaning alone. The dock holds the rest for one pack, within reach of the thumb that also scans.

[Swiping](SPEC.md#row-actions) acts at once. An earlier version only revealed buttons, to protect against a thumb drifting sideways during a scroll. A distance threshold, action on release and **Undo** protect against the same mistake without a second tap. A browser confirmation interrupts every deletion to prevent a rare one. Keep both actions in the product sheet for people who never discover the gesture.

[Holding a row](SPEC.md#selecting-several-products) selects several, as in a photo or mail app. Clearing out or sending ten products one at a time is tedious, but it is too rare to deserve a permanent button above the list. While it lasts, a tap means something else. Replace everything that normally answers a tap, which is the highlight, the pickers and the dock, so the shopper can see at a glance what a tap will do.

**Check.** Switch from the cheapest pack to the dearest one and back. The two rows never trade places. Savings change to extra cost. Star the other pack and edit its price. The original reference stays selected even if the new price changes the order.

## 2. Group numbers by what changes them

A shelf price belongs to a physical pack. A protein target applies to the whole basket. The shopper changes one target to compare many portions. Give that shared variable the prominent wheel and keep the pack’s price in the same editor as its other label facts.

- Put the amount and its scale on one line, on a wheel. A number, the wordmark and a ruler stacked in the same height looked crammed, and more height only took space from the list. With the scale beside the number a whole layer disappears.
- Let the lowercase **proteinz** wordmark label the target. Set it small below the amount, so the app name is visible without a title bar and reads as what the grams are for. A subdued **z** keeps “protein” easy to read at a glance. Keep the wordmark still as the number changes so the eye can follow the amount.
- Group identity, shelf price and pack size on the left. The shelf price never responds to the target.
- Put the one ranked amount on the right with its difference below. Keep it in the same place for every row, selected or otherwise. Splitting several metrics into competing columns hurt scanning on a phone.
- **Best value up to** is a whole-pack amount, so keep it in the dock and on the keypad, away from portion costs. Compare with the cheapest other pack in view. A limit against whichever row was tapped last told the shopper to pay more than another pack on the same list.
- Fewer calories are not every shopper’s goal, so state the direction and avoid giving a health verdict.
- A price is the one number typed in the aisle, often with one hand. Give it a keypad with large keys that answers while the shopper types. Everything else on the label is edited in the product sheet. Cancel preserves the old values in both.

**Check.** Drag from 25 to 50 g. Target-dependent amounts double before rounding. The limit and every row position hold still. Edit one price, cancel and check the original price, currency and date. Repeat and finish. Only the edited record changes.

## 3. Give product acquisition one entrance

Use two levels, home and one sheet. Keep **Scan** within thumb reach and Settings at the top right.

- **Scan** starts the camera in one tap because the pack is often already in hand. One field below it takes a name or a barcode, so the shopper never has to pick a method first. Stop capture on match, dismissal or backgrounding. Never start the camera at launch.
- Search the list locally and submit a query to search online. When there is nothing local to search, “No local matches” can look like a failed online search. Omit that message.
- A complete lookup leads straight to the price, the only fact the pack cannot supply. A failed one keeps the code and leads to the label. A late result must never replace what the shopper typed since.
- The camera sometimes misreads a code in a way that still fits the check digit. Such a code would stay with the pack, and the next correct scan would add it again. The first sign is a barcode that Open Food Facts does not know, so ask then, while the pack is in hand. Ask nothing after a match, about a typed code or when the lookup itself failed. Nothing points to a misread there, and every question costs time at the shelf.
- Scanning a pack already in the list almost always means checking its price again. Open the keypad with the last one filled in.
- A different pack size needs its own price and identity. **Copy for another size** reuses the label. Use the old weight as a hint in an empty field so entering a price alone cannot create a duplicate.
- Keep everything that was added. An earlier version separated packs on the current trip, which expired after a day, from saved ones. A pack could be missing from a backup or from next week’s list for a reason the list never showed, and every action needed two names.
- A star records taste, which the numbers cannot. Nothing about taste limits it to one product per category. It never forces a comparison or changes order. Drawing it behind the text keeps it recognizable without a column that most rows leave empty.

## 4. Use a single definition of a meaningful saving

A shopper cannot act on a fraction of a displayed monetary unit. Compare the **unrounded costs for the selected protein portion** after conversion. A gap strictly below one currency increment in either direction is a tie. Exactly one increment counts. Use this rule for row differences and tied leaders. Keep original amounts, conversion factors and independent calorie and balance calculations precise.

The shopper buys a whole pack. **Break-even** asks how much the same protein would cost at the reference price per gram. The portion cancels out. Multiply the unrounded converted reference price by the ratio of the packs’ total protein. Round down once to the last payable increment so the advice never exceeds parity. Use the cheapest other pack in view as the reference, even if this pack has no price. A limit may yield a tie. Changing the target can change whether a saving is large enough to show while the limit stays fixed.

Preserve exact ordering and compare every product with the true leader. Never chain near-ties together. With costs of €0.500, €0.507 and €0.514 only the first two lead.

**Check.** Arla has 49.5 g protein per pack and the €1.29 reference has 53 g. For 25 g, €1.18 wins, €1.19–€1.22 tie, and €1.23 loses. For 50 g, €1.19 wins. Both portions give the same €1.20 break-even price (€1.29 × 49.5 ÷ 53, rounded down). Missing rates or an unfinished input never imply equality.


## 5. Keep the decision legible and still

People remember the location of a product. Moving it to the top after a tap breaks the link between gesture and result. Keep the list in exact metric order, using stable identity to break exact ties. A tie can turn a second row lime in place as the target moves, so row height depends on position and never on the tie. Reserve the same row tracks for empty prices, absent calories and the selected pack. Right-align tabular figures.

Keep the target, ranking controls, list viewport and dock fixed within a screen size. Only an explicit change such as filtering, sorting, adding or editing a label can change the set or ordering. A selected item already visible in a long list stays where the shopper tapped. Keep the same touch geometry through changes in price availability and connectivity. Preserve at least 44 CSS px for touch targets.

**Check.** Compare row coordinates by ID before and after each selection and target change. Try 1, 25 and 100 g, missing rates, both themes, narrow screens and a partially scrolled list. The [verification guide](OPERATIONS.md#vernier-ui-checks) covers these cases.

## 6. Keep context, evidence and ownership separate

- A category answers “what can I substitute?” Use that same category for filtering and ranking. Filtering and product selection leave stars intact. Keep the picker for existing choices. Put **New** beside **Category** so shoppers can find the action without scrolling through options. Require a name inline and save the category with the full label so an abandoned draft leaves no empty category.
- Preserve the label basis, original currency and date. Show converted prices in the same format as local prices. Keep the ECB source, date, cache status and retry in Settings. Use dated cached rates when necessary. A missing quote cannot create an invented price.
- Keep category estimates distinct from label facts. DIAAS, leucine and confidence asked the shopper to judge research data, so describe quality in one word and keep the stored values for ranking. Two sliders for a preference index had the same problem. Use one fixed balance.
- Keep reading and editing in one sheet. Separate details and edit views repeated the same facts and hid the price behind the second one.
- A submitted lookup or unknown scan requests the product. Filter locally while typing, verify locally saved codes first and retain manual entry on failure. Keep the imported product credit once under **More**. A price never comes from lookup.
- An installed app must work in an aisle without reception. Keep the shopper’s visual reference points fixed when connectivity changes. An Offline button beside the gear explains what still works when tapped. Never add an offline or rates strip above the stage. Put setup recovery, backup and installation guidance in Settings. Keep the collection local, separate from the replaceable app cache. Update automatically on a safe launch or idle return, and leave the shopper at the same place in the list. Each open copy does this by itself. An earlier version waited until all others were closed, so one forgotten browser tab held back the installed app without saying why. Never ask or announce it on the list. Settings answers whether it happened. A draft, open sheet, active save or other active session outranks a release. The one exception is a list that a later version has already changed. An older copy cannot save anything then, so it launches again. Keeping it open under a message meant that every sheet, button and message had to be right without storage, only to show an entry that was lost anyway.
- Upgrade stored data without a prompt. A shopper cannot judge whether an upgrade is safe, and refusing one would leave a version that cannot use the list. An earlier version showed an empty first run when it could not open the data, and its backup held no products.

**Check.** Export with an unpriced pack present, close and reopen offline, scan a known code and switch to a cached currency. Every product reopens at the committed amount and the backup contains all of them. A release arriving during entry must not interrupt typing or rewrite the collection.

## 7. Make one shelf price useful

A starter catalog ages quickly and misleads shoppers in other markets. Fictional examples avoided that, but gave the shopper two products to read past that they never chose. Ask the question the app answers, let the shopper turn the wheel and offer one large button to scan the first pack.

A shopper with a single pack can already see its equal-protein cost. With one known price among several packs, every other pack has a maximum. Keep missing prices blank until entered. Automatically copying a limit into a shelf price would turn guidance into invented data.

The printed basis matters more than a complete record. A count of servings or a protein amount per pack can answer the cost question without weight or calories. Keep these packs like any other, across interruptions and in backups. Reopen the last selection.

## 8. Separate language, market and money

A shopper may read French, shop in Canada and have a price saved in US dollars. Derive a suggested currency from an explicit supported region. Do not infer the country from a language alone or request location access. Resolve ambiguity at first real price entry and remember an explicit choice in Settings. Use local decimals, whole-unit increments where appropriate and the same exact cost arithmetic in every language.

Use preferred product names where available. Prioritize relevant local listings without excluding imports. A barcode identifies a specific product regardless of language or market. Keep the interface in English. A lookup can supply a label, never a shelf price. Treat product and rate availability independently so the shopper can still enter a label or compare two local amounts offline.

## 9. Pass on a price in the chat

Someone who finds a good price wants to tell one person about it, from the aisle, in the chat they already use. The recipient should see the product with one tap and keep it with one more.

- Put the products in the link itself. A short link would need a server that stores people’s prices, costs money and can fail. This one works without reception and never expires. The cost is a long message and a limit of about 20 products. A backup moves a whole collection.
- Open the phone’s share menu straight from the product or the ticked rows. A sheet with its own list of tick boxes came first in an earlier design. It asked for the same choice a second time.
- A shared price is someone else’s observation. Keep its date and shop so the recipient can judge it. Notes and stars belong to the sender, so leave them out.
- Leave out DIAAS and leucine as well. No pack shows them, and each person can have their own estimates. A new product takes the values of the recipient’s category and a known one keeps its own. The cost is that a researched value does not travel with the product.
- Tick new products and leave known ones unticked. An old message must not replace a newer price unseen, so show both versions and let the recipient choose. The category is how the recipient sorts their list. An update leaves it alone.
- Let the offer wait for a label with changes. Showing both at once needed a guard for every way in which one could change the other, and reviews kept finding gaps. The cost is one more tap for a link opened in the middle of an edit.
- A tapped link can open in the browser although the app is installed, and a web app has no documented way to change that. On an iPhone an app on the Home Screen cannot claim links, and its products are out of the browser’s reach. Safari can open links in web apps [on a Mac only](https://webkit.org/blog/15443/news-from-wwdc24-webkit-in-safari-18-beta/). Android gives the link to [the default browser](https://developer.android.com/about/versions/12/behavior-changes-all#web-intent-resolution), and the first phone tested stayed there. Copying the link and pasting it into **Name or barcode** is the shortest way that needs no native app. The cost is that extra step. On Android an app installed from Chrome [shares its storage](https://web.dev/articles/webapks) with the browser, so products saved there also show in the app.

**Check.** Share p01 and p04 with a device that has p01 at another price, with a star and a note. Expect p04 ticked and p01 unticked with both prices. Save and check that only p04 is new. Open the link again and tick p01. Its price, date and shop change together. The category, star and note stay.

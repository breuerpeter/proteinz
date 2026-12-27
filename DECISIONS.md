# Why proteinz works this way

Use these decisions to judge a new design. The [specification](SPEC.md) gives exact behavior and worked examples.

## 1. Compare the shelf in one list

A shopper may be holding a pack in one hand. They want to know what it costs to get their protein, what they could pay for another pack, and what the calorie trade-off would be. Make all three answers available at once, before saving or getting a network response.

The selected product is the common reference. A tap on another row chooses that pack and immediately recalculates every other row relative to it. This also works for two products. There is no separate comparison mode, pinned pair, VS label, verdict card or library dialog. Each extra destination used to make the same tap mean something different. The shopper can now read and navigate the same list.

Selection and ranking answer different questions. Mark the selected row with a tint and an inset line, leave its rank intact and give it an accessible current state. Keep its absolute values where they were. Omit self-comparisons. Selecting a product without a price still allows calorie comparisons. An absent value never implies equality.

**Add** applies to the whole list, so give it the only footer button. A price correction belongs to one pack. The reference never needs a **Pay up to** amount for itself. Use that space for **Edit** directly below the shelf price. This keeps editing visible without making the rows taller. Tapping the highlighted name opens nutrition and comparison details.

A shopper may want to correct another pack while keeping the same reference. [Swiping that row](SPEC.md#row-actions) exposes its actions in place. A thumb can drift sideways during a scroll, so require a separate tap to act. Keep every action reachable by tap and keyboard for people who never discover the gesture.

**Check.** Switch from the cheapest pack to the dearest one and back. The two rows never trade places. Savings reverse sign. Star the other pack and edit its price. The original reference stays selected even if the new price changes the ranking.

## 2. Group numbers by what changes them

A shelf price belongs to a physical pack. A protein target applies to the whole basket. The shopper changes one target to compare many portions. Give that shared variable the prominent ruler and keep the pack’s price in the same editor as its other label facts.

- Let the lowercase **proteinz** wordmark label the target so the app name takes no extra space above the list. A subdued **z** keeps “protein” easy to read at a glance. Keep the unit and wordmark still as the number changes so the eye can follow the amount.
- Group identity, shelf price and pack size on the left. Keep **Pay up to** here because it is a whole-pack amount independent of the target. It can change with the selected reference, label, currency or rates. Do not spend a row on total pack protein. It remains available in nutrition details.
- Put the equal-protein portion cost first on the right, followed by calories and the required food quantity. Keep each absolute figure in the same place for every row, selected or otherwise. Show each fact once on home. Repeating the portion in the header or splitting three metrics into competing columns hurt scanning on a phone.
- A single dial color cannot represent both cheaper and dearer alternatives. Keep the ruler cobalt. Use compact signed changes next to their own numbers. Teal means lower, raspberry means higher, and equal values are neutral. Apply the same convention to calories. Fewer calories are not every shopper’s goal, so show the sign and avoid giving a health verdict.
- A shopper comparing prices must be able to switch without summoning a keyboard or losing a typed amount. Use **Edit** for changes, including price. A single save commits label and price together. Cancel preserves both. A trip label can be used without saving. Avoid inline price inputs, save/reset controls, duplicate confirmation and separate trials.

**Check.** Drag from 25 to 50 g. Target-dependent amounts double before rounding. Pack guidance holds still. Edit one price, cancel and check the original price, currency and date. Repeat and save. Only the edited record changes.

## 3. Give product acquisition one entrance

Use two levels, home and one task sheet. Keep related fields, help and choices inline. Keep **Add** within thumb reach and Settings at the top right.

- **Add** starts the camera in one tap because the pack is often already in hand. Type a barcode there or switch to **Search** or **Manual** without leaving Add. Stop capture on switch, match, dismissal or backgrounding. Never start the camera at launch. A failed camera should cost one detour per trip. Return to the last successful Manual or Search method while keeping Scan available for a deliberate retry. Cancelled or incomplete attempts reveal no preference.
- Search saved and current-trip labels locally. Submit a query to search online. Exclude fictional labels. When there is nothing local to search, “No local matches” can look like a failed online search. Omit that message.
- A slow barcode lookup should cost no extra steps. For an unfamiliar barcode, open **Manual** with the code immediately, even offline. The first edit or switch to **Full label** takes priority over an outstanding request. Keep partial imports in the detailed editor so a shopper can correct just the missing fields.
- A different pack size needs its own price and identity. **Copy for another size** reuses the saved label. Use the old weight as a hint in an empty, focused field so entering a price alone cannot create a duplicate. Correcting a mistake belongs in Edit.
- Keep price, label, category and quality inputs in one scrollable form. The shopper should be able to copy a label in one pass. Keep validation near its field, Save reachable, and product deletion in Edit with confirmation.
- Treat a favorite as an independent preference per category. Only an explicit star action sets it. Hide the action when there is no alternative. A favorite never forces a comparison or changes rank.

## 4. Use a single definition of a meaningful saving

A shopper cannot act on a fraction of a displayed monetary unit. Compare the **unrounded costs for the selected protein portion** after conversion. A gap strictly below one currency increment in either direction is a tie. Exactly one increment counts. Use this rule for cost badges, percentage differences and ranks. Keep original amounts, conversion factors and independent calorie and Balanced calculations precise.

The shopper buys a whole pack. **Break-even** asks how much the same protein would cost at the reference price per gram. The portion cancels out. Multiply the unrounded converted reference price by the ratio of the packs’ total protein. Round down once to the last payable increment so the advice never exceeds parity. Use the priced selected product as the reference for each other pack, even if the other pack has no price. A limit may yield a tie. Changing the target can change whether a saving is large enough to show while the limit stays fixed.

Preserve exact ordering and count products at least one increment cheaper to rank each item. Never chain near-ties together. Costs of €0.500, €0.507 and €0.514 rank 1, 1, 2. Explain the tolerance in details when two rounded values appear to disagree with the verdict.

**Check.** Arla has 49.5 g protein per pack and the €1.29 reference has 53 g. For 25 g, €1.18 wins, €1.19–€1.22 tie, and €1.23 loses. For 50 g, €1.19 wins. Both portions give the same €1.20 break-even price (€1.29 × 49.5 ÷ 53, rounded down). Missing rates or an unfinished input never imply equality.


## 5. Keep the decision legible and still

People remember the location of a product. Moving it to the top after a tap breaks the link between gesture and result. Keep the list in exact metric order, using stable identity to break exact ties. Change rank numbers in place as the one-increment tolerance changes. Reserve the same row tracks for empty prices, absent calories and the selected pack. Right-align tabular figures and let badges grow away from their values.

Keep the target, scope controls, list viewport and footer fixed within a screen size. Only an explicit change such as filtering, sorting, adding or editing a label can change the set or ordering. A selected item already visible in a long list stays where the shopper tapped. Keep the same touch geometry through changes in price availability and connectivity. Preserve at least 44 CSS px for touch targets.

**Check.** Compare row coordinates by ID before and after each selection and target change. Try 1, 25 and 100 g, missing rates, both themes, narrow screens and a partially scrolled list. The [verification guide](OPERATIONS.md#vernier-ui-checks) covers these cases.

## 6. Keep context, evidence and ownership separate

- A category answers “what can I substitute?” Use that same category for filtering, ranking and choosing one favorite. Filtering and product selection leave favorites intact. Keep the picker for existing choices. Put **New** beside **Category** so shoppers can find the action without scrolling through options. Require a name inline and save the category with the full label so an abandoned draft leaves no empty category.
- Preserve the label basis, original currency and date. Show converted prices in the same format as local prices. Keep the ECB source, date, cache status and retry in Settings. Use dated cached rates when necessary. A missing quote cannot create an invented price.
- Use one unit heading for related nutrients. Keep category estimates and confidence distinct from label facts. Explain DIAAS and leucine at their rows and allow overrides. In **Nutrition & sources**, group missing nutrients in a single line so a known zero or an upper bound stands out. Omit empty product details there. In **Edit**, keep each field available even when empty.
- A submitted lookup or unknown scan requests the product. Filter locally while typing, verify locally saved codes first and retain manual entry on failure. Keep the imported product credit once in Nutrition & sources. A price never comes from lookup.
- An installed app must work in an aisle without reception. Keep the shopper’s visual reference points fixed when connectivity changes. A top-left Offline button, opposite the gear, explains what still works when tapped. Never add an offline or rates strip above the dial. Put setup recovery, backup and installation guidance in Settings. Keep the collection local, separate from the replaceable app cache. Update automatically on a safe launch or idle return. A draft, open sheet, active save or other active session outranks a release.

**Check.** Export with a trip item present, close and reopen offline, scan a saved code and switch to a cached currency. Saved records reopen at the committed amount. Current-trip packs can return independently of the backup. A release arriving during entry must not interrupt typing or rewrite the collection.

## 7. Make one shelf price useful

A starter catalog ages quickly and misleads shoppers in other markets. Give first-time users an explicitly labeled, fictional example that works offline. Let them move the ruler and switch the reference before adding anything. A single full-width **Add first product** starts the transition. Replace the examples as soon as one real product exists.

A shopper with a single pack can already see its equal-protein cost. With one known price among several packs, selecting that priced pack gives every other row a maximum. Keep missing prices blank until entered. Automatically copying a limit into a shelf price would turn guidance into invented data.

The printed basis matters more than a complete record. A count of servings or a protein amount per pack can answer the cost question without weight or calories. Keep these packs on the current trip across interruptions. Save only on explicit intent, and keep temporary items out of backups. Reopen the last available personal selection.

## 8. Separate language, market and money

A shopper may read French, shop in Canada and have a price saved in US dollars. Derive a suggested currency from an explicit supported region. Do not infer the country from a language alone or request location access. Resolve ambiguity at first real price entry and remember an explicit choice in Settings. Use local decimals, whole-unit increments where appropriate and the same exact cost arithmetic in every language.

Use preferred product names where available. Prioritize relevant local listings without excluding imports. A barcode identifies a specific product regardless of language or market. Keep the interface in English. A lookup can supply a label, never a shelf price. Treat product and rate availability independently so the shopper can still enter a label or compare two local amounts offline.

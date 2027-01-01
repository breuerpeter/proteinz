# Barcode and Open Food Facts lookup

Scanning and matching saved barcodes stay on the device. Native detection requires EAN-8, EAN-13 and UPC-A support. Otherwise the app loads its precached ZXing decoder. The camera needs HTTPS or localhost. Typing a code also supports GTIN-14.

## Enabling online lookup

1. See the [API usage form, terms and rate limits](https://openfoodfacts.github.io/openfoodfacts-server/api/#before-you-start). Open Food Facts asks operators to describe their use.
2. Set `OFF_CONTACT=https://github.com/breuerpeter/proteinz` in the preview and production Pages Functions environments or in an ignored local `.dev.vars`. Use a reachable public project page or a designated contact email. This value goes to Open Food Facts in the User-Agent. Its [OpenAPI userAgentAuth definition](https://github.com/openfoodfacts/openfoodfacts-server/blob/main/docs/api/ref/api.yaml) accepts a URL or contact info. Never put secrets in this setting.
3. Build and run `npm run pages`. With a static-only server or an absent binding, the shopper can still enter the label. An unconfigured Function returns HTTP 503 for otherwise valid inputs.

### Release check

Use a fresh browser profile with the device locale set to French (Canada), and watch the network requests.

1. Tap **Scan a pack**. Expect the camera at once, with the **Name or barcode** field and **No barcode? Type the label** below it. The [acquisition decision](DECISIONS.md#3-give-product-acquisition-one-entrance) explains the camera-first choice.
2. Type *yaourt*. Expect the camera to stop and no lookup request. Typing only filters the products on the list.
3. Press Search or tap the arrow. Expect one POST to `/api/off/search` with the query and page number, and `fr` as the first language in its `Accept-Language` header. Expect up to ten results under **Online** and one linked Open Food Facts and ODbL credit.
4. Choose a result. Expect one POST to `/api/off/product` with just the code in its body. A complete label opens the keypad without a price. An incomplete one opens the product with the missing fields marked. Compare the label with the package, because a real one can have inconsistent category tags or incomplete data.
5. Enter a price, then open the product and **More**. Expect the chosen barcode, even if the label is foreign, and one linked credit. Expect none on the keypad or above **More**.
6. Scan the same pack or submit its barcode. Expect the keypad with the last price and no lookup request.
7. Scan a barcode that Open Food Facts does not know. Expect its digits and **Is this the number on the pack?** Then **No, scan again** restarts the camera and **Yes** opens the label form with the barcode. Close it and submit the same barcode in the field. Expect the label form without the question.
8. Submit another new barcode and tap **Cancel** before the answer arrives. Expect the code to stay in the field for a correction, and no product from the late answer.
9. Go offline and submit a new barcode. Expect the label form at once, with the barcode and no lookup request.
10. Deny camera access and tap **Scan a pack**. Expect **Camera unavailable**. Check that the field and the label form still work.

## International labels

The browser sends up to two distinct two-letter language preferences plus English in `Accept-Language`. The proxy limits localized fields to `product_name_<language>` and uses those languages for full-text search. Keep the main product name as a fallback. Only a matching normalized barcode can establish product identity.

Rank each page by matched words in the name and brand. For ties, prefer the first browser locale’s explicit region, then an exact name and the preferred language. Keep the provider's order after that. Match country tags such as `en:canada` locally. Missing tags, uncommon country names and sparse coverage can limit this preference. Never exclude imports or infer the country from a currency, a language alone or GPS. Use the [mocked locale checks](src/lookup.test.ts) to verify order independently of live catalog changes.

For mass labels, convert clear g, kg, oz and lb quantities to grams with the [same conversion as Manual](src/label.ts). Leave conflicting quantities, multipacks and drained weights for review. Fluid ounces and other volume units cannot supply a weight or per-100-g nutrients.

## Maintenance

- Check search and barcode lookup in WebKit and Chromium on the deployed preview. Both POSTs should send the site's origin to the local proxy without the page path or query. Keep `strict-origin` scoped to those same-origin requests. With the page's default `no-referrer`, WebKit can send `Origin: null` and the proxy returns HTTP 403.
- [Official product and search guidance](https://openfoodfacts.github.io/openfoodfacts-server/api/ref-cheatsheet/#search-for-products) and the [Search-a-licious schema](https://search.openfoodfacts.org/openapi.json) describe the two upstream services. The adapter sends a full-text POST to Search-a-licious and fetches label fields by [normalized barcode](https://openfoodfacts.github.io/openfoodfacts-server/api/ref-barcode-normalization/). Product reads use the specified v2 endpoint. The provider [now recommends v3](https://openfoodfacts.github.io/openfoodfacts-server/api/#overview). Check schema and field semantics before migrating.
- Each warm worker limits reads to 15 and searches to 10 per rolling minute. Multiple isolates may share an upstream IP. This small, in-memory guard cannot guarantee a global quota. A provider cooldown pauses requests in that worker and the affected browser, without automatic retries. Recheck allowances before increasing traffic.
- Review [licensing and attribution guidance](https://openfoodfacts.github.io/openfoodfacts-server/api/tutorials/license-be-on-the-legal-side/) before redistributing imported data. Open Food Facts provides the database under [ODbL](https://opendatacommons.org/licenses/odbl/1-0/) and individual contents under [DbCL](https://opendatacommons.org/licenses/dbcl/1-0/). Keep personal backups private. The app does not import photos or publish collection data. [A shared link](SPEC.md#share-products) passes single labels to another person. Each imported label keeps its credit and product page there.

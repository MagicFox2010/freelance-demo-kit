# Serein — French homeware storefront

I built Serein as a self-initiated storefront concept for an invented French home and kitchen brand. It brings together an eight-product catalogue, useful filters, product details and a working local cart. The focus is a clear browsing experience on desktop and mobile, with calculations that can be inspected and tested.

Products, prices, stock levels and delivery rules are synthetic. Licensed photographs illustrate the concept. This is not client work or a functioning merchant: there are **no orders, reservations, payments, accounts or fulfilment**.

![Desktop catalogue](validation/desktop.png)

## Run locally

Use Node.js 22 or newer. No package installation is needed for the application or logic tests.

```sh
npm test
npm start
```

Open `http://127.0.0.1:4177`. Use a local static server rather than opening the HTML as a file, because the app uses JavaScript modules. To use a different port, set `PORT` before starting the server. The preview server listens only on localhost; it is not a production server.

## Try the flows

1. Search for `CERAMIQUE`, try the category tabs and change price sorting.
2. Open a product, add it, then open the cart. The unavailable mug cannot be added, and quantities cannot exceed sample stock.
3. Add three Plateau Aube items: €78 of products plus €5.90 simulated France delivery. Reduce the quantity to two, switch to Belgium, and see €52 + €9.90 = €61.90.
4. Export the JSON summary. It contains integer-cent amounts and explicit `isOrder: false` and `paymentCollected: false` fields. Nothing is sent to a merchant.
5. Reload to restore the cart. Use Tab, Shift+Tab and Escape in the dialogs. Clear the cart to try its empty state.

## Implementation

- Plain HTML, CSS and JavaScript modules; no framework or runtime dependencies.
- Accent-insensitive search, category intersection, numeric price sort and French name sort.
- Integer-cent totals; France delivery €5.90/free at €80, Belgium €9.90/free at €120, fictitious collection €0. Empty carts have no charge. No tax calculation is performed.
- Validated, versioned local storage. Corrupt records, unknown items or stale stock recover with a visible warning. Storage failure leaves the current-session cart usable.
- Native dialogs with explicit keyboard cycling, restored product focus and reduced-motion support.
- Self-hosted photography and font; no tracking, third-party requests or paid API at runtime.

`catalog.mjs` owns synthetic product data; `logic.mjs` owns filtering, cart validation, totals, storage recovery and export; `app.mjs` connects those operations to the interface.

## Validation

On 2026-12-05, **19/19 logic tests** and **13/13 browser scenarios** passed. Browser checks covered real download contents, quantity limits, delivery, persistence, keyboard dialogs, storage refusal, images, no horizontal overflow at 360/390/768/1440 px and no external requests or page exceptions.

See [validation notes](VALIDATION.md), [browser results](validation/browser-results.json), [mobile catalogue](validation/mobile.png) and [mobile cart](validation/mobile-cart.png). These are automated checks and inspected screenshots, not a human audit or accessibility certification.

The optional browser runner needs Playwright and a Chromium browser in the development environment. With the preview server running:

```sh
node tests/browser.mjs
```

Set `PLAYWRIGHT_MODULE` to a module path and `BROWSER_EXECUTABLE` to a browser executable if they are installed outside this project. The browser runner uses port 4177 and creates fresh captures under `validation/`.

## Scope and assets

The cart stays on one device and is not a backend inventory system. Prices and delivery are examples, not tax or commercial advice. There is no cross-tab synchronization, real checkout, order email, address collection or customer authentication. A production store would need those systems, merchant policies and its own product photography.

Photo and font sources are documented in [ASSET_LICENSES.md](ASSET_LICENSES.md). The layout was independently implemented after examining a [21st.dev category-page reference](https://21st.dev/@mohammadshehadeh/components/ecommerce-04); its code was not retrieved or copied. The reference's component retrieval was unavailable under the free quota. The developer-only asset acquisition script is optional; all assets required to run are already included.

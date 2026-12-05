# Validation record

Date: 2026-12-05, Asia/Jerusalem. Node.js v24.19.0; Chromium via Microsoft Edge headless, in an isolated local browser session.

## Domain tests

`node --test tests/logic.test.mjs`: **19 passed, 0 failed**. Covers catalogue invariants, accent search, category intersection, sorting, immutable cart updates, stock limits, unavailable products, malformed quantity/cart rejection, exact integer-cent amounts, delivery thresholds, empty-cart charges, persisted-state recovery, prototype-key rejection, explicit non-order export and euro formatting.

## Browser checks

`node tests/browser.mjs`: **13 scenario groups passed**, with actual page actions and download parsing. The detailed result is [browser-results.json](validation/browser-results.json). Captures: [desktop](validation/desktop.png), [mobile](validation/mobile.png), [mobile cart](validation/mobile-cart.png).

The cart dialog is checked after its animation settles; its box fits the 390 × 844 viewport. Full-page catalogue captures show the entire page. Overflow checks run at 360, 390, 768 and 1440 px. Images and local font loaded. No application exceptions or external runtime requests were recorded. A separate blocked-storage context still supported adding an item and displayed a warning.

## Review scope

Visual inspection covered the captured desktop and mobile layouts, the cart, image loading, hierarchy and wrapping. An initial keyboard cycle could move focus out of the dialog; explicit cycling was added and the browser suite rerun. Initial small metadata was enlarged to 12 px; captures and scenarios were regenerated. The design detector also noted the warm background and the category bar's shared underline: both are intentional, documented choices. The detector was not rerun as a substitute for visual review.

No production store, payment gateway, tax calculation, actual shipment, client data or paid client outcome was tested. These checks do not establish formal accessibility compliance, security certification or a human review. Independent final review, if performed later, must be recorded separately rather than inferred here.

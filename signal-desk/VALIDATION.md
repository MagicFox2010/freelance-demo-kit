# Recorded validation

Date: 2026-12-05. Runtime: Node.js v24.19.0. No dependencies installed or paid services used.

`node --test`: **18 tests passed, 0 failed**. The tests exercise the actual pure functions used by the browser application, not separate copies of the business logic. `node --check app.mjs` also passed.

Local static-server checks: index, stylesheet and three runtime modules returned HTTP 200 with the correct content types; an encoded parent-path request returned HTTP 403. These are server checks, not browser interaction tests.

Deterministic demo verification:

| Measure | Value |
|---|---:|
| Input records | 322 |
| Accepted records | 318 |
| Duplicate IDs | 1 |
| Other invalid records | 3 |
| November gross sales | $22,893.00 |
| November refunds | $653.00 |
| November net revenue | $22,240.00 |
| November orders | 91 |
| November AOV | $251.57 |

The sample figures are fictitious. The November period is 2026-11-01 through 2026-11-30 inclusive. The comparison period is 2026-10-02 through 2026-10-31.

Browser QA is assigned to the coordinating agent; its observed results should be appended before publication. Required checks: desktop/mobile, keyboard focus, filters and empty states, malformed and valid import, duplicate/refund warnings, both CSV downloads, reset, pagination and console/network errors. No screenshot or successful browser result is asserted until observed.

Desktop browser smoke check: the demo showed $22,240.00 net across 91 orders. Selecting 7 days changed the report to 42 records, $5,392.25 net and 22 orders. A desktop screenshot is included in the portfolio. This smoke check does not cover the remaining browser scenarios listed above.

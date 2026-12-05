# Signal Desk

A sales dashboard that turns transaction CSVs into a clear view of revenue, orders, returns and data quality. Import a file, inspect what was accepted or excluded, filter the period/channel/product, compare the preceding period and export a reviewable result.

**Self-initiated portfolio demonstration.** Studio Supply is a fictitious sample business; the transaction data is synthetic. This is not a completed client engagement or a claim of commercial results.

## What this demonstrates

- Responsive business dashboards with accessible charts, semantic tables, keyboard controls and useful empty/error states.
- Validated CSV import that preserves a trace of excluded rows instead of quietly dropping them.
- Explicit business rules: partial refunds, linked transactions, unique IDs, distinct orders and comparable periods.
- Exact integer-cent totals, reproducible tests and safe spreadsheet exports.
- A lightweight application requiring no subscription, external API or database.

## Run locally

Requires Node.js 20+ for the local server and tests. The browser application uses ordinary ES modules and has no build or installation step.

```text
node scripts/serve.mjs
```

Open `http://127.0.0.1:9045`. To use another port, set the `PORT` environment variable. The files can also be deployed unchanged to a static host. Open through an HTTP server rather than double-clicking `index.html`, because browsers restrict module imports on `file:` URLs.

```text
node --test
```

The server binds only to localhost. The app sends no imported data anywhere; all processing happens in memory. It uses no analytics, external fonts, cookies or browser persistence. Refresh discards imported data and restores the demo.

## Try the working flow

1. Inspect the default November 2026 view and its comparison with the preceding 30 days.
2. Change the date range, channel or product. The metrics, chart, product table and transactions update together.
3. Open **Import data**, download the sample, or select your own UTF-8 CSV.
4. Read the accepted/duplicate/invalid counts and inspect **Data quality**.
5. Export filtered transactions or the entire file's quality report. Reset to demo at any time.

The deterministic sample contains 322 input records: 318 accepted, one duplicate ID and three other invalid records. Its accepted history has 300 sale lines and 18 refunds over two months. Invalid dates, excessive decimal precision and an orphan refund are deliberate examples.

## CSV contract

All eight headers are required exactly once; their order can vary:

```csv
transaction_id,order_id,date,channel,product,type,amount_usd,refund_of
S001,O001,2026-11-01,Online store,Desk lamp,sale,89.00,
R001,O001,2026-11-03,Online store,Desk lamp,refund,20.00,S001
```

`amount_usd` is a positive line amount, including for refund records; type determines its sign in net revenue. The file represents one currency, USD. Tax, shipping, discounts, exchange rates and cost of goods are not inferred or separately modeled. The imported amounts must already have the intended meaning.

- UTF-8, optional single encoding BOM, comma delimiter, doubled quotes and quoted line breaks. Limit: 2 MiB / 10,000 transaction records.
- Dates use exact `YYYY-MM-DD` and must be real calendar dates from 1900 through 2100. All comparisons use UTC calendar days and include both selected endpoints.
- IDs, order IDs, channels and products contain 1-80 readable characters, without leading/trailing whitespace. Values are case-sensitive; there is no silent trimming or normalization.
- Amounts have at most two decimal places, no sign/exponent/currency symbol, and are greater than zero and no more than $10,000,000 per transaction. Totals are integer cents. No floating-point parsing of monetary decimals occurs.
- Every sale line has a unique transaction ID and an empty `refund_of`. Multiple lines can share an order; their dates and channels must agree.
- A refund names an accepted sale transaction in `refund_of`, occurs on/after its date, and has the same order/channel/product. Refunds may be partial, but cumulative accepted refunds cannot exceed the sale. Original sales may appear later in the CSV.
- After structural checks, the first occurrence of a transaction ID is the candidate. Later occurrences are rejected; an invalid reference on that first candidate does not cause a later duplicate to replace it. Refunds are validated chronologically, then by input record position.
- Wrong-width and blank records are counted as excluded. Malformed document-level quoting or headers abort import and leave the current dataset unchanged. A syntactically valid file with zero accepted records loads with visible quality issues.

The quality report includes every excluded row's parsed original values, reason, CSV record and physical line. It is not a byte-for-byte archival copy; the input file itself is never modified. No automatic repair is attempted.

## Metric definitions

| Metric | Definition |
|---|---|
| Gross sales | Sum of accepted sale-line amounts in the selected filters |
| Refunds | Sum of accepted refund amounts occurring in the selected filters |
| Net revenue | Gross sales minus refunds; may be negative |
| Orders | Distinct order IDs with at least one sale line in the selected filters |
| Average order value | Gross sales / orders, rounded to the nearest cent; unavailable when there are no orders |
| Previous period | Immediately preceding, equal-length inclusive date range with identical channel/product filters |

Refunds are counted on the refund date, even if the original sale falls outside the selected period. An all-refund view can therefore have negative net revenue and no orders/AOV. Product-filtered AOV measures the selected product's line revenue per matching order, not the full basket value.

The percentage comparison is shown only with a positive, defined previous value. Zero and negative baselines receive explicit labels; the interface never invents an infinite growth percentage. Date shortcuts end at the latest accepted transaction, not today's date.

The trend uses at most 30 equal-length day buckets, including zero-activity buckets. The text table exposes exact values and bucket boundaries. Channel bars show gross sales; beyond six channels, remaining channels are grouped. Product performance displays the top 25 by net revenue; transaction CSV export includes all filtered records, not just a visible page.

## Export and privacy

Exports use quoted UTF-8 CSV with a BOM for common spreadsheet readers. Fields beginning with spreadsheet formula markers, including after whitespace, are prefixed with an apostrophe. This intentionally changes dangerous-looking text in the exported file; it does not modify the loaded data. Quotes and line breaks are escaped. Always review untrusted spreadsheet content before opening it in a formula-capable application.

Exported transactions respect date/channel/product filters. The quality export covers the entire imported file because rejected records never enter filtered analytics. No automatic uploads, forecasts or operational accounting certification are provided.

## Verification

The 18 Node tests cover exact cents, leap days/year boundaries, quoted CSV/BOM/newlines, row reconciliation, multiple lines per order, partial/over-refunds, refund timing/linkage, duplicates, conflicting order metadata, inclusive filters, prior periods, zero/negative baselines, grouped totals and formula-safe exports. See `VALIDATION.md` for the recorded run and final browser checks.

## Project structure

```text
index.html            Accessible application structure
styles.css            Responsive visual system
app.mjs               Browser interactions, tables and original SVG chart
core.mjs              Pure validation, metrics, filtering and export functions
demo.mjs              Deterministic fictitious sample generator
test/core.test.mjs    Business-rule and CSV regression tests
scripts/serve.mjs     Local static server
```

Suitable adaptations include sales or inventory dashboards, spreadsheet-to-browser tools, import-validation workflows and internal reporting interfaces. This demonstration does not include Excel workbook parsing, user accounts, server storage, inventory valuation or live integrations.

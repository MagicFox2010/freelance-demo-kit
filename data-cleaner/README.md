# Offline Data Cleaner

A small **Node.js ESM** command-line tool for cleaning CSV and flat JSON records with an inspectable audit trail. It runs locally with **zero third-party dependencies**, no network calls, no credentials, and no paid services.

I built this self-initiated portfolio project to make small data-cleaning jobs explicit and reviewable: agreed rules, cleaned output, preserved rejected records, and counts that reconcile. The included inventory records are synthetic. This is a Node.js demonstration, not client work or a paid delivery; no real customer data is included.

## Try the demonstration

Requires Node.js 20 or newer. No `npm install` is needed. Run from this directory:

```sh
node --test
node scripts/demo.mjs
```

The demo runs both fixtures through the actual CLI and verifies their counts. It creates a new `.runs/inventory-…/` directory each time and prints its full path. Nothing is overwritten. Each format produces:

```text
9 input records = 4 accepted + 5 rejected
5 rejected = 2 duplicates + 3 invalid records
```

Inspect `csv/cleaned.csv`, `json/cleaned.json`, either `audit.json`, and the corresponding `rejected.json`. The fixture includes Hebrew text, composed/decomposed Unicode keys, commas, escaped quotes, a quoted newline, missing fields, and a record with an extra CSV cell or nested JSON value.

To inspect a result without running the tool, open the included [verified CSV output](examples/output/csv/cleaned.csv), [JSON output](examples/output/json/cleaned.json), [audit](examples/output/csv/audit.json), and [rejected records](examples/output/csv/rejected.json). These are real generated outputs from the synthetic fixtures.

To run your own file:

```sh
node src/cli.mjs --input fixtures/inventory.csv --config fixtures/config.json --out-dir review-output
```

`review-output` must not exist and its parent must exist. Use a different output directory for another run. Inputs are read only; existing output directories, files, and symlinks are refused.

Exit codes matter:

| Code | Meaning |
|---|---|
| `0` | Completed; all records accepted |
| `2` | Completed; some records require review in `rejected.json` |
| `1` | Fatal input, configuration, argument, or filesystem error |

The inventory fixture intentionally exits `2` when run directly. The demo wrapper treats that as the expected result and exits `0` after checking the counts.

## Explicit cleaning rules

Example configuration:

```json
{
  "trim": true,
  "columnMap": { "Product Code": "sku", "Product Name": "name" },
  "dedupKey": ["sku"],
  "requiredFields": ["sku", "name"],
  "unicodeNormalization": "NFC"
}
```

| Option | Default | Behavior |
|---|---|---|
| `trim` | `false` | Trim leading/trailing whitespace from string values only |
| `columnMap` | `{}` | Rename exact source column names; unspecified columns remain unchanged |
| `requiredFields` | `[]` | Reject records with missing, null, empty, or whitespace-only values in these **output** columns |
| `dedupKey` | `[]` | Keep the first valid record for the composite **output** key; reject later duplicates with the original source row reference |
| `unicodeNormalization` | `null` | Optional `"NFC"` normalization of all string values before validation/deduplication |

Deduplication is case-sensitive and type-sensitive: JSON `1` and `"1"` are different keys. Composite keys are encoded as arrays, not joined with an ambiguous separator. Missing deduplication keys are rejected rather than merged together. Invalid records do not reserve a key. No numeric coercion, capitalization changes, inferred mappings, or fuzzy matching occurs.

Unknown options, invalid types, duplicate configuration keys, unknown configured columns, or renaming collisions are fatal errors. Header names are not implicitly trimmed or normalized. For a JSON array with heterogeneous objects, the schema is the union of observed object keys. A required/dedup column must occur somewhere in that schema; its absence from individual records is a row-level rejection. An empty JSON array is accepted with an empty configuration.

## Output contract

- **`cleaned.csv` or `cleaned.json`** contains accepted records in input order. CSV stays CSV; JSON stays JSON. JSON scalar types and absent fields remain distinct. CSV data is text.
- **`rejected.json`** includes every rejected record's original parsed values, reason codes, source record number, and transformed candidate where applicable. Duplicates include `duplicateOfSourceRow`. Wrong-width CSV records preserve the entire original field array, including extra cells.
- **`audit.json`** records the effective configuration, output columns, row counts, rejection reason counts, trim/normalization counts, renamed-column count, input byte count and SHA-256, and configuration SHA-256. It contains no run timestamp, so the same inputs produce the same artifact bytes.

`inputRows = acceptedRows + rejectedRows`, and `rejectedRows = duplicateRows + invalidRows`. A row may have multiple reasons, so reason counts need not sum to rejected rows. Cell transformation counts include otherwise validly parsed records that are subsequently rejected. CSV source record numbers include the header (first data record is `2`); `sourceLine` is the physical line where that record began. JSON source record numbers are one-based array positions.

Malformed document syntax is fatal: the tool does not guess how to salvage broken CSV quoting or invalid JSON. Parsing and validation finish before the output directory is created. On a write failure it attempts to remove only files created by that run and the now-empty directory; inspect any reported directory after an interrupted process. Publication is not a transactional filesystem operation.

## Parsing boundaries and limitations

- UTF-8 only, with one optional BOM; maximum 10 MiB per input/config file. The CLI and library remove exactly one initial BOM. A second BOM is data in a CSV header and invalid JSON syntax. Processing is in memory, not streaming.
- CSV uses a comma delimiter and one header record. CRLF, LF, and CR record endings are supported. Quoted commas, doubled quotes, and quoted line endings are preserved. Quotes must begin at a field boundary; characters, including spaces, after a closing quote are errors. Headers must be unique and nonblank. Blank physical records are retained for validation; a final record terminator does not add a phantom row.
- JSON must be an array of flat objects with strings, numbers, booleans, or null values. Nested objects/arrays and non-object array entries are preserved as rejected records. Duplicate object keys, including escaped aliases, are fatal. Nesting above 64 levels is rejected.
- JSON numbers must be finite, safely bounded for integer values, and preserve their decimal value when parsed and serialized by JavaScript. Values that would round to a different decimal or underflow are rejected; negative zero is also rejected because JSON serialization would lose its sign. Encode exact identifiers or precision-sensitive quantities as strings. Numeric spelling such as `1.2500` is not preserved. This is **not** an accounting or money-processing tool.
- No Excel workbook, formulas, stock/business-rule validation, database connection, or file-format conversion is included. Accepted CSV cell text is not a claim that opening it in a spreadsheet is safe; the CLI neither evaluates formulas nor rewrites formula-like strings. Review untrusted content in a text viewer.
- Rejects preserve parsed values, not the original byte spelling of each record. The original input is unchanged and its hash is recorded. Trimming and NFC are intentionally lossy transformations only when explicitly configured.
- No GUI, hosted service, or external publication is included. Private data stays on the machine unless the user separately shares the files.

## Verification

The tests use Node's built-in `node:test` and cover malformed CSV, quoted newlines/quotes/BOM/CRLF, no-newline and blank-record boundaries, Unicode duplicates, composite key collisions, missing required fields, nested JSON rejection, duplicate JSON keys, precision loss, renaming collisions, special object keys, input immutability, deterministic CLI outputs, exit codes, invalid UTF-8, and refusal to overwrite existing outputs.

See [VALIDATION.md](VALIDATION.md) for the actual **30/30 project tests**, **11/11 independent automated probes**, and demonstration results. Test-only files are created beneath `.test-runs/` and removed using nonrecursive operations. New demonstration runs remain beneath `.runs/` for inspection; verified synthetic outputs are included in `examples/output/`.

## Files

```text
src/cleaner.mjs       parsing, transformations, validation, audit
src/cli.mjs           argument/file handling and exit codes
fixtures/            synthetic input and explicit configuration
test/                meaningful library and CLI tests
scripts/demo.mjs     reproducible two-format demonstration
examples/output/     verified synthetic CSV/JSON artifacts
examples/review-results.json  independent automated review results
```

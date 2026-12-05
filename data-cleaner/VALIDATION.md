# Recorded validation

Date: **2026-12-05, Asia/Jerusalem**. Platform: Windows. Runtime actually used: **Node.js v24.19.0**. No packages were installed and no external services were called by the project.

## Tests

Command, run from this project directory:

```sh
node --test
```

Latest recorded result after the precision-loss, negative-zero, and BOM fixes:

```text
tests 30
suites 0
pass 30
fail 0
cancelled 0
skipped 0
todo 0
duration_ms 1436.5924
```

The tests exercise the actual CLI in child processes as well as the library. They verify unchanged input bytes, refusal to reuse existing output directories, deterministic artifacts, malformed-input failure before output creation, and the intentional exit code `2` when records require review.

## Demonstration

Command:

```sh
node scripts/demo.mjs
```

Recorded output, wrapper exit code `0`:

```text
CSV: 9 input = 4 accepted + 5 rejected (2 duplicates, 3 invalid).
JSON: 9 input = 4 accepted + 5 rejected (2 duplicates, 3 invalid).
```

The wrapper verified that each underlying CLI invocation returned `2`, as expected for these fixtures. After the final fixes, both fixtures were also run directly into the versioned `examples/output/` directories; both returned `2`, and the recorded counts and input hashes were verified. These real generated artifacts are included for inspection:

| Format | Accepted data | Audit | Preserved rejected records |
|---|---|---|---|
| CSV | [cleaned.csv](examples/output/csv/cleaned.csv) | [audit.json](examples/output/csv/audit.json) | [rejected.json](examples/output/csv/rejected.json) |
| JSON | [cleaned.json](examples/output/json/cleaned.json) | [audit.json](examples/output/json/audit.json) | [rejected.json](examples/output/json/rejected.json) |

Both audits record 3 trimmed cells, 1 Unicode-normalized cell, and 4 renamed columns. The CSV artifact retains the quoted comma, escaped quote, Hebrew text, and multiline note. Its rejected records retain the extra fifth cell rather than truncating it. The JSON rejection retains the original nested location object. Every input record is accounted for.

Input SHA-256 values recorded by the CLI:

```text
inventory.csv  a532565e3dfa1a2c63a9c594cf71274f359f261fbfeff611972a7e95d302418c
inventory.json 76b8a318a97a2638a4c9da1046ff839a93b09675a5f62483a7a6a774c8b27ea6
config.json    e9d44ab51805505a0838bfc70386a70399d011e8bad900d38cb7dbc462e1681f
```

Temporary `.runs/` directories are ignored by Git. The verified synthetic artifacts linked above are included under `examples/output/`. Reproduce them with the demo command, which writes into a fresh directory and leaves the recorded examples unchanged.

## Review and limits

Self-review covered parser record boundaries, exact column remapping, typed composite keys, missing-field behavior, preservation of rejected values, duplicate JSON keys, numeric precision, special object keys, filesystem overwrite protection, and truthful documentation.

An independent agent then found and reproduced negative-zero serialization loss and inconsistent double-BOM handling, followed by a residual U+FEFF header round-trip issue. All three were fixed with regression coverage. The independent agent's final rerun passed **11/11 probes**, including 1,000 seeded CSV records, quoted commas/CRLF/Hebrew, rejected originals, no-overwrite behavior, negative-zero refusal, double-BOM JSON refusal, and agreement between the exported CSV header and its audit. See the included [review results](examples/review-results.json); workspace-specific absolute paths were removed, while results, source hashes, and limitations are unchanged. The separate review runner is not part of this demo; the project's regression suite is reproducible with `node --test`. No blocking findings remain within that checked contract. This is an independent **agent** review, not a human/external audit or production certification.

No Excel workbook, accounting calculation, paid API, client system, or production dataset was tested. No paid delivery or client outcome is claimed. It remains an **AI-assisted Node.js portfolio demonstration with synthetic data**.

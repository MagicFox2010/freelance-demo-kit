# Web Apps & Data Tools

I build practical web applications and data-processing tools with clear scope, tested behavior and useful documentation. Explore the working demonstrations below.

These self-initiated projects use synthetic data and illustrate capabilities; they are not client case studies.

| Project | Demonstration | Source and checks |
|---|---|---|
| **ScopeLedger** | [Open the browser app](https://MagicFox2010.github.io/freelance-demo-kit/scope-ledger/) - plan tasks, acceptance criteria and estimates; save JSON and export CSV | [Guide](scope-ledger/README.md), [browser review](scope-ledger/BROWSER_QA.md), 16 automated tests |
| **Data Cleaner** | [Inspect real sample outputs](data-cleaner/examples/output/) - deterministic offline CSV/JSON cleanup with an audit and preserved rejected records | [Guide](data-cleaner/README.md), [validation](data-cleaner/VALIDATION.md), 30 automated tests and 11 additional review checks |
| **Signal Desk** | [Try the sales dashboard](https://magicfox2010.github.io/freelance-demo-kit/signal-desk/) with CSV import, date and product filters, refunds and export | [Guide](signal-desk/README.md), [screenshot](screenshots/signal-desk-desktop.png), 18 automated tests |
| **FormRelay** | [Browse the sample inbox](https://magicfox2010.github.io/freelance-demo-kit/form-relay/). Run locally to submit requests and change statuses. | [Guide](form-relay/README.md), [screenshot](screenshots/form-relay-desktop.png), 15 HTTP integration tests |
| **Serein** | [Try the French storefront](https://magicfox2010.github.io/freelance-demo-kit/serein-store/) with search, cart and quote export | [Guide](serein-store/README.md), [screenshots](serein-store/VALIDATION.md), 19 automated tests and 13 browser scenarios |

The live app requires JavaScript and works without an account or backend. Data remains in the browser. Data Cleaner runs locally with Node.js and has no external dependencies. Hosting availability is separate from the local functionality; both projects can be downloaded and run offline.

## ScopeLedger preview

![Desktop view of the ScopeLedger sample project](screenshots/scope-ledger-desktop.jpg)

[Mobile screenshot](screenshots/scope-ledger-mobile.jpg)

## Reproduce

From the relevant project folder:

```text
# ScopeLedger
node --test tests/logic.test.cjs

# Data Cleaner
node --test
node scripts/demo.mjs
```

Open `scope-ledger/index.html` in a modern browser, or serve it from a local static server. The guides include exact behavior and known limitations. Rates shown in the sample planner are illustrative, not a service quote.

## Provenance

The projects include reproducible tests, documented limitations and browser checks. Sample figures are illustrative. Third-party font attribution and its SIL Open Font License are retained under `scope-ledger/assets/`.

# Freelance Demo Kit

Two self-initiated, AI-assisted software demonstrations created in December 2026. All sample data is synthetic. These are portfolio projects, not paid client engagements, customer testimonials or evidence of prior commercial experience.

| Project | Demonstration | Source and checks |
|---|---|---|
| **ScopeLedger** | [Open the browser app](https://MagicFox2010.github.io/freelance-demo-kit/scope-ledger/) - plan tasks, acceptance criteria and estimates; save JSON and export CSV | [Guide](scope-ledger/README.md), [browser review](scope-ledger/BROWSER_QA.md), 16 automated tests |
| **Data Cleaner** | [Inspect real sample outputs](data-cleaner/examples/output/) - deterministic offline CSV/JSON cleanup with an audit and preserved rejected records | [Guide](data-cleaner/README.md), [validation](data-cleaner/VALIDATION.md), 30 automated tests and 11 separate agent review probes |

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

The implementation, synthetic fixtures and documentation were created with Codex AI agents and checked with automated tests and browser inspection. Separate agent reviews are not independent human audits or production certifications. No client files, credentials, payment information or private contest work are included. Third-party font attribution and its SIL Open Font License are retained under `scope-ledger/assets/`.

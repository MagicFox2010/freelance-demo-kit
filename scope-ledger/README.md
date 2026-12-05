# ScopeLedger

A local project planning app: define deliverables, make acceptance criteria explicit and build an estimate from the included work.

This is an **AI-assisted portfolio demonstration**. The initial portfolio project and all its values are illustrative. It is not a real client engagement, proof of paid experience, financial advice or a promise of earnings.

## Run locally

Open `index.html` in a modern browser. The app uses local files only; no build, package installation, account or external API is required.

For a consistent local browser origin, from this directory run:

```text
python -m http.server 8767 --bind 127.0.0.1
```

Then open `http://127.0.0.1:8767/`. Stop the server with Ctrl+C. The server only serves static assets and is optional; all editing, validation and exports run in the browser.

## What works

- Add, edit and delete tasks; restore the last deleted task with Undo.
- Write acceptance criteria, one per line, and review missing criteria in included work.
- Switch Essential (core tasks), Complete (all tasks), or Custom (individual inclusion).
- Edit project name, brief, hourly rate, scope buffer and USD/EUR/GBP/ILS currency.
- Estimate included hours and each task in minor currency units; add the selected percentage buffer.
- Save portable project JSON and load it with schema validation and replacement confirmation.
- Export all tasks, inclusion flags, acceptance criteria and estimate totals as UTF-8 CSV.
- Automatically save to browser storage when available. If storage is blocked, the app says so and JSON export remains available.

Currency changes **relabel amounts without exchange conversion**. The estimate excludes taxes and external costs. A criteria-complete scope is not a claim that work has been delivered. A JSON file is limited to 250 KB and 100 tasks; each task accepts up to 20 criteria. User text is rendered as text, and spreadsheet-formula prefixes are neutralized in CSV exports.

## Tests

Requires Node.js 18 or newer for tests only:

```text
node --test tests/logic.test.cjs
node --check app.js
node --check logic.js
```

16 automated domain tests pass: sample totals, scenarios, monetary rounding including half-cent ties, empty scope, criteria completeness, JSON round-trip, invalid/oversized files, numeric boundaries/precision, duplicate IDs/task limits, unexpected fields, CSV escaping/formula safety, exclusions/summary, currencies and UTF-8 export size limits. A valid edited project always fits the import limit, including the formatted JSON export.

The core has no dependencies. `logic.js` works as both a browser global and a CommonJS module for testing. No third-party JavaScript is loaded.

## Manual browser review

The main agent completed a focused desktop/mobile browser pass. Observations and limits are recorded in [BROWSER_QA.md](BROWSER_QA.md); this is not a full accessibility audit or a second-browser-engine check. The following list is a reusable review checklist, not a claim that every item below was manually exercised.

1. Fresh sample: Essential = 16.5 h, USD 759.00; Complete = 18 h, USD 828.00.
2. Toggle a task: scenario becomes Custom, costs update, focus stays on its checkbox.
3. Clarify Contact form integration: add criteria, save; warning resolves.
4. Add an optional task, switch presets, edit hours; delete and Undo.
5. Enter an empty title, invalid hours/rate or buffer over 100: show an actionable error and preserve inputs.
6. Change currency: values retain their magnitude and labels change. Set zero buffer.
7. Save JSON, change the plan, reload the file, cancel replacement; repeat and confirm.
8. Load malformed JSON, unsupported version or oversized file: current project remains intact.
9. Export CSV; check rows and totals in spreadsheet software or a UTF-8 viewer.
10. Keyboard-only: skip link, scenario buttons, checkboxes, editors, Escape and close/cancel controls. Repeat at 390 px width and with long titles.
11. Refresh: saved plan restores on the same origin. Browser storage and local-file behavior can vary; a JSON copy is the portable backup.

## Design and provenance

Structure reference: [ShadcnSpace Project Management Table on 21st.dev](https://21st.dev/@shadcnspace/components/table-01). Its preview and source were inspected for row hierarchy and aligned numeric columns. No component source, external avatars or dependencies were copied into the app.

Typography: DM Sans from Google Fonts, bundled under the SIL Open Font License. See `assets/OFL.txt`. Icons and application code are authored for this demonstration. Fonts and icons are served locally; runtime has no external requests.

`PRODUCT.md` records brief facts and assumptions; `DESIGN.md` records the visual direction. No site was published and no client data was used.

## Files

`index.html`, `styles.css`, `app.js`, `logic.js`, `favicon.svg`, `assets/`, `tests/logic.test.cjs`, this README, product/design notes and a version-1 sample JSON. The downloadable source ZIP contains these files and excludes transient design-tool state.

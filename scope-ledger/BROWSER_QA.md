# ScopeLedger browser checks

Date: 2026-12-05. The main agent performed the browser interactions in its controlled browser session and supplied the observations below. This record does not claim an independent second browser run by the implementation subagent.

## Observed passing scenarios

- The sample Essential estimate was USD 759.00; switching to Complete produced USD 828.00.
- Adding acceptance criteria resolved the missing-criteria warning.
- Adding, deleting and restoring a task with Undo worked.
- In the edited 20.5-hour scenario, ILS 50/hour with 0% buffer produced ILS 1,025.00.
- Reloading the page preserved the edited project.
- Save JSON and Export CSV initiated downloads.
- JSON import supported both Cancel and Replace; resetting the sample worked.
- Escape closed the mobile task editor.
- The 390px mobile view had no horizontal page overflow: reported `clientWidth=375` and `scrollWidth=375`, with the scrollbar accounting for the remaining viewport width. The editor was visually clear in that view.

Screenshots in the containing portfolio repository:

- `screenshots/scope-ledger-desktop.jpg` (129,561 bytes when recorded)
- `screenshots/scope-ledger-mobile.jpg` (106,997 bytes when recorded)

These screenshots are outside this app directory. The source ZIP contains this written record; it does not bundle the containing portfolio's screenshots.

## Automated checks and subsequent correction

The main agent reran the original 15 domain tests on Node.js v24.22.3; all passed. Subsequent source review found a half-cent rounding edge case: 0.25 hours × 0.58 could round down because of floating-point multiplication. A narrow correction uses integer hundredths/cents for line amounts and the buffer, shared by the task display, quote and CSV. A regression test was added.

The implementation agent then ran **16/16 passing domain tests** plus successful syntax checks for `app.js` and `logic.js`. The new test verifies the line amount 0.15, a 10% buffer of0.02 and total0.17 for the edge case. The common sample totals remain covered by the same test suite. The browser interaction pass above happened before this arithmetic-only correction; no additional browser pass is claimed.

## Input and export source review

Reviewed the forms, local-storage load, JSON import, rendered user strings, downloads and CSV generation. Project validation occurs before replacing current state. Invalid input leaves current project data intact. Import is capped at250KB in actual UTF-8 bytes, with schema version, task count, text length, numeric bounds/precision and duplicate-ID checks. Valid formatted exports fit the same import limit. User strings in generated markup are escaped; other text uses `textContent`. No imported code is evaluated and no external URLs are fetched.

CSV quotes all fields, doubles embedded quotes, retains multiline criteria and prefixes potentially executable spreadsheet formulas. Filename generation removes path/control punctuation. Downloads use local Blob URLs, revoked after use. No unresolved release-blocking issue was found in this focused review after the rounding correction.

## Limits

This was a focused functional and responsive browser pass, not a full keyboard or accessibility audit. A second browser engine was not tested. CSV download was observed; compatibility with every spreadsheet application was not audited. Browser storage availability can differ across origins/private modes; JSON remains the portable backup. No production deployment, real client outcome or paid experience is implied.

# FormRelay verification

## Automated API checks

On 5 December 2026, all 15 real HTTP integration tests passed under Python 3.12.14 on Windows (8.950 seconds). Each test used an isolated temporary SQLite database and loopback server. Tests cover:

- Request normalization, field validation, malformed JSON, invalid UTF-8, nonfinite JSON values, body size and media type.
- Required idempotency keys, safe replay, conflicting reuse and exact-content duplicate links with audit events.
- Six simultaneous retries producing one stored request.
- Legal status progression, illegal transitions, terminal states, stale versions and malformed update payloads.
- Persistence of requests, status, events and keys after a server/database reopen.
- Deterministic exports, CSV quoting and formula neutralization.
- Literal search, pagination, status filters and private-file rejection.
- Host/Origin rejection, loopback-only binding and repeatable demo seeding.
- Public UI assets, content policy headers and read-only preview data served independently of the live database.

Command: `python -m unittest discover -s tests -v`.

`node --check app.js` also passed. A static interface scan flagged small secondary labels and the toast shadow; labels were increased to at least 12px and the shadow made neutral. The scan is not a rendered contrast or accessibility audit.

## Browser checks

Pending a focused browser pass. No claim of a complete keyboard audit, multiple browser engines, assistive-technology testing or production security review is made.

Recommended pass: inspect desktop/mobile layouts in both static preview and local API mode; submit sample details; repeat submission; inspect detail and history; progress status; export both formats; reload and restart; test empty search and stale-update feedback.

Browser smoke check: the seeded inbox displayed eight sample entries. Submitting the built-in sample returned FR-0009. Retrying the same submission returned Already received with the same ID. The inbox was also checked at 390 px. Desktop and mobile captures are in the portfolio screenshots folder.

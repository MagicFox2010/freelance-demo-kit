# FormRelay

A working request-intake system: collect a clear brief, keep one reliable record and move it through review to completion.

FormRelay is a self-initiated portfolio project. All included people, companies and requests are synthetic. It demonstrates implementation and testing; it does not represent a paid engagement, a deployed client system or verified business results.

## What it does

- Collects contact details, service, priority and a request brief with server-side validation.
- Handles a repeated submission safely. The same submission key returns the existing record; changing the payload under that key produces a conflict.
- Links an identical normalized request submitted with a different key to the existing record and records the duplicate in its history.
- Provides a searchable, filterable inbox with detail views, notes and explicit status transitions.
- Detects stale updates using record versions instead of silently overwriting newer work.
- Preserves requests, status changes, duplicate links and submission keys in SQLite across restarts.
- Exports the complete workspace to deterministic CSV or JSON. CSV neutralizes formula-like cells; JSON includes the activity history.

There are no external dependencies, paid APIs, email integrations or account requirements.

## Try the working application

Use Python 3.11 or later. Open a terminal in this folder:

```text
python server.py --seed-demo
```

Open **http://127.0.0.1:8771/**. Eight synthetic requests appear in the inbox. `--seed-demo` is safe to repeat: existing sample requests are not reset or duplicated. To start with an empty workspace, omit it and choose a new database path:

```text
python server.py --db data/empty-demo.sqlite3
```

The default database is `data/formrelay.sqlite3`. Stop the server with Ctrl+C. Restart it with the same command to keep the saved workspace. Use `--port 8772` if the default port is occupied.

An easy walkthrough:

1. Open **Intake form** and choose **Use sample details**.
2. Submit the request, then choose **Retry same submission**. Both return the same request ID.
3. Open it in the inbox. Add a note, mark it as triaged, start work, then complete it.
4. Download CSV or JSON. Restart the server and reopen the request to verify its history remains.

## Static preview

`index.html`, `styles.css`, `app.js`, `preview-data.json`, `favicon.svg` and `assets/` can be served by GitHub Pages or any static host. This version is explicitly read-only: search, filters, request details and the form layout work with synthetic examples. Submission, status changes and export require the local Python service. The preview never substitutes a simulated success for a real API response.

For a separate local static preview:

```text
python -m http.server 8772 --bind 127.0.0.1
```

Open **http://127.0.0.1:8772/**. Opening the HTML file directly with `file://` is not supported because the preview loads a local JSON resource. `python make_preview.py` regenerates the fixed synthetic preview without reading or modifying your live database.

## API

| Method | Route | Behavior |
| --- | --- | --- |
| GET | `/api/meta` | Mode and allowed values |
| POST | `/api/requests` | Validate and create, replay or deduplicate a request |
| GET | `/api/requests?q=&status=&limit=20&offset=0` | Search, filter and paginate; newest ID first |
| GET | `/api/requests/FR-0001` | Request, events and allowed next statuses |
| PATCH | `/api/requests/FR-0001/status` | Change status with `expected_version` and optional `note` |
| GET | `/api/export.csv` | All requests, oldest ID first |
| GET | `/api/export.json` | All requests and audit events, oldest IDs first |

POST requires `Content-Type: application/json` and an `Idempotency-Key` of 8–80 letters, digits, dots, colons, hyphens or underscores. The JSON fields are `name`, `email`, `company` (optional), `service`, `priority` (defaults to `normal`) and `message` (10–3,000 characters). Unknown fields are rejected.

Services: `Website`, `Automation`, `Data cleanup`, `Other`. Priorities: `low`, `normal`, `high`.

```json
{
  "name": "Alex Taylor",
  "email": "alex@example.test",
  "company": "Sample Studio",
  "service": "Automation",
  "priority": "normal",
  "message": "Create a request intake workflow with a clean CSV handoff."
}
```

The first successful POST returns HTTP 201; a replay or exact-content duplicate returns 200. A key reused with different data returns 409. A duplicate is based on all normalized fields, with no expiry window; this intentionally merges even a later identical request. Change the brief when it represents new work. Invalid fields return 422. Bodies larger than 32 KiB are rejected.

Status flow: `new → triaged → in_progress → completed`; `in_progress → blocked → in_progress` is available. Any open status can move to `cancelled`. Completed and cancelled requests are terminal. PATCH uses the current positive integer `expected_version`; a stale version returns 409 and leaves the stored record unchanged. Repeating the current status with the current version is a no-op.

Export order, keys and line endings are stable for unchanged data. CSV has a UTF-8 BOM, quoted cells and an apostrophe prefix for formula-like values. It contains requests; JSON additionally contains audit events. Exported files contain entered details, so the demo asks for synthetic data only. Idempotency keys and internal hashes are not exported.

## Verification

```text
python -m unittest discover -s tests -v
```

The integration suite starts real HTTP servers on temporary loopback ports and creates isolated temporary SQLite databases. It covers validation, malformed JSON, retry and duplicate semantics, concurrent retries, legal and illegal status changes, stale versions, restart persistence, stable exports, CSV formula safety, literal search, pagination, origin/host rejection, private-file access and repeatable demo seeding. No mock network or external services are required.

JavaScript syntax can also be checked with `node --check app.js`. Browser verification and its limits are recorded separately when completed; automated API tests alone do not establish complete keyboard or cross-browser compatibility.

## Boundaries and design choices

This is a local demonstration, not a production deployment. The server binds only to `127.0.0.1`, accepts expected local Host/Origin values, serves an explicit file allowlist and applies a restrictive content policy. These controls are not authentication. Any process or person with access to the same computer can access the local service. Do not expose it through a proxy or tunnel, or enter real personal data.

There is no email delivery, payment processing, user login, role system, remote synchronization, database encryption, backup service or tamper-proof audit log. SQLite persistence is local. The activity history is an application record, not a compliance guarantee. Production use would require those choices to be designed for the real business and deployment environment.

Exact-content deduplication and optimistic status updates are deliberate examples of reliability work in a small automation. They keep the demo focused on a useful, testable handoff rather than a long feature list.

## Case study

**Problem:** requests arrive as free-form messages, repeat submissions create duplicate work, and a spreadsheet handoff loses the history of what happened.

**Implementation:** a validated intake form connected to a real Python API and SQLite database, paired with a compact review workspace. Idempotency and content deduplication address repeat submissions; version checks protect status updates; deterministic exports make the handoff inspectable.

**Result:** an independently built, runnable demonstration with real persistence and integration tests. The sample workflow can be repeated locally. No claim is made about client adoption, time saved, revenue or paid delivery.

## Design and licensing

The inbox layout was informed by the public [21st.dev Data Table reference by shadcnstore](https://21st.dev/@shadcnstore/components/datatable-1). It was used as a visual reference; no component package was installed or copied. The interface is original static HTML, CSS and JavaScript. DM Sans is self-hosted under the SIL Open Font License included in `assets/OFL.txt`.

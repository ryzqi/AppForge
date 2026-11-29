# AppForge Architecture

## Product loop

`Describe → Plan → Approve → Build → Validate → Review → Preview → Iterate → Version → Share`

## Runtime boundary

The Next.js server owns authentication, project authorization, AI calls, database writes, version commits, share-token resolution, and the storage bridge. Agents return structured artifacts; they do not receive database credentials, filesystem access, shell access, or browser control.

## Agent responsibilities

| Agent | Input | Output |
|---|---|---|
| Product Manager | User idea and optional plan feedback | Product specification JSON |
| Architect | Product specification | Architecture JSON |
| Engineer | Request, approved plan, optional current files | Three complete source files |
| QA | Plan, source files, deterministic validation | Review JSON |

The orchestrator owns state transitions and retry limits. Deterministic validators own syntax and policy checks. QA does not replace execution tests.

## Persistence

- `projects`: owner, metadata, current successful version pointer.
- `build_runs`: stage, structured plans, candidate files, validation, review, retry count, lease.
- `project_messages`: user requests and concise agent summaries.
- `run_events`: append-only execution timeline.
- `project_versions`: immutable source snapshots.
- `project_shares`: hash-only public share tokens pinned to a version.
- `app_data`: namespaced data saved by the generated app through the host bridge.

`commit_project_version` locks the project row, creates a new immutable version, updates the current-version pointer, and completes the run in one database transaction.

## Preview isolation

The preview is rendered in an iframe with `sandbox="allow-scripts"`, without `allow-same-origin`. The host sanitizes HTML, parses CSS and JavaScript, and rejects external resources and restricted APIs. A random nonce plus `event.source` validation protects the `postMessage` bridge. Generated code cannot directly access the host database or cookies.

The iframe's opaque origin means `event.origin` is not used as the trust decision. The bridge validates the exact iframe Window reference, nonce, project ID, operation, key, and payload size.

## Failure and recovery

Every stage writes its durable output before advancing. A failed run keeps the last successful version untouched. A retry reuses the saved product plan and architecture where available. A lease prevents concurrent retries while an execution is plausibly active. Serverless execution is bounded; a stale run can be resumed by a user after the lease expires.

## Explicit MVP limitations

- Generated apps are standalone frontends, not arbitrary full-stack projects.
- No npm installation, arbitrary server-side code, or user-defined backend.
- App data is limited to 100 KB per project and 16 KB per key.
- Anonymous identity is tied to the browser session; clearing browser data can make an anonymous project unrecoverable.
- Browser preview validation is not equivalent to a full browser automation suite.

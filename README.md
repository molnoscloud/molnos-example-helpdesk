# MolnOS Example: Helpdesk

A complete, ready-to-use helpdesk — requester portal, staff console, SLA reporting, audit trail — running on a **single MolnOS instance** with no external services. One `molnos.json`, one `molnos iac apply`, and your team has a working support desk — 16 serverless functions under the hood, one instance, one process.

![Admin queue](docs/admin-queue.png)

## What you get out of the box

- **A requester portal** — sign in, file a ticket (priority, attachments), track it, reply, reopen, close.
- **A staff console** — filterable queue with live counts, full-text search, one-click *Assign to me*, SLA-risk badges, and a docked composer (reply or staff-only internal note, canned responses, attachments) that is always one action away.
- **An operational view** — pipeline by status, first-response and resolution SLA attainment, a 14-day created/resolved trend, per-agent workload, and the oldest open ticket, exportable from the data you already have.
- **A built-in audit trail** — every ticket lifecycle event lands in a staff-only feed, written by an event-triggered function, not by application code calling an audit API.
- **Real multi-role access control** — requesters, agents, and administrators, enforced server-side in every function, not hidden in the UI.

## How this example uses MolnOS

Every capability below is load-bearing — nothing is decorative.

| MolnOS capability | What it does here | What you don't need |
| --- | --- | --- |
| **Sites** | The entire frontend (vanilla HTML/CSS/JS, no framework, no build) is hosted and served by MolnOS | A static host, a CDN, a cert pipeline |
| **Functions** | 15 HTTP functions (artifact deploys, per-function IAM bindings) power every read and write | A Lambda-style account, API gateway, or separate API service |
| **Events** | `helpdesk.ticket.*` events fire on every state change; `audit-sink` consumes them into `helpdesk-audit` | Webhook plumbing, queue infrastructure, an audit pipeline |
| **Databases (KV)** | 7 tables with explicit, hand-maintained secondary indexes (status, assignee, requester) | A managed database cluster, or a query language to babysit |
| **Storage** | `helpdesk-attachments` bucket (private) holds uploads; writes go **through a function** that validates size and content type before storing; views are served via short-lived signed URLs minted per open | An object-storage account, plus the IAM wiring that usually comes with it |
| **Schemas** | `helpdesk-ticket-input` / `helpdesk-reply-input` validate payloads at the edge before any write touches a table | A validation service or hand-rolled guards at every call site |
| **Applications** | The instance registers `helpdesk-app` as a first-class application with redirect URIs | A separate OIDC/app-registration ceremony |
| **Identity & IAM** | Magic-link sign-in at the instance level; every function resolves the caller server-side (`/identity/whoami`) and authorizes independently | An auth provider, session middleware, or “trust the UI” shortcuts |
| **Observability** | SLA attainment, first-response and resolution averages, 14-day trend, per-agent workload — computed from your own data | A metrics stack wired to a support tool |
| **Encryption at rest** | AES-256-GCM on all instance state — users, sessions, tickets, notes | A KMS, a key-rotation policy, or a compliance slide deck |

And the part operators notice first: **one apply converges all of it.** `molnos iac apply molnos.json` creates the tables, bucket, schemas, 16 functions, the site, and the application registration — and fails loudly if a binding references something that doesn't exist. There is no deploy drift to audit because there is no second system to drift toward.

## The 60-second tour

| | |
| --- | --- |
| ![Sign in](docs/signin.png) | ![Queue](docs/admin-queue.png) |
| ![Phone queue](docs/mobile-queue.png) | ![Phone ticket](docs/mobile-ticket.png) |
| ![Ticket](docs/admin-ticket-detail.png) | ![Command palette](docs/command-palette.png) |
| ![Reports](docs/admin-reports.png) | ![Audit](docs/admin-audit.png) |
| ![My requests](docs/sam-my-requests.png) | ![New request](docs/new-request.png) |
| ![Staff](docs/admin-staff.png) | ![Canned](docs/admin-canned.png) |

## Under the hood

```
Browser (static site, vanilla JS, no framework, no build)
  │  magic-link auth → auth-callback.html → /auth/verify
  │  every API call carries the user's session; every function verifies it
  ▼
MolnOS Core (single process)
  ├─ Identity ── /identity/whoami           (functions introspect the caller here)
  ├─ Sites ──── static hosting of site/
  ├─ Storage ── helpdesk-attachments bucket (private; signed URLs for download)
  ├─ Databases ─ 7 tables, explicit index tables (helpdesk-idx)
  ├─ Schemas ── input validation on the write path
  └─ Functions ─ artifact deploys, least-privilege bindings
        ├─ HTTP functions (allowUnauthenticated + server-side whoami introspection)
        └─ audit-sink — event trigger (helpdesk.ticket.*) → helpdesk-audit table
```

The requester never sees staff data: internal notes are stripped server-side, and other people's tickets answer **404, not 403**. Authorization lives inside the functions; the UI merely hides staff chrome.

| Table | Contents |
| --- | --- |
| `helpdesk-tickets` | The ticket row — source of truth |
| `helpdesk-replies` | Public replies and internal notes (`reply:<ticketId>:<ts>:<rand>`) |
| `helpdesk-activity` | Human-readable timeline (who did what) |
| `helpdesk-meta` | Staff roster, ticket counter, SLA knobs |
| `helpdesk-idx` | Secondary indexes: `status:*`, `assignee:*`, `requester:*` |
| `helpdesk-canned` | Canned responses |
| `helpdesk-audit` | Event-sourced audit trail |

## Run it yourself

```bash
npm install && npm run build
molnos iac apply molnos.json          # tables, bucket, schemas, functions, site, app registration
```

Point it at a throwaway MolnOS instance (never your production one — it's an example, not a sandbox): a local SMTP sink captures magic links into `sink.log`, then sign in, **claim the administrator seat** on first run, and load the demo workload:

```bash
SMTP_SINK_LOG=/path/to/sink.log node scripts/seed.mjs   # 30-ticket, multi-status demo data
```

Full setup — config, SMTP sink, creating users, ports — is in the [deployment notes](#deployment-notes) below.

## Deployment notes

- **Instance**: any MolnOS Core 2.x lane works. This example was built and verified against a Node 2.4.0 instance with `molnos.singleProcess: true`. Keep the capability services on a single port set or re-port them; do not reuse an instance you care about.
- **Config sketch**:

  ```json
  {
    "email": { "host": "127.0.0.1", "port": 3255, "secure": false,
               "user": "molnos@example.com", "password": "x",
               "skipAuthentication": true, "skipMXRecordCheck": true, "skipEmailValidation": true },
    "server": { "port": 3310, "host": "127.0.0.1", "allowedDomains": ["http://127.0.0.1:3310"] },
    "molnos": { "dataPath": "./data", "singleProcess": true,
                "initialUser": { "email": "you@example.com", "userName": "Admin" } },
    "auth": { "jwtSecret": "<openssl rand -hex 32>", "consoleUrl": "http://127.0.0.1:3310" }
  }
  ```

- **Function instance URL**: set `functions/config.mjs` (`apiBaseUrl`) and the `applications.redirectUris` in `molnos.json` to your host.
- **Create users**: an instance admin creates them via the Identity API (`POST /identity/users` with `{email, name, roles:["user"]}`). There is deliberately no self-signup.
- **SMTP**: any sink works locally; in real deployments, point MolnOS at your mail provider and magic links arrive in real inboxes.

## Honest limits

This example respects the platform's envelope instead of pretending otherwise:

1. **KV, not SQL.** No joins or ad-hoc queries; relationships are keys and index tables. `report-summary` and the unfiltered staff queue are documented full scans — comfortable into the low tens of thousands of tickets on one node. Beyond that, materialize a rollup (MolnOS has no cron — an external scheduler can hit a refresh function, or accept the cost).
2. **Manual secondary indexes** can lag under concurrent same-ticket writes; the UI always renders from the ticket row, not the index. For heavier write volume, add compare-and-set discipline per ticket.
3. **Concurrency**: 16 invocations process-wide by default (operator-tunable). 429s under burst.
4. **No cron, no websockets.** SLA timers evaluate at read time; real-time means refresh.
5. **Attachments bucket is private.** Downloads use short-lived signed URLs (1h) minted per view from the viewer's session; keys are unguessable UUIDs. Any signed-in instance user holding `storage.object.read` can still mint a link for a key they know — for hard per-object ACLs, proxy downloads through a function.
6. **One node, vertical scale.** For HA, run multiple instances behind your edge load balancer.
7. **Magic-link auth only.** OAuth providers exist at the instance level; this app doesn't wire them.
8. **The staff roster lives in KV**, not in MolnOS IAM — deliberate (app-scoped roles), but there are two rosters to keep straight.

None of these are workarounds — they're the trade you're making explicitly, and the example shows you where the seams are.

## Verify it yourself

- `npm run lint` and `npm test` run in CI on every push (`.github/workflows/build.yml`): syntax checks and unit tests for the function runtime helpers. The e2e suite stays local — it needs a real MolnOS instance.
- `node scripts/e2e.mjs` drives a real browser through both roles against a live instance: sign-in, filing, queue filtering, replying, canned responses, reports, audit trail, plus negative-RBAC checks (requesters get 403 on staff endpoints, 404 on tickets they can't see, and never receive internal notes). Last full pass: **all steps green**.
- `node scripts/screenshots.mjs` regenerates every PNG above against a live instance.
- `node scripts/seed.mjs` rebuilds the 30-ticket demo workload from scratch (combine with `molnos context destroy helpdesk-demo --force && molnos iac apply molnos.json` for a fully reproducible demo). Pass `SAM_TOKEN`/`ADMIN_TOKEN` to skip the magic-link round trips when re-seeding repeatedly.
- Note: e2e performs real magic-link sign-ins and the auth routes are rate-limited (30 per 15 min per user by default); repeated runs may need a short pause. `SAM_TOKEN`/`ADMIN_TOKEN` env vars inject sessions directly to skip the limiter.

Features on display: multi-role RBAC with last-admin protection and first-run claim, a workflow (open → pending → resolved → closed, reopen on reply), SLA clocks on every ticket, staff-only internal notes, attachments validated server-side, an event-sourced audit feed, a command palette (`⌘K`/`Ctrl+K`, `g q/r/a/s/m` jump to views, `c` new request, `/` focus the queue search), and a UI that would not embarrass a commercial tool — without a framework, a build step, or a single external service.

## License

MIT (the example). MolnOS itself is free under its stated terms — see molnos.cloud.

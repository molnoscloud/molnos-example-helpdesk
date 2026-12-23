# AGENTS.md — molnos-example-helpdesk

Guidance for agents (and humans) working on this repository. Read before changing things.

## What this is

A full helpdesk running on MolnOS: requester portal + staff console, SLA reporting, canned responses, attachments, event-driven audit. ~15 serverless functions, one static site, KV storage with hand-maintained secondary indexes. MIT-licensed example.

## Layout

- `site/` — the entire frontend. Vanilla HTML/CSS/JS, no framework, no build. `index.html` is the SPA (hash-less panel switching in `app.js`), `auth-callback.html` exchanges the magic-link token for session tokens.
- `functions/` — the backend. `config.mjs` (instance URL + table names) and `lib.mjs` (shared: whoami introspection, staff guards, index helpers) are **not deployed**; everything else is one artifact per file.
- `dist/` — esbuild bundles (`npm run build`). Gitignored.
- `molnos.json` — the IaC. **All resources live in context `helpdesk-demo`.** Deploy with `molnos iac apply molnos.json` (never `sync`/`--prune` blindly against an instance you care about — it deletes resources missing from the file).
- `scripts/` — `seed.mjs` (realistic 30-ticket workload via the public API; needs `SMTP_SINK_LOG`), `e2e.mjs` (Playwright browser test of both roles' flows), `screenshots.mjs` (regenerate `docs/`).

## House rules

1. **Never trust client-supplied identity.** Every function resolves the caller via `getCaller()` (token introspection against `/identity/whoami`). No emails from the body.
2. **404, not 403, for other people's tickets.** Existence must not leak.
3. **Internal notes never leave staff payloads.** `get-ticket` strips them for requesters; keep it that way.
4. **Authorization is enforced in the function**, never in the UI. The UI only hides staff tabs.
5. **Internal state as KV + explicit index tables.** Write the ticket row first, then fix indexes, then activity. Don't invent a different order casually.
6. **Events are fire-and-forget.** `audit-sink` is a subscriber, not a dependency — never make a request path wait on an event.
7. Keep the API envelope straight: no SQL cosplay, no fake joins. Full scans are documented choices; secondary indexes exist because they were needed, not because they're pretty.
8. If you change bindings in `molnos.json`, `molnos iac apply` deploys them — the deploy fails loudly on a bad binding; that is the system working.

## Verification

```bash
npm install && npm run build
# against a throwaway instance (see README):
molnos iac apply molnos.json
SMTP_SINK_LOG=/path/to/sink.log node scripts/seed.mjs   # optional bulk data
PLAYWRIGHT_PATH=<node_modules-with-playwright> node scripts/e2e.mjs
```

All e2e steps must pass against a fresh instance. When in doubt, destroy and re-apply from zero — the example is meant to be reproducible.

## Known debt (deliberate)

- `report-summary` and unfiltered queue are O(tickets) scans (documented; no cron exists to roll up).
- Index read-modify-write races on same-ticket concurrent writes (mitigated by rendering from the ticket row).
- Attachments bucket is private; downloads are short-lived signed URLs (see README "Limits").
- e2e depends on a local SMTP sink capturing magic links; it is a dev tool, not a portable test suite.

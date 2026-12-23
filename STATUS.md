# STATUS: openpayables

> Working state for agents. Read at the start of every session, update before you finish (session protocol: `../../../../AGENTS.md`). Lifecycle and deployment facts (track, live URL, host, published version) live in `../../../STATUS.md`, row **openpayables**. Durable rules live in `AGENTS.md`.

_Last updated: 2026-12-23 by Claude (Claude Code)_

## Snapshot

| Field | Value |
| :--- | :--- |
| Stage | Live |
| Version | 0.1.0 (source: `package.json`) |
| Branch | main |
| Lifecycle row | `../../../STATUS.md` → openpayables |

## Current focus

- None set yet. Take it from Arif's request and record it here.

## In progress

- None recorded.

## Waiting on Arif

- None recorded.

## Next up

- None recorded.

## Known issues

- Public Vercel playground is intentionally locked to sample only demo mode. Not a bug.

## Session log

### 2026-12-23 · Claude (Claude Code) · Zod 4 and line item limit
- Changed: updated `zod` to 4.6.7 in `server` and limited purchase order, goods receipt and invoice revision lists to 1,000 line items (`server/src/limits.ts`). Before this, one large request from a signed in user could use over 1 GB of memory. Both parts are needed: zod alone does not stop it.
- Changed: approval rule updates now use a schema without defaults, because zod 4 fills defaults in `partial()`.
- Verified: `npm test` (11/11), `npm run build`, server production audit reports 0 vulnerabilities. Old and new validation rules compared on generated inputs.
- Follow ups: some default error messages have new wording.

### 2026-12-23 · Claude (Claude Code) · Dependabot config
- Changed: added `.github/dependabot.yml` (weekly npm, monthly GitHub Actions, minor and patch updates grouped).
- Verified: YAML parses; no code changed. Dependabot starts once this is on the default branch.
- Follow ups: none.

### 2026-12-13 · Claude (Cowork) · Agent setup
- Changed: created this `STATUS.md` from git history and `Web & Others/STATUS.md`; other agent files touched: CLAUDE.md, GEMINI.md.
- Verified: not run (documentation only, no code changed).
- Follow ups: the open items above.
- Recent commits at setup time:
  - `2026-12-13 25d11f0 docs: add live demo badge and link to openpayables.arifcodes.com`
  - `2026-12-11 9adc1d2 feat: lock public Vercel playground to sample-only demo`
  - `2026-12-10 6feea46 feat: show friendly message when demo server is busy`
  - `2026-12-09 998a26c chore: ignore agent session metadata`
  - `2026-12-09 ee98079 feat: add sample PDF invoice generation and types`

## Earlier history

- None yet.

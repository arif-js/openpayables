# AGENTS.md: OpenPayables

<!-- agent-protocol:start -->
> **Maintainer notes.** If a `STATUS.md` file exists in this folder, read it before any change and update it before you finish. It holds private working notes and is not part of this repository: never commit it, and never copy from it into tracked files.
<!-- agent-protocol:end -->

This is the single source of agent instructions for every tool. `CLAUDE.md` and `GEMINI.md` only point here. Edit this file, never those.

## 1. What this is

OpenPayables is open source, self hosted Accounts Payable automation for small businesses: invoice intake, AI or OCR field extraction, 2 way and 3 way PO matching, duplicate detection, role based approvals, and accounting CSV export. MIT. Public playground at https://openpayables.arifcodes.com (Vercel). Stage: Live (demo plus self host). Express + Prisma server, React + Vite frontend, Node 20+.

## 2. Source of truth docs

- `README.md`: features, self hosting, env vars.
- `.env.example`: every supported env var. Add new ones here with a comment.
- `concepts_brief.md`: product concept.

## 3. Commands

```
npm run setup
npm run dev
npm test
npm run build
```

`npm run setup` installs root, server and frontend dependencies, generates Prisma, pushes the schema and seeds demo data. Server runs on http://localhost:8000, frontend on http://localhost:5173.

## 4. Architecture map

- `server/src/routes/`: `auth`, `invoices`, `purchaseOrders`, `suppliers`, `organization`, `dashboard`, `ai`, `webhooks`.
- `server/src/services/`: `ai/` (providers and extraction), `matching/` (PO matching), `approval/` (approval routing), `fileValidation.ts`, `samplePdfGenerator.ts`.
- `server/src/middleware/`: `auth.ts` (JWT), `security.ts`, `errorHandler.ts`.
- `server/src/config.ts` and `server/src/db.ts`: environment, demo mode and database URL logic.
- `server/prisma/`: schema and seed. `server/tests/`: server tests.
- `frontend/src/pages/`: Dashboard, Invoices, PurchaseOrders, Suppliers, Approvals, Settings, Login, Register.
- `frontend/src/lib/cuts.ts` and `frontend/src/components/Cut.tsx`: the visual idea. Every edge is cut by a real number (wide teeth are thousands, narrow teeth are tens), so an invoice visibly fits its order and delivery or doesn't. Red teeth are only for a misfit.
- `frontend/src/components/ui.tsx`: shared page head, tables' status pieces, dialogs, loading, empty and error states. Use these instead of page specific ones.
- `api/index.js`: Vercel serverless entry. `vercel.json`: build and rewrites.

## 5. Non negotiable rules

- **The public Vercel deployment is intentionally locked.** With no `DATABASE_URL` on Vercel it runs as a sample only ephemeral playground (`/tmp` SQLite, no sign up). This is not a bug. Do not "fix" it.
- BYOK keys entered in the browser stay in the browser. Never send them to or store them on the server.
- The inbound email webhook must keep HMAC SHA 256 verification, replay protection and magic byte file checks.
- Approved invoices are locked. Keep the immutable `AuditLog` for every state change.
- Never commit `.env`, `server/.env` or uploaded files outside `server/uploads/samples/`.

## 6. Conventions

- TypeScript on both server and frontend. Keep API types in `frontend/src/types` in step with server responses.
- Document colours are fixed: invoice yellow, order teal, delivery lilac, misfit red. They live in `frontend/tailwind.config.js`. Format money with `frontend/src/lib/format.ts`.
- Fonts are self hosted in `frontend/public/fonts/` with their licences.
- Add a server test for any change to matching, approvals, auth or webhooks.

## 7. Release, deploy and store sync

- Vercel auto deploys from `main` (project `openpayables`). Ask the maintainer before pushing to `main`, changing Vercel settings or env vars.

## 8. Known gaps and hazards

- The demo server can be busy on cold starts; the frontend shows a friendly message for that.
- `server/uploads/` holds runtime files; only `samples/` is meant to ship.

## 9. Definition of done

- `npm test` and `npm run build` pass.
- `.env.example` and README updated for any new env var or feature.

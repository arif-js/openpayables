# OpenPayables

**Open-source, self-hosted Accounts Payable (AP) automation for SMBs.**  
Automate vendor invoice intake, AI/OCR field extraction, 2-way & 3-way Purchase Order (PO) matching, duplicate bill detection, role-based approval routing, and accounting CSV export — with **zero mandatory SaaS fees**.

---

## Key Capabilities

- **Try Instant Demo or Bring Your Own API Key (BYOK)**:
  - **Instant Demo Mode (Zero API Key)**: Test invoice uploads and 1-click generated sample PDFs immediately using the deterministic heuristic parser.
  - **Bring Your Own Key (Browser-Only Storage)**: Connect **Google Gemini**, **OpenAI**, **Groq**, **DeepSeek**, or **OpenRouter** directly from **AI & Settings** (`/settings`). Supports both **PDF OCR extraction** and **Multimodal Vision OCR** for scanned PNG/JPG/WEBP invoices. Your key stays in your browser's `localStorage` and is never persisted to the server database.
  - **100% Offline Local AI (Ollama)**: Self-hosters can point `AI_PROVIDER=ollama` to a local Ollama model (`llama3.2:3b`, `llava`, `qwen2.5`, etc.) so sensitive vendor bills never leave their network.
- **Side-by-Side Document Preview & Manual Revision**:
  - Dual-pane review modal with an authenticated **PDF / Image Viewer** alongside extracted fields, PO match diagnostics, and inline **Edit & Re-Match** support (re-calculates PO matching and resets approval steps on revision).
- **2-Way & 3-Way PO Matching Engine**:
  - Automatically links invoices to Purchase Orders, checks configurable organization dollar/percentage tolerances (e.g., `±$1.00` or `±1.0%`), validates line-item prices/quantities against **Goods Receipts**, and attaches explicit diagnostic tags (`[QTY_MISMATCH]`, `[PRICE_VARIANCE]`, `[GOODS_RECEIPT_MISMATCH]`, `[DUPLICATE_INVOICE]`).
- **Role-Based Multi-Tier Approvals, Team Management & Financial Lock**:
  - Multi-tenant organizations with `admin`, `approver`, and `member` roles — manage team members and custom multi-tier dollar approval rules directly in `/settings`.
  - Threshold-routed approval steps (`Approve`, `Reject` with mandatory comment, `Send Back`), immutable `AuditLog` tracking, and post-approval edit locking.
- **HMAC-Authenticated Inbound Email Webhook**:
  - Ingest forwarded vendor invoice attachments via `POST /api/webhooks/inbound-email` with constant-time HMAC SHA-256 verification, 300-second replay protection, and PDF/image magic-byte validation.
- **Downstream Accounting Export**:
  - Authenticated CSV export of approved, verified invoices ready for QuickBooks, Xero, NetSuite, or ERP import.

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend** | React 18, TypeScript, Vite, Tailwind CSS, Lucide Icons |
| **Backend API** | Node.js 20, Express, TypeScript, Zod, JWT Auth |
| **Database & ORM** | Prisma ORM (SQLite out of the box; swappable to PostgreSQL) |
| **PDF & AI Layer** | `pdf-parse` v2, `pdfkit` (live sample generator), OpenAI-compatible REST adapter, Ollama adapter, Heuristic Demo adapter |
| **Deployment** | Vercel (Serverless Demo + CDN) or Docker Compose (Self-Hosted) |

---

## Quick Start (Local Development)

### Prerequisites
- **Node.js 20+** and **npm**

```bash
# 1. Install root, server, and frontend dependencies + initialize demo SQLite DB
npm run setup

# 2. (Optional) Copy server env file if you want to customize ports or server-level AI defaults
cp server/.env.example server/.env

# 3. Start backend (http://localhost:8000) and frontend (http://localhost:5173)
npm run dev

# 4. Run automated test suite (matching, approvals, tenant isolation, webhook security)
npm test
```

Open **http://localhost:5173** and click any **1-Click Instant Demo Account** (`Admin`, `Approver`, or `Member`) on the sign-in screen, or register a new organization.

---

## Deploy to Vercel (Public Demo + BYOK)

This repository includes [`vercel.json`](./vercel.json) and [`api/index.js`](./api/index.js) preconfigured for zero-friction Vercel deployment:

1. Push this repository to GitHub.
2. Import the repository in **[Vercel](https://vercel.com/new)** (keep Root Directory as `./`).
3. *(Recommended)* Add `JWT_SECRET` in Vercel **Environment Variables** (`openssl rand -hex 32`) so sessions persist across serverless warm instances.
4. Click **Deploy**.

> **How Demo Storage Works on Vercel:** When deployed to Vercel without an external `DATABASE_URL`, OpenPayables automatically initializes an ephemeral SQLite database in `/tmp/openpayables.db` and seeds the demo organization, POs, goods receipts, and sample invoices. Visitors can explore the full workflow with 1-click sample PDFs or enter their own LLM API key in **AI & Settings** (stored only in their browser). For persistent cloud data on Vercel, switch Prisma `datasource db` to `postgresql` and set `DATABASE_URL`.

---

## Self-Hosting with Docker Compose

Run the complete stack with persistent volumes for your SQLite database and uploaded invoice documents:

```bash
# 1. Copy the environment template
cp .env.example .env

# 2. Edit .env — set a strong JWT_SECRET and set DEMO_MODE=false for private production use
#    Example: openssl rand -hex 32

# 3. Build and start containers
docker compose up -d --build
```

- **Web UI**: `http://localhost:3000`
- **Health Check**: `http://localhost:8000/api/health`

### Self-Hosted AI Options (`.env`)
- **Zero-Key / Per-User Browser Key (Default)**: `AI_PROVIDER=demo` (users can still add their own API key in the UI).
- **Team-Wide Cloud LLM**:
  ```env
  AI_PROVIDER=hosted
  AI_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai
  AI_API_KEY=your_api_key_here
  AI_MODEL=gemini-2.0-flash
  ```
- **100% Offline Local Ollama**:
  ```env
  AI_PROVIDER=ollama
  OLLAMA_BASE_URL=http://host.docker.internal:11434
  OLLAMA_MODEL=llama3.2:3b
  ```

---

## Security & Production Checklist

- **Never commit `.env` or `*.db` files**: Protected by `.gitignore`. Only `.env.example` templates belong in Git.
- **Set `DEMO_MODE=false` in private production**: Disables automatic seeding of public demo accounts (`admin@openpayables.local`) and hides the demo quick-login buttons on `/login`.
- **Set a strong `JWT_SECRET`**: In production (`NODE_ENV=production` with `DEMO_MODE=false`), the server refuses to start if `JWT_SECRET` is missing or left as the example placeholder.
- **Set `CORS_ORIGIN`**: Restrict allowed origins (e.g. `CORS_ORIGIN=https://ap.example.com`) when hosting the API separately.
- **SSRF & Key Isolation**: User-supplied BYOK keys stay in browser `localStorage`, only connect to allowlisted official HTTPS provider endpoints, and are redacted from error messages and database logs.
- **Sandboxed Upload Handling**: Uploads enforce MIME + extension + magic-byte whitelisting (`PDF`, `PNG`, `JPG`, `WEBP` up to 10MB) and strict sandboxed `Content-Security-Policy` headers.

### Inbound Email Webhook (`POST /api/webhooks/inbound-email`)

Set `INBOUND_WEBHOOK_SECRET` (`openssl rand -hex 32`) in your server environment to enable email-forwarded invoice ingestion:

- **Headers**:
  - `X-OpenPayables-Timestamp`: Unix epoch timestamp in seconds (must be within `±300s`).
  - `X-OpenPayables-Signature`: Hex `HMAC-SHA256(INBOUND_WEBHOOK_SECRET, "${timestamp}.${rawJsonBody}")`.
- **Body**:
  ```json
  {
    "organizationId": "<uuid-from-settings-page>",
    "senderEmail": "billing@vendor.com",
    "subject": "Invoice INV-2026-104",
    "attachment": {
      "fileName": "invoice.pdf",
      "mimeType": "application/pdf",
      "contentBase64": "<base64-pdf-or-image>"
    }
  }
  ```

---

## License

Released under the [MIT License](./LICENSE).

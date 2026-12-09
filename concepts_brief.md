# OpenPayables: Accounts Payable Automation MVP

* **Author:** arif
* **Date:** 2026-11-06

## Overview

OpenPayables is a self-hosted, open-source accounts payable (AP) automation platform designed for small and mid-sized businesses (SMBs). It provides an automated pipeline for invoice intake (PDF/scanned images via file upload or inbound email webhook), optical character recognition (OCR) and structured LLM extraction, automated purchase order (PO) 2-way and 3-way matching, duplicate invoice detection, and role-based multi-tier approval workflows with audit logging and accounting CSV export.

The system is deployed via a single Docker Compose configuration with zero external paid service dependencies, using Laravel (REST API, Sanctum, Redis queue workers), PostgreSQL, and a React/TypeScript Vite frontend.

---

## Analysis

### Goldfish Review Swarm Status

| Reviewer Lens | Status | Core Focus Area |
| :--- | :--- | :--- |
| `egm-design` (Design Critic) | **completed** | Side-by-side verification UX, discrepancy visual diffs, AP operator ergonomics |
| `egm-codebase-details` (Codebase Details) | **completed** | Docker system binaries (`pdftotext`/`tesseract`), process timeouts, Ollama retry handling |
| `egm-zoom-out` (Skeptical Architect) | **completed** | Low-spec self-hosting bottlenecks, queue backpressure, CSV integration variability |
| `egm-comprehension` (Cognitive Load & Clarity) | **completed** | Diagnostic match reasoning, tolerance clarity (relative vs absolute), explicit state machine |
| `egm-implementation-readiness` (Pragmatic Execution)| **completed** | Seed invoice fixtures, mock adapter for instant demo, HMAC webhook security |
| `egm-structural` (Invariants & Schema) | **completed** | Tenancy scoping (`organization_id`), financial immutability, duplicate uniqueness constraints |
| `egm-inventive-catalyst` (Inventive Contradictions) | **completed** | Layered extraction (Regex heuristics -> Local 3B Ollama -> External LLM), soft schema triage |

---

### Critical Operational & Technical Dimensions

1. **Extraction Latency and LLM Failure Surface (Inventive Resolution)**:
   * Running local LLMs (e.g. via Ollama on CPU) creates a 30–90 second bottleneck per document, which congests workers on low-spec VPS hosts.
   * *Resolution (Tiered Extraction Cascade):*
     * **Tier 1 (Deterministic/Regex Parser):** Run `pdftotext -layout` and parse common tabular structures. If invoice number, total, and line items match with 1.0 confidence, bypass the LLM entirely (0ms latency, zero memory cost).
     * **Tier 2 (Compact Local LLM):** If Tier 1 fails, dispatch to local Ollama using a lightweight 3B parameter model (`llama3.2:3b` or `phi3.5:mini`) with RAM footprint < 3GB.
     * **Tier 3 (Pluggable Provider / Mock Adapter):** Support hosted LLMs (OpenAI, Anthropic, DeepSeek, Groq) via API key, plus a `MockExtractionAdapter` for instant zero-dependency testing without downloading models.

2. **Schema Validation vs. Real-World Document Noise**:
   * Rejecting entire invoices when minor fields fail strict schema validation halts AP throughput and frustrates users.
   * *Resolution (Structural Minimum Validation):* Enforce a structural minimum (valid JSON root, total amount numeric). If optional fields or line items have parsing ambiguities, persist the record in `needs_manual_entry` status with best-guess values pre-populated and highlighted with visual confidence flags.

3. **Matching Engine Tolerances and Diagnostic Reasoning**:
   * Strict equality checks for line-item unit prices and totals create high false-positive mismatch rates due to penny rounding, sales tax calculation variants, currency formatting, and freight/handling surcharges.
   * *Resolution:* Provide a configurable tolerance threshold (default: ±$1.00 or ±1.0% variance).
   * *Resolution:* Store granular machine-readable diagnostic codes in `match_reasons` (e.g., `[PRICE_VARIANCE] Line 2 unit price $15.50 exceeds PO line 2 ($14.00) by +$1.50 (allowed: ±$1.00)`).

4. **Financial Immutability and State Invariants**:
   * Invoices in `approved` or `exported` status are locked against inline mutation.
   * If an administrator manually edits invoice totals or line items, the system invalidates existing approval steps, resets status to `needs_manual_entry`, re-runs the matching engine, and creates an immutable diff in `audit_logs`.

5. **Inbound Webhook Security**:
   * The webhook endpoint (`/api/webhooks/inbound-email`) must verify an HMAC SHA-256 signature (`X-OpenPayables-Signature`) against a pre-shared secret, check timestamp freshness (< 300 seconds) to prevent replay attacks, and inspect MIME/magic bytes before queuing.

6. **Precision Decimal Arithmetic**:
   * Database columns: `DECIMAL(12, 2)` for currency totals and `DECIMAL(14, 4)` for unit prices.
   * All PHP currency calculations must use BCMath or integer cents to avoid IEEE 754 floating-point drift.

7. **Side-by-Side Dual Pane UI (`InvoiceDetailView.tsx`)**:
   * Left pane: High-fidelity PDF/image viewer with zoom, pan, and page navigation.
   * Right pane: Extracted data form with interactive status badges (green check for matched lines, red warning for price/quantity mismatch with the exact PO line highlighted).


---

## Goals vs. Non-Goals

* **In-Scope Goals:**
  * Multi-user organization tenancy with Admin, Approver, and Member roles.
  * Supplier management with plain-text banking notes and tax IDs.
  * Purchase order creation with line items and optional goods receipt recording.
  * Invoice intake via direct UI upload (PDF/PNG/JPEG) and authenticated inbound email webhook.
  * Background queued OCR (`pdftotext` / `tesseract`) combined with dual AI adapters (Hosted LLM and local Ollama) enforcing a strict JSON validation schema.
  * 2-way matching (Invoice vs. PO) and 3-way matching (Invoice vs. PO vs. Goods Receipt) with explicit mismatch reasoning.
  * Duplicate invoice detection (supplier + invoice number + total).
  * Configurable organizational approval rules by amount threshold and role-based signoff queues.
  * Audit logging for every status transition and approval action.
  * Dashboard with financial metrics (pending totals, status breakdowns, exception counts) and CSV export for downstream accounting systems.
  * Docker Compose deployment runnable via `docker compose up -d`.

* **Out-of-Scope Non-Goals:**
  * Direct payment processing, bank rails, NACHA file generation, or virtual credit cards.
  * Accounts Receivable (AR), customer invoicing, or dunning management.
  * Direct bidirectional ERP/accounting software sync (QuickBooks, NetSuite, Xero) — CSV export is the integration boundary for the MVP.
  * Automated email polling via IMAP/POP3 (delegated to webhook ingestion).
  * Multi-currency conversion or live exchange rate fetching (transactions handled in organizational base currency or specified document currency).

---

## Alternatives Weighed

* **Tightly coupled Python microservice for OCR/LLM vs. PHP CLI execution in Laravel Worker:**
  * *Evaluated:* Running a separate FastAPI Python service for Tesseract, PyPDF, and Ollama integration.
  * *Decision:* Rejected for the MVP to minimize container sprawl and memory overhead. Calling system binaries (`pdftotext`, `tesseract`) directly from the PHP queue worker container keeps the stack contained to one application runtime.
* **Full ERP / Accounting Integrations vs. Flat CSV Export:**
  * *Evaluated:* Integrating QuickBooks Online and Xero OAuth connectors.
  * *Decision:* Rejected by author. Third-party OAuth and API maintenance introduces immense scope creep. Standardized CSV export provides immediate utility with zero third-party API dependencies.
* **Complex Multi-Tenancy Architecture (Separate DB per Org) vs. Shared DB with `organization_id` Scoping:**
  * *Evaluated:* Database-per-tenant isolation.
  * *Decision:* Rejected. Single shared PostgreSQL database with Eloquent global scopes on `organization_id` is sufficient for SMB self-hosting and dramatically simplifies migrations and backup management.

---

## Key Decisions & Architecture Staging

1. **Storage Driver Extensibility:** Default to local filesystem volume mounted in Docker with zero cloud dependencies. Swappable to any S3-compatible service (MinIO, AWS S3, Cloudflare R2) strictly through standard `.env` variables via Laravel Flysystem.
2. **Pluggable AI & OCR Layer:** Standardized contracts (`ExtractionProviderInterface`, `OcrServiceInterface`) bound in the Laravel service container. 
   * **Hosted Cloud LLM (OpenAI-Compatible Standard):** Uses an OpenAI-compatible REST adapter that works with ultra-cheap, fast cloud models like Google Gemini 2.0 Flash, OpenAI GPT-4o-mini, Groq Llama 3, or DeepSeek V3. Extraction takes under 1.5 seconds and costs less than $0.0005 per invoice.
   * **Local Ollama Adapter:** Preserved for air-gapped or 100% offline self-hosting where no external API keys are permitted.
   * **Mock Extraction Adapter:** Built-in fixture provider for unit tests, CI, and instant zero-config evaluation.
   * **Switching:** Configured via a single `.env` toggle (`AI_PROVIDER=hosted` or `AI_PROVIDER=ollama`) with zero code modifications.
3. **Open-Source Self-Hosting Defaults:** Zero paid services required out of the box. Single `docker compose up -d` brings up the complete stack. SQLite supported for lightweight single-container testing; PostgreSQL provided as the default Docker production database.
4. **Matching Engine Tolerances:** Built-in default $1.00 or 1.0% tolerance window (configurable per organization) to prevent false-positive rejection loops on tax and freight rounding variances.
5. **State Invariants on Manual Edit:** When an invoice in `needs_manual_entry` or flagged status is manually edited by an authorized user, the system triggers re-matching against the linked PO and resets existing approval steps to pending.
6. **Audit Trail:** Immutable `audit_logs` table tracking user ID, IP address, action, timestamp, and JSON diffs of entity state.
7. **Neutral Branding:** Completely neutral, standalone product identity with zero references to proprietary commercial competitors.

---

## Appendix: Proposed Folder Structure

```
openpayables/
├── docker-compose.yml
├── Dockerfile.backend
├── Dockerfile.frontend
├── docker/
│   ├── nginx/
│   │   └── default.conf
│   └── php/
│       ├── local.ini
│       └── supervisord.conf
├── backend/                              # Laravel 11/12 Application
│   ├── app/
│   │   ├── Enums/
│   │   │   ├── UserRole.php              # admin, approver, member
│   │   │   ├── InvoiceStatus.php         # processing, needs_manual_entry, pending_approval, approved, rejected
│   │   │   ├── MatchStatus.php           # unmatched, matched_2way, matched_3way, mismatched
│   │   │   └── PurchaseOrderStatus.php   # draft, open, partially_fulfilled, fulfilled, cancelled
│   │   ├── Http/
│   │   │   ├── Controllers/
│   │   │   │   ├── Api/
│   │   │   │   │   ├── AuthController.php
│   │   │   │   │   ├── SupplierController.php
│   │   │   │   │   ├── PurchaseOrderController.php
│   │   │   │   │   ├── GoodsReceiptController.php
│   │   │   │   │   ├── InvoiceController.php
│   │   │   │   │   ├── ApprovalController.php
│   │   │   │   │   ├── DashboardController.php
│   │   │   │   │   └── ExportController.php
│   │   │   │   └── Webhooks/
│   │   │   │       └── InboundEmailWebhookController.php
│   │   │   ├── Requests/                 # Strict FormRequest validations
│   │   │   └── Resources/                # Clean API transformation resources
│   │   ├── Models/                       # UUID-keyed Eloquent models
│   │   │   ├── Organization.php
│   │   │   ├── User.php
│   │   │   ├── Supplier.php
│   │   │   ├── PurchaseOrder.php
│   │   │   ├── PurchaseOrderLine.php
│   │   │   ├── GoodsReceipt.php
│   │   │   ├── GoodsReceiptLine.php
│   │   │   ├── Invoice.php
│   │   │   ├── InvoiceLine.php
│   │   │   ├── ApprovalRule.php
│   │   │   ├── ApprovalStep.php
│   │   │   ├── AuditLog.php
│   │   │   └── ExtractionRun.php
│   │   ├── Services/
│   │   │   ├── AI/
│   │   │   │   ├── Contracts/
│   │   │   │   │   └── ExtractionProviderInterface.php
│   │   │   │   ├── Adapters/
│   │   │   │   │   ├── HostedLlmAdapter.php
│   │   │   │   │   └── OllamaAdapter.php
│   │   │   │   ├── ExtractionSchemaValidator.php
│   │   │   │   └── InvoiceExtractionService.php
│   │   │   ├── OCR/
│   │   │   │   └── OcrService.php        # pdftotext / tesseract wrapper
│   │   │   ├── Matching/
│   │   │   │   └── InvoiceMatchingEngine.php
│   │   │   └── Approval/
│   │   │       └── ApprovalRoutingService.php
│   │   └── Jobs/
│   │       └── ProcessInvoiceExtractionJob.php
│   ├── database/
│   │   ├── migrations/
│   │   ├── seeders/                      # DemoOrg, 3 Suppliers, 2 POs, sample records
│   │   └── samples/                      # 3 PDF sample invoices
│   ├── routes/
│   │   └── api.php
│   └── tests/
│       ├── Feature/
│       │   ├── MatchingEngineTest.php
│       │   └── ApprovalWorkflowTest.php
│       └── Unit/
│           └── ExtractionSchemaValidatorTest.php
├── frontend/                             # React 18+ / Vite / TS / Tailwind
│   ├── src/
│   │   ├── api/                          # Axios API clients
│   │   ├── components/                   # Badges, Layout, Navbar, Modal, DataTables
│   │   ├── pages/
│   │   │   ├── Auth/
│   │   │   ├── Dashboard/
│   │   │   ├── Suppliers/
│   │   │   ├── PurchaseOrders/
│   │   │   ├── Invoices/
│   │   │   │   ├── InvoiceList.tsx
│   │   │   │   ├── InvoiceUploadModal.tsx
│   │   │   │   └── InvoiceDetailView.tsx # Side-by-side PDF preview and extracted fields
│   │   │   ├── Approvals/
│   │   │   └── Settings/
│   │   ├── types/                        # TypeScript API contracts
│   │   └── App.tsx
│   ├── package.json
│   ├── tailwind.config.js
│   └── vite.config.ts
├── docs/
│   └── openapi.yaml
├── .github/
│   └── workflows/
│       └── ci.yml
├── README.md
├── CONTRIBUTING.md
└── LICENSE
```

---

## Appendix: Proposed Relational Database Schema

All primary keys use UUIDv7 or UUIDv4. All tables include timestamps and soft deletes where noted.

### 1. `organizations`
* `id`: UUID (PK)
* `name`: VARCHAR(255)
* `currency`: VARCHAR(3) DEFAULT 'USD'
* `settings`: JSONB NULL (matching tolerances, duplicate check toggles)
* `created_at`, `updated_at`, `deleted_at`: TIMESTAMP

### 2. `users`
* `id`: UUID (PK)
* `organization_id`: UUID (FK -> organizations.id, INDEX)
* `name`: VARCHAR(255)
* `email`: VARCHAR(255) (UNIQUE per org or globally)
* `password`: VARCHAR(255)
* `role`: VARCHAR(32) (admin, approver, member)
* `email_verified_at`: TIMESTAMP NULL
* `created_at`, `updated_at`, `deleted_at`: TIMESTAMP

### 3. `suppliers`
* `id`: UUID (PK)
* `organization_id`: UUID (FK -> organizations.id, INDEX)
* `name`: VARCHAR(255) (INDEX)
* `email`: VARCHAR(255) NULL
* `tax_id`: VARCHAR(64) NULL (INDEX)
* `bank_details`: TEXT NULL (Plain-text notes)
* `address`: TEXT NULL
* `created_at`, `updated_at`, `deleted_at`: TIMESTAMP

### 4. `purchase_orders`
* `id`: UUID (PK)
* `organization_id`: UUID (FK -> organizations.id, INDEX)
* `supplier_id`: UUID (FK -> suppliers.id, INDEX)
* `po_number`: VARCHAR(64) (INDEX, composite unique with organization_id)
* `status`: VARCHAR(32) (draft, open, partially_fulfilled, fulfilled, cancelled)
* `issue_date`: DATE
* `currency`: VARCHAR(3) DEFAULT 'USD'
* `subtotal`: DECIMAL(12, 2)
* `tax_amount`: DECIMAL(12, 2) DEFAULT 0.00
* `total_amount`: DECIMAL(12, 2)
* `notes`: TEXT NULL
* `created_at`, `updated_at`, `deleted_at`: TIMESTAMP

### 5. `purchase_order_lines`
* `id`: UUID (PK)
* `purchase_order_id`: UUID (FK -> purchase_orders.id ON DELETE CASCADE, INDEX)
* `line_number`: INT
* `description`: VARCHAR(255)
* `quantity`: DECIMAL(10, 2)
* `unit_price`: DECIMAL(14, 4)
* `total_amount`: DECIMAL(12, 2)
* `created_at`, `updated_at`: TIMESTAMP

### 6. `goods_receipts`
* `id`: UUID (PK)
* `organization_id`: UUID (FK -> organizations.id, INDEX)
* `purchase_order_id`: UUID (FK -> purchase_orders.id, INDEX)
* `receipt_number`: VARCHAR(64) (INDEX)
* `received_date`: DATE
* `notes`: TEXT NULL
* `created_at`, `updated_at`: TIMESTAMP

### 7. `goods_receipt_lines`
* `id`: UUID (PK)
* `goods_receipt_id`: UUID (FK -> goods_receipts.id ON DELETE CASCADE, INDEX)
* `purchase_order_line_id`: UUID (FK -> purchase_order_lines.id, INDEX)
* `quantity_received`: DECIMAL(10, 2)
* `notes`: TEXT NULL
* `created_at`, `updated_at`: TIMESTAMP

### 8. `invoices`
* `id`: UUID (PK)
* `organization_id`: UUID (FK -> organizations.id, INDEX)
* `supplier_id`: UUID NULL (FK -> suppliers.id, INDEX)
* `purchase_order_id`: UUID NULL (FK -> purchase_orders.id, INDEX)
* `invoice_number`: VARCHAR(64) NULL (INDEX)
* `status`: VARCHAR(32) DEFAULT 'processing' (processing, needs_manual_entry, pending_approval, approved, rejected)
* `match_status`: VARCHAR(32) DEFAULT 'unmatched' (unmatched, matched_2way, matched_3way, mismatched)
* `match_reasons`: JSONB NULL (list of mismatch details, e.g. ["Price variance on line 1", "Total mismatch"])
* `is_duplicate`: BOOLEAN DEFAULT FALSE (INDEX)
* `duplicate_of_invoice_id`: UUID NULL (FK -> invoices.id)
* `issue_date`: DATE NULL
* `due_date`: DATE NULL
* `currency`: VARCHAR(3) DEFAULT 'USD'
* `subtotal`: DECIMAL(12, 2) NULL
* `tax_amount`: DECIMAL(12, 2) NULL
* `total_amount`: DECIMAL(12, 2) NULL
* `raw_text`: TEXT NULL
* `file_path`: VARCHAR(512)
* `file_name`: VARCHAR(255)
* `file_mime`: VARCHAR(64)
* `source`: VARCHAR(32) DEFAULT 'upload' (upload, webhook)
* `created_at`, `updated_at`, `deleted_at`: TIMESTAMP
* *Indexes*: Composite index on `(organization_id, supplier_id, invoice_number)`.

### 9. `invoice_lines`
* `id`: UUID (PK)
* `invoice_id`: UUID (FK -> invoices.id ON DELETE CASCADE, INDEX)
* `purchase_order_line_id`: UUID NULL (FK -> purchase_order_lines.id, INDEX)
* `line_number`: INT
* `description`: VARCHAR(255)
* `quantity`: DECIMAL(10, 2)
* `unit_price`: DECIMAL(14, 4)
* `total_amount`: DECIMAL(12, 2)
* `created_at`, `updated_at`: TIMESTAMP

### 10. `approval_rules`
* `id`: UUID (PK)
* `organization_id`: UUID (FK -> organizations.id, INDEX)
* `name`: VARCHAR(128)
* `min_amount`: DECIMAL(12, 2) DEFAULT 0.00
* `max_amount`: DECIMAL(12, 2) NULL (NULL represents unbounded ceiling)
* `required_role`: VARCHAR(32) (approver, admin)
* `step_order`: INT DEFAULT 1
* `is_active`: BOOLEAN DEFAULT TRUE
* `created_at`, `updated_at`: TIMESTAMP

### 11. `approval_steps`
* `id`: UUID (PK)
* `organization_id`: UUID (FK -> organizations.id, INDEX)
* `invoice_id`: UUID (FK -> invoices.id ON DELETE CASCADE, INDEX)
* `approval_rule_id`: UUID NULL (FK -> approval_rules.id, INDEX)
* `assigned_role`: VARCHAR(32) (approver, admin)
* `actioned_by_user_id`: UUID NULL (FK -> users.id, INDEX)
* `status`: VARCHAR(32) DEFAULT 'pending' (pending, approved, rejected, sent_back)
* `comment`: TEXT NULL
* `step_order`: INT DEFAULT 1
* `actioned_at`: TIMESTAMP NULL
* `created_at`, `updated_at`: TIMESTAMP

### 12. `audit_logs`
* `id`: UUID (PK)
* `organization_id`: UUID (FK -> organizations.id, INDEX)
* `user_id`: UUID NULL (FK -> users.id, INDEX)
* `auditable_type`: VARCHAR(128)
* `auditable_id`: UUID
* `action`: VARCHAR(64) (created, updated, approved, rejected, sent_back, exported, manual_override)
* `old_values`: JSONB NULL
* `new_values`: JSONB NULL
* `ip_address`: VARCHAR(45) NULL
* `created_at`: TIMESTAMP

### 13. `extraction_runs`
* `id`: UUID (PK)
* `organization_id`: UUID (FK -> organizations.id, INDEX)
* `invoice_id`: UUID (FK -> invoices.id ON DELETE CASCADE, INDEX)
* `provider`: VARCHAR(32) (openai, anthropic, ollama)
* `raw_response`: TEXT NULL
* `extracted_json`: JSONB NULL
* `confidence_score`: DECIMAL(3, 2) NULL
* `status`: VARCHAR(32) (success, failed)
* `error_message`: TEXT NULL
* `latency_ms`: INT NULL
* `created_at`: TIMESTAMP

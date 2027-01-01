import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

// Configure isolated temporary SQLite DB BEFORE dynamically importing app modules
const testDbPath = `/tmp/openpayables_test_${Date.now()}_${Math.random().toString(36).slice(2)}.db`;
process.env.DATABASE_URL = `file:${testDbPath}`;
process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
process.env.DEMO_MODE = 'true';
process.env.INBOUND_WEBHOOK_SECRET = 'test_webhook_secret_32_chars_minimum_9911';

let server: http.Server;
let prismaRef: any;
let computeWebhookSignatureFn: (secret: string, ts: string, raw: string) => string;
let buildSamplePdfFn: (kind: any) => Promise<{ buffer: Buffer; fileName: string }>;
let baseUrl = '';
let adminToken = '';
let memberToken = '';
let demoOrgId = '';

before(async () => {
  const [{ default: app }, { prisma }, { computeWebhookSignature }, { buildSampleInvoicePdfBuffer }] =
    await Promise.all([
      import('../src/app'),
      import('../src/db'),
      import('../src/routes/webhooks'),
      import('../src/services/samplePdfGenerator'),
    ]);
  prismaRef = prisma;
  computeWebhookSignatureFn = computeWebhookSignature;
  buildSamplePdfFn = buildSampleInvoicePdfBuffer;

  await new Promise<void>((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  if (prismaRef) await prismaRef.$disconnect();
  for (const suffix of ['', '-journal', '-wal', '-shm']) {
    try {
      if (fs.existsSync(testDbPath + suffix)) fs.unlinkSync(testDbPath + suffix);
    } catch {
      // ignore
    }
  }
});

test('1. Health check bootstraps SQLite schema and demo workspace', async () => {
  const res = await fetch(`${baseUrl}/api/health`);
  assert.equal(res.status, 200);
  const body = (await res.json()) as any;
  assert.equal(body.status, 'ok');
  assert.equal(body.demoMode, true);
});

test('2. Authentication & Multi-Tenant Isolation', async () => {
  // Login as seeded Demo Admin
  const adminRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@openpayables.local', password: 'password' }),
  });
  assert.equal(adminRes.status, 200);
  const adminData = (await adminRes.json()) as any;
  assert.ok(adminData.token);
  adminToken = adminData.token;
  demoOrgId = adminData.user.organization_id;

  // Login as seeded Demo Member
  const memberRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'member@openpayables.local', password: 'password' }),
  });
  assert.equal(memberRes.status, 200);
  const memberData = (await memberRes.json()) as any;
  memberToken = memberData.token;

  // Register a second isolated tenant (Org B)
  const orgBRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      organization_name: 'Isolated Tenant B',
      name: 'Org B Admin',
      email: 'orgb@example.com',
      password: 'password123',
      password_confirmation: 'password123',
      currency: 'EUR',
    }),
  });
  assert.equal(orgBRes.status, 201);
  const orgBData = (await orgBRes.json()) as any;

  // Fetch Org A invoices
  const orgAInvoices = (await (
    await fetch(`${baseUrl}/api/invoices`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    })
  ).json()) as any;
  assert.ok(orgAInvoices.invoices.length >= 2);
  const orgAInvoiceId = orgAInvoices.invoices[0].id;

  // Verify Org B cannot view or approve Org A's invoice (cross-tenant IDOR protection)
  const crossRead = await fetch(`${baseUrl}/api/invoices/${orgAInvoiceId}`, {
    headers: { Authorization: `Bearer ${orgBData.token}` },
  });
  assert.equal(crossRead.status, 404);

  const crossApprove = await fetch(`${baseUrl}/api/invoices/${orgAInvoiceId}/approve`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${orgBData.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ comment: 'Cross-tenant attempt' }),
  });
  assert.equal(crossApprove.status, 404);
});

test('3. 2-Way / 3-Way Matching, Rounding Tolerances & Duplicate Detection', async () => {
  const headers = {
    Authorization: `Bearer ${adminToken}`,
    'Content-Type': 'application/json',
    'X-AI-Provider': 'demo',
  };

  // Clean 3-Way Match sample upload
  const cleanRes = await fetch(`${baseUrl}/api/invoices/upload-sample`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ sampleType: 'clean_match' }),
  });
  assert.equal(cleanRes.status, 201);
  const cleanBody = (await cleanRes.json()) as any;
  assert.equal(cleanBody.matchResult.matchStatus, 'matched_3way');

  // Slight penny/tax rounding variance within ±$1.00 tolerance should still pass 3-way match
  const tolRes = await fetch(`${baseUrl}/api/invoices/${cleanBody.invoice.id}`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({
      taxAmount: 120.45,
      totalAmount: 1320.45, // +$0.45 diff vs PO $1,320.00 (within ±$1.00 tolerance)
    }),
  });
  assert.equal(tolRes.status, 200);
  const tolBody = (await tolRes.json()) as any;
  assert.equal(tolBody.invoice.matchStatus, 'matched_3way');

  // Quantity mismatch sample upload flags [QTY_MISMATCH] & [GOODS_RECEIPT_MISMATCH]
  const mismatchRes = await fetch(`${baseUrl}/api/invoices/upload-sample`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ sampleType: 'quantity_mismatch' }),
  });
  assert.equal(mismatchRes.status, 201);
  const mismatchBody = (await mismatchRes.json()) as any;
  assert.equal(mismatchBody.matchResult.matchStatus, 'mismatched');
  assert.ok(
    mismatchBody.matchResult.matchReasons.some((r: string) => r.includes('[QTY_MISMATCH]'))
  );
  assert.ok(
    mismatchBody.matchResult.matchReasons.some((r: string) =>
      r.includes('[GOODS_RECEIPT_MISMATCH]')
    )
  );

  // Duplicate invoice sample upload flags [DUPLICATE_INVOICE]
  const dupRes = await fetch(`${baseUrl}/api/invoices/upload-sample`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ sampleType: 'duplicate' }),
  });
  assert.equal(dupRes.status, 201);
  const dupBody = (await dupRes.json()) as any;
  assert.equal(dupBody.invoice.isDuplicate, true);
  assert.equal(dupBody.matchResult.matchStatus, 'mismatched');
});

test('4. Send-Back, Manual Revision Re-Matching, Role Guard & Post-Approval Immutability', async () => {
  const adminHeaders = {
    Authorization: `Bearer ${adminToken}`,
    'Content-Type': 'application/json',
  };

  // Find seeded mismatched invoice INV-2026-002 (billed 15 bolts vs 10 on PO-2026-002)
  const listData = (await (
    await fetch(`${baseUrl}/api/invoices`, { headers: adminHeaders })
  ).json()) as any;
  const inv2 = listData.invoices.find((i: any) => i.invoiceNumber === 'INV-2026-002');
  assert.ok(inv2);
  assert.equal(inv2.matchStatus, 'mismatched');

  // 0. Member role is blocked from sending back an approval step
  const memberSendBack = await fetch(`${baseUrl}/api/invoices/${inv2.id}/send-back`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${memberToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ comment: 'Unauthorized send-back attempt' }),
  });
  assert.equal(memberSendBack.status, 422);

  // 1. Admin sends back for manual revision
  const sendBackRes = await fetch(`${baseUrl}/api/invoices/${inv2.id}/send-back`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ comment: 'Adjust billed quantity to 10 received units' }),
  });
  assert.equal(sendBackRes.status, 200);
  const sentBack = (await sendBackRes.json()) as any;
  assert.equal(sentBack.invoice.status, 'needs_manual_entry');

  // 2. Manual revision correcting quantity from 15 -> 10 and tax -> $100
  const reviseRes = await fetch(`${baseUrl}/api/invoices/${inv2.id}`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({
      taxAmount: 100,
      lines: [
        {
          lineNumber: 1,
          description: 'High-Tensile Steel Bolts (M12)',
          quantity: 10,
          unitPrice: 100,
        },
      ],
    }),
  });
  assert.equal(reviseRes.status, 200);
  const revised = (await reviseRes.json()) as any;
  assert.equal(revised.invoice.matchStatus, 'matched_3way');
  assert.equal(revised.invoice.status, 'pending_approval');

  // 3. Member role cannot approve an Admin/Approver step
  const unauthApprove = await fetch(`${baseUrl}/api/invoices/${inv2.id}/approve`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${memberToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ comment: 'Member attempting signoff' }),
  });
  assert.equal(unauthApprove.status, 422);

  // 4. Admin approves all pending steps until invoice is approved
  const pendingSteps = (revised.invoice.approvalSteps || []).filter(
    (s: any) => s.status === 'pending'
  );
  assert.ok(pendingSteps.length >= 1);
  for (let i = 0; i < pendingSteps.length; i++) {
    const appRes = await fetch(`${baseUrl}/api/invoices/${inv2.id}/approve`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ comment: 'Approved after quantity correction' }),
    });
    assert.equal(appRes.status, 200);
  }

  const finalCheck = (await (
    await fetch(`${baseUrl}/api/invoices/${inv2.id}`, { headers: adminHeaders })
  ).json()) as any;
  assert.equal(finalCheck.invoice.status, 'approved');

  // 5. Financial immutability: approved invoices cannot be edited OR unlocked via send-back
  const lockedEdit = await fetch(`${baseUrl}/api/invoices/${inv2.id}`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({ totalAmount: 9999 }),
  });
  assert.equal(lockedEdit.status, 422);

  const lockedSendBack = await fetch(`${baseUrl}/api/invoices/${inv2.id}/send-back`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ comment: 'Attempt to unlock approved invoice' }),
  });
  assert.equal(lockedSendBack.status, 422);
});

test('5. Authenticated Document PDF Preview & CSV Export', async () => {
  const listData = (await (
    await fetch(`${baseUrl}/api/invoices`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    })
  ).json()) as any;
  const targetId = listData.invoices[0].id;

  // Unauthenticated document preview rejected
  const unauthDoc = await fetch(`${baseUrl}/api/invoices/${targetId}/document`);
  assert.equal(unauthDoc.status, 401);

  // Authenticated document preview streams valid PDF magic bytes
  const authDoc = await fetch(`${baseUrl}/api/invoices/${targetId}/document`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(authDoc.status, 200);
  const pdfBuf = Buffer.from(await authDoc.arrayBuffer());
  assert.equal(pdfBuf.subarray(0, 5).toString('ascii'), '%PDF-');

  // Unauthenticated CSV export rejected
  const unauthCsv = await fetch(`${baseUrl}/api/invoices/export/csv`);
  assert.equal(unauthCsv.status, 401);

  // Authenticated CSV export returns approved invoices
  const authCsv = await fetch(`${baseUrl}/api/invoices/export/csv`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(authCsv.status, 200);
  const csvText = await authCsv.text();
  assert.ok(csvText.includes('Invoice Number,Supplier,PO Number'));
  assert.ok(csvText.includes('INV-2026-002'));
});

test('6. Team Members & Custom Approval Rules Management', async () => {
  const adminHeaders = {
    Authorization: `Bearer ${adminToken}`,
    'Content-Type': 'application/json',
  };

  // Create custom approval rule
  const ruleRes = await fetch(`${baseUrl}/api/organization/approval-rules`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      name: 'CFO High-Value Tier',
      minAmount: 10000,
      maxAmount: null,
      requiredRole: 'admin',
      stepOrder: 3,
    }),
  });
  assert.equal(ruleRes.status, 201);
  const createdRule = ((await ruleRes.json()) as any).rule;

  // Toggle rule active status
  const toggleRes = await fetch(
    `${baseUrl}/api/organization/approval-rules/${createdRule.id}`,
    {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({ isActive: false }),
    }
  );
  assert.equal(toggleRes.status, 200);
  const toggledRule = ((await toggleRes.json()) as any).rule;
  assert.equal(toggledRule.isActive, false);
  // Fields that were not sent keep their saved values
  assert.equal(toggledRule.name, 'CFO High-Value Tier');
  assert.equal(toggledRule.minAmount, 10000);
  assert.equal(toggledRule.requiredRole, 'admin');
  assert.equal(toggledRule.stepOrder, 3);

  // Invite new team member
  const memRes = await fetch(`${baseUrl}/api/organization/members`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      name: 'Finance Reviewer',
      email: 'reviewer@openpayables.local',
      password: 'password123',
      role: 'approver',
    }),
  });
  assert.equal(memRes.status, 201);
  const newMember = ((await memRes.json()) as any).member;
  assert.equal(newMember.role, 'approver');
  assert.equal(newMember.password, undefined); // Never leaks password hash
});

test('7. Inbound Email Webhook Security (HMAC, Replay Window, Magic Bytes)', async () => {
  const secret = process.env.INBOUND_WEBHOOK_SECRET!;
  const { buffer: validPdf } = await buildSamplePdfFn('clean_match');

  const validPayload = JSON.stringify({
    organizationId: demoOrgId,
    senderEmail: 'billing@apexoffice.example',
    subject: 'Attached Invoice',
    attachment: {
      fileName: 'email_invoice.pdf',
      mimeType: 'application/pdf',
      contentBase64: validPdf.toString('base64'),
    },
  });

  // 1. Rejects missing signature
  const noSig = await fetch(`${baseUrl}/api/webhooks/inbound-email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: validPayload,
  });
  assert.equal(noSig.status, 401);

  // 2. Rejects stale timestamp (> 300s ago)
  const staleTs = String(Math.floor(Date.now() / 1000) - 600);
  const staleSig = computeWebhookSignatureFn(secret, staleTs, validPayload);
  const staleRes = await fetch(`${baseUrl}/api/webhooks/inbound-email`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-OpenPayables-Timestamp': staleTs,
      'X-OpenPayables-Signature': staleSig,
    },
    body: validPayload,
  });
  assert.equal(staleRes.status, 401);

  // 3. Rejects spoofed magic bytes (HTML disguised as application/pdf)
  const spoofPayload = JSON.stringify({
    organizationId: demoOrgId,
    attachment: {
      fileName: 'evil.pdf',
      mimeType: 'application/pdf',
      contentBase64: Buffer.from('<html><script>alert(1)</script></html>').toString('base64'),
    },
  });
  const freshTs = String(Math.floor(Date.now() / 1000));
  const spoofSig = computeWebhookSignatureFn(secret, freshTs, spoofPayload);
  const spoofRes = await fetch(`${baseUrl}/api/webhooks/inbound-email`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-OpenPayables-Timestamp': freshTs,
      'X-OpenPayables-Signature': spoofSig,
    },
    body: spoofPayload,
  });
  assert.equal(spoofRes.status, 422);

  // 4. Accepts valid HMAC-signed PDF payload, parses PDF, matches PO, and routes for approval
  const validSig = computeWebhookSignatureFn(secret, freshTs, validPayload);
  const okRes = await fetch(`${baseUrl}/api/webhooks/inbound-email`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-OpenPayables-Timestamp': freshTs,
      'X-OpenPayables-Signature': validSig,
    },
    body: validPayload,
  });
  assert.equal(okRes.status, 201);
  const okBody = (await okRes.json()) as any;
  assert.equal(okBody.invoice.source, 'webhook');
  assert.equal(okBody.matchResult.matchStatus, 'matched_3way');
});

test('8. Error Boundary, Case-Insensitive Auth & PO Fulfillment Transitions', async () => {
  // 1. Case-insensitive email login
  const upperLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: '  ADMIN@OpenPayables.LOCAL ', password: 'password' }),
  });
  assert.equal(upperLogin.status, 200);

  // 2. Malformed JSON returns clean JSON 400 (no HTML stack trace)
  const badJson = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"email": "broken_json',
  });
  assert.equal(badJson.status, 400);
  const badJsonBody = (await badJson.json()) as any;
  assert.equal(badJsonBody.message, 'Malformed JSON request body.');

  const adminHeaders = {
    Authorization: `Bearer ${adminToken}`,
    'Content-Type': 'application/json',
  };

  // 3. Duplicate PO Number returns graceful 422 instead of unhandled P2002 crash
  const supList = (await (
    await fetch(`${baseUrl}/api/suppliers`, { headers: adminHeaders })
  ).json()) as any;
  const supplierId = supList.suppliers[0].id;

  const dupPoRes = await fetch(`${baseUrl}/api/purchase-orders`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      supplierId,
      poNumber: 'PO-2026-001',
      lines: [{ description: 'Test item', quantity: 5, unitPrice: 50 }],
    }),
  });
  assert.equal(dupPoRes.status, 422);

  // 4. Create new PO and verify Goods Receipt line ownership & status transitions
  const newPoRes = await fetch(`${baseUrl}/api/purchase-orders`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      supplierId,
      poNumber: 'PO-2026-999',
      lines: [{ description: 'Server Rack Units', quantity: 10, unitPrice: 200 }],
    }),
  });
  assert.equal(newPoRes.status, 201);
  const newPo = ((await newPoRes.json()) as any).purchaseOrder;
  assert.equal(newPo.status, 'open');

  // Rejects foreign/non-existent purchaseOrderLineId
  const invalidGr = await fetch(
    `${baseUrl}/api/purchase-orders/${newPo.id}/goods-receipt`,
    {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        receiptNumber: 'GR-BAD-1',
        lines: [{ purchaseOrderLineId: 'non-existent-line-uuid', quantityReceived: 5 }],
      }),
    }
  );
  assert.equal(invalidGr.status, 422);

  // Partial receipt transitions PO -> partially_fulfilled
  const partialGr = await fetch(
    `${baseUrl}/api/purchase-orders/${newPo.id}/goods-receipt`,
    {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        receiptNumber: 'GR-999-A',
        lines: [{ purchaseOrderLineId: newPo.lines[0].id, quantityReceived: 4 }],
      }),
    }
  );
  assert.equal(partialGr.status, 201);
  assert.equal(((await partialGr.json()) as any).purchaseOrderStatus, 'partially_fulfilled');

  // Remaining receipt transitions PO -> fulfilled
  const fullGr = await fetch(
    `${baseUrl}/api/purchase-orders/${newPo.id}/goods-receipt`,
    {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        receiptNumber: 'GR-999-B',
        lines: [{ purchaseOrderLineId: newPo.lines[0].id, quantityReceived: 6 }],
      }),
    }
  );
  assert.equal(fullGr.status, 201);
  assert.equal(((await fullGr.json()) as any).purchaseOrderStatus, 'fulfilled');
});

test('9. Invoice Revision Validation, Duplicate Clearing & Paused Approval Rules', async () => {
  const adminHeaders = {
    Authorization: `Bearer ${adminToken}`,
    'Content-Type': 'application/json',
    'X-AI-Provider': 'demo',
  };

  // 1. Upload a duplicate sample invoice (isDuplicate: true, duplicateOfInvoiceId != null)
  const dupUpload = await fetch(`${baseUrl}/api/invoices/upload-sample`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ sampleType: 'duplicate' }),
  });
  assert.equal(dupUpload.status, 201);
  const dupInv = ((await dupUpload.json()) as any).invoice;
  assert.equal(dupInv.isDuplicate, true);
  assert.ok(dupInv.duplicateOfInvoiceId);

  // 2. Rejects negative totalAmount or negative line quantities on PUT /api/invoices/:id
  const negRes = await fetch(`${baseUrl}/api/invoices/${dupInv.id}`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({ totalAmount: -250 }),
  });
  assert.equal(negRes.status, 422);

  const negLineRes = await fetch(`${baseUrl}/api/invoices/${dupInv.id}`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({
      lines: [{ description: 'Bad Qty', quantity: -2, unitPrice: 100 }],
    }),
  });
  assert.equal(negLineRes.status, 422);

  // 3. Correcting the duplicate invoiceNumber clears BOTH isDuplicate and duplicateOfInvoiceId
  const fixedRes = await fetch(`${baseUrl}/api/invoices/${dupInv.id}`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({ invoiceNumber: 'INV-2026-UNIQUE-FIX' }),
  });
  assert.equal(fixedRes.status, 200);
  const fixedInv = ((await fixedRes.json()) as any).invoice;
  assert.equal(fixedInv.isDuplicate, false);
  assert.equal(fixedInv.duplicateOfInvoiceId, null);
  assert.equal(fixedInv.matchStatus, 'matched_3way');

  // 4. Pausing all approval rules does NOT re-seed duplicate default rules on next upload
  const beforeRules = (await (
    await fetch(`${baseUrl}/api/organization/approval-rules`, { headers: adminHeaders })
  ).json()) as any;
  const ruleCountBefore = beforeRules.rules.length;

  for (const r of beforeRules.rules) {
    await fetch(`${baseUrl}/api/organization/approval-rules/${r.id}`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({ isActive: false }),
    });
  }

  const afterPauseUpload = await fetch(`${baseUrl}/api/invoices/upload-sample`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ sampleType: 'clean_match' }),
  });
  assert.equal(afterPauseUpload.status, 201);
  const fallbackInv = ((await afterPauseUpload.json()) as any).invoice;
  // Falls back cleanly to single admin signoff step without duplicating rules
  assert.equal(fallbackInv.approvalSteps.length, 1);
  assert.equal(fallbackInv.approvalSteps[0].assignedRole, 'admin');

  const afterRules = (await (
    await fetch(`${baseUrl}/api/organization/approval-rules`, { headers: adminHeaders })
  ).json()) as any;
  assert.equal(afterRules.rules.length, ruleCountBefore);
});

test('10. LLM Nullable Schema Coercion, Multipart Magic Bytes, Unexposed Uploads & Demo Account Guards', async () => {
  const { invoiceExtractionSchema } = await import('../src/services/ai/schema');

  // 1. Real-world LLM JSON with nulls, currency whitespace, and formatted numeric strings parses cleanly
  const coerced = invoiceExtractionSchema.parse({
    supplierName: '  Cloud Vendor Inc  ',
    invoiceNumber: 'INV-LLM-42',
    poNumber: null,
    issueDate: '2026-11-10',
    dueDate: null,
    currency: ' eur ',
    subtotal: '$1,250.50',
    taxAmount: null,
    totalAmount: '$1,250.50',
    lineItems: [
      {
        lineNumber: null,
        description: 'Annual SaaS Subscription',
        quantity: '1',
        unitPrice: '$1,250.50',
        totalAmount: '1250.50',
      },
    ],
    confidenceScore: 1.4, // clamped to 1.0
    confidenceNote: null,
  });
  assert.equal(coerced.supplierName, 'Cloud Vendor Inc');
  assert.equal(coerced.poNumber, undefined);
  assert.equal(coerced.dueDate, undefined);
  assert.equal(coerced.currency, 'EUR');
  assert.equal(coerced.taxAmount, 0);
  assert.equal(coerced.totalAmount, 1250.5);
  assert.equal(coerced.confidenceScore, 1);

  // 2. Unauthenticated /uploads/* static path is NOT exposed
  const staticProbe = await fetch(`${baseUrl}/uploads/sample_clean_match.pdf`);
  assert.equal(staticProbe.status, 404);

  // 3. Multipart /api/invoices/upload rejects spoofed magic bytes (HTML disguised as .pdf)
  const spoofForm = new FormData();
  spoofForm.append(
    'invoice',
    new Blob(['<html><script>alert(1)</script></html>'], { type: 'application/pdf' }),
    'spoofed.pdf'
  );
  const spoofUpload = await fetch(`${baseUrl}/api/invoices/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'X-AI-Provider': 'demo' },
    body: spoofForm,
  });
  assert.equal(spoofUpload.status, 422);

  // 4. Multipart /api/invoices/upload accepts genuine PDF magic bytes
  const { buffer: realPdf } = await buildSamplePdfFn('clean_match');
  const realForm = new FormData();
  realForm.append(
    'invoice',
    new Blob([new Uint8Array(realPdf)], { type: 'application/pdf' }),
    'real_invoice.pdf'
  );
  const realUpload = await fetch(`${baseUrl}/api/invoices/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'X-AI-Provider': 'demo' },
    body: realForm,
  });
  assert.equal(realUpload.status, 201);
  const realInv = ((await realUpload.json()) as any).invoice;

  // 5. Whitespace-only rejection comment is rejected
  const blankReject = await fetch(`${baseUrl}/api/invoices/${realInv.id}/reject`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ comment: '    ' }),
  });
  assert.equal(blankReject.status, 422);

  // 6. Built-in demo accounts cannot be deleted in Demo Mode, while custom members can
  const membersRes = (await (
    await fetch(`${baseUrl}/api/organization/members`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    })
  ).json()) as any;

  const demoApprover = membersRes.members.find(
    (m: any) => m.email === 'approver@openpayables.local'
  );
  assert.ok(demoApprover);
  const delDemoRes = await fetch(
    `${baseUrl}/api/organization/members/${demoApprover.id}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    }
  );
  assert.equal(delDemoRes.status, 422);

  const customReviewer = membersRes.members.find(
    (m: any) => m.email === 'reviewer@openpayables.local'
  );
  assert.ok(customReviewer);
  const delCustomRes = await fetch(
    `${baseUrl}/api/organization/members/${customReviewer.id}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    }
  );
  assert.equal(delCustomRes.status, 200);
});

test('11. Oversized line item lists are refused without checking every item', async () => {
  const { MAX_LINE_ITEMS, TOO_MANY_LINE_ITEMS } = await import('../src/limits');
  const headers = {
    Authorization: `Bearer ${adminToken}`,
    'Content-Type': 'application/json',
  };

  const invoices = ((await (await fetch(`${baseUrl}/api/invoices`, { headers })).json()) as any)
    .invoices;
  const editable = invoices.find((i: any) => i.status !== 'approved');
  assert.ok(editable);

  const targets = [
    { method: 'POST', path: '/api/purchase-orders', extra: { supplierId: 's', poNumber: 'PO-BIG' } },
    {
      method: 'POST',
      path: '/api/purchase-orders/any/goods-receipt',
      extra: { receiptNumber: 'GR-BIG' },
    },
    { method: 'PUT', path: `/api/invoices/${editable.id}`, extra: {} },
  ];

  for (const { method, path, extra } of targets) {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: JSON.stringify({ ...extra, lines: new Array(200_000).fill(0) }),
    });
    assert.equal(res.status, 422, path);
    const body = (await res.json()) as any;
    assert.equal(body.message, TOO_MANY_LINE_ITEMS, path);
    // One error for the whole list, not one per item
    if (body.errors) assert.equal(body.errors.lines.length, 1, path);
  }

  // A purchase order at exactly the limit still works
  const suppliers = ((await (await fetch(`${baseUrl}/api/suppliers`, { headers })).json()) as any)
    .suppliers;
  const okRes = await fetch(`${baseUrl}/api/purchase-orders`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      supplierId: suppliers[0].id,
      poNumber: 'PO-AT-LIMIT',
      lines: Array.from({ length: MAX_LINE_ITEMS }, () => ({
        description: 'Item',
        quantity: 1,
        unitPrice: 1,
      })),
    }),
  });
  assert.equal(okRes.status, 201);
  assert.equal(((await okRes.json()) as any).purchaseOrder.lines.length, MAX_LINE_ITEMS);
});

test('12. The public playground signs the same sessions on every instance, and nothing else does', async () => {
  const run = promisify(execFile);
  const secretFor = async (overrides: Record<string, string>) => {
    const env: NodeJS.ProcessEnv = { ...process.env, ...overrides };
    for (const key of ['DATABASE_URL', 'JWT_SECRET', 'NODE_ENV', 'VERCEL', 'VERCEL_DEPLOYMENT_ID', 'VERCEL_URL']) {
      // An empty value also stops dotenv from filling it in from a local file
      if (!(key in overrides)) env[key] = '';
    }
    const { stdout } = await run(
      process.execPath,
      ['--import', 'tsx', '-e', "import('./src/config.ts').then((m) => console.log('secret=' + (m.config ?? m.default.config).jwtSecret))"],
      { env, cwd: new URL('..', import.meta.url) }
    );
    return stdout.match(/secret=(.*)/)![1];
  };
  const database = 'postgresql://user:pass@db.example/app';

  const [one, two, nextDeploy, hostedOne, hostedTwo, ownSecret] = await Promise.all([
    secretFor({ VERCEL: '1', VERCEL_DEPLOYMENT_ID: 'dpl_a' }),
    secretFor({ VERCEL: '1', VERCEL_DEPLOYMENT_ID: 'dpl_a' }),
    secretFor({ VERCEL: '1', VERCEL_DEPLOYMENT_ID: 'dpl_b' }),
    secretFor({ VERCEL: '1', VERCEL_DEPLOYMENT_ID: 'dpl_a', DATABASE_URL: database }),
    secretFor({ VERCEL: '1', VERCEL_DEPLOYMENT_ID: 'dpl_a', DATABASE_URL: database }),
    secretFor({ VERCEL: '1', VERCEL_DEPLOYMENT_ID: 'dpl_a', JWT_SECRET: 'x'.repeat(40) }),
  ]);

  assert.equal(one, two);
  assert.notEqual(one, nextDeploy);
  // With a real database the predictable secret must never be used
  assert.notEqual(hostedOne, one);
  assert.notEqual(hostedOne, hostedTwo);
  assert.equal(ownSecret, 'x'.repeat(40));
});

import bcrypt from 'bcryptjs';
import { prisma, resolvedDatabaseUrl } from './db';
import { config } from './config';
import { matchingEngine } from './services/matching/matchingEngine';
import { approvalEngine } from './services/approval/approvalEngine';

const SQLITE_SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS "Organization" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "settings" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'member',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "User_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "Supplier" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "taxId" TEXT,
    "bankDetails" TEXT,
    "address" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Supplier_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "PurchaseOrder" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "organizationId" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "poNumber" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "issueDate" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "subtotal" REAL NOT NULL DEFAULT 0,
    "taxAmount" REAL NOT NULL DEFAULT 0,
    "totalAmount" REAL NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PurchaseOrder_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PurchaseOrder_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "PurchaseOrderLine" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "purchaseOrderId" TEXT NOT NULL,
    "lineNumber" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" REAL NOT NULL,
    "unitPrice" REAL NOT NULL,
    "totalAmount" REAL NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PurchaseOrderLine_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "PurchaseOrder" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "GoodsReceipt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "organizationId" TEXT NOT NULL,
    "purchaseOrderId" TEXT NOT NULL,
    "receiptNumber" TEXT NOT NULL,
    "receivedDate" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "GoodsReceipt_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "PurchaseOrder" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "GoodsReceiptLine" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "goodsReceiptId" TEXT NOT NULL,
    "purchaseOrderLineId" TEXT NOT NULL,
    "quantityReceived" REAL NOT NULL,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "GoodsReceiptLine_goodsReceiptId_fkey" FOREIGN KEY ("goodsReceiptId") REFERENCES "GoodsReceipt" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "GoodsReceiptLine_purchaseOrderLineId_fkey" FOREIGN KEY ("purchaseOrderLineId") REFERENCES "PurchaseOrderLine" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "Invoice" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "organizationId" TEXT NOT NULL,
    "supplierId" TEXT,
    "purchaseOrderId" TEXT,
    "invoiceNumber" TEXT,
    "status" TEXT NOT NULL DEFAULT 'processing',
    "matchStatus" TEXT NOT NULL DEFAULT 'unmatched',
    "matchReasons" TEXT,
    "isDuplicate" BOOLEAN NOT NULL DEFAULT false,
    "duplicateOfInvoiceId" TEXT,
    "issueDate" DATETIME,
    "dueDate" DATETIME,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "subtotal" REAL,
    "taxAmount" REAL,
    "totalAmount" REAL,
    "rawText" TEXT,
    "filePath" TEXT,
    "fileName" TEXT,
    "fileMime" TEXT,
    "source" TEXT NOT NULL DEFAULT 'upload',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Invoice_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Invoice_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Invoice_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "PurchaseOrder" ("id") ON DELETE SET NULL ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "InvoiceLine" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "invoiceId" TEXT NOT NULL,
    "purchaseOrderLineId" TEXT,
    "lineNumber" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" REAL NOT NULL,
    "unitPrice" REAL NOT NULL,
    "totalAmount" REAL NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "InvoiceLine_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "InvoiceLine_purchaseOrderLineId_fkey" FOREIGN KEY ("purchaseOrderLineId") REFERENCES "PurchaseOrderLine" ("id") ON DELETE SET NULL ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "ApprovalRule" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "minAmount" REAL NOT NULL DEFAULT 0,
    "maxAmount" REAL,
    "requiredRole" TEXT NOT NULL DEFAULT 'approver',
    "stepOrder" INTEGER NOT NULL DEFAULT 1,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ApprovalRule_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "ApprovalStep" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "organizationId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "approvalRuleId" TEXT,
    "assignedRole" TEXT NOT NULL DEFAULT 'approver',
    "actionedByUserId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "comment" TEXT,
    "stepOrder" INTEGER NOT NULL DEFAULT 1,
    "actionedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ApprovalStep_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ApprovalStep_approvalRuleId_fkey" FOREIGN KEY ("approvalRuleId") REFERENCES "ApprovalRule" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "ApprovalStep_actionedByUserId_fkey" FOREIGN KEY ("actionedByUserId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "AuditLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT,
    "auditableType" TEXT NOT NULL,
    "auditableId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "oldValues" TEXT,
    "newValues" TEXT,
    "ipAddress" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuditLog_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "ExtractionRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "organizationId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "rawResponse" TEXT,
    "extractedJson" TEXT,
    "confidenceScore" REAL,
    "status" TEXT NOT NULL,
    "errorMessage" TEXT,
    "latencyMs" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ExtractionRun_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "User_email_key" ON "User"("email")`,
  `CREATE INDEX IF NOT EXISTS "User_organizationId_idx" ON "User"("organizationId")`,
  `CREATE INDEX IF NOT EXISTS "Supplier_organizationId_idx" ON "Supplier"("organizationId")`,
  `CREATE INDEX IF NOT EXISTS "Supplier_name_idx" ON "Supplier"("name")`,
  `CREATE INDEX IF NOT EXISTS "PurchaseOrder_organizationId_idx" ON "PurchaseOrder"("organizationId")`,
  `CREATE INDEX IF NOT EXISTS "PurchaseOrder_supplierId_idx" ON "PurchaseOrder"("supplierId")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "PurchaseOrder_organizationId_poNumber_key" ON "PurchaseOrder"("organizationId", "poNumber")`,
  `CREATE INDEX IF NOT EXISTS "PurchaseOrderLine_purchaseOrderId_idx" ON "PurchaseOrderLine"("purchaseOrderId")`,
  `CREATE INDEX IF NOT EXISTS "GoodsReceipt_organizationId_idx" ON "GoodsReceipt"("organizationId")`,
  `CREATE INDEX IF NOT EXISTS "GoodsReceipt_purchaseOrderId_idx" ON "GoodsReceipt"("purchaseOrderId")`,
  `CREATE INDEX IF NOT EXISTS "GoodsReceiptLine_goodsReceiptId_idx" ON "GoodsReceiptLine"("goodsReceiptId")`,
  `CREATE INDEX IF NOT EXISTS "GoodsReceiptLine_purchaseOrderLineId_idx" ON "GoodsReceiptLine"("purchaseOrderLineId")`,
  `CREATE INDEX IF NOT EXISTS "Invoice_organizationId_idx" ON "Invoice"("organizationId")`,
  `CREATE INDEX IF NOT EXISTS "Invoice_supplierId_idx" ON "Invoice"("supplierId")`,
  `CREATE INDEX IF NOT EXISTS "Invoice_invoiceNumber_idx" ON "Invoice"("invoiceNumber")`,
  `CREATE INDEX IF NOT EXISTS "InvoiceLine_invoiceId_idx" ON "InvoiceLine"("invoiceId")`,
  `CREATE INDEX IF NOT EXISTS "InvoiceLine_purchaseOrderLineId_idx" ON "InvoiceLine"("purchaseOrderLineId")`,
  `CREATE INDEX IF NOT EXISTS "ApprovalRule_organizationId_idx" ON "ApprovalRule"("organizationId")`,
  `CREATE INDEX IF NOT EXISTS "ApprovalStep_organizationId_idx" ON "ApprovalStep"("organizationId")`,
  `CREATE INDEX IF NOT EXISTS "ApprovalStep_invoiceId_idx" ON "ApprovalStep"("invoiceId")`,
  `CREATE INDEX IF NOT EXISTS "AuditLog_organizationId_idx" ON "AuditLog"("organizationId")`,
  `CREATE INDEX IF NOT EXISTS "AuditLog_auditableId_idx" ON "AuditLog"("auditableId")`,
  `CREATE INDEX IF NOT EXISTS "ExtractionRun_organizationId_idx" ON "ExtractionRun"("organizationId")`,
  `CREATE INDEX IF NOT EXISTS "ExtractionRun_invoiceId_idx" ON "ExtractionRun"("invoiceId")`,
];

/**
 * On the public playground every serverless instance seeds its own copy of the
 * data. Fixed ids let a session and an opened invoice work on all of them.
 */
const demoId = (name: string): { id?: string } =>
  config.isEphemeralPublicDemo ? { id: `demo-${name}` } : {};

export async function seedDemoWorkspaceIfEmpty(): Promise<void> {
  const existingAdmin = await prisma.user.findUnique({
    where: { email: 'admin@openpayables.local' },
  });
  if (existingAdmin) return;

  const hashedPassword = await bcrypt.hash('password', 10);

  const org = await prisma.organization.create({
    data: {
      ...demoId('org'),
      name: 'Acme Corporation (Demo)',
      currency: 'USD',
      settings: JSON.stringify({
        tolerance_amount: 1.0,
        tolerance_percentage: 1.0,
      }),
    },
  });

  const demoUsers = [
    { name: 'Demo Admin', email: 'admin@openpayables.local', role: 'admin' },
    { name: 'Demo Approver', email: 'approver@openpayables.local', role: 'approver' },
    { name: 'Demo Member', email: 'member@openpayables.local', role: 'member' },
  ];

  for (const u of demoUsers) {
    await prisma.user.create({
      data: {
        ...demoId(`user-${u.role}`),
        organizationId: org.id,
        name: u.name,
        email: u.email,
        password: hashedPassword,
        role: u.role,
      },
    });
  }

  const apex = await prisma.supplier.create({
    data: {
      ...demoId('supplier-apex'),
      organizationId: org.id,
      name: 'Apex Office Solutions',
      email: 'billing@apexoffice.example',
      taxId: 'US-EIN-992120',
      bankDetails: 'Demo ACH Routing: 021000021 (Sample Fixture)',
      address: '452 Commercial Blvd, Chicago, IL',
    },
  });

  const steel = await prisma.supplier.create({
    data: {
      ...demoId('supplier-steel'),
      organizationId: org.id,
      name: 'Industrial Steel Corp',
      email: 'ap@industrialsteel.example',
      taxId: 'US-EIN-554199',
      bankDetails: 'Demo ACH Routing: 026009593 (Sample Fixture)',
      address: '1200 Industrial Parkway, Gary, IN',
    },
  });

  await prisma.supplier.create({
    data: {
      ...demoId('supplier-logistics'),
      organizationId: org.id,
      name: 'Global Logistics Partners',
      email: 'invoicing@globallogistics.example',
      taxId: 'US-EIN-331002',
      bankDetails: 'Demo ACH Routing: 121000248 (Sample Fixture)',
      address: '88 Harbor Dr, Newark, NJ',
    },
  });

  const po1 = await prisma.purchaseOrder.create({
    data: {
      ...demoId('po-1'),
      organizationId: org.id,
      supplierId: apex.id,
      poNumber: 'PO-2026-001',
      currency: 'USD',
      issueDate: new Date('2026-10-15'),
      subtotal: 1200.0,
      taxAmount: 120.0,
      totalAmount: 1320.0,
      notes: 'Executive office equipment order.',
      lines: {
        create: [
          {
            lineNumber: 1,
            description: 'Ergonomic Executive Desk Chairs',
            quantity: 4,
            unitPrice: 300.0,
            totalAmount: 1200.0,
          },
        ],
      },
    },
    include: { lines: true },
  });

  await prisma.goodsReceipt.create({
    data: {
      organizationId: org.id,
      purchaseOrderId: po1.id,
      receiptNumber: 'GR-2026-001',
      receivedDate: new Date('2026-10-25'),
      notes: '4/4 chairs inspected and verified at warehouse dock.',
      lines: {
        create: [
          {
            purchaseOrderLineId: po1.lines[0].id,
            quantityReceived: 4,
          },
        ],
      },
    },
  });

  const po2 = await prisma.purchaseOrder.create({
    data: {
      ...demoId('po-2'),
      organizationId: org.id,
      supplierId: steel.id,
      poNumber: 'PO-2026-002',
      currency: 'USD',
      issueDate: new Date('2026-10-20'),
      subtotal: 1000.0,
      taxAmount: 100.0,
      totalAmount: 1100.0,
      notes: 'Structural fastener procurement.',
      lines: {
        create: [
          {
            lineNumber: 1,
            description: 'High-Tensile Steel Bolts (M12)',
            quantity: 10,
            unitPrice: 100.0,
            totalAmount: 1000.0,
          },
        ],
      },
    },
    include: { lines: true },
  });

  await prisma.goodsReceipt.create({
    data: {
      organizationId: org.id,
      purchaseOrderId: po2.id,
      receiptNumber: 'GR-2026-002',
      receivedDate: new Date('2026-10-28'),
      notes: '10 units received into inventory.',
      lines: {
        create: [
          {
            purchaseOrderLineId: po2.lines[0].id,
            quantityReceived: 10,
          },
        ],
      },
    },
  });

  const inv1 = await prisma.invoice.create({
    data: {
      ...demoId('invoice-1'),
      organizationId: org.id,
      supplierId: apex.id,
      purchaseOrderId: po1.id,
      invoiceNumber: 'INV-2026-001',
      currency: 'USD',
      issueDate: new Date('2026-11-01'),
      dueDate: new Date('2026-12-01'),
      subtotal: 1200.0,
      taxAmount: 120.0,
      totalAmount: 1320.0,
      fileName: 'sample_clean_match.pdf',
      fileMime: 'application/pdf',
      status: 'pending_approval',
      rawText: 'Apex Office Solutions\nInvoice #: INV-2026-001\nPO #: PO-2026-001\nTotal: $1,320.00',
      lines: {
        create: [
          {
            lineNumber: 1,
            description: 'Ergonomic Executive Desk Chairs',
            quantity: 4,
            unitPrice: 300.0,
            totalAmount: 1200.0,
            purchaseOrderLineId: po1.lines[0].id,
          },
        ],
      },
    },
  });
  await matchingEngine.runMatch(inv1.id);
  await approvalEngine.generateSteps(inv1.id);

  const inv2 = await prisma.invoice.create({
    data: {
      ...demoId('invoice-2'),
      organizationId: org.id,
      supplierId: steel.id,
      purchaseOrderId: po2.id,
      invoiceNumber: 'INV-2026-002',
      currency: 'USD',
      issueDate: new Date('2026-11-03'),
      dueDate: new Date('2026-12-03'),
      subtotal: 1500.0,
      taxAmount: 150.0,
      totalAmount: 1650.0,
      fileName: 'sample_quantity_mismatch.pdf',
      fileMime: 'application/pdf',
      status: 'pending_approval',
      rawText: 'Industrial Steel Corp\nInvoice #: INV-2026-002\nPO #: PO-2026-002\nTotal: $1,650.00',
      lines: {
        create: [
          {
            lineNumber: 1,
            description: 'High-Tensile Steel Bolts (M12)',
            quantity: 15,
            unitPrice: 100.0,
            totalAmount: 1500.0,
            purchaseOrderLineId: po2.lines[0].id,
          },
        ],
      },
    },
  });
  await matchingEngine.runMatch(inv2.id);
  await approvalEngine.generateSteps(inv2.id);
}

let bootstrapPromise: Promise<void> | null = null;

export function ensureDatabaseReady(): Promise<void> {
  if (!bootstrapPromise) {
    bootstrapPromise = (async () => {
      if (resolvedDatabaseUrl.startsWith('file:')) {
        for (const stmt of SQLITE_SCHEMA_STATEMENTS) {
          await prisma.$executeRawUnsafe(stmt);
        }
      }

      if (config.isDemoMode || (!config.isProduction && process.env.DEMO_MODE !== 'false')) {
        await seedDemoWorkspaceIfEmpty();
      }
    })().catch((err) => {
      bootstrapPromise = null;
      throw err;
    });
  }
  return bootstrapPromise;
}

import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import path from 'path';
import { generateAllSamples } from '../scripts/generateSamples';
import { matchingEngine } from '../src/services/matching/matchingEngine';
import { approvalEngine } from '../src/services/approval/approvalEngine';

const prisma = new PrismaClient();

async function main() {
  console.log('[Seed] Seeding complete accounts payable demo environment...');

  // 1. Generate sample PDF fixtures
  generateAllSamples();

  const hashedPassword = await bcrypt.hash('password', 10);

  // 2. Organization
  let org = await prisma.organization.findFirst({
    where: { name: 'Acme Corporation' },
  });

  if (!org) {
    org = await prisma.organization.create({
      data: {
        name: 'Acme Corporation',
        currency: 'USD',
        settings: JSON.stringify({
          tolerance_amount: 1.0,
          tolerance_percentage: 1.0,
        }),
      },
    });
  }

  // 3. Seed Users (Admin, Approver, Member)
  const usersToSeed = [
    { name: 'Demo Admin', email: 'admin@openpayables.local', role: 'admin' },
    { name: 'Demo Approver', email: 'approver@openpayables.local', role: 'approver' },
    { name: 'Demo Member', email: 'member@openpayables.local', role: 'member' },
  ];

  for (const u of usersToSeed) {
    const existing = await prisma.user.findUnique({ where: { email: u.email } });
    if (!existing) {
      await prisma.user.create({
        data: {
          organizationId: org.id,
          name: u.name,
          email: u.email,
          password: hashedPassword,
          role: u.role,
        },
      });
    }
  }

  // 4. Seed 3 Suppliers
  const suppliersData = [
    {
      name: 'Apex Office Solutions',
      email: 'billing@apexoffice.com',
      taxId: 'US-EIN-992120',
      bankDetails: 'Chase Bank AC: 88291029 Routing: 021000021',
      address: '452 Commercial Blvd, Chicago, IL',
    },
    {
      name: 'Industrial Steel Corp',
      email: 'ap@industrialsteel.com',
      taxId: 'US-EIN-554199',
      bankDetails: 'Bank of America AC: 44102910 Routing: 026009593',
      address: '1200 Industrial Parkway, Gary, IN',
    },
    {
      name: 'Global Logistics Partners',
      email: 'invoicing@globallogistics.com',
      taxId: 'US-EIN-331002',
      bankDetails: 'Wells Fargo AC: 77291044 Routing: 12100024',
      address: '88 Harbor Dr, Newark, NJ',
    },
  ];

  const supplierMap: Record<string, string> = {};
  for (const s of suppliersData) {
    let sup = await prisma.supplier.findFirst({
      where: { organizationId: org.id, name: s.name },
    });
    if (!sup) {
      sup = await prisma.supplier.create({
        data: { organizationId: org.id, ...s },
      });
    }
    supplierMap[s.name] = sup.id;
  }

  // 5. Seed Purchase Orders & Goods Receipts
  // PO 1: PO-2026-001 (Apex Office Solutions)
  let po1 = await prisma.purchaseOrder.findFirst({
    where: { organizationId: org.id, poNumber: 'PO-2026-001' },
    include: { lines: true },
  });

  if (!po1) {
    po1 = await prisma.purchaseOrder.create({
      data: {
        organizationId: org.id,
        supplierId: supplierMap['Apex Office Solutions'],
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

    // Goods Receipt for PO 1
    await prisma.goodsReceipt.create({
      data: {
        organizationId: org.id,
        purchaseOrderId: po1.id,
        receiptNumber: 'GR-2026-001',
        receivedDate: new Date('2026-10-25'),
        notes: 'Delivered in good condition to warehouse dock B.',
        lines: {
          create: [
            {
              purchaseOrderLineId: po1.lines[0].id,
              quantityReceived: 4,
              notes: '4/4 chairs inspected and verified.',
            },
          ],
        },
      },
    });
  }

  // PO 2: PO-2026-002 (Industrial Steel Corp)
  let po2 = await prisma.purchaseOrder.findFirst({
    where: { organizationId: org.id, poNumber: 'PO-2026-002' },
    include: { lines: true },
  });

  if (!po2) {
    po2 = await prisma.purchaseOrder.create({
      data: {
        organizationId: org.id,
        supplierId: supplierMap['Industrial Steel Corp'],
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

    // Goods Receipt for PO 2: Only 10 units received
    await prisma.goodsReceipt.create({
      data: {
        organizationId: org.id,
        purchaseOrderId: po2.id,
        receiptNumber: 'GR-2026-002',
        receivedDate: new Date('2026-10-28'),
        notes: '10 units received and logged into storage.',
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
  }

  // 6. Pre-seed 3 Sample Invoices with Matching & Approval Chains
  const samplesDir = path.join(process.cwd(), 'uploads', 'samples');

  // Sample 1: Clean 3-Way Match
  const inv1Exists = await prisma.invoice.findFirst({
    where: { organizationId: org.id, invoiceNumber: 'INV-2026-001' },
  });

  if (!inv1Exists) {
    const inv1 = await prisma.invoice.create({
      data: {
        organizationId: org.id,
        supplierId: supplierMap['Apex Office Solutions'],
        purchaseOrderId: po1.id,
        invoiceNumber: 'INV-2026-001',
        currency: 'USD',
        issueDate: new Date('2026-11-01'),
        dueDate: new Date('2026-12-01'),
        subtotal: 1200.0,
        taxAmount: 120.0,
        totalAmount: 1320.0,
        filePath: path.join(samplesDir, 'sample_clean_match.pdf'),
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
    console.log('[Seed] Seeded Sample 1 (Clean Match): INV-2026-001');
  }

  // Sample 2: Quantity Mismatch (Invoiced 15, PO is 10)
  const inv2Exists = await prisma.invoice.findFirst({
    where: { organizationId: org.id, invoiceNumber: 'INV-2026-002' },
  });

  if (!inv2Exists) {
    const inv2 = await prisma.invoice.create({
      data: {
        organizationId: org.id,
        supplierId: supplierMap['Industrial Steel Corp'],
        purchaseOrderId: po2.id,
        invoiceNumber: 'INV-2026-002',
        currency: 'USD',
        issueDate: new Date('2026-11-03'),
        dueDate: new Date('2026-12-03'),
        subtotal: 1500.0,
        taxAmount: 150.0,
        totalAmount: 1650.0,
        filePath: path.join(samplesDir, 'sample_quantity_mismatch.pdf'),
        fileName: 'sample_quantity_mismatch.pdf',
        fileMime: 'application/pdf',
        status: 'pending_approval',
        rawText: 'Industrial Steel Corp\nInvoice #: INV-2026-002\nPO #: PO-2026-002\nTotal: $1,650.00',
        lines: {
          create: [
            {
              lineNumber: 1,
              description: 'High-Tensile Steel Bolts (M12)',
              quantity: 15, // Mismatch: PO has 10!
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
    console.log('[Seed] Seeded Sample 2 (Quantity Mismatch): INV-2026-002');
  }

  console.log('[Seed] Demo data seed finished successfully!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

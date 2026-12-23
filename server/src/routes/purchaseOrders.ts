import { Router, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../db';
import { MAX_LINE_ITEMS, TOO_MANY_LINE_ITEMS } from '../limits';
import { authenticate } from '../middleware/auth';
import { AuthenticatedRequest } from '../types';

const router = Router();

const poLineSchema = z.object({
  lineNumber: z.number().optional(),
  description: z.string().min(1),
  quantity: z.number().positive(),
  unitPrice: z.number().nonnegative(),
});

const poSchema = z.object({
  supplierId: z.string().min(1, 'Supplier is required'),
  poNumber: z.string().min(1, 'PO number is required'),
  currency: z.string().length(3).optional().default('USD'),
  issueDate: z.string().optional(),
  notes: z.string().optional(),
  lines: z
    .array(poLineSchema)
    .min(1, 'At least one line item is required')
    .max(MAX_LINE_ITEMS, TOO_MANY_LINE_ITEMS),
});

const goodsReceiptSchema = z.object({
  receiptNumber: z.string().min(1, 'Receipt number is required'),
  receivedDate: z.string().optional(),
  notes: z.string().optional(),
  lines: z.array(
    z.object({
      purchaseOrderLineId: z.string().min(1),
      quantityReceived: z.number().nonnegative(),
      notes: z.string().optional(),
    })
  ).min(1).max(MAX_LINE_ITEMS, TOO_MANY_LINE_ITEMS),
});

// GET /api/purchase-orders
router.get('/', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  const purchaseOrders = await prisma.purchaseOrder.findMany({
    where: { organizationId: req.user!.organizationId },
    include: {
      supplier: true,
      lines: true,
      goodsReceipts: { include: { lines: true } },
      _count: { select: { invoices: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  res.json({ purchaseOrders });
});

// POST /api/purchase-orders
router.post('/', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  const result = poSchema.safeParse(req.body);
  if (!result.success) {
    res.status(422).json({
      message: result.error.issues[0]?.message || 'Validation failed',
      errors: result.error.flatten().fieldErrors,
    });
    return;
  }

  const { supplierId, poNumber, currency, issueDate, notes, lines } = result.data;
  const cleanPoNumber = poNumber.trim();

  // Check duplicate PO number within organization
  const existingPo = await prisma.purchaseOrder.findFirst({
    where: { organizationId: req.user!.organizationId, poNumber: cleanPoNumber },
  });
  if (existingPo) {
    res.status(422).json({
      message: `Purchase Order "${cleanPoNumber}" already exists in your organization.`,
    });
    return;
  }

  // Verify supplier belongs to user org
  const supplier = await prisma.supplier.findFirst({
    where: { id: supplierId, organizationId: req.user!.organizationId },
  });

  if (!supplier) {
    res.status(422).json({ message: 'Selected supplier not found in organization.' });
    return;
  }

  // Calculate totals
  let subtotal = 0;
  const processedLines = lines.map((l, idx) => {
    const lineTotal = l.quantity * l.unitPrice;
    subtotal += lineTotal;
    return {
      lineNumber: l.lineNumber || idx + 1,
      description: l.description,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      totalAmount: lineTotal,
    };
  });

  const taxAmount = subtotal * 0.1; // Default 10% tax estimate
  const totalAmount = subtotal + taxAmount;

  const po = await prisma.purchaseOrder.create({
    data: {
      organizationId: req.user!.organizationId,
      supplierId,
      poNumber: cleanPoNumber,
      currency: currency.toUpperCase(),
      issueDate: issueDate ? new Date(issueDate) : new Date(),
      subtotal,
      taxAmount,
      totalAmount,
      notes: notes || null,
      lines: {
        create: processedLines,
      },
    },
    include: {
      supplier: true,
      lines: true,
    },
  });

  res.status(201).json({
    message: 'Purchase order created successfully.',
    purchaseOrder: po,
  });
});

// POST /api/purchase-orders/:id/goods-receipt
router.post('/:id/goods-receipt', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  const result = goodsReceiptSchema.safeParse(req.body);
  if (!result.success) {
    res.status(422).json({
      message: result.error.issues[0]?.message || 'Validation failed',
      errors: result.error.flatten().fieldErrors,
    });
    return;
  }

  const po = await prisma.purchaseOrder.findFirst({
    where: { id: req.params.id, organizationId: req.user!.organizationId },
    include: { lines: true, goodsReceipts: { include: { lines: true } } },
  });

  if (!po) {
    res.status(404).json({ message: 'Purchase Order not found.' });
    return;
  }

  const { receiptNumber, receivedDate, notes, lines } = result.data;

  // Verify every purchaseOrderLineId belongs to this PO
  const validLineIds = new Set(po.lines.map((pl) => pl.id));
  for (const l of lines) {
    if (!validLineIds.has(l.purchaseOrderLineId)) {
      res.status(422).json({
        message: 'One or more goods receipt line items do not belong to this Purchase Order.',
      });
      return;
    }
  }

  const receipt = await prisma.goodsReceipt.create({
    data: {
      organizationId: req.user!.organizationId,
      purchaseOrderId: po.id,
      receiptNumber: receiptNumber.trim(),
      receivedDate: receivedDate ? new Date(receivedDate) : new Date(),
      notes: notes || null,
      lines: {
        create: lines.map((l) => ({
          purchaseOrderLineId: l.purchaseOrderLineId,
          quantityReceived: l.quantityReceived,
          notes: l.notes || null,
        })),
      },
    },
    include: { lines: true },
  });

  // Automatically update PO fulfillment status based on cumulative received quantities
  const allReceipts = [...po.goodsReceipts, receipt];
  const receivedByLine = new Map<string, number>();
  for (const gr of allReceipts) {
    for (const grLine of gr.lines) {
      receivedByLine.set(
        grLine.purchaseOrderLineId,
        (receivedByLine.get(grLine.purchaseOrderLineId) || 0) + grLine.quantityReceived
      );
    }
  }

  const totalReceivedAny = Array.from(receivedByLine.values()).some((qty) => qty > 0);
  const allLinesFulfilled =
    po.lines.length > 0 &&
    po.lines.every((pl) => (receivedByLine.get(pl.id) || 0) >= pl.quantity);

  const nextStatus = allLinesFulfilled
    ? 'fulfilled'
    : totalReceivedAny
    ? 'partially_fulfilled'
    : po.status;

  if (nextStatus !== po.status) {
    await prisma.purchaseOrder.update({
      where: { id: po.id },
      data: { status: nextStatus },
    });
  }

  res.status(201).json({
    message: 'Goods receipt recorded successfully.',
    goodsReceipt: receipt,
    purchaseOrderStatus: nextStatus,
  });
});

export default router;

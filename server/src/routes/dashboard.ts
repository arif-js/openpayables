import { Router, Response } from 'express';
import { prisma } from '../db';
import { authenticate } from '../middleware/auth';
import { AuthenticatedRequest } from '../types';

const router = Router();

// GET /api/dashboard/stats
router.get('/stats', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  const orgId = req.user!.organizationId;

  const [invoices, recentLogs, suppliersCount, poCount] = await Promise.all([
    prisma.invoice.findMany({
      where: { organizationId: orgId },
      select: { status: true, matchStatus: true, totalAmount: true },
    }),
    prisma.auditLog.findMany({
      where: { organizationId: orgId },
      include: { user: { select: { name: true, role: true } } },
      orderBy: { createdAt: 'desc' },
      take: 8,
    }),
    prisma.supplier.count({ where: { organizationId: orgId } }),
    prisma.purchaseOrder.count({ where: { organizationId: orgId } }),
  ]);

  let pendingCount = 0;
  let pendingAmount = 0;
  let approvedCount = 0;
  let approvedAmount = 0;
  let mismatchedCount = 0;
  let rejectedCount = 0;

  for (const inv of invoices) {
    const amt = inv.totalAmount ?? 0;

    if (
      inv.status === 'pending_approval' ||
      inv.status === 'processing' ||
      inv.status === 'needs_manual_entry'
    ) {
      pendingCount++;
      pendingAmount += amt;
    } else if (inv.status === 'approved') {
      approvedCount++;
      approvedAmount += amt;
    } else if (inv.status === 'rejected') {
      rejectedCount++;
    }

    if (inv.matchStatus === 'mismatched') {
      mismatchedCount++;
    }
  }

  res.json({
    metrics: {
      pendingCount,
      pendingAmount,
      approvedCount,
      approvedAmount,
      mismatchedCount,
      rejectedCount,
      totalInvoices: invoices.length,
      suppliersCount,
      poCount,
    },
    recentActivity: recentLogs,
  });
});

export default router;

import { prisma } from '../../db';

export class ApprovalEngine {
  /**
   * Evaluates organization rules and generates approval steps for an invoice.
   */
  async generateSteps(invoiceId: string): Promise<void> {
    const invoice = await prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: { organization: true },
    });

    if (!invoice) return;

    // Invalidate existing pending or partially-approved steps before regenerating the chain
    await prisma.approvalStep.deleteMany({
      where: { invoiceId, status: { in: ['pending', 'approved'] } },
    });

    const totalAmount = invoice.totalAmount ?? 0;

    // Only auto-seed default rules if the organization has zero rules (active or paused)
    const totalOrgRules = await prisma.approvalRule.count({
      where: { organizationId: invoice.organizationId },
    });

    if (totalOrgRules === 0) {
      await prisma.approvalRule.create({
        data: {
          organizationId: invoice.organizationId,
          name: 'Standard AP Signoff (Under $1,000)',
          minAmount: 0,
          maxAmount: 999.99,
          requiredRole: 'approver',
          stepOrder: 1,
        },
      });

      await prisma.approvalRule.create({
        data: {
          organizationId: invoice.organizationId,
          name: 'Executive Signoff ($1,000+)',
          minAmount: 1000,
          maxAmount: null,
          requiredRole: 'admin',
          stepOrder: 2,
        },
      });
    }

    // Fetch active organization approval rules
    const rules = await prisma.approvalRule.findMany({
      where: {
        organizationId: invoice.organizationId,
        isActive: true,
      },
      orderBy: { stepOrder: 'asc' },
    });

    // Filter rules matching invoice total amount
    const applicableRules = rules.filter((r) => {
      const minPass = totalAmount >= r.minAmount;
      const maxPass = r.maxAmount === null || totalAmount <= r.maxAmount;
      return minPass && maxPass;
    });

    // If no rule matches threshold, default to admin signoff
    if (applicableRules.length === 0) {
      await prisma.approvalStep.create({
        data: {
          organizationId: invoice.organizationId,
          invoiceId: invoice.id,
          assignedRole: 'admin',
          stepOrder: 1,
          status: 'pending',
        },
      });
    } else {
      for (const rule of applicableRules) {
        await prisma.approvalStep.create({
          data: {
            organizationId: invoice.organizationId,
            invoiceId: invoice.id,
            approvalRuleId: rule.id,
            assignedRole: rule.requiredRole,
            stepOrder: rule.stepOrder,
            status: 'pending',
          },
        });
      }
    }

    // Update invoice status
    await prisma.invoice.update({
      where: { id: invoice.id },
      data: { status: 'pending_approval' },
    });
  }

  /**
   * Approves the current pending step for an invoice.
   */
  async approveStep(invoiceId: string, userId: string, userRole: string, comment?: string): Promise<void> {
    const nextStep = await prisma.approvalStep.findFirst({
      where: { invoiceId, status: 'pending' },
      orderBy: { stepOrder: 'asc' },
    });

    if (!nextStep) {
      throw new Error('No pending approval step found for this invoice.');
    }

    // Check role eligibility (Admins can act on any step)
    if (userRole !== 'admin' && nextStep.assignedRole !== userRole) {
      throw new Error(`This step requires ${nextStep.assignedRole} authorization.`);
    }

    await prisma.approvalStep.update({
      where: { id: nextStep.id },
      data: {
        status: 'approved',
        actionedByUserId: userId,
        actionedAt: new Date(),
        comment: comment || 'Approved',
      },
    });

    // Audit log
    await prisma.auditLog.create({
      data: {
        organizationId: nextStep.organizationId,
        userId,
        auditableType: 'Invoice',
        auditableId: invoiceId,
        action: 'approved_step',
        newValues: JSON.stringify({ stepOrder: nextStep.stepOrder, comment }),
      },
    });

    // Check if remaining steps exist
    const remainingStep = await prisma.approvalStep.findFirst({
      where: { invoiceId, status: 'pending' },
    });

    if (!remainingStep) {
      // All steps approved!
      await prisma.invoice.update({
        where: { id: invoiceId },
        data: { status: 'approved' },
      });

      await prisma.auditLog.create({
        data: {
          organizationId: nextStep.organizationId,
          userId,
          auditableType: 'Invoice',
          auditableId: invoiceId,
          action: 'invoice_approved',
          newValues: JSON.stringify({ status: 'approved' }),
        },
      });
    }
  }

  /**
   * Rejects an invoice with a required reason.
   */
  async rejectStep(invoiceId: string, userId: string, userRole: string, comment: string): Promise<void> {
    const nextStep = await prisma.approvalStep.findFirst({
      where: { invoiceId, status: 'pending' },
      orderBy: { stepOrder: 'asc' },
    });

    if (!nextStep) {
      throw new Error('No pending approval step found for this invoice.');
    }

    if (userRole !== 'admin' && nextStep.assignedRole !== userRole) {
      throw new Error(`This step requires ${nextStep.assignedRole} authorization.`);
    }

    await prisma.approvalStep.update({
      where: { id: nextStep.id },
      data: {
        status: 'rejected',
        actionedByUserId: userId,
        actionedAt: new Date(),
        comment,
      },
    });

    await prisma.invoice.update({
      where: { id: invoiceId },
      data: { status: 'rejected' },
    });

    await prisma.auditLog.create({
      data: {
        organizationId: nextStep.organizationId,
        userId,
        auditableType: 'Invoice',
        auditableId: invoiceId,
        action: 'invoice_rejected',
        newValues: JSON.stringify({ comment }),
      },
    });
  }

  /**
   * Sends back an invoice for amendment (requires active pending step & authorized role).
   */
  async sendBackStep(
    invoiceId: string,
    userId: string,
    userRole: string,
    comment: string
  ): Promise<void> {
    const nextStep = await prisma.approvalStep.findFirst({
      where: { invoiceId, status: 'pending' },
      orderBy: { stepOrder: 'asc' },
    });

    if (!nextStep) {
      throw new Error('No pending approval step found for this invoice.');
    }

    if (userRole !== 'admin' && nextStep.assignedRole !== userRole) {
      throw new Error(`This step requires ${nextStep.assignedRole} authorization.`);
    }

    await prisma.approvalStep.updateMany({
      where: { invoiceId, status: { in: ['pending', 'approved'] } },
      data: {
        status: 'sent_back',
        actionedByUserId: userId,
        actionedAt: new Date(),
        comment,
      },
    });

    await prisma.invoice.update({
      where: { id: invoiceId },
      data: { status: 'needs_manual_entry' },
    });

    await prisma.auditLog.create({
      data: {
        organizationId: nextStep.organizationId,
        userId,
        auditableType: 'Invoice',
        auditableId: invoiceId,
        action: 'invoice_sent_back',
        newValues: JSON.stringify({ comment }),
      },
    });
  }
}

export const approvalEngine = new ApprovalEngine();

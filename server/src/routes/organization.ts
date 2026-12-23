import { Router, Response } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../db';
import { config } from '../config';
import { authenticate, requireRole } from '../middleware/auth';
import { AuthenticatedRequest } from '../types';

const router = Router();

const PROTECTED_DEMO_EMAILS = new Set([
  'admin@openpayables.local',
  'approver@openpayables.local',
  'member@openpayables.local',
]);

const updateOrgSchema = z.object({
  name: z.string().min(1).optional(),
  currency: z.string().length(3).optional(),
  settings: z
    .object({
      tolerance_amount: z.number().min(0).optional(),
      tolerance_percentage: z.number().min(0).max(100).optional(),
    })
    .optional(),
});

const createMemberSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  email: z.string().trim().toLowerCase().email('Valid email address is required'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  role: z.enum(['admin', 'approver', 'member']).default('member'),
});

const updateMemberRoleSchema = z.object({
  role: z.enum(['admin', 'approver', 'member']),
});

const approvalRuleFields = z.object({
  name: z.string().min(1, 'Rule name is required'),
  minAmount: z.number().min(0),
  maxAmount: z.number().positive().nullable().optional(),
  requiredRole: z.enum(['approver', 'admin']),
  stepOrder: z.number().int().min(1).max(10),
  isActive: z.boolean(),
});

const approvalRuleSchema = approvalRuleFields.extend({
  minAmount: approvalRuleFields.shape.minAmount.default(0),
  requiredRole: approvalRuleFields.shape.requiredRole.default('approver'),
  stepOrder: approvalRuleFields.shape.stepOrder.default(1),
  isActive: approvalRuleFields.shape.isActive.default(true),
});

// Updates have no defaults: zod 4 fills defaults in partial(), which would reset fields that were not sent.
const updateApprovalRuleSchema = approvalRuleFields.partial();

function formatOrgResponse(org: any) {
  let settings = { tolerance_amount: 1.0, tolerance_percentage: 1.0 };
  if (org.settings) {
    try {
      settings = typeof org.settings === 'string' ? JSON.parse(org.settings) : org.settings;
    } catch {
      // fallback
    }
  }

  return {
    id: org.id,
    name: org.name,
    currency: org.currency,
    settings,
    created_at: org.createdAt,
    updated_at: org.updatedAt,
  };
}

// GET /api/organization
router.get('/', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  const org = await prisma.organization.findUnique({
    where: { id: req.user!.organizationId },
  });

  if (!org) {
    res.status(404).json({ message: 'Organization not found.' });
    return;
  }

  res.json({
    organization: formatOrgResponse(org),
  });
});

// PUT /api/organization
router.put(
  '/',
  authenticate,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res: Response) => {
    const result = updateOrgSchema.safeParse(req.body);
    if (!result.success) {
      res.status(422).json({
        message: result.error.issues[0]?.message || 'Validation failed',
        errors: result.error.flatten().fieldErrors,
      });
      return;
    }

    const { name, currency, settings } = result.data;

    const currentOrg = await prisma.organization.findUnique({
      where: { id: req.user!.organizationId },
    });

    if (!currentOrg) {
      res.status(404).json({ message: 'Organization not found.' });
      return;
    }

    let mergedSettings = { tolerance_amount: 1.0, tolerance_percentage: 1.0 };
    if (currentOrg.settings) {
      try {
        mergedSettings = JSON.parse(currentOrg.settings);
      } catch {
        // fallback
      }
    }

    if (settings) {
      mergedSettings = { ...mergedSettings, ...settings };
    }

    const updatedOrg = await prisma.organization.update({
      where: { id: req.user!.organizationId },
      data: {
        name: name ?? currentOrg.name,
        currency: currency ? currency.toUpperCase() : currentOrg.currency,
        settings: JSON.stringify(mergedSettings),
      },
    });

    res.json({
      message: 'Organization updated successfully.',
      organization: formatOrgResponse(updatedOrg),
    });
  }
);

// ============================================================================
// Team Members & Role Management
// ============================================================================

// GET /api/organization/members
router.get('/members', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  const members = await prisma.user.findMany({
    where: { organizationId: req.user!.organizationId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'asc' },
  });

  res.json({ members });
});

// POST /api/organization/members
router.post(
  '/members',
  authenticate,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = createMemberSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({
        message: parsed.error.issues[0]?.message || 'Validation failed',
      });
      return;
    }

    const { name, email, password, role } = parsed.data;
    const normalizedEmail = email.trim().toLowerCase();

    const existing = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existing) {
      res.status(422).json({ message: 'A user with this email already exists.' });
      return;
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const member = await prisma.user.create({
      data: {
        organizationId: req.user!.organizationId,
        name: name.trim(),
        email: normalizedEmail,
        password: hashedPassword,
        role,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
      },
    });

    await prisma.auditLog.create({
      data: {
        organizationId: req.user!.organizationId,
        userId: req.user!.id,
        auditableType: 'User',
        auditableId: member.id,
        action: 'member_added',
        newValues: JSON.stringify({ email: member.email, role: member.role }),
      },
    });

    res.status(201).json({
      message: 'Team member added successfully.',
      member,
    });
  }
);

// PUT /api/organization/members/:id
router.put(
  '/members/:id',
  authenticate,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = updateMemberRoleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ message: 'Invalid role specified.' });
      return;
    }

    if (req.params.id === req.user!.id && parsed.data.role !== 'admin') {
      res.status(422).json({ message: 'You cannot demote your own Admin account.' });
      return;
    }

    const target = await prisma.user.findFirst({
      where: { id: req.params.id, organizationId: req.user!.organizationId },
    });

    if (!target) {
      res.status(404).json({ message: 'Team member not found.' });
      return;
    }

    if (config.isDemoMode && PROTECTED_DEMO_EMAILS.has(target.email)) {
      res.status(422).json({
        message:
          'Built-in demo accounts keep fixed roles in Demo Mode so 1-click sign-in stays intact. Add a custom member to test role changes.',
      });
      return;
    }

    const updated = await prisma.user.update({
      where: { id: target.id },
      data: { role: parsed.data.role },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
      },
    });

    await prisma.auditLog.create({
      data: {
        organizationId: req.user!.organizationId,
        userId: req.user!.id,
        auditableType: 'User',
        auditableId: updated.id,
        action: 'member_role_updated',
        oldValues: JSON.stringify({ role: target.role }),
        newValues: JSON.stringify({ role: updated.role }),
      },
    });

    res.json({ message: 'Member role updated.', member: updated });
  }
);

// DELETE /api/organization/members/:id
router.delete(
  '/members/:id',
  authenticate,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res: Response) => {
    if (req.params.id === req.user!.id) {
      res.status(422).json({ message: 'You cannot remove your own account.' });
      return;
    }

    const target = await prisma.user.findFirst({
      where: { id: req.params.id, organizationId: req.user!.organizationId },
    });

    if (!target) {
      res.status(404).json({ message: 'Team member not found.' });
      return;
    }

    if (config.isDemoMode && PROTECTED_DEMO_EMAILS.has(target.email)) {
      res.status(422).json({
        message:
          'Built-in demo accounts cannot be deleted in Demo Mode. Add a custom team member to test removal.',
      });
      return;
    }

    await prisma.approvalStep.updateMany({
      where: { actionedByUserId: target.id },
      data: { actionedByUserId: null },
    });
    await prisma.auditLog.updateMany({
      where: { userId: target.id },
      data: { userId: null },
    });
    await prisma.user.delete({ where: { id: target.id } });

    await prisma.auditLog.create({
      data: {
        organizationId: req.user!.organizationId,
        userId: req.user!.id,
        auditableType: 'User',
        auditableId: target.id,
        action: 'member_removed',
        oldValues: JSON.stringify({ email: target.email, role: target.role }),
      },
    });

    res.json({ message: 'Team member removed.' });
  }
);

// ============================================================================
// Approval Workflow Rules Management
// ============================================================================

async function ensureDefaultRulesForOrg(organizationId: string) {
  const count = await prisma.approvalRule.count({ where: { organizationId } });
  if (count === 0) {
    await prisma.approvalRule.create({
      data: {
        organizationId,
        name: 'Standard AP Signoff (Under $1,000)',
        minAmount: 0,
        maxAmount: 999.99,
        requiredRole: 'approver',
        stepOrder: 1,
        isActive: true,
      },
    });
    await prisma.approvalRule.create({
      data: {
        organizationId,
        name: 'Executive Signoff ($1,000+)',
        minAmount: 1000,
        maxAmount: null,
        requiredRole: 'admin',
        stepOrder: 2,
        isActive: true,
      },
    });
  }
}

// GET /api/organization/approval-rules
router.get('/approval-rules', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  await ensureDefaultRulesForOrg(req.user!.organizationId);

  const rules = await prisma.approvalRule.findMany({
    where: { organizationId: req.user!.organizationId },
    orderBy: [{ stepOrder: 'asc' }, { minAmount: 'asc' }],
  });

  res.json({ rules });
});

// POST /api/organization/approval-rules
router.post(
  '/approval-rules',
  authenticate,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = approvalRuleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({
        message: parsed.error.issues[0]?.message || 'Invalid approval rule configuration.',
      });
      return;
    }

    const { name, minAmount, maxAmount, requiredRole, stepOrder, isActive } = parsed.data;
    if (maxAmount !== null && maxAmount !== undefined && maxAmount < minAmount) {
      res.status(422).json({ message: 'Maximum amount must be greater than minimum amount.' });
      return;
    }

    const rule = await prisma.approvalRule.create({
      data: {
        organizationId: req.user!.organizationId,
        name: name.trim(),
        minAmount,
        maxAmount: maxAmount ?? null,
        requiredRole,
        stepOrder,
        isActive,
      },
    });

    await prisma.auditLog.create({
      data: {
        organizationId: req.user!.organizationId,
        userId: req.user!.id,
        auditableType: 'ApprovalRule',
        auditableId: rule.id,
        action: 'approval_rule_created',
        newValues: JSON.stringify({ name: rule.name, minAmount, maxAmount, requiredRole }),
      },
    });

    res.status(201).json({ message: 'Approval rule created.', rule });
  }
);

// PUT /api/organization/approval-rules/:id
router.put(
  '/approval-rules/:id',
  authenticate,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res: Response) => {
    const existing = await prisma.approvalRule.findFirst({
      where: { id: req.params.id, organizationId: req.user!.organizationId },
    });

    if (!existing) {
      res.status(404).json({ message: 'Approval rule not found.' });
      return;
    }

    const parsed = updateApprovalRuleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ message: 'Invalid approval rule fields.' });
      return;
    }

    const nextMin = parsed.data.minAmount ?? existing.minAmount;
    const nextMax =
      parsed.data.maxAmount === undefined ? existing.maxAmount : parsed.data.maxAmount;

    if (nextMax !== null && nextMax < nextMin) {
      res.status(422).json({ message: 'Maximum amount must be greater than minimum amount.' });
      return;
    }

    const updated = await prisma.approvalRule.update({
      where: { id: existing.id },
      data: {
        name: parsed.data.name?.trim() ?? existing.name,
        minAmount: nextMin,
        maxAmount: nextMax,
        requiredRole: parsed.data.requiredRole ?? existing.requiredRole,
        stepOrder: parsed.data.stepOrder ?? existing.stepOrder,
        isActive: parsed.data.isActive ?? existing.isActive,
      },
    });

    res.json({ message: 'Approval rule updated.', rule: updated });
  }
);

// DELETE /api/organization/approval-rules/:id
router.delete(
  '/approval-rules/:id',
  authenticate,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res: Response) => {
    const existing = await prisma.approvalRule.findFirst({
      where: { id: req.params.id, organizationId: req.user!.organizationId },
    });

    if (!existing) {
      res.status(404).json({ message: 'Approval rule not found.' });
      return;
    }

    await prisma.approvalStep.updateMany({
      where: { approvalRuleId: existing.id },
      data: { approvalRuleId: null },
    });
    await prisma.approvalRule.delete({ where: { id: existing.id } });

    res.json({ message: 'Approval rule deleted.' });
  }
);

export default router;

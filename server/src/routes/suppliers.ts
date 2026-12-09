import { Router, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../db';
import { authenticate } from '../middleware/auth';
import { AuthenticatedRequest } from '../types';

const router = Router();

const supplierSchema = z.object({
  name: z.string().min(1, 'Supplier name is required'),
  email: z.string().trim().toLowerCase().email().optional().or(z.literal('')),
  taxId: z.string().optional().or(z.literal('')),
  bankDetails: z.string().optional().or(z.literal('')),
  address: z.string().optional().or(z.literal('')),
});

// GET /api/suppliers
router.get('/', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  const suppliers = await prisma.supplier.findMany({
    where: { organizationId: req.user!.organizationId },
    include: {
      _count: {
        select: { purchaseOrders: true, invoices: true },
      },
    },
    orderBy: { name: 'asc' },
  });

  res.json({ suppliers });
});

// POST /api/suppliers
router.post('/', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  const result = supplierSchema.safeParse(req.body);
  if (!result.success) {
    res.status(422).json({
      message: result.error.errors[0]?.message || 'Validation failed',
      errors: result.error.flatten().fieldErrors,
    });
    return;
  }

  const { name, email, taxId, bankDetails, address } = result.data;

  const supplier = await prisma.supplier.create({
    data: {
      organizationId: req.user!.organizationId,
      name,
      email: email || null,
      taxId: taxId || null,
      bankDetails: bankDetails || null,
      address: address || null,
    },
  });

  res.status(201).json({
    message: 'Supplier created successfully.',
    supplier,
  });
});

// PUT /api/suppliers/:id
router.put('/:id', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  const result = supplierSchema.safeParse(req.body);
  if (!result.success) {
    res.status(422).json({
      message: result.error.errors[0]?.message || 'Validation failed',
      errors: result.error.flatten().fieldErrors,
    });
    return;
  }

  const supplier = await prisma.supplier.findFirst({
    where: { id: req.params.id, organizationId: req.user!.organizationId },
  });

  if (!supplier) {
    res.status(404).json({ message: 'Supplier not found.' });
    return;
  }

  const { name, email, taxId, bankDetails, address } = result.data;
  const updated = await prisma.supplier.update({
    where: { id: supplier.id },
    data: {
      name: name.trim(),
      email: email || null,
      taxId: taxId || null,
      bankDetails: bankDetails || null,
      address: address || null,
    },
  });

  res.json({
    message: 'Supplier updated successfully.',
    supplier: updated,
  });
});

export default router;

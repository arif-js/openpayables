import { Router, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { prisma } from '../db';
import { config } from '../config';
import { authenticate } from '../middleware/auth';
import { AuthenticatedRequest } from '../types';

const router = Router();

const registerSchema = z.object({
  organization_name: z.string().min(1, 'Organization name is required'),
  name: z.string().min(1, 'Name is required'),
  email: z.string().trim().toLowerCase().email('Invalid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  password_confirmation: z.string().min(8),
  currency: z.string().length(3).optional().default('USD'),
}).refine((data) => data.password === data.password_confirmation, {
  message: 'Passwords do not match',
  path: ['password_confirmation'],
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
});

function generateToken(user: { id: string; email: string; role: string }) {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role },
    config.jwtSecret,
    { expiresIn: '7d' }
  );
}

function formatUserResponse(user: any, organization: any) {
  let settings = { tolerance_amount: 1.0, tolerance_percentage: 1.0 };
  if (organization?.settings) {
    try {
      settings = typeof organization.settings === 'string'
        ? JSON.parse(organization.settings)
        : organization.settings;
    } catch {
      // fallback
    }
  }

  return {
    id: user.id,
    organization_id: user.organizationId,
    name: user.name,
    email: user.email,
    role: user.role,
    organization: organization
      ? {
          id: organization.id,
          name: organization.name,
          currency: organization.currency,
          settings,
          created_at: organization.createdAt,
          updated_at: organization.updatedAt,
        }
      : undefined,
    created_at: user.createdAt,
  };
}

// POST /api/auth/register
router.post('/register', async (req, res: Response) => {
  // Public Vercel playground is sample-only: no new organizations. Any
  // self-hosted instance (including DEMO_MODE=true) keeps registration.
  if (config.isEphemeralPublicDemo) {
    res.status(403).json({
      message:
        'This is a public demo with an ephemeral database. Registration is disabled — use a 1-click demo account instead.',
      errors: { email: ['Registration is disabled on the public demo.'] },
    });
    return;
  }

  const result = registerSchema.safeParse(req.body);
  if (!result.success) {
    res.status(422).json({
      message: result.error.issues[0]?.message || 'Validation failed',
      errors: result.error.flatten().fieldErrors,
    });
    return;
  }

  const { organization_name, name, email, password, currency } = result.data;
  const normalizedEmail = email.trim().toLowerCase();

  const existingUser = await prisma.user.findUnique({ where: { email: normalizedEmail } });
  if (existingUser) {
    res.status(422).json({
      message: 'The email has already been taken.',
      errors: { email: ['The email has already been taken.'] },
    });
    return;
  }

  const hashedPassword = await bcrypt.hash(password, 10);

  const defaultSettings = JSON.stringify({
    tolerance_amount: 1.0,
    tolerance_percentage: 1.0,
  });

  const organization = await prisma.organization.create({
    data: {
      name: organization_name.trim(),
      currency: currency.toUpperCase(),
      settings: defaultSettings,
    },
  });

  const user = await prisma.user.create({
    data: {
      organizationId: organization.id,
      name: name.trim(),
      email: normalizedEmail,
      password: hashedPassword,
      role: 'admin',
    },
  });

  const token = generateToken(user);

  res.status(201).json({
    message: 'Registration successful.',
    user: formatUserResponse(user, organization),
    token,
  });
});

// POST /api/auth/login
router.post('/login', async (req, res: Response) => {
  const result = loginSchema.safeParse(req.body);
  if (!result.success) {
    res.status(422).json({
      message: result.error.issues[0]?.message || 'Validation failed',
      errors: result.error.flatten().fieldErrors,
    });
    return;
  }

  const { email, password } = result.data;
  const normalizedEmail = email.trim().toLowerCase();

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    include: { organization: true },
  });

  if (!user || !(await bcrypt.compare(password, user.password))) {
    res.status(422).json({
      message: 'The provided credentials do not match our records.',
      errors: { email: ['The provided credentials do not match our records.'] },
    });
    return;
  }

  const token = generateToken(user);

  res.json({
    message: 'Login successful.',
    user: formatUserResponse(user, user.organization),
    token,
  });
});

// GET /api/auth/me
router.get('/me', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user!.id },
    include: { organization: true },
  });

  if (!user) {
    res.status(404).json({ message: 'User not found.' });
    return;
  }

  res.json({
    user: formatUserResponse(user, user.organization),
  });
});

// POST /api/auth/logout
router.post('/logout', authenticate, (_req, res: Response) => {
  res.json({ message: 'Logged out successfully.' });
});

export default router;

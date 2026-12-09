import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { prisma } from '../db';
import { rateLimit } from '../middleware/security';
import { processUploadedInvoiceBuffer } from './invoices';
import { ALLOWED_UPLOAD_MIMES, verifyMagicBytes } from '../services/fileValidation';

export { verifyMagicBytes };

const router = Router();

const INSECURE_WEBHOOK_PLACEHOLDERS = new Set([
  '',
  'default_openpayables_secret_change_in_production',
  'default_openpayables_webhook_secret',
  'replace_with_a_strong_webhook_secret',
  'change_me',
]);

const MAX_CLOCK_SKEW_SECONDS = 300; // 5 minutes replay window
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10MB

const inboundEmailSchema = z.object({
  organizationId: z.string().uuid('Valid organizationId UUID is required'),
  senderEmail: z.string().trim().toLowerCase().email().optional(),
  subject: z.string().optional(),
  attachment: z.object({
    fileName: z.string().min(1, 'Attachment fileName is required'),
    mimeType: z.enum(['application/pdf', 'image/png', 'image/jpeg', 'image/webp']),
    contentBase64: z.string().min(8, 'Base64 attachment content is required'),
  }),
});

export function computeWebhookSignature(
  secret: string,
  timestamp: string,
  rawBody: string
): string {
  return crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex');
}

const webhookLimiter = rateLimit({
  windowMs: 60_000,
  max: 30,
  message: 'Too many inbound webhook requests.',
});

// POST /api/webhooks/inbound-email
router.post('/inbound-email', webhookLimiter, async (req: Request, res: Response) => {
  const secret = (process.env.INBOUND_WEBHOOK_SECRET || '').trim();
  if (!secret || INSECURE_WEBHOOK_PLACEHOLDERS.has(secret)) {
    res.status(503).json({
      message:
        'Inbound email webhook is disabled until a strong INBOUND_WEBHOOK_SECRET is configured.',
    });
    return;
  }

  const timestampHeader = String(req.headers['x-openpayables-timestamp'] || '').trim();
  const signatureHeader = String(req.headers['x-openpayables-signature'] || '')
    .trim()
    .replace(/^sha256=/i, '');

  if (!timestampHeader || !signatureHeader) {
    res.status(401).json({
      message: 'Missing X-OpenPayables-Timestamp or X-OpenPayables-Signature header.',
    });
    return;
  }

  const tsNum = Number(timestampHeader);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(tsNum) || Math.abs(nowSec - tsNum) > MAX_CLOCK_SKEW_SECONDS) {
    res.status(401).json({
      message: 'Webhook timestamp expired or outside the 300-second replay window.',
    });
    return;
  }

  const rawBody =
    typeof (req as any).rawBody === 'string'
      ? (req as any).rawBody
      : JSON.stringify(req.body || {});

  const expectedHex = computeWebhookSignature(secret, timestampHeader, rawBody);

  const providedBuf = Buffer.from(signatureHeader, 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');

  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    res.status(401).json({ message: 'Invalid HMAC webhook signature.' });
    return;
  }

  const parsed = inboundEmailSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({
      message: parsed.error.errors[0]?.message || 'Invalid webhook payload.',
    });
    return;
  }

  const { organizationId, attachment } = parsed.data;

  if (!ALLOWED_UPLOAD_MIMES.has(attachment.mimeType)) {
    res.status(422).json({ message: 'Unsupported attachment MIME type.' });
    return;
  }

  const buffer = Buffer.from(attachment.contentBase64, 'base64');
  if (buffer.length === 0 || buffer.length > MAX_ATTACHMENT_BYTES) {
    res.status(422).json({ message: 'Decoded attachment exceeds 10MB limit or is empty.' });
    return;
  }

  if (!verifyMagicBytes(buffer, attachment.mimeType)) {
    res.status(422).json({
      message: 'Attachment magic bytes do not match declared MIME type.',
    });
    return;
  }

  const org = await prisma.organization.findUnique({ where: { id: organizationId } });
  if (!org) {
    res.status(404).json({ message: 'Target organization not found.' });
    return;
  }

  const { finalInvoice, matchResult, extraction } = await processUploadedInvoiceBuffer({
    organizationId: org.id,
    buffer,
    fileName: attachment.fileName,
    fileMime: attachment.mimeType,
    source: 'webhook',
  });

  res.status(201).json({
    message: 'Inbound email invoice ingested, extracted, and matched.',
    invoice: finalInvoice,
    matchResult,
    providerUsed: extraction.providerUsed,
  });
});

export default router;

import { Router, Response, Request } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { z } from 'zod';
import { prisma } from '../db';
import { MAX_LINE_ITEMS, TOO_MANY_LINE_ITEMS } from '../limits';
import { config } from '../config';
import { authenticate } from '../middleware/auth';
import { rateLimit } from '../middleware/security';
import { AuthenticatedRequest } from '../types';
import { invoiceExtractor } from '../services/ai/extractor';
import { ByokProviderPreset, ImageAttachmentInput, RuntimeAiOptions } from '../services/ai/types';
import { matchingEngine } from '../services/matching/matchingEngine';
import { approvalEngine } from '../services/approval/approvalEngine';
import {
  buildSampleInvoicePdfBuffer,
  renderStoredInvoicePdfBuffer,
  SampleInvoiceKind,
} from '../services/samplePdfGenerator';
import {
  ALLOWED_UPLOAD_EXTS,
  ALLOWED_UPLOAD_MIMES,
  verifyMagicBytes,
} from '../services/fileValidation';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_UPLOAD_MIMES.has(file.mimetype) || !ALLOWED_UPLOAD_EXTS.has(ext)) {
      cb(new Error('Unsupported file type. Only PDF, PNG, JPG, and WEBP documents are allowed.'));
      return;
    }
    cb(null, true);
  },
});

const uploadLimiter = rateLimit({
  windowMs: 60_000,
  max: 20,
  message: 'Upload rate limit reached. Please wait a minute before uploading more invoices.',
});

function readRuntimeAiHeaders(req: Request): RuntimeAiOptions {
  const rawPreset = String(req.headers['x-ai-provider'] || '').trim().toLowerCase();
  const validPresets = new Set<ByokProviderPreset>([
    'demo',
    'server_default',
    'gemini',
    'openai',
    'groq',
    'deepseek',
    'openrouter',
  ]);
  const providerPreset = validPresets.has(rawPreset as ByokProviderPreset)
    ? (rawPreset as ByokProviderPreset)
    : undefined;

  const apiKey =
    typeof req.headers['x-ai-api-key'] === 'string' ? req.headers['x-ai-api-key'].trim() : undefined;
  const model =
    typeof req.headers['x-ai-model'] === 'string' ? req.headers['x-ai-model'].trim() : undefined;

  return { providerPreset, apiKey, model };
}

function extractFallbackPdfStrings(buffer: Buffer, fileName: string): string {
  // Lightweight pure-JS literal PDF text fallback if native canvas/pdfjs is unavailable
  const latin = buffer.toString('latin1');
  const matches = latin.match(/\(([^()\\]{2,120})\)/g);
  if (matches && matches.length > 0) {
    const cleaned = matches
      .map((m) => m.slice(1, -1).replace(/[^\x20-\x7E]/g, ' ').trim())
      .filter((s) => s.length >= 2);
    if (cleaned.length > 0) {
      return cleaned.join('\n');
    }
  }
  return `Invoice Document: ${fileName}`;
}

async function parsePdfTextFromBuffer(buffer: Buffer, fileName: string): Promise<string> {
  let parser: any = null;
  try {
    // Lazy-loaded so Express boot never depends on @napi-rs/canvas native binary
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { PDFParse } = require('pdf-parse');
    parser = new PDFParse({ data: buffer });
    const parsed = await parser.getText();
    return parsed.text || extractFallbackPdfStrings(buffer, fileName);
  } catch (err: any) {
    console.warn('PDF parsing warning, proceeding with pure-JS fallback:', err.message);
    return extractFallbackPdfStrings(buffer, fileName);
  } finally {
    if (parser && typeof parser.destroy === 'function') {
      await parser.destroy().catch(() => undefined);
    }
  }
}

const SERVER_ROOT_DIR = path.resolve(__dirname, '..', '..');

function getUploadStorageDir(): string {
  return config.isVercel
    ? path.join(os.tmpdir(), 'openpayables-uploads')
    : path.join(SERVER_ROOT_DIR, 'uploads');
}

function persistUploadBuffer(buffer: Buffer, originalName: string): string | null {
  try {
    const uploadDir = getUploadStorageDir();
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    const ext = path.extname(originalName).toLowerCase();
    const safeExt = ALLOWED_UPLOAD_EXTS.has(ext) ? ext : '.pdf';
    const storedName = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}${safeExt}`;
    const fullPath = path.join(uploadDir, storedName);
    fs.writeFileSync(fullPath, buffer);
    return storedName;
  } catch {
    return null;
  }
}

function resolveStoredFileBuffer(filePathValue?: string | null): Buffer | null {
  if (!filePathValue) return null;
  const baseName = path.basename(filePathValue);
  const candidates = [
    path.join(getUploadStorageDir(), baseName),
    path.join(SERVER_ROOT_DIR, 'uploads', baseName),
    path.join(SERVER_ROOT_DIR, 'uploads', 'samples', baseName),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      try {
        return fs.readFileSync(candidate);
      } catch {
        // ignore
      }
    }
  }
  return null;
}

export async function processUploadedInvoiceBuffer(params: {
  organizationId: string;
  buffer: Buffer;
  fileName: string;
  fileMime: string;
  runtimeAi?: RuntimeAiOptions;
  source?: 'upload' | 'webhook';
  userId?: string;
}) {
  const {
    organizationId,
    buffer,
    fileName,
    fileMime,
    runtimeAi,
    source = 'upload',
    userId,
  } = params;

  const isPdf = fileMime === 'application/pdf' || fileName.toLowerCase().endsWith('.pdf');
  const isImage = fileMime.startsWith('image/');

  const rawText = isPdf
    ? await parsePdfTextFromBuffer(buffer, fileName)
    : `Scanned Invoice Image: ${fileName}`;

  const imageInput: ImageAttachmentInput | undefined = isImage
    ? { mimeType: fileMime, base64: buffer.toString('base64') }
    : undefined;

  const storedFileName = persistUploadBuffer(buffer, fileName);

  // 1. AI Extraction (Text for PDFs, Multimodal Vision for Scanned Images)
  const startTime = Date.now();
  const extraction = await invoiceExtractor.extract(rawText, fileName, runtimeAi, imageInput);
  const latencyMs = Date.now() - startTime;

  // 2. Identify or auto-create supplier
  let supplierId: string | undefined;
  if (extraction.supplierName) {
    let supplier = await prisma.supplier.findFirst({
      where: {
        organizationId,
        name: { equals: extraction.supplierName },
      },
    });

    if (!supplier) {
      supplier = await prisma.supplier.create({
        data: {
          organizationId,
          name: extraction.supplierName,
        },
      });
    }
    supplierId = supplier.id;
  }

  // 2b. Identify linked PO from AI-extracted poNumber if present
  let purchaseOrderId: string | null = null;
  if (extraction.poNumber) {
    const matchedPo = await prisma.purchaseOrder.findFirst({
      where: {
        organizationId,
        poNumber: extraction.poNumber.trim(),
      },
      select: { id: true },
    });
    if (matchedPo) {
      purchaseOrderId = matchedPo.id;
    }
  }

  // 3. Persist Invoice Record
  const invoice = await prisma.invoice.create({
    data: {
      organizationId,
      supplierId: supplierId || null,
      purchaseOrderId,
      invoiceNumber: extraction.invoiceNumber || `INV-${Date.now().toString().slice(-6)}`,
      issueDate:
        extraction.issueDate && !isNaN(Date.parse(extraction.issueDate))
          ? new Date(extraction.issueDate)
          : new Date(),
      dueDate:
        extraction.dueDate && !isNaN(Date.parse(extraction.dueDate))
          ? new Date(extraction.dueDate)
          : null,
      currency: extraction.currency || 'USD',
      subtotal: extraction.subtotal ?? extraction.totalAmount ?? 0,
      taxAmount: extraction.taxAmount ?? 0,
      totalAmount: extraction.totalAmount ?? 0,
      rawText:
        isImage && extraction.rawResponse
          ? `[Multimodal Vision Extracted]\nSupplier: ${extraction.supplierName || 'N/A'}\nInvoice #: ${extraction.invoiceNumber || 'N/A'}\nTotal: ${extraction.totalAmount ?? 0}`
          : rawText,
      filePath: storedFileName ? `/uploads/${storedFileName}` : null,
      fileName,
      fileMime,
      source,
      status: 'processing',
      lines: {
        create: extraction.lineItems.map((line, idx) => ({
          lineNumber: line.lineNumber || idx + 1,
          description: line.description,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          totalAmount: line.totalAmount,
        })),
      },
    },
  });

  // Record extraction run metadata (never stores API keys)
  await prisma.extractionRun.create({
    data: {
      organizationId,
      invoiceId: invoice.id,
      provider: extraction.providerUsed || 'demo',
      rawResponse: extraction.rawResponse || null,
      extractedJson: JSON.stringify({
        ...extraction,
        rawResponse: undefined,
      }),
      confidenceScore: extraction.confidenceScore,
      status: 'success',
      latencyMs,
    },
  });

  // Record intake audit log
  await prisma.auditLog.create({
    data: {
      organizationId,
      userId: userId || null,
      auditableType: 'Invoice',
      auditableId: invoice.id,
      action: source === 'webhook' ? 'webhook_ingested' : 'invoice_uploaded',
      newValues: JSON.stringify({
        invoiceNumber: invoice.invoiceNumber,
        totalAmount: invoice.totalAmount,
        source,
      }),
    },
  });

  // 4. Run Matching Engine (2-Way & 3-Way Match)
  const matchResult = await matchingEngine.runMatch(invoice.id);

  // 5. Generate Approval Workflow Steps
  await approvalEngine.generateSteps(invoice.id);

  const finalInvoice = await prisma.invoice.findUnique({
    where: { id: invoice.id },
    include: {
      supplier: true,
      purchaseOrder: true,
      lines: true,
      approvalSteps: true,
      extractionRuns: { orderBy: { createdAt: 'desc' }, take: 1 },
    },
  });

  return { finalInvoice, matchResult, extraction };
}

function sanitizeCsvCell(value: string): string {
  const escaped = value.replace(/"/g, '""');
  if (/^[=+\-@\t\r]/.test(escaped)) {
    return `"'${escaped}"`;
  }
  return `"${escaped}"`;
}

// GET /api/invoices/export/csv
router.get('/export/csv', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  const invoices = await prisma.invoice.findMany({
    where: {
      organizationId: req.user!.organizationId,
      status: 'approved',
    },
    include: { supplier: true, purchaseOrder: true },
    orderBy: { createdAt: 'desc' },
  });

  const headers = [
    'Invoice Number',
    'Supplier',
    'PO Number',
    'Issue Date',
    'Currency',
    'Total Amount',
    'Status',
    'Match Status',
  ];
  const rows = invoices.map((inv) => [
    sanitizeCsvCell(inv.invoiceNumber || ''),
    sanitizeCsvCell(inv.supplier?.name || ''),
    sanitizeCsvCell(inv.purchaseOrder?.poNumber || ''),
    sanitizeCsvCell(inv.issueDate ? inv.issueDate.toISOString().split('T')[0] : ''),
    sanitizeCsvCell(inv.currency),
    (inv.totalAmount ?? 0).toFixed(2),
    sanitizeCsvCell(inv.status),
    sanitizeCsvCell(inv.matchStatus),
  ]);

  const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="approved_invoices_${Date.now()}.csv"`
  );
  res.status(200).send(csvContent);
});

// GET /api/invoices
router.get('/', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  const { status, matchStatus } = req.query;

  const where: any = { organizationId: req.user!.organizationId };
  if (status) where.status = String(status);
  if (matchStatus) where.matchStatus = String(matchStatus);

  const invoices = await prisma.invoice.findMany({
    where,
    include: {
      supplier: true,
      purchaseOrder: true,
      lines: true,
      approvalSteps: {
        include: { actionedByUser: { select: { id: true, name: true, role: true } } },
        orderBy: { stepOrder: 'asc' },
      },
      extractionRuns: { orderBy: { createdAt: 'desc' }, take: 1 },
    },
    orderBy: { createdAt: 'desc' },
  });

  res.json({ invoices });
});

// GET /api/invoices/:id/document — Authenticated PDF / Image preview stream
router.get('/:id/document', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  const invoice = await prisma.invoice.findFirst({
    where: { id: req.params.id, organizationId: req.user!.organizationId },
    include: {
      supplier: true,
      purchaseOrder: true,
      lines: true,
    },
  });

  if (!invoice) {
    res.status(404).json({ message: 'Invoice not found.' });
    return;
  }

  res.setHeader('X-Content-Type-Options', 'nosniff');

  const storedBuffer = resolveStoredFileBuffer(invoice.filePath);
  if (storedBuffer) {
    const mime =
      invoice.fileMime && ALLOWED_UPLOAD_MIMES.has(invoice.fileMime)
        ? invoice.fileMime
        : 'application/pdf';
    res.setHeader('Content-Type', mime);
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${(invoice.fileName || 'invoice.pdf').replace(/[^a-zA-Z0-9._-]/g, '_')}"`
    );
    res.send(storedBuffer);
    return;
  }

  // Fallback: Render crisp PDF preview dynamically from stored invoice record
  const generatedPdf = await renderStoredInvoicePdfBuffer({
    invoiceNumber: invoice.invoiceNumber,
    supplierName: invoice.supplier?.name,
    poNumber: invoice.purchaseOrder?.poNumber,
    issueDate: invoice.issueDate,
    dueDate: invoice.dueDate,
    currency: invoice.currency,
    subtotal: invoice.subtotal,
    taxAmount: invoice.taxAmount,
    totalAmount: invoice.totalAmount,
    lines: invoice.lines,
  });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${invoice.invoiceNumber || 'invoice'}.pdf"`);
  res.send(generatedPdf);
});

// GET /api/invoices/:id
router.get('/:id', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  const invoice = await prisma.invoice.findFirst({
    where: { id: req.params.id, organizationId: req.user!.organizationId },
    include: {
      supplier: true,
      purchaseOrder: {
        include: {
          lines: true,
          goodsReceipts: { include: { lines: true } },
        },
      },
      lines: true,
      approvalSteps: {
        include: { actionedByUser: { select: { id: true, name: true, role: true } } },
        orderBy: { stepOrder: 'asc' },
      },
      extractionRuns: { orderBy: { createdAt: 'desc' }, take: 1 },
    },
  });

  if (!invoice) {
    res.status(404).json({ message: 'Invoice not found.' });
    return;
  }

  res.json({ invoice });
});

// POST /api/invoices/upload
router.post(
  '/upload',
  authenticate,
  uploadLimiter,
  (req, res, next) => {
    upload.single('invoice')(req, res, (err: any) => {
      if (err) {
        res.status(422).json({ message: err.message || 'File upload validation failed.' });
        return;
      }
      next();
    });
  },
  async (req: AuthenticatedRequest, res: Response) => {
    // Public Vercel playground is sample-only: block raw file uploads to keep
    // the shared ephemeral environment clean and prevent bandwidth abuse.
    // Any self-hosted instance (including DEMO_MODE=true) keeps uploads.
    if (config.isEphemeralPublicDemo) {
      res.status(403).json({
        message:
          'This is a public demo. Direct file upload is disabled — use the 1-Click Sample PDFs instead.',
      });
      return;
    }

    if (!req.file) {
      res.status(422).json({ message: 'No invoice document uploaded.' });
      return;
    }

    if (!verifyMagicBytes(req.file.buffer, req.file.mimetype)) {
      res.status(422).json({
        message: 'Uploaded file content does not match its declared PDF/image format.',
      });
      return;
    }

    const runtimeAi = readRuntimeAiHeaders(req);
    const { finalInvoice, matchResult, extraction } = await processUploadedInvoiceBuffer({
      organizationId: req.user!.organizationId,
      buffer: req.file.buffer,
      fileName: req.file.originalname,
      fileMime: req.file.mimetype,
      runtimeAi,
      source: 'upload',
      userId: req.user!.id,
    });

    res.status(201).json({
      message: 'Invoice processed, matched, and routed for approval successfully.',
      invoice: finalInvoice,
      matchResult,
      providerUsed: extraction.providerUsed,
    });
  }
);

const sampleUploadSchema = z.object({
  sampleType: z.enum(['clean_match', 'quantity_mismatch', 'duplicate']),
});

const updateInvoiceSchema = z.object({
  invoiceNumber: z.string().trim().min(1, 'Invoice number cannot be empty').optional(),
  supplierId: z.string().optional().nullable(),
  purchaseOrderId: z.string().optional().nullable(),
  issueDate: z.string().optional().nullable(),
  dueDate: z.string().optional().nullable(),
  taxAmount: z.number().min(0, 'Tax amount cannot be negative').finite().optional(),
  totalAmount: z.number().min(0, 'Total amount cannot be negative').finite().optional(),
  lines: z
    .array(
      z.object({
        lineNumber: z.number().int().positive().optional(),
        description: z.string().trim().min(1, 'Line description is required'),
        quantity: z.number().positive('Line quantity must be greater than zero').finite(),
        unitPrice: z.number().min(0, 'Line unit price cannot be negative').finite(),
      })
    )
    .min(1, 'At least one line item is required')
    .max(MAX_LINE_ITEMS, TOO_MANY_LINE_ITEMS)
    .optional(),
});

// POST /api/invoices/upload-sample — 1-click live demo PDF generation & extraction
router.post(
  '/upload-sample',
  authenticate,
  uploadLimiter,
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = sampleUploadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ message: 'Invalid sample invoice type.' });
      return;
    }

    const { buffer, fileName } = await buildSampleInvoicePdfBuffer(
      parsed.data.sampleType as SampleInvoiceKind
    );
    const runtimeAi = readRuntimeAiHeaders(req);

    const { finalInvoice, matchResult, extraction } = await processUploadedInvoiceBuffer({
      organizationId: req.user!.organizationId,
      buffer,
      fileName,
      fileMime: 'application/pdf',
      runtimeAi,
      source: 'upload',
      userId: req.user!.id,
    });

    res.status(201).json({
      message: 'Sample invoice generated, extracted, and matched successfully.',
      invoice: finalInvoice,
      matchResult,
      providerUsed: extraction.providerUsed,
    });
  }
);

// PUT /api/invoices/:id (Manual Correction / Revision)
router.put('/:id', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  const invoice = await prisma.invoice.findFirst({
    where: { id: req.params.id, organizationId: req.user!.organizationId },
    include: { lines: true },
  });

  if (!invoice) {
    res.status(404).json({ message: 'Invoice not found.' });
    return;
  }

  // Financial Immutability: Prevent modification if approved
  if (invoice.status === 'approved') {
    res.status(422).json({ message: 'Approved invoices are locked and cannot be modified.' });
    return;
  }

  const parsedBody = updateInvoiceSchema.safeParse(req.body);
  if (!parsedBody.success) {
    res.status(422).json({
      message: parsedBody.error.issues[0]?.message || 'Invalid invoice revision payload.',
    });
    return;
  }

  const {
    invoiceNumber,
    supplierId,
    purchaseOrderId,
    issueDate,
    dueDate,
    taxAmount,
    totalAmount,
    lines,
  } = parsedBody.data;

  // Verify cross-tenant references if supplierId or purchaseOrderId provided
  if (supplierId) {
    const sup = await prisma.supplier.findFirst({
      where: { id: supplierId, organizationId: req.user!.organizationId },
    });
    if (!sup) {
      res.status(422).json({ message: 'Selected supplier does not belong to this organization.' });
      return;
    }
  }

  if (purchaseOrderId) {
    const po = await prisma.purchaseOrder.findFirst({
      where: { id: purchaseOrderId, organizationId: req.user!.organizationId },
    });
    if (!po) {
      res.status(422).json({ message: 'Selected PO does not belong to this organization.' });
      return;
    }
  }

  let computedSubtotal = invoice.subtotal ?? 0;
  if (Array.isArray(lines)) {
    computedSubtotal = lines.reduce(
      (acc: number, l: any) => acc + (Number(l.quantity) || 0) * (Number(l.unitPrice) || 0),
      0
    );
  }

  const nextTax = taxAmount !== undefined ? Number(taxAmount) : invoice.taxAmount ?? 0;
  const nextTotal =
    totalAmount !== undefined
      ? Number(totalAmount)
      : Array.isArray(lines)
      ? computedSubtotal + nextTax
      : invoice.totalAmount;

  const oldSnapshot = {
    invoiceNumber: invoice.invoiceNumber,
    supplierId: invoice.supplierId,
    purchaseOrderId: invoice.purchaseOrderId,
    totalAmount: invoice.totalAmount,
    lineCount: invoice.lines.length,
  };

  await prisma.invoice.update({
    where: { id: invoice.id },
    data: {
      invoiceNumber: invoiceNumber !== undefined ? String(invoiceNumber) : invoice.invoiceNumber,
      supplierId: supplierId === '' ? null : supplierId ?? invoice.supplierId,
      purchaseOrderId:
        purchaseOrderId === '' ? null : purchaseOrderId ?? invoice.purchaseOrderId,
      issueDate:
        issueDate && !isNaN(Date.parse(issueDate)) ? new Date(issueDate) : invoice.issueDate,
      dueDate:
        dueDate === ''
          ? null
          : dueDate && !isNaN(Date.parse(dueDate))
          ? new Date(dueDate)
          : invoice.dueDate,
      subtotal: computedSubtotal,
      taxAmount: nextTax,
      totalAmount: nextTotal,
      status: 'processing',
    },
  });

  if (Array.isArray(lines)) {
    await prisma.invoiceLine.deleteMany({ where: { invoiceId: invoice.id } });
    await prisma.invoiceLine.createMany({
      data: lines.map((l: any, idx: number) => ({
        invoiceId: invoice.id,
        lineNumber: l.lineNumber || idx + 1,
        description: String(l.description || 'Item'),
        quantity: Number(l.quantity) || 1,
        unitPrice: Number(l.unitPrice) || 0,
        totalAmount: (Number(l.quantity) || 1) * (Number(l.unitPrice) || 0),
      })),
    });
  }

  await prisma.auditLog.create({
    data: {
      organizationId: req.user!.organizationId,
      userId: req.user!.id,
      auditableType: 'Invoice',
      auditableId: invoice.id,
      action: 'manual_revision',
      oldValues: JSON.stringify(oldSnapshot),
      newValues: JSON.stringify({
        invoiceNumber: invoiceNumber ?? invoice.invoiceNumber,
        supplierId: supplierId ?? invoice.supplierId,
        purchaseOrderId: purchaseOrderId ?? invoice.purchaseOrderId,
        totalAmount: nextTotal,
      }),
    },
  });

  await matchingEngine.runMatch(invoice.id);
  await approvalEngine.generateSteps(invoice.id);

  const updatedInvoice = await prisma.invoice.findUnique({
    where: { id: invoice.id },
    include: {
      supplier: true,
      purchaseOrder: {
        include: {
          lines: true,
          goodsReceipts: { include: { lines: true } },
        },
      },
      lines: true,
      approvalSteps: {
        include: { actionedByUser: { select: { id: true, name: true, role: true } } },
        orderBy: { stepOrder: 'asc' },
      },
      extractionRuns: { orderBy: { createdAt: 'desc' }, take: 1 },
    },
  });

  res.json({
    message: 'Invoice revised, re-matched, and approval chain reset.',
    invoice: updatedInvoice,
  });
});

// POST /api/invoices/:id/approve
router.post('/:id/approve', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const owned = await prisma.invoice.findFirst({
      where: { id: req.params.id, organizationId: req.user!.organizationId },
      select: { id: true },
    });
    if (!owned) {
      res.status(404).json({ message: 'Invoice not found.' });
      return;
    }

    await approvalEngine.approveStep(
      owned.id,
      req.user!.id,
      req.user!.role,
      req.body.comment
    );

    const invoice = await prisma.invoice.findFirst({
      where: { id: owned.id, organizationId: req.user!.organizationId },
      include: { approvalSteps: true },
    });

    res.json({ message: 'Invoice step approved successfully.', invoice });
  } catch (err: any) {
    res.status(422).json({ message: err.message });
  }
});

// POST /api/invoices/:id/reject
router.post('/:id/reject', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const owned = await prisma.invoice.findFirst({
      where: { id: req.params.id, organizationId: req.user!.organizationId },
      select: { id: true },
    });
    if (!owned) {
      res.status(404).json({ message: 'Invoice not found.' });
      return;
    }

    const comment = typeof req.body?.comment === 'string' ? req.body.comment.trim() : '';
    if (!comment) {
      res.status(422).json({ message: 'A rejection reason comment is required.' });
      return;
    }

    await approvalEngine.rejectStep(
      owned.id,
      req.user!.id,
      req.user!.role,
      comment
    );

    const invoice = await prisma.invoice.findFirst({
      where: { id: owned.id, organizationId: req.user!.organizationId },
      include: { approvalSteps: true },
    });

    res.json({ message: 'Invoice rejected.', invoice });
  } catch (err: any) {
    res.status(422).json({ message: err.message });
  }
});

// POST /api/invoices/:id/send-back
router.post('/:id/send-back', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const owned = await prisma.invoice.findFirst({
      where: { id: req.params.id, organizationId: req.user!.organizationId },
      select: { id: true },
    });
    if (!owned) {
      res.status(404).json({ message: 'Invoice not found.' });
      return;
    }

    await approvalEngine.sendBackStep(
      owned.id,
      req.user!.id,
      req.user!.role,
      req.body.comment || 'Sent back for manual review'
    );

    const invoice = await prisma.invoice.findFirst({
      where: { id: owned.id, organizationId: req.user!.organizationId },
      include: { approvalSteps: true },
    });

    res.json({ message: 'Invoice sent back for revision.', invoice });
  } catch (err: any) {
    res.status(422).json({ message: err.message });
  }
});

export default router;

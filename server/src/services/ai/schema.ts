import { z } from 'zod';

const optionalStringFromNullable = z
  .preprocess(
    (v) => (v === null || v === undefined ? undefined : String(v).trim()),
    z.string().optional()
  )
  .transform((v) => (v && v.length > 0 ? v : undefined));

const coerceFiniteNumber = (fallback?: number) =>
  z.preprocess((v) => {
    if (v === null || v === undefined || v === '') return fallback;
    if (typeof v === 'string') {
      const cleaned = v.replace(/[$,\s]/g, '');
      const parsed = Number(cleaned);
      return Number.isFinite(parsed) ? parsed : v;
    }
    return v;
  }, z.number().finite());

export const extractedLineItemSchema = z.object({
  lineNumber: z
    .preprocess((v) => (v === null || v === undefined || v === '' ? undefined : Number(v)), z.number().int().positive().optional()),
  description: z
    .preprocess((v) => (v === null || v === undefined || String(v).trim() === '' ? 'Invoice Item' : String(v).trim()), z.string().min(1)),
  quantity: coerceFiniteNumber(1).pipe(z.number().positive('Quantity must be greater than zero')),
  unitPrice: coerceFiniteNumber(0).pipe(z.number().nonnegative('Unit price must be non-negative')),
  totalAmount: coerceFiniteNumber(0).pipe(z.number().nonnegative('Line total must be non-negative')),
});

export const invoiceExtractionSchema = z.object({
  supplierName: optionalStringFromNullable,
  invoiceNumber: optionalStringFromNullable,
  poNumber: optionalStringFromNullable,
  issueDate: optionalStringFromNullable,
  dueDate: optionalStringFromNullable,
  currency: z
    .preprocess(
      (v) =>
        typeof v === 'string' && v.trim().length === 3
          ? v.trim().toUpperCase()
          : 'USD',
      z.string().length(3)
    )
    .default('USD'),
  subtotal: z
    .preprocess((v) => {
      if (v === null || v === undefined || v === '') return undefined;
      const n = typeof v === 'string' ? Number(v.replace(/[$,\s]/g, '')) : Number(v);
      return Number.isFinite(n) ? n : undefined;
    }, z.number().nonnegative().optional()),
  taxAmount: coerceFiniteNumber(0).pipe(z.number().nonnegative()).default(0),
  totalAmount: coerceFiniteNumber(0).pipe(z.number().nonnegative('Total amount must be non-negative')),
  lineItems: z
    .preprocess((v) => (Array.isArray(v) ? v : []), z.array(extractedLineItemSchema))
    .default([]),
  confidenceScore: z
    .preprocess((v) => {
      if (v === null || v === undefined || v === '') return 0.85;
      const n = Number(v);
      return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0.85;
    }, z.number().min(0).max(1))
    .default(0.85),
  confidenceNote: optionalStringFromNullable,
});

import PDFDocument from 'pdfkit';

export type SampleInvoiceKind = 'clean_match' | 'quantity_mismatch' | 'duplicate';

interface SamplePdfSpec {
  fileName: string;
  supplier: string;
  taxId: string;
  invoiceNumber: string;
  poNumber: string;
  date: string;
  dueDate: string;
  lineItems: Array<{ description: string; qty: number; price: number; total: number }>;
  subtotal: number;
  tax: number;
  total: number;
  notes?: string;
}

export const SAMPLE_INVOICE_SPECS: Record<SampleInvoiceKind, SamplePdfSpec> = {
  clean_match: {
    fileName: 'sample_clean_match.pdf',
    supplier: 'Apex Office Solutions',
    taxId: 'US-EIN-992120',
    invoiceNumber: `INV-2026-${Math.floor(100 + Math.random() * 899)}`,
    poNumber: 'PO-2026-001',
    date: '2026-11-01',
    dueDate: '2026-12-01',
    lineItems: [
      { description: 'Ergonomic Executive Desk Chairs', qty: 4, price: 300.0, total: 1200.0 },
    ],
    subtotal: 1200.0,
    tax: 120.0,
    total: 1320.0,
    notes: 'Reference PO-2026-001. All 4 chairs delivered and verified in Goods Receipt GR-2026-001.',
  },
  quantity_mismatch: {
    fileName: 'sample_quantity_mismatch.pdf',
    supplier: 'Industrial Steel Corp',
    taxId: 'US-EIN-554199',
    invoiceNumber: 'INV-2026-002-REV',
    poNumber: 'PO-2026-002',
    date: '2026-11-03',
    dueDate: '2026-12-03',
    lineItems: [
      { description: 'High-Tensile Steel Bolts (M12)', qty: 15, price: 100.0, total: 1500.0 },
    ],
    subtotal: 1500.0,
    tax: 150.0,
    total: 1650.0,
    notes: 'Notice: Billed for 15 units, while PO-2026-002 authorized 10 units.',
  },
  duplicate: {
    fileName: 'sample_duplicate.pdf',
    supplier: 'Apex Office Solutions',
    taxId: 'US-EIN-992120',
    invoiceNumber: 'INV-2026-001',
    poNumber: 'PO-2026-001',
    date: '2026-11-05',
    dueDate: '2026-12-05',
    lineItems: [
      { description: 'Ergonomic Executive Desk Chairs', qty: 4, price: 300.0, total: 1200.0 },
    ],
    subtotal: 1200.0,
    tax: 120.0,
    total: 1320.0,
    notes: 'Resubmission of INV-2026-001 for Apex Office Solutions.',
  },
};

export function buildSampleInvoicePdfBuffer(kind: SampleInvoiceKind): Promise<{
  buffer: Buffer;
  fileName: string;
}> {
  const baseSpec = SAMPLE_INVOICE_SPECS[kind];
  const data: SamplePdfSpec =
    kind === 'clean_match'
      ? { ...baseSpec, invoiceNumber: `INV-2026-${Math.floor(100 + Math.random() * 899)}` }
      : kind === 'quantity_mismatch'
      ? { ...baseSpec, invoiceNumber: `INV-2026-MM-${Math.floor(100 + Math.random() * 899)}` }
      : baseSpec;

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50 });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve({ buffer: Buffer.concat(chunks), fileName: data.fileName }));
    doc.on('error', reject);

    doc.fontSize(22).font('Helvetica-Bold').fillColor('#15803d').text('INVOICE', 50, 50);
    doc.fontSize(10).font('Helvetica').fillColor('#475569');
    doc.text(data.supplier, 50, 80);
    doc.text(`Tax ID: ${data.taxId}`, 50, 95);
    doc.text('Email: billing@supplier.com', 50, 110);

    doc.fontSize(10).font('Helvetica-Bold').fillColor('#0f172a');
    doc.text(`Invoice #: ${data.invoiceNumber}`, 350, 80);
    doc.text(`PO #: ${data.poNumber}`, 350, 95);
    doc.font('Helvetica').fillColor('#475569');
    doc.text(`Date: ${data.date}`, 350, 110);
    doc.text(`Due Date: ${data.dueDate}`, 350, 125);

    doc.moveTo(50, 150).lineTo(550, 150).strokeColor('#cbd5e1').stroke();

    doc.fontSize(10).font('Helvetica-Bold').fillColor('#0f172a').text('Billed To:', 50, 165);
    doc.font('Helvetica').fillColor('#475569');
    doc.text('Acme Corporation', 50, 180);
    doc.text('100 Enterprise Way, Suite 400', 50, 195);

    const tableTop = 235;
    doc.rect(50, tableTop, 500, 20).fill('#f1f5f9');
    doc.fillColor('#1e293b').font('Helvetica-Bold').fontSize(9);
    doc.text('Description', 60, tableTop + 5);
    doc.text('Qty', 320, tableTop + 5);
    doc.text('Unit Price', 380, tableTop + 5);
    doc.text('Total', 480, tableTop + 5);

    let y = tableTop + 25;
    doc.font('Helvetica').fontSize(9).fillColor('#334155');
    for (const item of data.lineItems) {
      doc.text(item.description, 60, y);
      doc.text(item.qty.toString(), 320, y);
      doc.text(`$${item.price.toFixed(2)}`, 380, y);
      doc.text(`$${item.total.toFixed(2)}`, 480, y);
      y += 22;
    }

    doc.moveTo(50, y + 10).lineTo(550, y + 10).strokeColor('#e2e8f0').stroke();

    const summaryTop = y + 20;
    doc.font('Helvetica').fontSize(10).fillColor('#475569');
    doc.text('Subtotal:', 380, summaryTop);
    doc.text(`$${data.subtotal.toFixed(2)}`, 480, summaryTop);
    doc.text('Sales Tax (10%):', 380, summaryTop + 18);
    doc.text(`$${data.tax.toFixed(2)}`, 480, summaryTop + 18);

    doc.font('Helvetica-Bold').fontSize(12).fillColor('#0f172a');
    doc.text('Total Amount Due:', 350, summaryTop + 38);
    doc.text(`$${data.total.toFixed(2)}`, 480, summaryTop + 38);

    if (data.notes) {
      doc.fontSize(9).font('Helvetica-Oblique').fillColor('#64748b').text(data.notes, 50, summaryTop + 70);
    }

    doc.end();
  });
}

export function renderStoredInvoicePdfBuffer(invoice: {
  invoiceNumber?: string | null;
  supplierName?: string | null;
  poNumber?: string | null;
  issueDate?: Date | null;
  dueDate?: Date | null;
  currency: string;
  subtotal?: number | null;
  taxAmount?: number | null;
  totalAmount?: number | null;
  lines: Array<{
    description: string;
    quantity: number;
    unitPrice: number;
    totalAmount: number;
  }>;
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50 });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(22).font('Helvetica-Bold').fillColor('#15803d').text('INVOICE', 50, 50);
    doc.fontSize(10).font('Helvetica').fillColor('#475569');
    doc.text(invoice.supplierName || 'Vendor', 50, 80);

    doc.fontSize(10).font('Helvetica-Bold').fillColor('#0f172a');
    doc.text(`Invoice #: ${invoice.invoiceNumber || 'N/A'}`, 350, 80);
    doc.text(`PO #: ${invoice.poNumber || 'Unlinked'}`, 350, 95);
    doc.font('Helvetica').fillColor('#475569');
    doc.text(
      `Date: ${invoice.issueDate ? invoice.issueDate.toISOString().split('T')[0] : 'N/A'}`,
      350,
      110
    );
    doc.text(
      `Due Date: ${invoice.dueDate ? invoice.dueDate.toISOString().split('T')[0] : 'N/A'}`,
      350,
      125
    );

    doc.moveTo(50, 150).lineTo(550, 150).strokeColor('#cbd5e1').stroke();

    const tableTop = 180;
    doc.rect(50, tableTop, 500, 20).fill('#f1f5f9');
    doc.fillColor('#1e293b').font('Helvetica-Bold').fontSize(9);
    doc.text('Description', 60, tableTop + 5);
    doc.text('Qty', 320, tableTop + 5);
    doc.text('Unit Price', 380, tableTop + 5);
    doc.text('Total', 480, tableTop + 5);

    let y = tableTop + 25;
    doc.font('Helvetica').fontSize(9).fillColor('#334155');
    for (const item of invoice.lines) {
      doc.text(item.description, 60, y, { width: 250 });
      doc.text(String(item.quantity), 320, y);
      doc.text(`$${item.unitPrice.toFixed(2)}`, 380, y);
      doc.text(`$${item.totalAmount.toFixed(2)}`, 480, y);
      y += 22;
    }

    doc.moveTo(50, y + 10).lineTo(550, y + 10).strokeColor('#e2e8f0').stroke();

    const summaryTop = y + 20;
    const subtotal = invoice.subtotal ?? invoice.totalAmount ?? 0;
    const tax = invoice.taxAmount ?? 0;
    const total = invoice.totalAmount ?? subtotal + tax;

    doc.font('Helvetica').fontSize(10).fillColor('#475569');
    doc.text('Subtotal:', 380, summaryTop);
    doc.text(`$${subtotal.toFixed(2)}`, 480, summaryTop);
    doc.text('Tax:', 380, summaryTop + 18);
    doc.text(`$${tax.toFixed(2)}`, 480, summaryTop + 18);

    doc.font('Helvetica-Bold').fontSize(12).fillColor('#0f172a');
    doc.text(`Total (${invoice.currency}):`, 350, summaryTop + 38);
    doc.text(`$${total.toFixed(2)}`, 480, summaryTop + 38);

    doc.end();
  });
}

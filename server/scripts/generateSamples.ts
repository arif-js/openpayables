import PDFDocument from 'pdfkit';
import fs from 'fs';
import path from 'path';

const samplesDir = path.join(process.cwd(), 'uploads', 'samples');
if (!fs.existsSync(samplesDir)) {
  fs.mkdirSync(samplesDir, { recursive: true });
}

function createInvoicePDF(
  filePath: string,
  data: {
    title: string;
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
) {
  const doc = new PDFDocument({ margin: 50 });
  const stream = fs.createWriteStream(filePath);
  doc.pipe(stream);

  // Header
  doc.fontSize(22).font('Helvetica-Bold').fillColor('#15803d').text('INVOICE', 50, 50);
  doc.fontSize(10).font('Helvetica').fillColor('#475569');
  doc.text(data.supplier, 50, 80);
  doc.text(`Tax ID: ${data.taxId}`, 50, 95);
  doc.text('Email: billing@supplier.com', 50, 110);

  // Invoice Details right-aligned
  doc.fontSize(10).font('Helvetica-Bold').fillColor('#0f172a');
  doc.text(`Invoice #: ${data.invoiceNumber}`, 350, 80);
  doc.text(`PO #: ${data.poNumber}`, 350, 95);
  doc.font('Helvetica').fillColor('#475569');
  doc.text(`Date: ${data.date}`, 350, 110);
  doc.text(`Due Date: ${data.dueDate}`, 350, 125);

  doc.moveTo(50, 150).lineTo(550, 150).strokeColor('#cbd5e1').stroke();

  // Bill To
  doc.fontSize(10).font('Helvetica-Bold').fillColor('#0f172a').text('Billed To:', 50, 165);
  doc.font('Helvetica').fillColor('#475569');
  doc.text('Acme Corporation', 50, 180);
  doc.text('100 Enterprise Way, Suite 400', 50, 195);
  doc.text('accounts-payable@acme.com', 50, 210);

  // Table Header
  const tableTop = 245;
  doc.rect(50, tableTop, 500, 20).fill('#f1f5f9');
  doc.fillColor('#1e293b').font('Helvetica-Bold').fontSize(9);
  doc.text('Description', 60, tableTop + 5);
  doc.text('Qty', 320, tableTop + 5);
  doc.text('Unit Price', 380, tableTop + 5);
  doc.text('Total', 480, tableTop + 5);

  // Table Rows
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

  // Summary Totals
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
}

export function generateAllSamples() {
  console.log('[Samples] Generating 3 sample invoice PDFs...');

  // 1. Clean Match
  createInvoicePDF(path.join(samplesDir, 'sample_clean_match.pdf'), {
    title: 'Clean 3-Way Match Invoice',
    supplier: 'Apex Office Solutions',
    taxId: 'US-EIN-992120',
    invoiceNumber: 'INV-2026-001',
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
  });

  // 2. Quantity Mismatch
  createInvoicePDF(path.join(samplesDir, 'sample_quantity_mismatch.pdf'), {
    title: 'Quantity Mismatch Invoice',
    supplier: 'Industrial Steel Corp',
    taxId: 'US-EIN-554199',
    invoiceNumber: 'INV-2026-002',
    poNumber: 'PO-2026-002',
    date: '2026-11-03',
    dueDate: '2026-12-03',
    lineItems: [
      { description: 'High-Tensile Steel Bolts (M12)', qty: 15, price: 100.0, total: 1500.0 },
    ],
    subtotal: 1500.0,
    tax: 150.0,
    total: 1650.0,
    notes: 'Notice: Billed for 15 units, but PO-2026-002 authorized only 10 units.',
  });

  // 3. Duplicate Invoice
  createInvoicePDF(path.join(samplesDir, 'sample_duplicate.pdf'), {
    title: 'Duplicate Invoice',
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
    notes: 'Warning: Resubmission with identical invoice number INV-2026-001 for Apex Office Solutions.',
  });

  console.log('[Samples] Successfully generated sample PDFs in uploads/samples/.');
}

if (process.argv[1] && process.argv[1].endsWith('generateSamples.ts')) {
  generateAllSamples();
}

import { ExtractionProvider, InvoiceExtractionResult, ExtractedLineItem } from '../types';

export class MockExtractionAdapter implements ExtractionProvider {
  async extractInvoice(text: string, fileName?: string): Promise<InvoiceExtractionResult> {
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);

    let supplierName = 'Apex Office Solutions';
    let invoiceNumber = `INV-2026-${Math.floor(100 + Math.random() * 899)}`;
    let parsedInvoiceNumber: string | null = null;
    let poNumber = 'PO-2026-001';
    let issueDate = new Date().toISOString().split('T')[0];
    let dueDate = new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0];
    let currency = 'USD';
    let subtotal = 1200.00;
    let taxAmount = 120.00;
    let totalAmount = 1320.00;
    const lineItems: ExtractedLineItem[] = [];

    // Regex heuristics on the OCR text
    for (const line of lines) {
      const invMatch = line.match(/(?:Invoice\s*(?:#|No|Number)?[:\s]+)([A-Za-z0-9-]+)/i);
      if (invMatch) {
        invoiceNumber = invMatch[1];
        parsedInvoiceNumber = invMatch[1];
      }

      const poMatch = line.match(/(?:PO|Purchase\s*Order)\s*(?:#|No|Number)?[:\s]+([A-Za-z0-9-]+)/i);
      if (poMatch) poNumber = poMatch[1];

      const dateMatch = line.match(/(?:Date|Dated)[:\s]+(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4})/i);
      if (dateMatch) issueDate = dateMatch[1];

      const totalMatch = line.match(/(?:Total|Amount\s*Due|Total\s*Amount)[:\s]+\$?([0-9,]+\.[0-9]{2})/i);
      if (totalMatch) totalAmount = parseFloat(totalMatch[1].replace(/,/g, ''));

      const taxMatch = line.match(/(?:Tax|VAT|GST)[:\s]+\$?([0-9,]+\.[0-9]{2})/i);
      if (taxMatch) taxAmount = parseFloat(taxMatch[1].replace(/,/g, ''));

      const subMatch = line.match(/(?:Subtotal|Net\s*Amount)[:\s]+\$?([0-9,]+\.[0-9]{2})/i);
      if (subMatch) subtotal = parseFloat(subMatch[1].replace(/,/g, ''));

      // Vendor / Supplier detection
      if (/Industrial Steel/i.test(line)) supplierName = 'Industrial Steel Corp';
      if (/Apex Office/i.test(line)) supplierName = 'Apex Office Solutions';
      if (/Global Logistics/i.test(line)) supplierName = 'Global Logistics Partners';
    }

    // Default sample fixtures based on invoice number or filename
    if (fileName?.includes('mismatch') || text.includes('INV-2026-002') || text.includes('Mismatch')) {
      supplierName = 'Industrial Steel Corp';
      invoiceNumber = parsedInvoiceNumber || `INV-2026-MM-${Math.floor(100 + Math.random() * 899)}`;
      poNumber = 'PO-2026-002';
      subtotal = 1500.00;
      taxAmount = 150.00;
      totalAmount = 1650.00;
      lineItems.push(
        { description: 'High-Tensile Steel Bolts (M12)', quantity: 15, unitPrice: 100.00, totalAmount: 1500.00 }
      );
    } else if (fileName?.includes('duplicate') || text.includes('INV-2026-003') || text.includes('Duplicate')) {
      supplierName = 'Apex Office Solutions';
      invoiceNumber = 'INV-2026-001'; // Duplicate of Sample 1!
      poNumber = 'PO-2026-001';
      subtotal = 1200.00;
      taxAmount = 120.00;
      totalAmount = 1320.00;
      lineItems.push(
        { description: 'Ergonomic Executive Desk Chairs', quantity: 4, unitPrice: 300.00, totalAmount: 1200.00 }
      );
    } else {
      // Clean standard invoice
      lineItems.push(
        { description: 'Ergonomic Executive Desk Chairs', quantity: 4, unitPrice: 300.00, totalAmount: 1200.00 }
      );
    }

    return {
      supplierName,
      invoiceNumber,
      poNumber,
      issueDate,
      dueDate,
      currency,
      subtotal,
      taxAmount,
      totalAmount,
      lineItems,
      confidenceScore: 0.94,
      confidenceNote: 'Extracted via zero-key heuristic demo parser.',
      rawResponse: JSON.stringify({ supplierName, invoiceNumber, totalAmount, lineItems }),
      providerUsed: 'demo',
    };
  }
}

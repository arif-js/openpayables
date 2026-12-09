import { prisma } from '../../db';

export interface MatchResult {
  matchStatus: 'unmatched' | 'matched_2way' | 'matched_3way' | 'mismatched';
  matchReasons: string[];
  isDuplicate: boolean;
  duplicateOfInvoiceId?: string;
  matchedPoId?: string;
}

export class MatchingEngine {
  async runMatch(invoiceId: string): Promise<MatchResult> {
    const invoice = await prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: {
        lines: true,
        supplier: true,
        organization: true,
      },
    });

    if (!invoice) {
      throw new Error(`Invoice with ID ${invoiceId} not found.`);
    }

    const reasons: string[] = [];
    let isDuplicate = false;
    let duplicateOfInvoiceId: string | undefined;

    // 1. Duplicate Detection Check
    if (invoice.invoiceNumber && invoice.supplierId) {
      const duplicateCandidate = await prisma.invoice.findFirst({
        where: {
          organizationId: invoice.organizationId,
          supplierId: invoice.supplierId,
          invoiceNumber: invoice.invoiceNumber,
          status: { not: 'rejected' },
          id: { not: invoice.id },
        },
      });

      if (duplicateCandidate) {
        isDuplicate = true;
        duplicateOfInvoiceId = duplicateCandidate.id;
        reasons.push(
          `[DUPLICATE_INVOICE] Potential duplicate: Invoice #${invoice.invoiceNumber} was already submitted for ${invoice.supplier?.name || 'this supplier'} on ${duplicateCandidate.createdAt.toISOString().split('T')[0]}.`
        );
      }
    }

    // Parse Org Tolerance Settings
    let toleranceAmount = 1.00;
    let tolerancePct = 1.0;
    if (invoice.organization.settings) {
      try {
        const s = JSON.parse(invoice.organization.settings);
        if (s.tolerance_amount !== undefined) toleranceAmount = Number(s.tolerance_amount);
        if (s.tolerance_percentage !== undefined) tolerancePct = Number(s.tolerance_percentage);
      } catch {
        // use default
      }
    }

    // 2. Identify linked PO
    let po = invoice.purchaseOrderId
      ? await prisma.purchaseOrder.findUnique({
          where: { id: invoice.purchaseOrderId },
          include: {
            lines: true,
            goodsReceipts: { include: { lines: true } },
          },
        })
      : null;

    // If not directly linked, attempt linking by raw text / poNumber
    if (!po && invoice.rawText) {
      const poMatch = invoice.rawText.match(/(?:PO|Purchase\s*Order)\s*(?:#|No)?[:\s]+([A-Za-z0-9-]+)/i);
      const poNum = poMatch ? poMatch[1] : null;

      if (poNum) {
        po = await prisma.purchaseOrder.findFirst({
          where: {
            organizationId: invoice.organizationId,
            poNumber: poNum,
          },
          include: {
            lines: true,
            goodsReceipts: { include: { lines: true } },
          },
        });

        if (po) {
          // Auto-link found PO
          await prisma.invoice.update({
            where: { id: invoice.id },
            data: { purchaseOrderId: po.id },
          });
        }
      }
    }

    if (!po) {
      reasons.push('[PO_NOT_FOUND] No linked Purchase Order found for this invoice.');
      const finalResult: MatchResult = {
        matchStatus: 'unmatched',
        matchReasons: reasons,
        isDuplicate,
        duplicateOfInvoiceId,
      };

      await prisma.invoice.update({
        where: { id: invoice.id },
        data: {
          matchStatus: 'unmatched',
          matchReasons: JSON.stringify(reasons),
          isDuplicate,
          duplicateOfInvoiceId: duplicateOfInvoiceId ?? null,
        },
      });

      return finalResult;
    }

    // 3. Run 2-Way Match (Invoice vs PO)
    const invoiceTotal = invoice.totalAmount ?? 0;
    const poTotal = po.totalAmount ?? 0;
    const totalDiff = Math.abs(invoiceTotal - poTotal);
    const maxAllowedVariance = Math.max(toleranceAmount, (poTotal * tolerancePct) / 100);

    if (totalDiff > maxAllowedVariance) {
      reasons.push(
        `[TOTAL_VARIANCE] Invoice total ($${invoiceTotal.toFixed(2)}) differs from PO total ($${poTotal.toFixed(2)}) by $${totalDiff.toFixed(2)} (allowed tolerance: ±$${maxAllowedVariance.toFixed(2)}).`
      );
    }

    // Match line items (prioritize explicit link, then description match, then line number)
    for (const invLine of invoice.lines) {
      const invDesc = invLine.description.trim().toLowerCase();
      const poLine =
        (invLine.purchaseOrderLineId
          ? po.lines.find((pl) => pl.id === invLine.purchaseOrderLineId)
          : undefined) ||
        (invDesc.length >= 3
          ? po.lines.find(
              (pl) =>
                pl.description.toLowerCase().includes(invDesc) ||
                invDesc.includes(pl.description.toLowerCase())
            )
          : undefined) ||
        po.lines.find((pl) => pl.lineNumber === invLine.lineNumber);

      if (!poLine) {
        reasons.push(
          `[EXTRA_LINE] Line item "${invLine.description}" does not exist on PO #${po.poNumber}.`
        );
        continue;
      }

      // Quantity Check
      if (invLine.quantity > poLine.quantity) {
        reasons.push(
          `[QTY_MISMATCH] Line "${invLine.description}": Invoiced quantity (${invLine.quantity}) exceeds PO quantity (${poLine.quantity}).`
        );
      }

      // Unit Price Check
      const unitPriceDiff = invLine.unitPrice - poLine.unitPrice;
      if (unitPriceDiff > 0.01) {
        reasons.push(
          `[PRICE_VARIANCE] Line "${invLine.description}": Invoiced unit price ($${invLine.unitPrice.toFixed(2)}) exceeds PO price ($${poLine.unitPrice.toFixed(2)}).`
        );
      }

      // 4. Run 3-Way Match Check (Goods Receipt Quantity)
      if (po.goodsReceipts.length > 0) {
        let totalReceivedForLine = 0;
        for (const gr of po.goodsReceipts) {
          for (const grLine of gr.lines) {
            if (grLine.purchaseOrderLineId === poLine.id) {
              totalReceivedForLine += grLine.quantityReceived;
            }
          }
        }

        if (invLine.quantity > totalReceivedForLine) {
          reasons.push(
            `[GOODS_RECEIPT_MISMATCH] Line "${invLine.description}": Invoiced quantity (${invLine.quantity}) exceeds verified goods received (${totalReceivedForLine}).`
          );
        }
      }
    }

    // Determine Final Match Status
    let matchStatus: 'matched_2way' | 'matched_3way' | 'mismatched' = 'matched_2way';

    if (reasons.length > 0 || isDuplicate) {
      matchStatus = 'mismatched';
    } else if (po.goodsReceipts.length > 0) {
      matchStatus = 'matched_3way';
    } else {
      matchStatus = 'matched_2way';
    }

    // Update invoice record with match diagnostics
    await prisma.invoice.update({
      where: { id: invoice.id },
      data: {
        matchStatus,
        matchReasons: JSON.stringify(reasons),
        isDuplicate,
        duplicateOfInvoiceId: duplicateOfInvoiceId ?? null,
      },
    });

    return {
      matchStatus,
      matchReasons: reasons,
      isDuplicate,
      duplicateOfInvoiceId,
      matchedPoId: po.id,
    };
  }
}

export const matchingEngine = new MatchingEngine();

import { Invoice } from '../types';

const formatters = new Map<string, Intl.NumberFormat | null>();

function formatterFor(currency: string): Intl.NumberFormat | null {
  const code = currency.trim().toUpperCase();
  if (!formatters.has(code)) {
    try {
      formatters.set(
        code,
        new Intl.NumberFormat('en-US', {
          style: 'currency',
          currency: code,
          currencyDisplay: 'narrowSymbol',
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })
      );
    } catch {
      // The currency field is free text, so it can hold something Intl rejects.
      formatters.set(code, null);
    }
  }
  return formatters.get(code) ?? null;
}

const plain = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatMoney(amount: number | null | undefined, currency = 'USD'): string {
  const value = amount ?? 0;
  const formatter = formatterFor(currency);
  return formatter ? formatter.format(value) : plain.format(value);
}

export const formatQuantity = (n: number): string =>
  new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 }).format(n);

export const formatDate = (iso?: string | null): string | null => iso?.split('T')[0] || null;

export const plural = (n: number, one: string, many = `${one}s`): string =>
  `${formatQuantity(n)} ${n === 1 ? one : many}`;

/** Adds amounts up only when they share one currency. */
export function sameCurrencyTotal(
  items: Array<{ amount?: number | null; currency: string }>
): { amount: number; currency: string } | null {
  if (items.length === 0) return null;
  const currency = items[0].currency;
  if (items.some((i) => i.currency !== currency)) return null;
  return { amount: items.reduce((sum, i) => sum + (i.amount ?? 0), 0), currency };
}

export interface MatchReason {
  code: string;
  text: string;
}

const REASON_LABELS: Record<string, string> = {
  DUPLICATE_INVOICE: 'Duplicate',
  PO_NOT_FOUND: 'No order',
  TOTAL_VARIANCE: 'Total',
  EXTRA_LINE: 'Extra line',
  QTY_MISMATCH: 'Quantity',
  PRICE_VARIANCE: 'Price',
  GOODS_RECEIPT_MISMATCH: 'Delivery',
};

export function parseMatchReasons(json?: string | null): MatchReason[] {
  if (!json) return [];
  try {
    const list = JSON.parse(json);
    if (!Array.isArray(list)) return [];
    return list.map((entry) => {
      const match = String(entry).match(/^\[([A-Z_]+)\]\s*(.*)$/s);
      return match ? { code: match[1], text: match[2] } : { code: '', text: String(entry) };
    });
  } catch {
    return [];
  }
}

export const reasonLabel = (code: string): string =>
  REASON_LABELS[code] || code.replace(/_/g, ' ').toLowerCase() || 'Check';

/** Short list of what is off, for table rows: "Total, quantity, delivery". */
export function shortReasons(json?: string | null): string {
  const labels = [...new Set(parseMatchReasons(json).map((r) => reasonLabel(r.code)))];
  return labels.map((l, i) => (i === 0 ? l : l.toLowerCase())).join(', ');
}

export const STATUS_LABELS: Record<Invoice['status'], string> = {
  processing: 'Processing',
  needs_manual_entry: 'Needs correction',
  pending_approval: 'Waiting for sign-off',
  approved: 'Approved',
  rejected: 'Rejected',
};

export const humanize = (value: string): string => {
  const text = value.replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};

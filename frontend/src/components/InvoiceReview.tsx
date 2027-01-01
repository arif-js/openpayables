import React, { useEffect, useMemo, useState } from 'react';
import { Check, ExternalLink, Lock, Pencil, Plus, RotateCcw, Save, Trash2, XCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, fetchAuthenticatedBlob } from '../api/client';
import {
  formatDate,
  formatMoney,
  formatQuantity,
  humanize,
  parseMatchReasons,
  reasonLabel,
} from '../lib/format';
import { ApprovalStep, Invoice, InvoiceLine, PurchaseOrder, PurchaseOrderLine, Supplier } from '../types';
import { Joint } from './Cut';
import { CloseButton, Dialog, ErrorNote, StatusTag, Tag } from './ui';

interface EditableLine {
  description: string;
  quantity: number;
  unitPrice: number;
}

interface LineCheck {
  line: InvoiceLine;
  poLine?: PurchaseOrderLine;
  received?: number;
  overQuantity: boolean;
  overPrice: boolean;
  overReceived: boolean;
  fits: boolean;
}

/** Finds the order line for each invoice line the same way the matching engine does. */
function checkLines(invoice: Invoice): LineCheck[] {
  const po = invoice.purchaseOrder;
  return invoice.lines.map((line) => {
    if (!po) {
      return { line, overQuantity: false, overPrice: false, overReceived: false, fits: true };
    }
    const poLines = po.lines || [];
    const words = line.description.trim().toLowerCase();
    const poLine =
      poLines.find((p) => p.id === line.purchaseOrderLineId) ||
      (words.length >= 3
        ? poLines.find(
            (p) =>
              p.description.toLowerCase().includes(words) ||
              words.includes(p.description.toLowerCase())
          )
        : undefined) ||
      poLines.find((p) => p.lineNumber === line.lineNumber);

    if (!poLine) {
      return { line, overQuantity: false, overPrice: false, overReceived: false, fits: false };
    }

    const receipts = po.goodsReceipts || [];
    const received =
      receipts.length > 0
        ? receipts
            .flatMap((gr) => gr.lines)
            .filter((l) => l.purchaseOrderLineId === poLine.id)
            .reduce((sum, l) => sum + l.quantityReceived, 0)
        : undefined;
    const overQuantity = line.quantity > poLine.quantity;
    const overPrice = line.unitPrice - poLine.unitPrice > 0.01;
    const overReceived = received !== undefined && line.quantity > received;
    return {
      line,
      poLine,
      received,
      overQuantity,
      overPrice,
      overReceived,
      fits: !overQuantity && !overPrice && !overReceived,
    };
  });
}

const toEditable = (inv: Invoice): EditableLine[] =>
  inv.lines.length > 0
    ? inv.lines.map((l) => ({
        description: l.description,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
      }))
    : [{ description: 'Line Item', quantity: 1, unitPrice: inv.subtotal ?? 0 }];

const STEP_TONES: Record<ApprovalStep['status'], string> = {
  pending: 'bg-bill-soft text-bill-deep',
  approved: 'bg-order text-white',
  rejected: 'bg-misfit-soft text-[#8f170d]',
  sent_back: 'bg-ground text-ink',
};

export const InvoiceReview: React.FC<{
  invoice: Invoice;
  suppliers: Supplier[];
  purchaseOrders: PurchaseOrder[];
  onUpdate: (invoice: Invoice) => void;
  onListChanged: () => void;
  onClose: () => void;
}> = ({ invoice, suppliers, purchaseOrders, onUpdate, onListChanged, onClose }) => {
  const { user } = useAuth();

  // Document preview
  const [docTab, setDocTab] = useState<'document' | 'ocr'>('document');
  const [docPreviewUrl, setDocPreviewUrl] = useState<string | null>(null);
  const [docMime, setDocMime] = useState('application/pdf');
  const [isDocLoading, setIsDocLoading] = useState(false);

  // Correction form
  const [isEditing, setIsEditing] = useState(invoice.status === 'needs_manual_entry');
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [editInvoiceNumber, setEditInvoiceNumber] = useState(invoice.invoiceNumber || '');
  const [editSupplierId, setEditSupplierId] = useState(invoice.supplierId || '');
  const [editPoId, setEditPoId] = useState(invoice.purchaseOrderId || '');
  const [editTaxAmount, setEditTaxAmount] = useState<number>(invoice.taxAmount ?? 0);
  const [editLines, setEditLines] = useState<EditableLine[]>(() => toEditable(invoice));

  // Sign-off
  const [actionComment, setActionComment] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [isActing, setIsActing] = useState(false);

  useEffect(() => {
    let activeUrl: string | null = null;
    let cancelled = false;

    setIsDocLoading(true);
    fetchAuthenticatedBlob(`/invoices/${invoice.id}/document`)
      .then(({ blob, contentType }) => {
        if (cancelled) return;
        activeUrl = URL.createObjectURL(blob);
        setDocMime(contentType);
        setDocPreviewUrl(activeUrl);
      })
      .catch(() => {
        if (!cancelled) setDocPreviewUrl(null);
      })
      .finally(() => {
        if (!cancelled) setIsDocLoading(false);
      });

    return () => {
      cancelled = true;
      if (activeUrl) {
        URL.revokeObjectURL(activeUrl);
      }
    };
  }, [invoice.id, invoice.totalAmount, invoice.invoiceNumber]);

  const populateEditForm = (inv: Invoice) => {
    setEditInvoiceNumber(inv.invoiceNumber || '');
    setEditSupplierId(inv.supplierId || '');
    setEditPoId(inv.purchaseOrderId || '');
    setEditTaxAmount(inv.taxAmount ?? 0);
    setEditLines(toEditable(inv));
  };

  const editSubtotal = editLines.reduce(
    (sum, l) => sum + (Number(l.quantity) || 0) * (Number(l.unitPrice) || 0),
    0
  );
  const editTotal = editSubtotal + (Number(editTaxAmount) || 0);

  const handleSaveManualEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsSavingEdit(true);
      setActionError(null);
      const res = await apiRequest<{ invoice: Invoice }>(`/invoices/${invoice.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          invoiceNumber: editInvoiceNumber.trim(),
          supplierId: editSupplierId || '',
          purchaseOrderId: editPoId || '',
          taxAmount: Number(editTaxAmount) || 0,
          totalAmount: editTotal,
          lines: editLines.map((l, idx) => ({
            lineNumber: idx + 1,
            description: l.description.trim() || 'Item',
            quantity: Number(l.quantity) || 1,
            unitPrice: Number(l.unitPrice) || 0,
          })),
        }),
      });
      onUpdate(res.invoice);
      populateEditForm(res.invoice);
      setIsEditing(false);
      onListChanged();
    } catch (err: any) {
      setActionError(err.message || 'Failed to save invoice revision');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const act = async (
    action: 'approve' | 'reject' | 'send-back',
    comment: string,
    fallback: string
  ) => {
    try {
      setIsActing(true);
      setActionError(null);
      await apiRequest(`/invoices/${invoice.id}/${action}`, {
        method: 'POST',
        body: JSON.stringify({ comment }),
      });
      setActionComment('');
      const updated = await apiRequest<{ invoice: Invoice }>(`/invoices/${invoice.id}`);
      onUpdate(updated.invoice);
      populateEditForm(updated.invoice);
      setIsEditing(action === 'send-back');
      onListChanged();
    } catch (err: any) {
      setActionError(err.message || fallback);
    } finally {
      setIsActing(false);
    }
  };

  const handleApprove = () => act('approve', actionComment || 'Approved', 'Approval failed');
  const handleSendBack = () =>
    act('send-back', actionComment || 'Sent back for manual review', 'Failed to send back');
  const handleReject = () => {
    if (!actionComment.trim()) {
      setActionError('Say what is wrong before you reject it. The comment is required.');
      document.getElementById('review-comment')?.focus();
      return;
    }
    act('reject', actionComment, 'Rejection failed');
  };

  const updateLine = (index: number, patch: Partial<EditableLine>) =>
    setEditLines((lines) => lines.map((l, i) => (i === index ? { ...l, ...patch } : l)));

  const reasons = parseMatchReasons(invoice.matchReasons);
  const checks = useMemo(() => checkLines(invoice), [invoice]);
  const po = invoice.purchaseOrder;
  const clash = invoice.matchStatus === 'mismatched' || invoice.isDuplicate;
  const locked = invoice.status === 'approved';
  const editPo = purchaseOrders.find((p) => p.id === editPoId);

  const verdict = invoice.isDuplicate
    ? 'This looks like a duplicate.'
    : {
        matched_3way: 'It fits the order and the delivery.',
        matched_2way: 'It fits the order.',
        mismatched: 'It doesn’t fit.',
        unmatched: 'There’s no order to hold it against.',
      }[invoice.matchStatus];
  const verdictTag = {
    matched_3way: '3 way match passed',
    matched_2way: '2 way match passed',
    mismatched: 'Match failed',
    unmatched: 'No order found',
  }[invoice.matchStatus];

  const steps = invoice.approvalSteps || [];
  const nextPending = steps.find((s) => s.status === 'pending');
  const pendingCount = steps.filter((s) => s.status === 'pending').length;
  const canAct =
    user?.role === 'admin' || Boolean(nextPending && user?.role === nextPending.assignedRole);

  // Short invoices show every line as a joint. Long ones show the lines that
  // don't fit, and list the rest as a table.
  const drawn = checks.length <= 4 ? checks : checks.filter((c) => !c.fits);
  const listed = checks.length <= 4 ? [] : checks.filter((c) => c.fits);

  const money = (n?: number | null) => formatMoney(n, invoice.currency);

  return (
    <Dialog title="Invoice" labelledBy="review-title" onClose={onClose} size="full" bare>
      <div className="flex h-full flex-col">
        {/* Head */}
        <div className="on-dark flex flex-none flex-wrap items-center gap-x-5 gap-y-2 bg-ink py-3 pl-5 pr-3 text-white lg:pl-7">
          <div className="min-w-0 flex-1 basis-40">
            <h2
              id="review-title"
              className="break-words font-display text-[30px] font-bold leading-none lg:text-[36px]"
            >
              {invoice.invoiceNumber || 'Invoice without a number'}
            </h2>
            <p className="mt-1 text-[15px] text-[#d9d1e6]">
              {invoice.supplier?.name || 'No supplier yet'}
              {po ? `, order ${po.poNumber}` : ', no order'}
            </p>
          </div>
          <div className="order-3 flex flex-wrap items-center gap-2 sm:order-none">
            <StatusTag status={invoice.status} />
            {locked ? (
              <span className="inline-flex items-center gap-1.5 text-sm font-bold">
                <Lock className="h-4 w-4" aria-hidden="true" />
                Locked
              </span>
            ) : (
              <button
                type="button"
                onClick={() => {
                  populateEditForm(invoice);
                  setActionError(null);
                  setIsEditing(!isEditing);
                }}
                className="btn btn-clear btn-sm"
              >
                <Pencil className="h-4 w-4" aria-hidden="true" />
                {isEditing ? 'Stop correcting' : 'Correct and re-match'}
              </button>
            )}
          </div>
          <CloseButton onClick={onClose} />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:overflow-hidden">
          {/* The fit, the lines and the sign-off */}
          <div className="space-y-8 p-5 lg:order-2 lg:overflow-y-auto lg:p-7">
            {invoice.status === 'needs_manual_entry' && (
              <p className="bg-white px-4 py-3 text-base ring-2 ring-inset ring-ink">
                <strong>This one was sent back.</strong> Correct the details below, then save to
                match it again and send it for sign-off.
              </p>
            )}

            <section aria-labelledby="fit-title">
              <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
                <h3
                  id="fit-title"
                  className={`font-display text-[32px] font-bold leading-none ${
                    clash && !isEditing ? 'text-misfit' : ''
                  }`}
                >
                  {isEditing ? 'How it fits as you correct it' : verdict}
                </h3>
                {!isEditing && (
                  <Tag tone={clash ? 'bg-misfit-soft text-[#8f170d]' : 'bg-white text-ink'}>
                    {verdictTag}
                  </Tag>
                )}
              </div>

              {isEditing ? (
                <Joint
                  large
                  order={
                    editPo
                      ? {
                          label: 'Ordered',
                          detail: editPo.poNumber,
                          figure: formatMoney(editPo.totalAmount, editPo.currency),
                          value: editPo.totalAmount,
                        }
                      : null
                  }
                  orderMissing="No order picked. If the invoice names one, it is linked when you save."
                  bill={{
                    label: 'Billed',
                    detail: editInvoiceNumber,
                    figure: money(editTotal),
                    value: editTotal,
                  }}
                />
              ) : (
                <Joint
                  large
                  locked={locked}
                  accepted={!reasons.some((r) => r.code === 'TOTAL_VARIANCE')}
                  order={
                    po
                      ? {
                          label: 'Ordered',
                          detail: po.poNumber,
                          figure: formatMoney(po.totalAmount, po.currency),
                          value: po.totalAmount,
                        }
                      : null
                  }
                  bill={{
                    label: 'Billed',
                    detail: invoice.taxAmount ? `with ${money(invoice.taxAmount)} tax` : undefined,
                    figure: money(invoice.totalAmount),
                    value: invoice.totalAmount ?? 0,
                  }}
                />
              )}

              {!isEditing && reasons.length > 0 && (
                <ul className="mt-4 space-y-[3px]">
                  {reasons.map((r, i) => (
                    <li key={i} className="flex flex-wrap gap-x-4 gap-y-1 bg-white px-4 py-3">
                      <span
                        className={`w-[84px] flex-none font-bold ${clash ? 'text-misfit' : ''}`}
                      >
                        {reasonLabel(r.code)}
                      </span>
                      <span className="min-w-0 flex-1 basis-52 text-[15px]">{r.text}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {isEditing ? (
              <form id="correct-form" onSubmit={handleSaveManualEdit} className="space-y-6">
                <h3 className="h2">Correct the details</h3>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="label" htmlFor="edit-number">
                      Invoice number
                    </label>
                    <input
                      id="edit-number"
                      type="text"
                      required
                      value={editInvoiceNumber}
                      onChange={(e) => setEditInvoiceNumber(e.target.value)}
                      className="field"
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="edit-tax">
                      Tax ({invoice.currency})
                    </label>
                    <input
                      id="edit-tax"
                      type="number"
                      step="0.01"
                      min="0"
                      value={editTaxAmount}
                      onChange={(e) => setEditTaxAmount(parseFloat(e.target.value) || 0)}
                      className="field num"
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="edit-supplier">
                      Supplier
                    </label>
                    <select
                      id="edit-supplier"
                      value={editSupplierId}
                      onChange={(e) => setEditSupplierId(e.target.value)}
                      className="field"
                    >
                      <option value="">No supplier</option>
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="label" htmlFor="edit-po">
                      Purchase order
                    </label>
                    <select
                      id="edit-po"
                      value={editPoId}
                      onChange={(e) => setEditPoId(e.target.value)}
                      className="field"
                    >
                      <option value="">None, or find it for me</option>
                      {purchaseOrders.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.poNumber} ({formatMoney(p.totalAmount, p.currency)})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <fieldset>
                  <legend className="label">Lines</legend>
                  <div className="space-y-[3px]">
                    {editLines.map((line, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_44px] items-end gap-2 bg-white p-3 sm:grid-cols-[minmax(0,1fr)_88px_120px_44px]"
                      >
                        <label className="col-span-3 min-w-0 sm:col-span-1">
                          <span className="label">Item</span>
                          <input
                            type="text"
                            required
                            aria-label={`Line ${idx + 1}, description`}
                            placeholder="Description"
                            value={line.description}
                            onChange={(e) => updateLine(idx, { description: e.target.value })}
                            className="field"
                          />
                        </label>
                        <label className="min-w-0">
                          <span className="label">Quantity</span>
                          <input
                            type="number"
                            min="0.01"
                            step="any"
                            aria-label={`Line ${idx + 1}, quantity`}
                            value={line.quantity}
                            onChange={(e) =>
                              updateLine(idx, { quantity: parseFloat(e.target.value) || 0 })
                            }
                            className="field num text-right"
                          />
                        </label>
                        <label className="min-w-0">
                          <span className="label">Price each</span>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            aria-label={`Line ${idx + 1}, unit price`}
                            value={line.unitPrice}
                            onChange={(e) =>
                              updateLine(idx, { unitPrice: parseFloat(e.target.value) || 0 })
                            }
                            className="field num text-right"
                          />
                        </label>
                        {editLines.length > 1 && (
                          <button
                            type="button"
                            aria-label={`Remove line ${idx + 1}`}
                            onClick={() => setEditLines(editLines.filter((_, i) => i !== idx))}
                            className="btn-icon"
                          >
                            <Trash2 className="h-5 w-5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setEditLines([...editLines, { description: '', quantity: 1, unitPrice: 0 }])
                    }
                    className="btn btn-plain btn-sm mt-3"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Add a line
                  </button>
                </fieldset>
              </form>
            ) : (
              <section aria-labelledby="lines-title">
                <h3 id="lines-title" className="h2">
                  Line by line
                </h3>
                {invoice.lines.length === 0 && (
                  <p className="mt-2 text-base text-ink-muted">No lines were read from this invoice.</p>
                )}
                <div className="mt-4 space-y-6">
                  {drawn.map(({ line, poLine, received, overPrice }) => (
                    <div key={line.id}>
                      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4">
                        <h4 className="text-base font-bold">{line.description}</h4>
                        <span className="num text-base font-bold">{money(line.totalAmount)}</span>
                      </div>
                      <Joint
                        mode="count"
                        locked={locked}
                        order={
                          poLine
                            ? {
                                label: 'Ordered',
                                detail: `at ${formatMoney(poLine.unitPrice, po?.currency)} each`,
                                figure: formatQuantity(poLine.quantity),
                                value: poLine.quantity,
                              }
                            : null
                        }
                        orderMissing={po ? `Not on order ${po.poNumber}` : 'No order linked'}
                        bill={{
                          label: 'Billed',
                          detail: (
                            <span className={overPrice ? 'bg-misfit px-1.5 font-bold text-white' : ''}>
                              at {money(line.unitPrice)} each
                            </span>
                          ),
                          figure: formatQuantity(line.quantity),
                          value: line.quantity,
                        }}
                        receipt={
                          received !== undefined
                            ? {
                                label: 'Received',
                                figure: formatQuantity(received),
                                value: received,
                              }
                            : undefined
                        }
                      />
                      {poLine && received === undefined && (
                        <p className="mt-2 text-sm text-ink-muted">
                          No delivery recorded yet, so this is checked against the order only.
                        </p>
                      )}
                    </div>
                  ))}
                </div>
                {listed.length > 0 && (
                  <div className="mt-6">
                    <h4 className="text-base font-bold">
                      {drawn.length > 0
                        ? `The other ${listed.length} lines fit`
                        : `${po ? 'All' : ''} ${listed.length} lines${po ? ' fit' : ''}`.trim()}
                    </h4>
                    <div className="mt-2 overflow-x-auto">
                      <table className="tbl min-w-[440px]">
                        <thead>
                          <tr>
                            <th scope="col">Description</th>
                            <th scope="col" className="text-right">
                              Billed
                            </th>
                            <th scope="col" className="text-right">
                              Each
                            </th>
                            <th scope="col" className="text-right">
                              Total
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {listed.map(({ line }) => (
                            <tr key={line.id}>
                              <td>{line.description}</td>
                              <td className="num text-right">{formatQuantity(line.quantity)}</td>
                              <td className="num text-right">{money(line.unitPrice)}</td>
                              <td className="num text-right font-bold">{money(line.totalAmount)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </section>
            )}

            <section aria-labelledby="steps-title">
              <h3 id="steps-title" className="h2">
                Sign-off
              </h3>
              {steps.length > 0 ? (
                <ol className="mt-4 space-y-[3px]">
                  {steps.map((step) => (
                    <li
                      key={step.id}
                      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 bg-white px-4 py-3"
                    >
                      <div className="min-w-0 flex-1 basis-44">
                        <span className="font-bold">
                          Step {step.stepOrder}, {step.assignedRole}
                        </span>
                        {step.actionedByUser && (
                          <span className="block text-sm text-ink-muted">
                            {step.actionedByUser.name} ({step.actionedByUser.role})
                          </span>
                        )}
                        {step.comment && (
                          <span className="block break-words text-[15px]">“{step.comment}”</span>
                        )}
                      </div>
                      <Tag tone={STEP_TONES[step.status]}>{humanize(step.status)}</Tag>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="mt-2 text-base text-ink-muted">No sign-off steps yet.</p>
              )}
            </section>
          </div>

          {/* The original document */}
          <div className="flex flex-col gap-3 bg-[#dcd7e6] p-5 lg:order-1 lg:min-h-0 lg:p-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div role="group" aria-label="What to show" className="flex">
                {(
                  [
                    ['document', 'Original'],
                    ['ocr', 'What was read'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={docTab === id}
                    onClick={() => setDocTab(id)}
                    className={`min-h-[44px] px-4 text-[15px] font-bold ${
                      docTab === id ? 'bg-ink text-white' : 'bg-white text-ink hover:bg-ground'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {docPreviewUrl && (
                <a
                  href={docPreviewUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-1.5 text-[15px] font-bold underline underline-offset-4"
                >
                  Open in a new tab
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                </a>
              )}
            </div>

            {docTab === 'document' ? (
              <div className="flex min-h-[380px] flex-1 flex-col bg-white lg:min-h-0">
                {isDocLoading ? (
                  <p className="m-auto p-6 text-base text-ink-muted">Opening the document…</p>
                ) : docPreviewUrl ? (
                  docMime.startsWith('image/') ? (
                    <div className="flex min-h-0 flex-1 items-start justify-center overflow-auto p-3">
                      <img
                        src={docPreviewUrl}
                        alt={invoice.fileName || 'Scanned invoice'}
                        className="max-w-full object-contain"
                      />
                    </div>
                  ) : (
                    <iframe
                      src={docPreviewUrl}
                      title="Original invoice document"
                      className="min-h-[380px] w-full flex-1 border-0"
                    />
                  )
                ) : (
                  <p className="m-auto max-w-[32ch] p-6 text-center text-base text-ink-muted">
                    The document can’t be shown here. “What was read” still has its text.
                  </p>
                )}
              </div>
            ) : (
              <div className="flex-1 space-y-4 overflow-y-auto bg-white p-5 lg:min-h-0">
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-[15px]">
                  {(
                    [
                      ['File', invoice.fileName],
                      ['Currency', invoice.currency],
                      ['Issued', formatDate(invoice.issueDate)],
                      ['Due', formatDate(invoice.dueDate)],
                    ] as const
                  ).map(([term, value]) => (
                    <div key={term} className="min-w-0">
                      <dt className="text-sm font-bold text-ink-muted">{term}</dt>
                      <dd className="break-words">{value || 'Not given'}</dd>
                    </div>
                  ))}
                  {invoice.extractionRuns?.[0] && (
                    <div className="col-span-2">
                      <dt className="text-sm font-bold text-ink-muted">Read by</dt>
                      <dd className="break-words">
                        {invoice.extractionRuns[0].provider}
                        {invoice.extractionRuns[0].confidenceScore != null &&
                          `, ${Math.round(
                            invoice.extractionRuns[0].confidenceScore * 100
                          )}% confident`}
                      </dd>
                    </div>
                  )}
                </dl>
                <div>
                  <h4 className="text-sm font-bold text-ink-muted">Text on the page</h4>
                  <pre className="mt-1 whitespace-pre-wrap break-words bg-ground p-3 font-mono text-[13px] leading-relaxed">
                    {invoice.rawText || 'No text was read.'}
                  </pre>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* What you can do next */}
        {isEditing ? (
          <div className="flex-none border-t-[3px] border-ink bg-white px-5 py-3 lg:px-7">
            {actionError && <ErrorNote className="mb-3">{actionError}</ErrorNote>}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="num text-[15px]">
                {money(editSubtotal)} and {money(editTaxAmount)} tax make{' '}
                <strong className="text-lg">{money(editTotal)}</strong>
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActionError(null);
                    setIsEditing(false);
                  }}
                  className="btn btn-plain"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="correct-form"
                  disabled={isSavingEdit}
                  className="btn btn-primary"
                >
                  <Save className="h-4 w-4" aria-hidden="true" />
                  {isSavingEdit ? 'Matching again…' : 'Save and match again'}
                </button>
              </div>
            </div>
          </div>
        ) : (
          invoice.status === 'pending_approval' && (
            <div className="flex-none border-t-[3px] border-ink bg-white px-5 py-3 lg:px-7">
              {canAct ? (
                <>
                  {actionError && <ErrorNote className="mb-3">{actionError}</ErrorNote>}
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="min-w-0 flex-1 basis-60">
                      <label className="label" htmlFor="review-comment">
                        Comment{' '}
                        <span className="font-normal text-ink-muted">(needed to reject)</span>
                      </label>
                      <input
                        id="review-comment"
                        type="text"
                        value={actionComment}
                        onChange={(e) => setActionComment(e.target.value)}
                        placeholder="Checked with the dock supervisor"
                        className="field"
                      />
                    </div>
                    <div className="flex flex-1 basis-[300px] flex-wrap gap-2 lg:flex-none">
                      <button
                        type="button"
                        onClick={handleApprove}
                        disabled={isActing}
                        className={`btn num flex-1 whitespace-nowrap ${
                          clash ? 'btn-plain' : 'btn-approve'
                        }`}
                      >
                        <Check className="h-5 w-5" aria-hidden="true" />
                        Approve {money(invoice.totalAmount)}
                        {clash ? ' anyway' : ''}
                      </button>
                      <button
                        type="button"
                        onClick={handleSendBack}
                        disabled={isActing}
                        className="btn btn-plain flex-1 whitespace-nowrap"
                      >
                        <RotateCcw className="h-4 w-4" aria-hidden="true" />
                        Send back
                      </button>
                      <button
                        type="button"
                        onClick={handleReject}
                        disabled={isActing}
                        className="btn btn-reject flex-1"
                      >
                        <XCircle className="h-4 w-4" aria-hidden="true" />
                        Reject
                      </button>
                    </div>
                  </div>
                  {pendingCount > 1 && nextPending && (
                    <p className="mt-2 text-sm text-ink-muted">
                      You are signing step {nextPending.stepOrder}. {pendingCount - 1} more after it.
                    </p>
                  )}
                </>
              ) : (
                <p className="text-base">
                  Waiting for <strong>{nextPending?.assignedRole || 'admin'}</strong> sign-off. As{' '}
                  <strong>{user?.role}</strong> you can read it and correct it, but not approve it.
                </p>
              )}
            </div>
          )
        )}
      </div>
    </Dialog>
  );
};

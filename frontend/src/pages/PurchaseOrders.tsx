import React, { useEffect, useState } from 'react';
import { PackageCheck, Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/client';
import { Joint, MiniJoint } from '../components/Cut';
import { Dialog, Empty, ErrorNote, Loading, PageHead, Tag } from '../components/ui';
import { formatMoney, formatQuantity, humanize, plural, sameCurrencyTotal } from '../lib/format';
import { PurchaseOrder, PurchaseOrderLine, Supplier } from '../types';

const newNumber = (prefix: string) =>
  `${prefix}-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;
const today = () => new Date().toISOString().split('T')[0];

const receivedFor = (po: PurchaseOrder, line: PurchaseOrderLine): number =>
  (po.goodsReceipts || [])
    .flatMap((gr) => gr.lines)
    .filter((l) => l.purchaseOrderLineId === line.id)
    .reduce((sum, l) => sum + l.quantityReceived, 0);

export const PurchaseOrders: React.FC = () => {
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[] | null>(null);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [isPoOpen, setIsPoOpen] = useState(false);
  const [receivingPo, setReceivingPo] = useState<PurchaseOrder | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // New order form
  const [poForm, setPoForm] = useState({
    supplierId: '',
    poNumber: newNumber('PO'),
    currency: 'USD',
    issueDate: today(),
    notes: '',
    lines: [{ description: '', quantity: 1, unitPrice: 100 }],
  });

  // Delivery form
  const [grForm, setGrForm] = useState({
    receiptNumber: newNumber('GR'),
    receivedDate: today(),
    notes: '',
    lines: [] as Array<{
      purchaseOrderLineId: string;
      description: string;
      quantityOrdered: number;
      quantityReceived: number;
    }>,
  });

  const loadData = async () => {
    try {
      setLoadError(null);
      const [poRes, supRes] = await Promise.all([
        apiRequest<{ purchaseOrders: PurchaseOrder[] }>('/purchase-orders'),
        apiRequest<{ suppliers: Supplier[] }>('/suppliers'),
      ]);
      setPurchaseOrders(poRes.purchaseOrders);
      setSuppliers(supRes.suppliers);
      if (supRes.suppliers.length > 0) {
        setPoForm((prev) =>
          prev.supplierId ? prev : { ...prev, supplierId: supRes.suppliers[0].id }
        );
      }
    } catch (err: any) {
      setLoadError(err.message || 'Failed to load purchase orders');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleAddLine = () => {
    setPoForm((prev) => ({
      ...prev,
      lines: [...prev.lines, { description: '', quantity: 1, unitPrice: 0 }],
    }));
  };

  const handleRemoveLine = (idx: number) => {
    if (poForm.lines.length <= 1) return;
    setPoForm((prev) => ({
      ...prev,
      lines: prev.lines.filter((_, i) => i !== idx),
    }));
  };

  const handleLineChange = (index: number, field: string, value: any) => {
    const updated = [...poForm.lines];
    updated[index] = { ...updated[index], [field]: value };
    setPoForm((prev) => ({ ...prev, lines: updated }));
  };

  const openPoForm = () => {
    setFormError(null);
    setIsPoOpen(true);
  };

  const handleCreatePo = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setFormError(null);
      setIsSaving(true);
      await apiRequest('/purchase-orders', {
        method: 'POST',
        body: JSON.stringify(poForm),
      });
      setIsPoOpen(false);
      setPoForm((prev) => ({
        ...prev,
        poNumber: newNumber('PO'),
        notes: '',
        lines: [{ description: '', quantity: 1, unitPrice: 100 }],
      }));
      loadData();
    } catch (err: any) {
      setFormError(err.message || 'Failed to create PO');
    } finally {
      setIsSaving(false);
    }
  };

  const openReceiptForm = (po: PurchaseOrder) => {
    setFormError(null);
    setReceivingPo(po);
    setGrForm({
      receiptNumber: newNumber('GR'),
      receivedDate: today(),
      notes: '',
      lines: po.lines.map((l) => ({
        purchaseOrderLineId: l.id,
        description: l.description,
        quantityOrdered: l.quantity,
        quantityReceived: l.quantity, // Default to receiving full quantity
      })),
    });
  };

  const handleCreateGr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receivingPo) return;

    try {
      setFormError(null);
      setIsSaving(true);
      await apiRequest(`/purchase-orders/${receivingPo.id}/goods-receipt`, {
        method: 'POST',
        body: JSON.stringify(grForm),
      });
      setReceivingPo(null);
      loadData();
    } catch (err: any) {
      setFormError(err.message || 'Failed to record Goods Receipt');
    } finally {
      setIsSaving(false);
    }
  };

  const total = purchaseOrders
    ? sameCurrencyTotal(
        purchaseOrders.map((p) => ({ amount: p.totalAmount, currency: p.currency }))
      )
    : null;
  const poFormTotal = poForm.lines.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0);

  const addButton = (
    <button type="button" onClick={openPoForm} className="btn btn-primary">
      <Plus className="h-5 w-5" aria-hidden="true" />
      New purchase order
    </button>
  );

  return (
    <div>
      <PageHead
        color="order"
        title="Purchase orders"
        intro="What you agreed to buy, and how much of it has arrived."
        cut={
          purchaseOrders && purchaseOrders.length > 0
            ? total
              ? {
                  value: total.amount,
                  figure: formatMoney(total.amount, total.currency),
                  caption: `on ${plural(purchaseOrders.length, 'order')}`,
                }
              : {
                  value: purchaseOrders.length,
                  mode: 'count',
                  figure: String(purchaseOrders.length),
                  caption: 'orders, in more than one currency',
                }
            : null
        }
        actions={
          <button
            type="button"
            onClick={openPoForm}
            className="btn bg-white text-ink hover:bg-order-soft"
          >
            <Plus className="h-5 w-5" aria-hidden="true" />
            New purchase order
          </button>
        }
      />

      <div className="mt-3 space-y-3 px-3 sm:px-8 lg:px-0">
        {loadError && <ErrorNote onRetry={loadData}>{loadError}</ErrorNote>}
        {!purchaseOrders ? (
          !loadError && <Loading label="Fetching your orders…" />
        ) : purchaseOrders.length === 0 ? (
          <Empty title="No purchase orders yet" action={addButton}>
            Add your first one. Invoices that name it are then held against it automatically.
          </Empty>
        ) : (
          <ul className="space-y-3">
            {purchaseOrders.map((po) => {
              const receipts = po.goodsReceipts?.length || 0;
              return (
                <li key={po.id} className="bg-white">
                  <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 px-4 pb-3 pt-4 sm:px-5">
                    <div className="min-w-0 flex-1 basis-60">
                      <h2 className="font-display text-[28px] font-bold leading-none">
                        {po.poNumber}
                      </h2>
                      <p className="mt-1.5 text-[15px] text-ink-muted">
                        {po.supplier?.name}, issued {po.issueDate.split('T')[0]}
                      </p>
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        <Tag>{humanize(po.status)}</Tag>
                        {receipts > 0 ? (
                          <Tag tone="bg-receipt text-ink">
                            {receipts === 1 ? '1 delivery' : `${receipts} deliveries`}
                          </Tag>
                        ) : (
                          <Tag tone="bg-bill-soft text-bill-deep">Nothing delivered yet</Tag>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                      <p className="num text-2xl font-bold">
                        {formatMoney(po.totalAmount, po.currency)}{' '}
                        <span className="text-sm font-normal text-ink-muted">{po.currency}</span>
                      </p>
                      <button
                        type="button"
                        onClick={() => openReceiptForm(po)}
                        aria-label={`Record a delivery for ${po.poNumber}`}
                        className="btn btn-plain btn-sm"
                      >
                        <PackageCheck className="h-4 w-4" aria-hidden="true" />
                        Record a delivery
                      </button>
                    </div>
                  </div>

                  <table role="table" className="tbl tbl-slips !border-spacing-0 lg:table-fixed">
                    <thead role="rowgroup">
                      <tr role="row">
                        <th scope="col" className="w-[34%] sm:!pl-5">
                          Item
                        </th>
                        <th scope="col" className="w-[32%]">
                          Received
                        </th>
                        <th scope="col" className="text-right">
                          Each
                        </th>
                        <th scope="col" className="text-right sm:!pr-5">
                          Total
                        </th>
                      </tr>
                    </thead>
                    <tbody role="rowgroup">
                      {po.lines.map((l) => {
                        const received = receivedFor(po, l);
                        const done = received >= l.quantity;
                        return (
                          <tr
                            role="row"
                            key={l.id}
                            className="max-lg:!mb-0 max-lg:border-t-2 max-lg:border-ground"
                          >
                            <td
                              role="cell"
                              className="slip-wide border-ground sm:!pl-5 lg:border-t-2"
                            >
                              {l.lineNumber}. {l.description}
                            </td>
                            <td role="cell" className="slip-wide border-ground lg:border-t-2">
                              <span className="flex flex-wrap items-center gap-x-4 gap-y-2">
                                <MiniJoint
                                  mode="count"
                                  top={l.quantity}
                                  bottom={received}
                                  bottomColor="receipt"
                                  locked={done}
                                />
                                <span className={`num ${done ? '' : 'font-bold text-bill-deep'}`}>
                                  {formatQuantity(received)} of {formatQuantity(l.quantity)}
                                </span>
                              </span>
                            </td>
                            <td
                              role="cell"
                              data-label="Each"
                              className="num border-ground lg:border-t-2 lg:text-right"
                            >
                              {formatMoney(l.unitPrice, po.currency)}
                            </td>
                            <td
                              role="cell"
                              data-label="Total"
                              className="num border-ground text-right font-bold sm:!pr-5 lg:border-t-2"
                            >
                              {formatMoney(l.totalAmount, po.currency)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* New purchase order */}
      {isPoOpen && (
        <Dialog title="New purchase order" size="md" onClose={() => setIsPoOpen(false)}>
          <form onSubmit={handleCreatePo} className="space-y-5">
            {formError && <ErrorNote>{formError}</ErrorNote>}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="po-supplier">
                  Supplier
                </label>
                <select
                  id="po-supplier"
                  required
                  value={poForm.supplierId}
                  onChange={(e) => setPoForm({ ...poForm, supplierId: e.target.value })}
                  className="field"
                >
                  {suppliers.length === 0 && (
                    <option value="">No suppliers yet, add one first</option>
                  )}
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="po-number">
                  Order number
                </label>
                <input
                  id="po-number"
                  type="text"
                  required
                  value={poForm.poNumber}
                  onChange={(e) => setPoForm({ ...poForm, poNumber: e.target.value })}
                  className="field"
                />
              </div>
              <div>
                <label className="label" htmlFor="po-date">
                  Issue date
                </label>
                <input
                  id="po-date"
                  type="date"
                  value={poForm.issueDate}
                  onChange={(e) => setPoForm({ ...poForm, issueDate: e.target.value })}
                  className="field"
                />
              </div>
              <div>
                <label className="label" htmlFor="po-currency">
                  Currency
                </label>
                <input
                  id="po-currency"
                  type="text"
                  value={poForm.currency}
                  onChange={(e) => setPoForm({ ...poForm, currency: e.target.value })}
                  className="field uppercase"
                />
              </div>
            </div>

            <fieldset>
              <legend className="label">Lines</legend>
              <div className="space-y-[3px]">
                {poForm.lines.map((line, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_44px] items-end gap-2 bg-white p-3 sm:grid-cols-[minmax(0,1fr)_80px_112px_104px_44px]"
                  >
                    <label className="col-span-3 min-w-0 sm:col-span-1">
                      <span className="label">Item</span>
                      <input
                        type="text"
                        required
                        aria-label={`Line ${idx + 1}, description`}
                        placeholder="Description"
                        value={line.description}
                        onChange={(e) => handleLineChange(idx, 'description', e.target.value)}
                        className="field"
                      />
                    </label>
                    <label className="min-w-0">
                      <span className="label">Quantity</span>
                      <input
                        type="number"
                        min="1"
                        aria-label={`Line ${idx + 1}, quantity`}
                        value={line.quantity}
                        onChange={(e) =>
                          handleLineChange(idx, 'quantity', parseFloat(e.target.value) || 1)
                        }
                        className="field num text-right"
                      />
                    </label>
                    <label className="min-w-0">
                      <span className="label">Price each</span>
                      <input
                        type="number"
                        step="0.01"
                        aria-label={`Line ${idx + 1}, unit price`}
                        value={line.unitPrice}
                        onChange={(e) =>
                          handleLineChange(idx, 'unitPrice', parseFloat(e.target.value) || 0)
                        }
                        className="field num text-right"
                      />
                    </label>
                    <span className="num hidden pb-2.5 text-right text-[15px] font-bold sm:block">
                      {formatMoney(line.quantity * line.unitPrice, poForm.currency)}
                    </span>
                    {poForm.lines.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Remove line ${idx + 1}`}
                        onClick={() => handleRemoveLine(idx)}
                        className="btn-icon"
                      >
                        <Trash2 className="h-5 w-5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <button type="button" onClick={handleAddLine} className="btn btn-plain btn-sm">
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add a line
                </button>
                <p className="num text-base">
                  {formatMoney(poFormTotal, poForm.currency)} plus 10% tax makes{' '}
                  <strong className="text-lg">
                    {formatMoney(poFormTotal * 1.1, poForm.currency)}
                  </strong>
                </p>
              </div>
            </fieldset>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setIsPoOpen(false)} className="btn btn-plain">
                Cancel
              </button>
              <button type="submit" disabled={isSaving} className="btn btn-primary">
                {isSaving ? 'Creating…' : 'Create order'}
              </button>
            </div>
          </form>
        </Dialog>
      )}

      {/* Record a delivery */}
      {receivingPo && (
        <Dialog title="Record a delivery" onClose={() => setReceivingPo(null)}>
          <form onSubmit={handleCreateGr} className="space-y-5">
            {formError && <ErrorNote>{formError}</ErrorNote>}
            <p className="text-base">
              For order <strong>{receivingPo.poNumber}</strong>. Enter what really arrived.
            </p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="gr-number">
                  Delivery number
                </label>
                <input
                  id="gr-number"
                  type="text"
                  required
                  value={grForm.receiptNumber}
                  onChange={(e) => setGrForm({ ...grForm, receiptNumber: e.target.value })}
                  className="field"
                />
              </div>
              <div>
                <label className="label" htmlFor="gr-date">
                  Date it arrived
                </label>
                <input
                  id="gr-date"
                  type="date"
                  value={grForm.receivedDate}
                  onChange={(e) => setGrForm({ ...grForm, receivedDate: e.target.value })}
                  className="field"
                />
              </div>
            </div>

            <div className="space-y-5">
              {grForm.lines.map((line, idx) => (
                <div key={line.purchaseOrderLineId}>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
                    <label
                      htmlFor={`gr-line-${idx}`}
                      className="min-w-0 flex-1 basis-40 text-base font-bold"
                    >
                      {line.description}
                    </label>
                    <input
                      id={`gr-line-${idx}`}
                      type="number"
                      min="0"
                      value={line.quantityReceived}
                      onChange={(e) => {
                        const quantityReceived = parseFloat(e.target.value) || 0;
                        setGrForm((prev) => ({
                          ...prev,
                          lines: prev.lines.map((l, i) =>
                            i === idx ? { ...l, quantityReceived } : l
                          ),
                        }));
                      }}
                      className="field num !w-28 text-right"
                    />
                  </div>
                  <Joint
                    mode="count"
                    billTone="receipt"
                    order={{
                      label: 'Ordered',
                      figure: formatQuantity(line.quantityOrdered),
                      value: line.quantityOrdered,
                    }}
                    bill={{
                      label: 'In this delivery',
                      figure: formatQuantity(line.quantityReceived),
                      value: line.quantityReceived,
                    }}
                  />
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setReceivingPo(null)} className="btn btn-plain">
                Cancel
              </button>
              <button type="submit" disabled={isSaving} className="btn btn-primary">
                {isSaving ? 'Saving…' : 'Save delivery'}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  );
};

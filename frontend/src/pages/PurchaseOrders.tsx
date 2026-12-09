import React, { useEffect, useState } from 'react';
import { apiRequest } from '../api/client';
import { PurchaseOrder, Supplier } from '../types';
import { Plus, FileSpreadsheet, PackageCheck, AlertCircle, Trash2 } from 'lucide-react';

export const PurchaseOrders: React.FC = () => {
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isPoModalOpen, setIsPoModalOpen] = useState(false);
  const [isGrModalOpen, setIsGrModalOpen] = useState(false);
  const [selectedPo, setSelectedPo] = useState<PurchaseOrder | null>(null);
  const [error, setError] = useState<string | null>(null);

  // New PO form state
  const [poForm, setPoForm] = useState({
    supplierId: '',
    poNumber: `PO-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
    currency: 'USD',
    issueDate: new Date().toISOString().split('T')[0],
    notes: '',
    lines: [
      { description: '', quantity: 1, unitPrice: 100 },
    ],
  });

  // Goods receipt form state
  const [grForm, setGrForm] = useState({
    receiptNumber: `GR-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
    receivedDate: new Date().toISOString().split('T')[0],
    notes: '',
    lines: [] as Array<{ purchaseOrderLineId: string; description: string; quantityOrdered: number; quantityReceived: number }>,
  });

  const loadData = async () => {
    try {
      setIsLoading(true);
      const [poRes, supRes] = await Promise.all([
        apiRequest<{ purchaseOrders: PurchaseOrder[] }>('/purchase-orders'),
        apiRequest<{ suppliers: Supplier[] }>('/suppliers'),
      ]);
      setPurchaseOrders(poRes.purchaseOrders);
      setSuppliers(supRes.suppliers);
      if (supRes.suppliers.length > 0 && !poForm.supplierId) {
        setPoForm((prev) => ({ ...prev, supplierId: supRes.suppliers[0].id }));
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load purchase orders');
    } finally {
      setIsLoading(false);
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

  const handleCreatePo = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setError(null);
      await apiRequest('/purchase-orders', {
        method: 'POST',
        body: JSON.stringify(poForm),
      });
      setIsPoModalOpen(false);
      setPoForm((prev) => ({
        ...prev,
        poNumber: `PO-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
        notes: '',
        lines: [{ description: '', quantity: 1, unitPrice: 100 }],
      }));
      loadData();
    } catch (err: any) {
      setError(err.message || 'Failed to create PO');
    }
  };

  const handleOpenGrModal = (po: PurchaseOrder) => {
    setSelectedPo(po);
    setGrForm({
      receiptNumber: `GR-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
      receivedDate: new Date().toISOString().split('T')[0],
      notes: '',
      lines: po.lines.map((l) => ({
        purchaseOrderLineId: l.id,
        description: l.description,
        quantityOrdered: l.quantity,
        quantityReceived: l.quantity, // Default to receiving full quantity
      })),
    });
    setIsGrModalOpen(true);
  };

  const handleCreateGr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPo) return;

    try {
      await apiRequest(`/purchase-orders/${selectedPo.id}/goods-receipt`, {
        method: 'POST',
        body: JSON.stringify(grForm),
      });
      setIsGrModalOpen(false);
      loadData();
    } catch (err: any) {
      setError(err.message || 'Failed to record Goods Receipt');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Purchase Orders & Goods Receipts</h1>
          <p className="text-sm text-slate-500 mt-1">
            Create PO commitments and record received deliveries for 2-way and 3-way invoice matching.
          </p>
        </div>
        <button
          onClick={() => setIsPoModalOpen(true)}
          className="inline-flex items-center space-x-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg shadow-sm transition-colors self-start"
        >
          <Plus className="w-4 h-4" />
          <span>New Purchase Order</span>
        </button>
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-center space-x-2 text-sm text-red-700">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {isLoading ? (
        <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-slate-500 text-sm">
          Loading purchase orders...
        </div>
      ) : purchaseOrders.length === 0 ? (
        <div className="bg-white rounded-xl border border-dashed border-slate-300 p-12 text-center">
          <FileSpreadsheet className="w-10 h-10 text-slate-400 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-slate-800">No Purchase Orders yet</h3>
          <p className="text-sm text-slate-500 mt-1">Create your first PO to start automated matching.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {purchaseOrders.map((po) => {
            const hasReceipts = po.goodsReceipts && po.goodsReceipts.length > 0;
            return (
              <div key={po.id} className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between pb-4 border-b border-slate-100 gap-4">
                  <div>
                    <div className="flex items-center space-x-3">
                      <span className="font-mono text-base font-bold text-slate-900">{po.poNumber}</span>
                      <span className="text-xs px-2.5 py-0.5 rounded-full font-semibold uppercase bg-slate-100 text-slate-700 border border-slate-200">
                        {po.status}
                      </span>
                      {hasReceipts ? (
                        <span className="text-xs px-2.5 py-0.5 rounded-full font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center space-x-1">
                          <PackageCheck className="w-3.5 h-3.5 mr-1 inline" />
                          <span>Goods Received ({po.goodsReceipts?.length})</span>
                        </span>
                      ) : (
                        <span className="text-xs px-2.5 py-0.5 rounded-full font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                          Awaiting Goods Receipt
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      Supplier: <span className="font-semibold text-slate-800">{po.supplier?.name}</span> • Issue Date: {po.issueDate.split('T')[0]}
                    </p>
                  </div>

                  <div className="flex items-center space-x-4">
                    <div className="text-right">
                      <div className="text-xs text-slate-400 uppercase tracking-wider font-semibold">PO Total</div>
                      <div className="text-lg font-bold text-slate-900 font-mono">
                        ${po.totalAmount.toFixed(2)} {po.currency}
                      </div>
                    </div>
                    <button
                      onClick={() => handleOpenGrModal(po)}
                      className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg border border-slate-200 transition-colors"
                    >
                      + Record Goods Receipt
                    </button>
                  </div>
                </div>

                {/* Line Items Table */}
                <div className="overflow-x-auto">
                  <table className="min-w-full text-xs">
                    <thead>
                      <tr className="text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-100">
                        <th className="pb-2 text-left">#</th>
                        <th className="pb-2 text-left">Description</th>
                        <th className="pb-2 text-center">Qty Ordered</th>
                        <th className="pb-2 text-center">Qty Received</th>
                        <th className="pb-2 text-right">Unit Price</th>
                        <th className="pb-2 text-right">Line Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {po.lines.map((l) => {
                        // calculate received qty
                        let qtyReceived = 0;
                        if (po.goodsReceipts) {
                          for (const gr of po.goodsReceipts) {
                            for (const grLine of gr.lines) {
                              if (grLine.purchaseOrderLineId === l.id) {
                                qtyReceived += grLine.quantityReceived;
                              }
                            }
                          }
                        }
                        return (
                          <tr key={l.id} className="text-slate-700">
                            <td className="py-2 text-slate-400">{l.lineNumber}</td>
                            <td className="py-2 font-medium">{l.description}</td>
                            <td className="py-2 text-center font-mono">{l.quantity}</td>
                            <td className="py-2 text-center font-mono">
                              <span className={qtyReceived >= l.quantity ? 'text-emerald-700 font-semibold' : 'text-amber-600'}>
                                {qtyReceived} / {l.quantity}
                              </span>
                            </td>
                            <td className="py-2 text-right font-mono">${l.unitPrice.toFixed(2)}</td>
                            <td className="py-2 text-right font-mono font-semibold">${l.totalAmount.toFixed(2)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* New Purchase Order Modal */}
      {isPoModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-2xl w-full p-6 border border-slate-200 animate-in fade-in max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-bold text-slate-900 mb-4">Create Purchase Order</h3>
            <form onSubmit={handleCreatePo} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    Supplier *
                  </label>
                  <select
                    required
                    value={poForm.supplierId}
                    onChange={(e) => setPoForm({ ...poForm, supplierId: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                  >
                    {suppliers.length === 0 && (
                      <option value="">No suppliers yet — add a supplier first</option>
                    )}
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    PO Number *
                  </label>
                  <input
                    type="text"
                    required
                    value={poForm.poNumber}
                    onChange={(e) => setPoForm({ ...poForm, poNumber: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    Issue Date
                  </label>
                  <input
                    type="date"
                    value={poForm.issueDate}
                    onChange={(e) => setPoForm({ ...poForm, issueDate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    Currency
                  </label>
                  <input
                    type="text"
                    value={poForm.currency}
                    onChange={(e) => setPoForm({ ...poForm, currency: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm uppercase"
                  />
                </div>
              </div>

              {/* Dynamic Line Items */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                    Line Items
                  </label>
                  <button
                    type="button"
                    onClick={handleAddLine}
                    className="text-xs text-emerald-600 font-semibold hover:text-emerald-700"
                  >
                    + Add Item Line
                  </button>
                </div>

                <div className="space-y-2">
                  {poForm.lines.map((line, idx) => (
                    <div key={idx} className="flex items-center space-x-2">
                      <input
                        type="text"
                        required
                        placeholder="Description"
                        value={line.description}
                        onChange={(e) => handleLineChange(idx, 'description', e.target.value)}
                        className="flex-1 px-3 py-1.5 border border-slate-300 rounded-md text-xs"
                      />
                      <input
                        type="number"
                        min="1"
                        placeholder="Qty"
                        value={line.quantity}
                        onChange={(e) => handleLineChange(idx, 'quantity', parseFloat(e.target.value) || 1)}
                        className="w-16 px-2 py-1.5 border border-slate-300 rounded-md text-xs font-mono text-center"
                      />
                      <input
                        type="number"
                        step="0.01"
                        placeholder="Price"
                        value={line.unitPrice}
                        onChange={(e) => handleLineChange(idx, 'unitPrice', parseFloat(e.target.value) || 0)}
                        className="w-24 px-2 py-1.5 border border-slate-300 rounded-md text-xs font-mono text-right"
                      />
                      <span className="text-xs font-mono w-24 text-right font-semibold">
                        ${(line.quantity * line.unitPrice).toFixed(2)}
                      </span>
                      {poForm.lines.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveLine(idx)}
                          className="p-1 text-slate-400 hover:text-red-500"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end space-x-2 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsPoModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 text-slate-700 text-sm font-semibold rounded-lg hover:bg-slate-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg shadow-sm transition-colors"
                >
                  Create Purchase Order
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Goods Receipt Modal */}
      {isGrModalOpen && selectedPo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-lg w-full p-6 border border-slate-200 animate-in fade-in">
            <h3 className="text-lg font-bold text-slate-900 mb-1">Record Goods Receipt</h3>
            <p className="text-xs text-slate-500 mb-4">
              Enter confirmed received quantities for PO <span className="font-mono font-bold text-slate-800">{selectedPo.poNumber}</span>
            </p>

            <form onSubmit={handleCreateGr} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    Receipt # *
                  </label>
                  <input
                    type="text"
                    required
                    value={grForm.receiptNumber}
                    onChange={(e) => setGrForm({ ...grForm, receiptNumber: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    Received Date
                  </label>
                  <input
                    type="date"
                    value={grForm.receivedDate}
                    onChange={(e) => setGrForm({ ...grForm, receivedDate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
              </div>

              <div className="space-y-2 border-t border-slate-100 pt-3">
                <span className="block text-xs font-semibold text-slate-700 uppercase tracking-wider">
                  Received Quantities per Line
                </span>
                {grForm.lines.map((line, idx) => (
                  <div key={line.purchaseOrderLineId} className="flex items-center justify-between text-xs p-2 bg-slate-50 rounded-lg border border-slate-200">
                    <div>
                      <div className="font-medium text-slate-800">{line.description}</div>
                      <div className="text-slate-400 text-[11px]">Ordered on PO: {line.quantityOrdered} units</div>
                    </div>
                    <div className="flex items-center space-x-2">
                      <span className="text-[11px] text-slate-500">Qty Received:</span>
                      <input
                        type="number"
                        min="0"
                        value={line.quantityReceived}
                        onChange={(e) => {
                          const updated = [...grForm.lines];
                          updated[idx].quantityReceived = parseFloat(e.target.value) || 0;
                          setGrForm({ ...grForm, lines: updated });
                        }}
                        className="w-20 px-2 py-1 border border-slate-300 rounded text-center font-mono text-xs bg-white"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex justify-end space-x-2 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsGrModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 text-slate-700 text-sm font-semibold rounded-lg hover:bg-slate-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg shadow-sm transition-colors"
                >
                  Save Goods Receipt
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

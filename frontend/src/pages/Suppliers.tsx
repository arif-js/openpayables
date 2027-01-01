import React, { useEffect, useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { apiRequest } from '../api/client';
import { Dialog, Empty, ErrorNote, Loading, PageHead } from '../components/ui';
import { plural } from '../lib/format';
import { Supplier } from '../types';

const EMPTY_FORM = {
  name: '',
  email: '',
  taxId: '',
  bankDetails: '',
  address: '',
};

const None: React.FC = () => <span className="text-ink-muted">None</span>;

export const Suppliers: React.FC = () => {
  const [suppliers, setSuppliers] = useState<Supplier[] | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const loadSuppliers = async () => {
    try {
      setLoadError(null);
      const data = await apiRequest<{ suppliers: Supplier[] }>('/suppliers');
      setSuppliers(data.suppliers);
    } catch (err: any) {
      setLoadError(err.message || 'Failed to load suppliers');
    }
  };

  useEffect(() => {
    loadSuppliers();
  }, []);

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setIsFormOpen(true);
  };

  const openEdit = (s: Supplier) => {
    setEditingId(s.id);
    setForm({
      name: s.name || '',
      email: s.email || '',
      taxId: s.taxId || '',
      bankDetails: s.bankDetails || '',
      address: s.address || '',
    });
    setFormError(null);
    setIsFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setFormError(null);
      setIsSaving(true);
      await apiRequest(editingId ? `/suppliers/${editingId}` : '/suppliers', {
        method: editingId ? 'PUT' : 'POST',
        body: JSON.stringify(form),
      });
      setIsFormOpen(false);
      setEditingId(null);
      setForm(EMPTY_FORM);
      loadSuppliers();
    } catch (err: any) {
      setFormError(err.message || 'Failed to save supplier');
    } finally {
      setIsSaving(false);
    }
  };

  const addButton = (
    <button type="button" onClick={openCreate} className="btn btn-primary">
      <Plus className="h-5 w-5" aria-hidden="true" />
      Add a supplier
    </button>
  );

  return (
    <div>
      <PageHead
        color="sheet"
        title="Suppliers"
        intro="Who you buy from, and where their money goes."
        cut={
          suppliers && suppliers.length > 0
            ? {
                value: suppliers.length,
                mode: 'count',
                figure: String(suppliers.length),
                caption: suppliers.length === 1 ? 'supplier' : 'suppliers',
              }
            : null
        }
        actions={addButton}
      />

      <div className="mt-3 space-y-3 px-3 sm:px-8 lg:px-0">
        {loadError && <ErrorNote onRetry={loadSuppliers}>{loadError}</ErrorNote>}
        {!suppliers ? (
          !loadError && <Loading label="Fetching your suppliers…" />
        ) : suppliers.length === 0 ? (
          <Empty title="No suppliers yet" action={addButton}>
            Add the first one yourself, or add an invoice and its supplier is created for you.
          </Empty>
        ) : (
          <table role="table" className="tbl tbl-slips-early">
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col">Supplier</th>
                <th scope="col">Tax ID</th>
                <th scope="col">Email</th>
                <th scope="col">Bank details</th>
                <th scope="col">Linked</th>
                <th scope="col">
                  <span className="sr-only">Edit</span>
                </th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {suppliers.map((s) => (
                <tr role="row" key={s.id}>
                  <td role="cell" className="max-xl:order-1">
                    <span className="block text-base font-bold">{s.name}</span>
                    {s.address && (
                      <span className="block text-sm text-ink-muted">{s.address}</span>
                    )}
                  </td>
                  <td role="cell" data-label="Tax ID" className="slip-wide whitespace-nowrap max-xl:order-3">
                    {s.taxId || <None />}
                  </td>
                  <td role="cell" data-label="Email" className="slip-wide break-words max-xl:order-4">
                    {s.email || <None />}
                  </td>
                  <td
                    role="cell"
                    data-label="Bank details"
                    className="slip-wide break-words max-xl:order-5 xl:max-w-[260px]"
                  >
                    {s.bankDetails || <None />}
                  </td>
                  <td
                    role="cell"
                    data-label="Linked"
                    className="slip-wide whitespace-nowrap max-xl:order-6"
                  >
                    {plural(s._count?.purchaseOrders || 0, 'order')},{' '}
                    {plural(s._count?.invoices || 0, 'invoice')}
                  </td>
                  <td role="cell" className="text-right max-xl:order-2">
                    <button
                      type="button"
                      onClick={() => openEdit(s)}
                      aria-label={`Edit ${s.name}`}
                      className="btn btn-plain btn-sm"
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {isFormOpen && (
        <Dialog
          title={editingId ? 'Edit supplier' : 'Add a supplier'}
          onClose={() => setIsFormOpen(false)}
        >
          <form onSubmit={handleSubmit} className="space-y-4">
            {formError && <ErrorNote>{formError}</ErrorNote>}
            <div>
              <label className="label" htmlFor="sup-name">
                Name
              </label>
              <input
                id="sup-name"
                type="text"
                required
                placeholder="Acme Industrial Supplies"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="field"
              />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="sup-email">
                  Email
                </label>
                <input
                  id="sup-email"
                  type="email"
                  placeholder="accounts@supplier.com"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="field"
                />
              </div>
              <div>
                <label className="label" htmlFor="sup-tax">
                  Tax ID
                </label>
                <input
                  id="sup-tax"
                  type="text"
                  placeholder="US-EIN-992120"
                  value={form.taxId}
                  onChange={(e) => setForm({ ...form, taxId: e.target.value })}
                  className="field"
                />
              </div>
            </div>
            <div>
              <label className="label" htmlFor="sup-bank">
                Bank details
              </label>
              <textarea
                id="sup-bank"
                rows={2}
                placeholder="Bank name, account number, routing code"
                value={form.bankDetails}
                onChange={(e) => setForm({ ...form, bankDetails: e.target.value })}
                className="field"
              />
              <p className="hint">Kept as a plain note. OpenPayables never moves money.</p>
            </div>
            <div>
              <label className="label" htmlFor="sup-address">
                Address
              </label>
              <input
                id="sup-address"
                type="text"
                placeholder="City, State, Country"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="field"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setIsFormOpen(false)} className="btn btn-plain">
                Cancel
              </button>
              <button type="submit" disabled={isSaving} className="btn btn-primary">
                {isSaving ? 'Saving…' : editingId ? 'Save changes' : 'Add supplier'}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  );
};

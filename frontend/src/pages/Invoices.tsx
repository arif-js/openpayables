import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, UploadCloud } from 'lucide-react';
import { apiRequest, downloadAuthenticatedFile, getAiHeaders } from '../api/client';
import { InvoiceReview } from '../components/InvoiceReview';
import { SampleType, UploadDialog } from '../components/UploadDialog';
import { Amount, Empty, ErrorNote, Fit, Loading, PageHead, StatusTag } from '../components/ui';
import { formatMoney, plural, sameCurrencyTotal } from '../lib/format';
import { Invoice, PurchaseOrder, Supplier } from '../types';

export const Invoices: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [invoices, setInvoices] = useState<Invoice[] | null>(null);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [demoMode, setDemoMode] = useState(false);
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadInvoices = async () => {
    try {
      setLoadError(null);
      const [invData, supData, poData] = await Promise.all([
        apiRequest<{ invoices: Invoice[] }>('/invoices'),
        apiRequest<{ suppliers: Supplier[] }>('/suppliers'),
        apiRequest<{ purchaseOrders: PurchaseOrder[] }>('/purchase-orders'),
      ]);
      setInvoices(invData.invoices);
      setSuppliers(supData.suppliers);
      setPurchaseOrders(poData.purchaseOrders);
    } catch (err: any) {
      setLoadError(err.message || 'Failed to load invoices');
    }
  };

  useEffect(() => {
    loadInvoices();
  }, []);

  useEffect(() => {
    apiRequest<{ ephemeralDemo?: boolean; demoMode?: boolean }>('/health')
      .then((res) => setDemoMode(Boolean(res.ephemeralDemo ?? res.demoMode)))
      .catch(() => undefined);
  }, []);

  const openInvoice = async (id: string) => {
    try {
      setError(null);
      const res = await apiRequest<{ invoice: Invoice }>(`/invoices/${id}`);
      setSelectedInvoice(res.invoice);
    } catch (err: any) {
      setError(err.message || 'Failed to open the invoice');
    }
  };

  // Auto-open invoice if `?inspect=<id>` is present in URL
  useEffect(() => {
    const inspectId = searchParams.get('inspect');
    if (inspectId) {
      openInvoice(inspectId).finally(() => {
        searchParams.delete('inspect');
        setSearchParams(searchParams, { replace: true });
      });
    }
  }, [searchParams]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;

    const formData = new FormData();
    formData.append('invoice', file);

    try {
      setIsSubmitting(true);
      setError(null);
      await apiRequest('/invoices/upload', {
        method: 'POST',
        headers: getAiHeaders(),
        body: formData,
      });
      setIsUploadOpen(false);
      loadInvoices();
    } catch (err: any) {
      setError(err.message || 'Failed to process invoice');
    } finally {
      input.value = '';
      setIsSubmitting(false);
    }
  };

  const handleSampleUpload = async (sampleType: SampleType) => {
    try {
      setIsSubmitting(true);
      setError(null);
      await apiRequest('/invoices/upload-sample', {
        method: 'POST',
        headers: getAiHeaders(),
        body: JSON.stringify({ sampleType }),
      });
      setIsUploadOpen(false);
      loadInvoices();
    } catch (err: any) {
      setError(err.message || 'Failed to generate sample invoice');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleExportCsv = async () => {
    try {
      setError(null);
      await downloadAuthenticatedFile('/invoices/export/csv', 'approved_invoices.csv');
    } catch (err: any) {
      setError(err.message || 'Failed to export CSV');
    }
  };

  const openUpload = () => {
    setError(null);
    setIsUploadOpen(true);
  };

  const total = invoices
    ? sameCurrencyTotal(invoices.map((i) => ({ amount: i.totalAmount, currency: i.currency })))
    : null;

  return (
    <div>
      <PageHead
        color="bill"
        title="Invoices"
        intro="Every bill that came in, held against its order and its delivery."
        cut={
          invoices && invoices.length > 0
            ? total
              ? {
                  value: total.amount,
                  figure: formatMoney(total.amount, total.currency),
                  caption: `across ${plural(invoices.length, 'invoice')}`,
                }
              : {
                  value: invoices.length,
                  mode: 'count',
                  figure: String(invoices.length),
                  caption: 'invoices, in more than one currency',
                }
            : null
        }
        actions={
          <>
            <button type="button" onClick={openUpload} className="btn btn-primary">
              <UploadCloud className="h-5 w-5" aria-hidden="true" />
              Add an invoice
            </button>
            <button type="button" onClick={handleExportCsv} className="btn btn-clear">
              <Download className="h-5 w-5" aria-hidden="true" />
              Export approved (CSV)
            </button>
          </>
        }
      />

      <div className="mt-3 space-y-3 px-3 sm:px-8 lg:px-0">
        {error && !isUploadOpen && <ErrorNote>{error}</ErrorNote>}
        {loadError && <ErrorNote onRetry={loadInvoices}>{loadError}</ErrorNote>}

        {!invoices ? (
          !loadError && <Loading label="Fetching your invoices…" />
        ) : invoices.length === 0 ? (
          <Empty
            title="No invoices yet"
            action={
              <button type="button" onClick={openUpload} className="btn btn-primary">
                <UploadCloud className="h-5 w-5" aria-hidden="true" />
                Add an invoice
              </button>
            }
          >
            Add a PDF or a photo of one. Its details are read for you and held against the order.
          </Empty>
        ) : (
          <table role="table" className="tbl tbl-slips">
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col">Invoice</th>
                <th scope="col">Supplier</th>
                <th scope="col">Order</th>
                <th scope="col">Fit</th>
                <th scope="col" className="text-right">
                  Amount
                </th>
                <th scope="col">Status</th>
                <th scope="col">
                  <span className="sr-only">Review</span>
                </th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {invoices.map((inv) => (
                <tr role="row" key={inv.id}>
                  <td role="cell" className="max-lg:order-1">
                    <span className="block min-w-[116px] max-w-[230px] break-words text-base font-bold">
                      {inv.invoiceNumber || 'Reading…'}
                    </span>
                    <span className="block max-w-[190px] truncate text-sm text-ink-muted">
                      {inv.fileName || 'Direct upload'}
                    </span>
                  </td>
                  <td role="cell" className="slip-wide max-lg:order-3">
                    {inv.supplier?.name || <span className="text-ink-muted">Not known yet</span>}
                    {inv.purchaseOrder && (
                      <span className="text-ink-muted lg:hidden">, {inv.purchaseOrder.poNumber}</span>
                    )}
                  </td>
                  <td role="cell" className="max-lg:!hidden">
                    <span className="block min-w-[100px] max-w-[160px] break-words">
                      {inv.purchaseOrder?.poNumber || <span className="text-ink-muted">None</span>}
                    </span>
                  </td>
                  <td role="cell" className="slip-wide max-lg:order-4">
                    <Fit invoice={inv} />
                  </td>
                  <td role="cell" className="text-right max-lg:order-2">
                    <Amount value={inv.totalAmount} currency={inv.currency} className="text-base" />
                  </td>
                  <td role="cell" className="self-center max-lg:order-5">
                    <StatusTag status={inv.status} />
                  </td>
                  <td role="cell" className="text-right max-lg:order-6">
                    <button
                      type="button"
                      onClick={() => openInvoice(inv.id)}
                      aria-label={`Review ${inv.invoiceNumber || 'invoice'}`}
                      className="btn btn-plain btn-sm"
                    >
                      Review
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {isUploadOpen && (
        <UploadDialog
          demoMode={demoMode}
          isSubmitting={isSubmitting}
          error={error}
          onFile={handleFileUpload}
          onSample={handleSampleUpload}
          onClose={() => setIsUploadOpen(false)}
        />
      )}

      {selectedInvoice && (
        <InvoiceReview
          key={selectedInvoice.id}
          invoice={selectedInvoice}
          suppliers={suppliers}
          purchaseOrders={purchaseOrders}
          onUpdate={setSelectedInvoice}
          onListChanged={loadInvoices}
          onClose={() => setSelectedInvoice(null)}
        />
      )}
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  AI_PRESET_DEFAULTS,
  apiRequest,
  downloadAuthenticatedFile,
  fetchAuthenticatedBlob,
  getAiHeaders,
  getClientAiSettings,
} from '../api/client';
import { Invoice, PurchaseOrder, Supplier } from '../types';
import {
  FileText,
  UploadCloud,
  CheckCircle,
  AlertTriangle,
  XCircle,
  Eye,
  Check,
  RotateCcw,
  Download,
  Sparkles,
  Pencil,
  Lock,
  ExternalLink,
  Plus,
  Trash2,
  Save,
} from 'lucide-react';

interface EditableLine {
  description: string;
  quantity: number;
  unitPrice: number;
}

export const Invoices: React.FC = () => {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [demoMode, setDemoMode] = useState<boolean>(false);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Left-pane document preview state
  const [leftTab, setLeftTab] = useState<'document' | 'ocr'>('document');
  const [docPreviewUrl, setDocPreviewUrl] = useState<string | null>(null);
  const [docMime, setDocMime] = useState<string>('application/pdf');
  const [isDocLoading, setIsDocLoading] = useState(false);

  // Manual edit mode state
  const [isEditing, setIsEditing] = useState(false);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [editInvoiceNumber, setEditInvoiceNumber] = useState('');
  const [editSupplierId, setEditSupplierId] = useState('');
  const [editPoId, setEditPoId] = useState('');
  const [editTaxAmount, setEditTaxAmount] = useState<number>(0);
  const [editLines, setEditLines] = useState<EditableLine[]>([]);

  // Approval action comment state
  const [actionComment, setActionComment] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const loadInvoices = async () => {
    try {
      setIsLoading(true);
      const [invData, supData, poData] = await Promise.all([
        apiRequest<{ invoices: Invoice[] }>('/invoices'),
        apiRequest<{ suppliers: Supplier[] }>('/suppliers'),
        apiRequest<{ purchaseOrders: PurchaseOrder[] }>('/purchase-orders'),
      ]);
      setInvoices(invData.invoices);
      setSuppliers(supData.suppliers);
      setPurchaseOrders(poData.purchaseOrders);
    } catch (err: any) {
      setError(err.message || 'Failed to load invoices');
    } finally {
      setIsLoading(false);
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

  // Auto-open invoice if `?inspect=<id>` is present in URL
  useEffect(() => {
    const inspectId = searchParams.get('inspect');
    if (inspectId) {
      apiRequest<{ invoice: Invoice }>(`/invoices/${inspectId}`)
        .then((res) => openInvoiceDetail(res.invoice))
        .catch(() => undefined)
        .finally(() => {
          searchParams.delete('inspect');
          setSearchParams(searchParams, { replace: true });
        });
    }
  }, [searchParams]);

  // Load authenticated PDF / image blob preview whenever selectedInvoice changes
  useEffect(() => {
    let activeUrl: string | null = null;
    let cancelled = false;

    if (!selectedInvoice) {
      setDocPreviewUrl(null);
      return;
    }

    setIsDocLoading(true);
    fetchAuthenticatedBlob(`/invoices/${selectedInvoice.id}/document`)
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
  }, [selectedInvoice?.id, selectedInvoice?.totalAmount, selectedInvoice?.invoiceNumber]);

  const populateEditForm = (inv: Invoice) => {
    setEditInvoiceNumber(inv.invoiceNumber || '');
    setEditSupplierId(inv.supplierId || '');
    setEditPoId(inv.purchaseOrderId || '');
    setEditTaxAmount(inv.taxAmount ?? 0);
    setEditLines(
      inv.lines.length > 0
        ? inv.lines.map((l) => ({
            description: l.description,
            quantity: l.quantity,
            unitPrice: l.unitPrice,
          }))
        : [{ description: 'Line Item', quantity: 1, unitPrice: inv.subtotal ?? 0 }]
    );
  };

  const openInvoiceDetail = (inv: Invoice) => {
    setSelectedInvoice(inv);
    setLeftTab('document');
    setActionError(null);
    setActionComment('');
    populateEditForm(inv);
    setIsEditing(inv.status === 'needs_manual_entry');
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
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
      setIsUploadModalOpen(false);
      loadInvoices();
    } catch (err: any) {
      setError(err.message || 'Failed to process invoice');
    } finally {
      e.target.value = '';
      setIsSubmitting(false);
    }
  };

  const handleSampleUpload = async (
    sampleType: 'clean_match' | 'quantity_mismatch' | 'duplicate'
  ) => {
    try {
      setIsSubmitting(true);
      setError(null);
      await apiRequest('/invoices/upload-sample', {
        method: 'POST',
        headers: getAiHeaders(),
        body: JSON.stringify({ sampleType }),
      });
      setIsUploadModalOpen(false);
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

  const handleSaveManualEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInvoice) return;

    const computedSubtotal = editLines.reduce(
      (sum, l) => sum + (Number(l.quantity) || 0) * (Number(l.unitPrice) || 0),
      0
    );
    const computedTotal = computedSubtotal + (Number(editTaxAmount) || 0);

    try {
      setIsSavingEdit(true);
      setActionError(null);
      const res = await apiRequest<{ invoice: Invoice }>(`/invoices/${selectedInvoice.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          invoiceNumber: editInvoiceNumber.trim(),
          supplierId: editSupplierId || '',
          purchaseOrderId: editPoId || '',
          taxAmount: Number(editTaxAmount) || 0,
          totalAmount: computedTotal,
          lines: editLines.map((l, idx) => ({
            lineNumber: idx + 1,
            description: l.description.trim() || 'Item',
            quantity: Number(l.quantity) || 1,
            unitPrice: Number(l.unitPrice) || 0,
          })),
        }),
      });
      setSelectedInvoice(res.invoice);
      populateEditForm(res.invoice);
      setIsEditing(false);
      loadInvoices();
    } catch (err: any) {
      setActionError(err.message || 'Failed to save invoice revision');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleApprove = async (invoiceId: string) => {
    try {
      setActionError(null);
      await apiRequest(`/invoices/${invoiceId}/approve`, {
        method: 'POST',
        body: JSON.stringify({ comment: actionComment || 'Approved' }),
      });
      setActionComment('');
      const updated = await apiRequest<{ invoice: Invoice }>(`/invoices/${invoiceId}`);
      setSelectedInvoice(updated.invoice);
      setIsEditing(false);
      loadInvoices();
    } catch (err: any) {
      setActionError(err.message || 'Approval failed');
    }
  };

  const handleReject = async (invoiceId: string) => {
    if (!actionComment.trim()) {
      setActionError('A rejection comment explaining the issue is required.');
      return;
    }
    try {
      setActionError(null);
      await apiRequest(`/invoices/${invoiceId}/reject`, {
        method: 'POST',
        body: JSON.stringify({ comment: actionComment }),
      });
      setActionComment('');
      const updated = await apiRequest<{ invoice: Invoice }>(`/invoices/${invoiceId}`);
      setSelectedInvoice(updated.invoice);
      loadInvoices();
    } catch (err: any) {
      setActionError(err.message || 'Rejection failed');
    }
  };

  const handleSendBack = async (invoiceId: string) => {
    try {
      setActionError(null);
      await apiRequest(`/invoices/${invoiceId}/send-back`, {
        method: 'POST',
        body: JSON.stringify({ comment: actionComment || 'Sent back for manual review' }),
      });
      setActionComment('');
      const updated = await apiRequest<{ invoice: Invoice }>(`/invoices/${invoiceId}`);
      setSelectedInvoice(updated.invoice);
      populateEditForm(updated.invoice);
      setIsEditing(true);
      loadInvoices();
    } catch (err: any) {
      setActionError(err.message || 'Failed to send back');
    }
  };

  const parseMatchReasons = (reasonsJson?: string | null): string[] => {
    if (!reasonsJson) return [];
    try {
      return JSON.parse(reasonsJson);
    } catch {
      return [];
    }
  };

  const editSubtotal = editLines.reduce(
    (acc, l) => acc + (Number(l.quantity) || 0) * (Number(l.unitPrice) || 0),
    0
  );
  const editTotal = editSubtotal + (Number(editTaxAmount) || 0);

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Invoices &amp; Matching Queue</h1>
          <p className="text-sm text-slate-500 mt-1">
            Intake PDF/image invoices, automated 2-way/3-way PO matching, manual revision, and approval routing.
          </p>
        </div>
        <div className="flex items-center space-x-3 self-start">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center space-x-2 px-3 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg shadow-sm transition-colors"
          >
            <Download className="w-4 h-4 text-slate-500" />
            <span>Export Approved (CSV)</span>
          </button>
          <button
            onClick={() => {
              setError(null);
              setIsUploadModalOpen(true);
            }}
            className="inline-flex items-center space-x-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg shadow-sm transition-colors"
          >
            <UploadCloud className="w-4 h-4" />
            <span>Upload Invoice</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-center space-x-2 text-sm text-red-700">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Invoices List */}
      {isLoading ? (
        <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-slate-500 text-sm">
          Loading invoices...
        </div>
      ) : invoices.length === 0 ? (
        <div className="bg-white rounded-xl border border-dashed border-slate-300 p-12 text-center">
          <FileText className="w-10 h-10 text-slate-400 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-slate-800">No invoices in queue</h3>
          <p className="text-sm text-slate-500 mt-1">
            Upload a PDF/image invoice to test automated extraction and matching.
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-slate-600 font-semibold text-xs uppercase tracking-wider">
              <tr>
                <th className="px-6 py-3.5 text-left">Invoice #</th>
                <th className="px-6 py-3.5 text-left">Supplier</th>
                <th className="px-6 py-3.5 text-left">Linked PO</th>
                <th className="px-6 py-3.5 text-right">Total Amount</th>
                <th className="px-6 py-3.5 text-center">Matching Status</th>
                <th className="px-6 py-3.5 text-center">Workflow Status</th>
                <th className="px-6 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {invoices.map((inv) => {
                const reasons = parseMatchReasons(inv.matchReasons);
                return (
                  <tr key={inv.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-6 py-4">
                      <div className="font-mono font-bold text-slate-900">
                        {inv.invoiceNumber || 'Processing...'}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {inv.fileName || 'Direct Upload'}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="font-medium text-slate-800">
                        {inv.supplier?.name || (
                          <span className="italic text-slate-400">Unresolved</span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4 font-mono text-xs text-slate-600">
                      {inv.purchaseOrder?.poNumber || (
                        <span className="text-slate-400 italic">None</span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-right font-mono font-bold text-slate-900">
                      ${inv.totalAmount?.toFixed(2)} {inv.currency}
                    </td>
                    <td className="px-6 py-4 text-center">
                      {inv.matchStatus === 'matched_3way' && (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                          <CheckCircle className="w-3.5 h-3.5 mr-1" /> 3-Way Match Passed
                        </span>
                      )}
                      {inv.matchStatus === 'matched_2way' && (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-800 border border-blue-200">
                          <CheckCircle className="w-3.5 h-3.5 mr-1" /> 2-Way Match Passed
                        </span>
                      )}
                      {inv.matchStatus === 'mismatched' && (
                        <span
                          className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-800 border border-red-200"
                          title={reasons.join(' | ')}
                        >
                          <AlertTriangle className="w-3.5 h-3.5 mr-1" /> Mismatch ({reasons.length})
                        </span>
                      )}
                      {inv.matchStatus === 'unmatched' && (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                          No PO Linked
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-center">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase tracking-wider ${
                          inv.status === 'approved'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : inv.status === 'rejected'
                            ? 'bg-red-50 text-red-700 border border-red-200'
                            : inv.status === 'needs_manual_entry'
                            ? 'bg-orange-50 text-orange-700 border border-orange-200'
                            : inv.status === 'pending_approval'
                            ? 'bg-amber-50 text-amber-700 border border-amber-200'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {inv.status.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button
                        onClick={async () => {
                          const res = await apiRequest<{ invoice: Invoice }>(`/invoices/${inv.id}`);
                          openInvoiceDetail(res.invoice);
                        }}
                        className="inline-flex items-center space-x-1 px-3 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Inspect &amp; Review</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Upload Modal */}
      {isUploadModalOpen &&
        (() => {
          const aiCfg = getClientAiSettings();
          const activeAiLabel =
            aiCfg.mode === 'demo'
              ? 'Instant Demo Parser (No API Key)'
              : aiCfg.mode === 'server_default'
              ? 'Server Default (.env / Ollama)'
              : `${AI_PRESET_DEFAULTS[aiCfg.mode].label} (${
                  aiCfg.model || AI_PRESET_DEFAULTS[aiCfg.mode].defaultModel
                })`;

          return (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
              <div className="bg-white rounded-xl shadow-xl max-w-lg w-full p-6 border border-slate-200 animate-in fade-in space-y-4">
                <div>
                  <h3 className="text-lg font-bold text-slate-900">Upload Supplier Invoice</h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Upload a PDF or scanned image (multimodal vision supported), or try a 1-click sample PDF.
                  </p>
                </div>

                <div className="p-2.5 px-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                  <div className="flex items-center space-x-1.5 text-slate-700">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                    <span>
                      Active AI: <strong className="text-slate-900">{activeAiLabel}</strong>
                    </span>
                  </div>
                  <Link
                    to="/settings"
                    className="text-emerald-700 hover:text-emerald-800 font-semibold underline"
                  >
                    Change / Add Key
                  </Link>
                </div>

                {error && (
                  <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg flex items-center space-x-2 text-xs text-red-700">
                    <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                {demoMode ? (
                  <div className="p-4 rounded-xl border border-amber-200 bg-amber-50 text-xs text-amber-900">
                    <div className="flex items-center space-x-2 font-semibold">
                      <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                      <span>Demo uploads are sample-only</span>
                    </div>
                    <p className="mt-1.5 text-amber-800">
                      Direct file upload is disabled on the public demo to keep it clean and fast.
                      Use the 1-Click Sample PDFs below to test the full workflow.
                    </p>
                  </div>
                ) : (
                  <div className="border-2 border-dashed border-slate-300 rounded-xl p-6 text-center hover:border-emerald-500 transition-colors bg-slate-50">
                    <UploadCloud className="w-9 h-9 text-emerald-600 mx-auto mb-2" />
                    <p className="text-sm font-semibold text-slate-800">
                      Click to browse or drag file here
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Supports PDF, PNG, JPG, WEBP (up to 10MB)
                    </p>
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.webp"
                      onChange={handleFileUpload}
                      disabled={isSubmitting}
                      className="mt-3 text-xs block mx-auto file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-emerald-50 file:text-emerald-700 hover:file:bg-emerald-100"
                    />
                  </div>
                )}

                <div className="space-y-2">
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Or Try a 1-Click Live Sample PDF:
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => handleSampleUpload('clean_match')}
                      className="p-2.5 rounded-lg border border-emerald-200 bg-emerald-50/60 hover:bg-emerald-100/70 text-left transition-colors disabled:opacity-50"
                    >
                      <div className="text-xs font-bold text-emerald-900">Clean 3-Way Match</div>
                      <div className="text-[11px] text-emerald-700">Matches PO-2026-001</div>
                    </button>

                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => handleSampleUpload('quantity_mismatch')}
                      className="p-2.5 rounded-lg border border-amber-200 bg-amber-50/60 hover:bg-amber-100/70 text-left transition-colors disabled:opacity-50"
                    >
                      <div className="text-xs font-bold text-amber-900">Qty Mismatch</div>
                      <div className="text-[11px] text-amber-700">15 billed vs 10 on PO</div>
                    </button>

                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => handleSampleUpload('duplicate')}
                      className="p-2.5 rounded-lg border border-red-200 bg-red-50/60 hover:bg-red-100/70 text-left transition-colors disabled:opacity-50"
                    >
                      <div className="text-xs font-bold text-red-900">Duplicate Bill</div>
                      <div className="text-[11px] text-red-700">Flags INV-2026-001</div>
                    </button>
                  </div>
                </div>

                {isSubmitting && (
                  <div className="flex items-center justify-center space-x-2 text-xs text-emerald-700 font-semibold pt-1">
                    <div className="w-4 h-4 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin"></div>
                    <span>Running document extraction &amp; PO matching...</span>
                  </div>
                )}

                <div className="pt-3 border-t border-slate-100 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setIsUploadModalOpen(false)}
                    className="px-4 py-2 border border-slate-300 text-slate-700 text-sm font-semibold rounded-lg hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

      {/* Side-by-Side Verification, Document Preview & Manual Revision Modal */}
      {selectedInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-6xl w-full h-[90vh] flex flex-col border border-slate-200 overflow-hidden animate-in fade-in">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
              <div className="flex items-center space-x-3">
                <div className="w-8 h-8 rounded-lg bg-emerald-600 flex items-center justify-center text-white font-bold text-sm">
                  AP
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 font-mono">
                    {selectedInvoice.invoiceNumber}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Supplier:{' '}
                    <span className="font-semibold text-slate-700">
                      {selectedInvoice.supplier?.name || 'Unassigned'}
                    </span>{' '}
                    • PO Reference:{' '}
                    <span className="font-mono font-semibold text-slate-700">
                      {selectedInvoice.purchaseOrder?.poNumber || 'None'}
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex items-center space-x-2.5">
                {selectedInvoice.status === 'approved' ? (
                  <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                    <Lock className="w-3 h-3 text-slate-500" />
                    <span>Locked (Approved)</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      populateEditForm(selectedInvoice);
                      setIsEditing(!isEditing);
                    }}
                    className={`inline-flex items-center space-x-1 px-3 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                      isEditing
                        ? 'bg-slate-800 text-white border-slate-800'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <Pencil className="w-3 h-3" />
                    <span>{isEditing ? 'Cancel Edit' : 'Edit & Re-Match'}</span>
                  </button>
                )}

                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase ${
                    selectedInvoice.status === 'approved'
                      ? 'bg-emerald-100 text-emerald-800'
                      : selectedInvoice.status === 'rejected'
                      ? 'bg-red-100 text-red-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {selectedInvoice.status.replace(/_/g, ' ')}
                </span>
                <button
                  onClick={() => setSelectedInvoice(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Modal Body: Side-by-Side Dual Pane */}
            <div className="flex-1 grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200 overflow-hidden">
              {/* Left Pane: Visual Document Preview + OCR & Workflow Steps */}
              <div className="p-6 overflow-y-auto space-y-4 bg-slate-50/40">
                <div className="flex items-center justify-between">
                  <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => setLeftTab('document')}
                      className={`px-3 py-1 rounded-md transition-colors ${
                        leftTab === 'document'
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Document Preview
                    </button>
                    <button
                      type="button"
                      onClick={() => setLeftTab('ocr')}
                      className={`px-3 py-1 rounded-md transition-colors ${
                        leftTab === 'ocr'
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      OCR &amp; Metadata
                    </button>
                  </div>

                  {docPreviewUrl && (
                    <a
                      href={docPreviewUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center space-x-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                    >
                      <span>Open Full Tab</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>

                {leftTab === 'document' ? (
                  <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                    {isDocLoading ? (
                      <div className="h-80 flex items-center justify-center text-xs text-slate-500">
                        Rendering document preview...
                      </div>
                    ) : docPreviewUrl ? (
                      docMime.startsWith('image/') ? (
                        <div className="p-3 bg-slate-100 flex items-center justify-center">
                          <img
                            src={docPreviewUrl}
                            alt={selectedInvoice.fileName || 'Invoice image'}
                            className="max-h-80 w-auto object-contain rounded"
                          />
                        </div>
                      ) : (
                        <iframe
                          src={docPreviewUrl}
                          title="Invoice PDF Preview"
                          className="w-full h-80 border-0"
                        />
                      )
                    ) : (
                      <div className="h-64 flex items-center justify-center text-xs text-slate-400">
                        Preview unavailable — switch to OCR &amp; Metadata tab.
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-3 text-xs">
                    <div className="grid grid-cols-2 gap-2 text-slate-600">
                      <div>
                        <span className="font-semibold text-slate-400">File Name:</span>{' '}
                        {selectedInvoice.fileName || 'N/A'}
                      </div>
                      <div>
                        <span className="font-semibold text-slate-400">Currency:</span>{' '}
                        {selectedInvoice.currency}
                      </div>
                      <div>
                        <span className="font-semibold text-slate-400">Issue Date:</span>{' '}
                        {selectedInvoice.issueDate?.split('T')[0] || 'N/A'}
                      </div>
                      <div>
                        <span className="font-semibold text-slate-400">Due Date:</span>{' '}
                        {selectedInvoice.dueDate?.split('T')[0] || 'N/A'}
                      </div>
                      {selectedInvoice.extractionRuns?.[0] && (
                        <div className="col-span-2">
                          <span className="font-semibold text-slate-400">AI Extractor:</span>{' '}
                          <span className="font-mono text-[11px] bg-slate-100 px-1.5 py-0.5 rounded">
                            {selectedInvoice.extractionRuns[0].provider}
                          </span>
                          {selectedInvoice.extractionRuns[0].confidenceScore != null && (
                            <span className="ml-2 text-emerald-700 font-semibold">
                              ({Math.round(selectedInvoice.extractionRuns[0].confidenceScore * 100)}% confidence)
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="pt-2 border-t border-slate-100">
                      <span className="font-semibold text-slate-400 block mb-1">
                        OCR / Vision Raw Extract:
                      </span>
                      <pre className="p-2.5 bg-slate-100 rounded-lg font-mono text-[11px] text-slate-800 whitespace-pre-wrap max-h-56 overflow-y-auto">
                        {selectedInvoice.rawText || 'No text extracted.'}
                      </pre>
                    </div>
                  </div>
                )}

                {/* Multi-Tier Approval Chain Status */}
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Approval Workflow Steps
                  </h4>
                  {selectedInvoice.approvalSteps && selectedInvoice.approvalSteps.length > 0 ? (
                    <div className="space-y-2">
                      {selectedInvoice.approvalSteps.map((step) => (
                        <div
                          key={step.id}
                          className="p-2.5 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-between text-xs"
                        >
                          <div>
                            <span className="font-semibold text-slate-900 uppercase">
                              Step {step.stepOrder}: {step.assignedRole}
                            </span>
                            {step.actionedByUser && (
                              <div className="text-[11px] text-slate-500">
                                Actioned by {step.actionedByUser.name} ({step.actionedByUser.role})
                              </div>
                            )}
                            {step.comment && (
                              <div className="text-[11px] italic text-slate-600 mt-0.5">
                                &ldquo;{step.comment}&rdquo;
                              </div>
                            )}
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              step.status === 'approved'
                                ? 'bg-emerald-100 text-emerald-800'
                                : step.status === 'rejected'
                                ? 'bg-red-100 text-red-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {step.status.replace(/_/g, ' ')}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400">No approval steps generated.</p>
                  )}
                </div>
              </div>

              {/* Right Pane: Matching Diagnostics, Manual Revision Form, or Approval Actions */}
              <div className="p-6 overflow-y-auto space-y-5 bg-white">
                {selectedInvoice.status === 'needs_manual_entry' && (
                  <div className="p-3.5 rounded-xl bg-orange-50 border border-orange-200 text-xs text-orange-900">
                    <strong className="font-bold">Manual Revision Requested:</strong> Amend the extracted fields or PO line quantities below and click{' '}
                    <strong>Save &amp; Re-Run PO Match</strong> to resubmit for approval.
                  </div>
                )}

                {/* Match Engine Diagnostics Banner */}
                {(() => {
                  const reasons = parseMatchReasons(selectedInvoice.matchReasons);
                  const isMismatchOrDup =
                    selectedInvoice.matchStatus === 'mismatched' || selectedInvoice.isDuplicate;
                  const isUnmatched = selectedInvoice.matchStatus === 'unmatched';

                  return (
                    <div
                      className={`p-4 rounded-xl border ${
                        isMismatchOrDup
                          ? 'bg-red-50 border-red-200 text-red-900'
                          : isUnmatched
                          ? 'bg-amber-50 border-amber-200 text-amber-900'
                          : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      }`}
                    >
                      <div className="flex items-start space-x-2.5">
                        {isMismatchOrDup ? (
                          <AlertTriangle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
                        ) : isUnmatched ? (
                          <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                        ) : (
                          <CheckCircle className="w-5 h-5 text-emerald-600 flex-shrink-0 mt-0.5" />
                        )}
                        <div>
                          <h4 className="font-bold text-sm">
                            {selectedInvoice.matchStatus === 'matched_3way' &&
                              '3-Way Match Verified (Invoice = PO = Goods Receipt)'}
                            {selectedInvoice.matchStatus === 'matched_2way' &&
                              '2-Way Match Verified (Invoice = PO)'}
                            {selectedInvoice.matchStatus === 'mismatched' &&
                              'Matching Engine Variance Flagged'}
                            {selectedInvoice.matchStatus === 'unmatched' &&
                              'No Matching Purchase Order Found'}
                          </h4>
                          {selectedInvoice.isDuplicate && (
                            <div className="font-semibold text-xs mt-1 text-red-700 bg-red-100/80 px-2 py-1 rounded">
                              Potential duplicate invoice detected!
                            </div>
                          )}
                          {reasons.length > 0 && (
                            <ul className="mt-2 space-y-1 text-xs">
                              {reasons.map((r, i) => (
                                <li key={i} className="list-disc ml-4 font-mono">
                                  {r}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {isEditing ? (
                  <form onSubmit={handleSaveManualEdit} className="space-y-4 border border-slate-200 rounded-xl p-4 bg-slate-50/60">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                        Manual Field Correction &amp; PO Re-Link
                      </h4>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 uppercase mb-1">
                          Invoice Number
                        </label>
                        <input
                          type="text"
                          required
                          value={editInvoiceNumber}
                          onChange={(e) => setEditInvoiceNumber(e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-mono bg-white"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 uppercase mb-1">
                          Tax Amount ({selectedInvoice.currency})
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={editTaxAmount}
                          onChange={(e) => setEditTaxAmount(parseFloat(e.target.value) || 0)}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-mono bg-white"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 uppercase mb-1">
                          Supplier
                        </label>
                        <select
                          value={editSupplierId}
                          onChange={(e) => setEditSupplierId(e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
                        >
                          <option value="">-- Unassigned --</option>
                          {suppliers.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 uppercase mb-1">
                          Linked Purchase Order
                        </label>
                        <select
                          value={editPoId}
                          onChange={(e) => setEditPoId(e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-mono bg-white"
                        >
                          <option value="">-- None / Auto-Detect --</option>
                          {purchaseOrders.map((po) => (
                            <option key={po.id} value={po.id}>
                              {po.poNumber} (${po.totalAmount.toFixed(2)})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-slate-600 uppercase">
                          Line Items
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setEditLines([
                              ...editLines,
                              { description: '', quantity: 1, unitPrice: 0 },
                            ])
                          }
                          className="inline-flex items-center space-x-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add Line</span>
                        </button>
                      </div>

                      {editLines.map((line, idx) => (
                        <div key={idx} className="flex items-center space-x-2">
                          <input
                            type="text"
                            required
                            placeholder="Description"
                            value={line.description}
                            onChange={(e) => {
                              const next = [...editLines];
                              next[idx] = { ...next[idx], description: e.target.value };
                              setEditLines(next);
                            }}
                            className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded-md text-xs bg-white"
                          />
                          <input
                            type="number"
                            min="0.01"
                            step="any"
                            value={line.quantity}
                            onChange={(e) => {
                              const next = [...editLines];
                              next[idx] = {
                                ...next[idx],
                                quantity: parseFloat(e.target.value) || 0,
                              };
                              setEditLines(next);
                            }}
                            className="w-16 px-2 py-1.5 border border-slate-300 rounded-md text-xs font-mono text-center bg-white"
                          />
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={line.unitPrice}
                            onChange={(e) => {
                              const next = [...editLines];
                              next[idx] = {
                                ...next[idx],
                                unitPrice: parseFloat(e.target.value) || 0,
                              };
                              setEditLines(next);
                            }}
                            className="w-24 px-2 py-1.5 border border-slate-300 rounded-md text-xs font-mono text-right bg-white"
                          />
                          {editLines.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setEditLines(editLines.filter((_, i) => i !== idx))
                              }
                              className="p-1 text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>

                    <div className="p-2.5 bg-white rounded-lg border border-slate-200 flex justify-between text-xs font-mono">
                      <span>Subtotal: ${editSubtotal.toFixed(2)} + Tax: ${Number(editTaxAmount || 0).toFixed(2)}</span>
                      <span className="font-bold text-slate-900">
                        New Total: ${editTotal.toFixed(2)} {selectedInvoice.currency}
                      </span>
                    </div>

                    {actionError && (
                      <p className="text-xs text-red-600 font-medium">{actionError}</p>
                    )}

                    <div className="flex justify-end space-x-2">
                      <button
                        type="button"
                        onClick={() => setIsEditing(false)}
                        className="px-3 py-1.5 border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg bg-white hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={isSavingEdit}
                        className="inline-flex items-center space-x-1.5 px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg shadow-sm disabled:opacity-50"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{isSavingEdit ? 'Re-Matching...' : 'Save & Re-Run PO Match'}</span>
                      </button>
                    </div>
                  </form>
                ) : (
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                      Invoiced Line Items vs PO
                    </h4>
                    <div className="border border-slate-200 rounded-lg overflow-hidden">
                      <table className="min-w-full text-xs">
                        <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                          <tr>
                            <th className="py-2 px-3 text-left">Description</th>
                            <th className="py-2 px-2 text-center">Inv Qty</th>
                            <th className="py-2 px-2 text-right">Inv Price</th>
                            <th className="py-2 px-3 text-right">Line Total</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 font-mono">
                          {selectedInvoice.lines.map((line) => (
                            <tr key={line.id}>
                              <td className="py-2 px-3 font-sans text-slate-900 font-medium">
                                {line.description}
                              </td>
                              <td className="py-2 px-2 text-center">{line.quantity}</td>
                              <td className="py-2 px-2 text-right">
                                ${line.unitPrice.toFixed(2)}
                              </td>
                              <td className="py-2 px-3 text-right font-bold">
                                ${line.totalAmount.toFixed(2)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="mt-3 p-3 bg-slate-50 rounded-lg flex justify-between items-center text-sm">
                      <span className="font-semibold text-slate-600">Total Invoice Amount:</span>
                      <span className="font-mono text-base font-bold text-slate-900">
                        ${selectedInvoice.totalAmount?.toFixed(2)} {selectedInvoice.currency}
                      </span>
                    </div>
                  </div>
                )}

                {/* Approver / Admin Action Bar */}
                {!isEditing &&
                  selectedInvoice.status === 'pending_approval' &&
                  (() => {
                    const nextPending = selectedInvoice.approvalSteps?.find(
                      (s) => s.status === 'pending'
                    );
                    const canAct =
                      user?.role === 'admin' ||
                      (nextPending && user?.role === nextPending.assignedRole);

                    if (!canAct) {
                      return (
                        <div className="pt-4 border-t border-slate-200">
                          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600">
                            Awaiting <strong className="uppercase">{nextPending?.assignedRole || 'admin'}</strong> signoff. Your current role (<strong className="uppercase">{user?.role}</strong>) can inspect or edit unapproved fields, while an authorized approver signs off.
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div className="pt-4 border-t border-slate-200 space-y-3">
                        <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider">
                          Approval / Rejection Comments
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. Verified with dock supervisor. Approved for payment."
                          value={actionComment}
                          onChange={(e) => setActionComment(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                        />

                        {actionError && (
                          <p className="text-xs text-red-600 font-medium">{actionError}</p>
                        )}

                        <div className="flex items-center space-x-2 pt-1">
                          <button
                            onClick={() => handleApprove(selectedInvoice.id)}
                            className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg shadow-sm transition-colors flex items-center justify-center space-x-1"
                          >
                            <Check className="w-4 h-4" />
                            <span>Approve Step</span>
                          </button>

                          <button
                            onClick={() => handleReject(selectedInvoice.id)}
                            className="py-2 px-4 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-lg shadow-sm transition-colors flex items-center justify-center space-x-1"
                          >
                            <XCircle className="w-4 h-4" />
                            <span>Reject</span>
                          </button>

                          <button
                            onClick={() => handleSendBack(selectedInvoice.id)}
                            className="py-2 px-3 border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg transition-colors flex items-center justify-center space-x-1"
                            title="Send back for manual entry"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Send Back</span>
                          </button>
                        </div>
                      </div>
                    );
                  })()}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

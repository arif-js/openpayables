import React, { useEffect, useState } from 'react';
import { apiRequest } from '../api/client';
import { Invoice } from '../types';
import { CheckSquare, AlertTriangle, CheckCircle, Eye } from 'lucide-react';
import { Link } from 'react-router-dom';

export const Approvals: React.FC = () => {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const loadApprovals = async () => {
    try {
      setIsLoading(true);
      const data = await apiRequest<{ invoices: Invoice[] }>('/invoices?status=pending_approval');
      setInvoices(data.invoices);
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadApprovals();
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Approvals Queue</h1>
        <p className="text-sm text-slate-500 mt-1">
          Review and authorize pending supplier invoices requiring approval signoff.
        </p>
      </div>

      {isLoading ? (
        <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-slate-500 text-sm">
          Loading approval queue...
        </div>
      ) : invoices.length === 0 ? (
        <div className="bg-white rounded-xl border border-dashed border-slate-300 p-12 text-center">
          <CheckSquare className="w-10 h-10 text-emerald-500 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-slate-800">Queue is Clear!</h3>
          <p className="text-sm text-slate-500 mt-1">No invoices currently awaiting signoff.</p>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-slate-600 font-semibold text-xs uppercase tracking-wider">
              <tr>
                <th className="px-6 py-3.5 text-left">Invoice #</th>
                <th className="px-6 py-3.5 text-left">Supplier</th>
                <th className="px-6 py-3.5 text-left">Matching Status</th>
                <th className="px-6 py-3.5 text-right">Invoice Amount</th>
                <th className="px-6 py-3.5 text-center">Current Signoff Step</th>
                <th className="px-6 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {invoices.map((inv) => {
                const pendingStep = inv.approvalSteps?.find((s) => s.status === 'pending');
                return (
                  <tr key={inv.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-6 py-4 font-mono font-bold text-slate-900">
                      {inv.invoiceNumber}
                    </td>
                    <td className="px-6 py-4 font-medium text-slate-800">
                      {inv.supplier?.name}
                    </td>
                    <td className="px-6 py-4">
                      {inv.matchStatus === 'mismatched' ? (
                        <span className="inline-flex items-center text-xs font-semibold text-red-700 bg-red-50 border border-red-200 px-2 py-0.5 rounded-full">
                          <AlertTriangle className="w-3.5 h-3.5 mr-1" /> PO Mismatch Flagged
                        </span>
                      ) : (
                        <span className="inline-flex items-center text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                          <CheckCircle className="w-3.5 h-3.5 mr-1" /> {inv.matchStatus}
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-right font-mono font-bold text-slate-900">
                      ${inv.totalAmount?.toFixed(2)} {inv.currency}
                    </td>
                    <td className="px-6 py-4 text-center">
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase bg-purple-50 text-purple-700 border border-purple-200">
                        {pendingStep?.assignedRole || 'Approver'} Signoff
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <Link
                        to={`/invoices?inspect=${inv.id}`}
                        className="inline-flex items-center space-x-1 px-3 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Inspect &amp; Signoff</span>
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

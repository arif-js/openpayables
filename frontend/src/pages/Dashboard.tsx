import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, downloadAuthenticatedFile } from '../api/client';
import { DashboardMetrics } from '../types';
import { 
  CheckCircle2, 
  AlertTriangle, 
  Settings2, 
  Save, 
  FileText, 
  Clock, 
  Download, 
  ShieldCheck,
  Package
} from 'lucide-react';
import { Link } from 'react-router-dom';

export const Dashboard: React.FC = () => {
  const { user, updateOrganization } = useAuth();
  const org = user?.organization;
  const isAdmin = user?.role === 'admin';

  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [recentLogs, setRecentLogs] = useState<any[]>([]);

  const [toleranceAmount, setToleranceAmount] = useState<number>(
    org?.settings?.tolerance_amount ?? 1.00
  );
  const [tolerancePct, setTolerancePct] = useState<number>(
    org?.settings?.tolerance_percentage ?? 1.0
  );
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const loadDashboard = async () => {
    try {
      const data = await apiRequest<{ metrics: DashboardMetrics; recentActivity: any[] }>('/dashboard/stats');
      setMetrics(data.metrics);
      setRecentLogs(data.recentActivity);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  useEffect(() => {
    if (org) {
      setToleranceAmount(org.settings?.tolerance_amount ?? 1.0);
      setTolerancePct(org.settings?.tolerance_percentage ?? 1.0);
    }
  }, [org?.settings?.tolerance_amount, org?.settings?.tolerance_percentage]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;

    setIsSaving(true);
    setSaveSuccess(false);

    try {
      await updateOrganization({
        settings: {
          tolerance_amount: Number(toleranceAmount),
          tolerance_percentage: Number(tolerancePct),
        },
      });
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err) {
      console.error('Failed to update organization settings:', err);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header Banner */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2 text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-md w-fit mb-2">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Accounts Payable Pipeline Online</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900">
            Welcome, {user?.name}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Organization: <span className="font-semibold text-slate-800">{org?.name}</span> • Operating Currency: <span className="font-semibold text-emerald-700">{org?.currency}</span>
          </p>
        </div>

        <div className="flex items-center space-x-3 self-start md:self-auto">
          <button
            type="button"
            onClick={() =>
              downloadAuthenticatedFile('/invoices/export/csv', 'approved_invoices.csv').catch((err) =>
                console.error(err)
              )
            }
            className="inline-flex items-center space-x-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg border border-slate-300 transition-colors"
          >
            <Download className="w-4 h-4 text-slate-500" />
            <span>Export CSV</span>
          </button>
          <Link
            to="/settings"
            className="inline-flex items-center space-x-1.5 px-3 py-2 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg border border-slate-300 transition-colors"
          >
            <Settings2 className="w-4 h-4 text-emerald-600" />
            <span>AI Key / Demo Mode</span>
          </Link>
          <Link
            to="/invoices"
            className="inline-flex items-center space-x-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg shadow-sm transition-colors"
          >
            <FileText className="w-4 h-4" />
            <span>View Invoices</span>
          </Link>
        </div>
      </div>

      {/* KPI Financial Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Pending Amount */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Pending Approval</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="mt-3">
            <div className="text-2xl font-bold text-slate-900 font-mono">
              ${metrics?.pendingAmount.toFixed(2) || '0.00'}
            </div>
            <p className="text-xs text-slate-500 mt-1">
              {metrics?.pendingCount || 0} invoice(s) awaiting signoff
            </p>
          </div>
        </div>

        {/* Flagged Mismatches */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">PO Mismatches</span>
            <AlertTriangle className="w-4 h-4 text-red-500" />
          </div>
          <div className="mt-3">
            <div className="text-2xl font-bold text-red-600 font-mono">
              {metrics?.mismatchedCount || 0}
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Quantity or price variances flagged
            </p>
          </div>
        </div>

        {/* Approved Amount */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Approved</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-3">
            <div className="text-2xl font-bold text-emerald-700 font-mono">
              ${metrics?.approvedAmount.toFixed(2) || '0.00'}
            </div>
            <p className="text-xs text-slate-500 mt-1">
              {metrics?.approvedCount || 0} approved for accounting export
            </p>
          </div>
        </div>

        {/* Active POs & Suppliers */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Suppliers & POs</span>
            <Package className="w-4 h-4 text-blue-500" />
          </div>
          <div className="mt-3">
            <div className="text-2xl font-bold text-slate-900 font-mono">
              {metrics?.suppliersCount || 0} / {metrics?.poCount || 0}
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Authorized vendors & active POs
            </p>
          </div>
        </div>
      </div>

      {/* Interactive Testing Quick Links Card */}
      <div className="bg-gradient-to-r from-emerald-50 to-slate-50 p-6 rounded-xl border border-emerald-200">
        <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-2">
          🧪 Ready to test real accounts payable workflows:
        </h3>
        <p className="text-xs text-slate-600 mb-4">
          Two realistic supplier invoices are pre-seeded in the database to test the matching engine and multi-tier approval workflow immediately:
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Link
            to="/invoices"
            className="p-4 bg-white rounded-lg border border-emerald-300 shadow-sm hover:border-emerald-500 transition-colors block"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-bold text-emerald-800">INV-2026-001 (Clean 3-Way Match)</span>
              <span className="text-[10px] uppercase font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded">Passed</span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Matches PO-2026-001 & Goods Receipt GR-2026-001 for 4 executive chairs. Inspect and click <b>Approve</b>.
            </p>
          </Link>

          <Link
            to="/invoices"
            className="p-4 bg-white rounded-lg border border-red-300 shadow-sm hover:border-red-500 transition-colors block"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-bold text-red-800">INV-2026-002 (Quantity Mismatch)</span>
              <span className="text-[10px] uppercase font-bold bg-red-100 text-red-800 px-2 py-0.5 rounded">Mismatch</span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Billed for 15 steel bolts, but PO-2026-002 only authorized 10 bolts. See explicit diagnostic reasons and test <b>Reject with comment</b>.
            </p>
          </Link>
        </div>
      </div>

      {/* Tolerance Configuration & Role Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Organization Matching Tolerances Configuration */}
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
          <div className="flex items-center space-x-2.5 mb-4">
            <Settings2 className="w-5 h-5 text-emerald-600" />
            <h2 className="text-lg font-bold text-slate-900">AP Matching Tolerances</h2>
          </div>
          <p className="text-xs text-slate-500 mb-6">
            Configure acceptable rounding and variance thresholds between invoice totals and purchase order lines to prevent false-positive rejections.
          </p>

          <form onSubmit={handleSaveSettings} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Fixed Dollar Tolerance (±{org?.currency})
              </label>
              <div className="relative rounded-md shadow-sm">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  disabled={!isAdmin}
                  value={toleranceAmount}
                  onChange={(e) => setToleranceAmount(parseFloat(e.target.value) || 0)}
                  className="block w-full py-2 px-3 text-sm border border-slate-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 disabled:bg-slate-100 disabled:text-slate-500"
                />
              </div>
              <span className="text-[11px] text-slate-500 mt-1 block">
                Allow variances up to this fixed amount (e.g. $1.00 for tax/shipping differences).
              </span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                Percentage Variance Tolerance (±%)
              </label>
              <div className="relative rounded-md shadow-sm">
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  disabled={!isAdmin}
                  value={tolerancePct}
                  onChange={(e) => setTolerancePct(parseFloat(e.target.value) || 0)}
                  className="block w-full py-2 px-3 text-sm border border-slate-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 disabled:bg-slate-100 disabled:text-slate-500"
                />
              </div>
              <span className="text-[11px] text-slate-500 mt-1 block">
                Allow variances up to this percentage threshold (e.g. 1.0%).
              </span>
            </div>

            {isAdmin ? (
              <div className="pt-2 flex items-center space-x-3">
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center space-x-1.5 px-4 py-2 border border-transparent rounded-lg shadow-sm text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 transition-colors"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isSaving ? 'Saving...' : 'Save Settings'}</span>
                </button>
                {saveSuccess && (
                  <span className="text-xs text-emerald-600 font-semibold flex items-center">
                    <CheckCircle2 className="w-4 h-4 mr-1 inline" /> Settings updated
                  </span>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-400 italic pt-2">
                Only Admin users can modify organization matching tolerances.
              </p>
            )}
          </form>
        </div>

        {/* Audit Trail Activity */}
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
          <div className="flex items-center space-x-2.5 mb-4">
            <ShieldCheck className="w-5 h-5 text-emerald-600" />
            <h2 className="text-lg font-bold text-slate-900">Recent Audit Trail</h2>
          </div>
          <p className="text-xs text-slate-500 mb-4">
            Immutable log of all user actions and invoice status transitions:
          </p>

          {recentLogs.length === 0 ? (
            <p className="text-xs text-slate-400 italic">No activity recorded yet.</p>
          ) : (
            <div className="space-y-2.5">
              {recentLogs.map((log) => (
                <div key={log.id} className="p-2.5 bg-slate-50 rounded-lg border border-slate-200 text-xs flex justify-between items-center">
                  <div>
                    <span className="font-semibold text-slate-800">{log.action.replace('_', ' ')}</span>
                    <span className="text-slate-500 text-[11px] block">
                      {log.user ? `${log.user.name} (${log.user.role})` : 'System'}
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-400">
                    {new Date(log.createdAt).toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

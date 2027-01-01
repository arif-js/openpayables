import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, downloadAuthenticatedFile } from '../api/client';
import { CutEdge } from '../components/Cut';
import { ToleranceFields } from '../components/ToleranceFields';
import { Empty, ErrorNote, Loading, PageHead, SavedNote } from '../components/ui';
import { formatMoney, humanize, plural } from '../lib/format';
import { DashboardMetrics, Invoice } from '../types';
import { WaitingTable } from './Approvals';

const SHOWN = 6;

export const Dashboard: React.FC = () => {
  const { user, updateOrganization } = useAuth();
  const org = user?.organization;
  const currency = org?.currency || 'USD';
  const isAdmin = user?.role === 'admin';

  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [recentLogs, setRecentLogs] = useState<any[]>([]);
  const [waiting, setWaiting] = useState<Invoice[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [showDemoTips, setShowDemoTips] = useState(false);

  const [toleranceAmount, setToleranceAmount] = useState<number>(
    org?.settings?.tolerance_amount ?? 1.0
  );
  const [tolerancePct, setTolerancePct] = useState<number>(
    org?.settings?.tolerance_percentage ?? 1.0
  );
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const loadDashboard = async () => {
    try {
      setLoadError(null);
      const data = await apiRequest<{ metrics: DashboardMetrics; recentActivity: any[] }>(
        '/dashboard/stats'
      );
      setMetrics(data.metrics);
      setRecentLogs(data.recentActivity);
      const pending = await apiRequest<{ invoices: Invoice[] }>(
        '/invoices?status=pending_approval'
      );
      setWaiting(pending.invoices);
    } catch (err: any) {
      setLoadError(err.message || 'Failed to load the dashboard');
    }
  };

  useEffect(() => {
    loadDashboard();
    apiRequest<{ demoMode?: boolean }>('/health')
      .then((res) => setShowDemoTips(Boolean(res.demoMode)))
      .catch(() => undefined);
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
    setSaveError(null);

    try {
      await updateOrganization({
        settings: {
          tolerance_amount: Number(toleranceAmount),
          tolerance_percentage: Number(tolerancePct),
        },
      });
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err: any) {
      setSaveError(err.message || 'Failed to save the limits');
    } finally {
      setIsSaving(false);
    }
  };

  const approved = metrics?.approvedAmount ?? 0;

  const handleExport = () => {
    setExportError(null);
    downloadAuthenticatedFile('/invoices/export/csv', 'approved_invoices.csv').catch((err) =>
      setExportError(err.message || 'Failed to export CSV')
    );
  };

  return (
    <div>
      <PageHead
        color="bill"
        title="Still to sign off"
        intro={`Hello ${user?.name || ''}. This is what ${org?.name || 'your organization'} owes and hasn’t approved yet.`}
        cut={
          metrics && {
            value: metrics.pendingAmount,
            figure: formatMoney(metrics.pendingAmount, currency),
            caption:
              metrics.pendingCount === 0
                ? 'No open invoices'
                : `in ${plural(metrics.pendingCount, 'open invoice')}`,
          }
        }
        actions={
          <>
            <Link to="/approvals" className="btn btn-primary">
              Go to approvals
            </Link>
            <Link to="/invoices" className="btn btn-clear">
              All invoices
            </Link>
            <button type="button" onClick={handleExport} className="btn btn-clear">
              <Download className="h-5 w-5" aria-hidden="true" />
              Export approved (CSV)
            </button>
          </>
        }
      />

      <div className="mt-3 space-y-10 px-3 sm:px-8 lg:px-0">
        {(loadError || exportError) && (
          <div className="space-y-3">
            {exportError && <ErrorNote>{exportError}</ErrorNote>}
            {loadError && <ErrorNote onRetry={loadDashboard}>{loadError}</ErrorNote>}
          </div>
        )}

        <div className="grid grid-cols-1 items-start gap-10 xl:grid-cols-[minmax(0,1fr)_290px] xl:gap-8">
          <section aria-labelledby="waiting-title">
            <h2 id="waiting-title" className="h2 mb-3">
              Next to review
            </h2>
            {!waiting ? (
              !loadError && <Loading label="Fetching what is waiting…" />
            ) : waiting.length === 0 ? (
              <Empty
                title="Nothing is waiting"
                action={
                  <Link to="/invoices" className="btn btn-primary">
                    Add an invoice
                  </Link>
                }
              >
                New invoices show up here once they’ve been read and matched.
              </Empty>
            ) : (
              <>
                <WaitingTable invoices={waiting.slice(0, SHOWN)} />
                {waiting.length > SHOWN && (
                  <Link
                    to="/approvals"
                    className="mt-3 inline-flex min-h-[44px] items-center text-base font-bold underline underline-offset-4"
                  >
                    See all {waiting.length} waiting
                  </Link>
                )}
              </>
            )}

            {showDemoTips && (
              <div className="mt-4 border-2 border-dashed border-rule px-5 py-4">
                <h3 className="text-base font-bold">New here? Two invoices to try</h3>
                <p className="mt-1 max-w-[68ch] text-base text-ink-muted">
                  INV-2026-001 fits its order, so open it and approve it. INV-2026-002 bills 15
                  steel bolts when only 10 were ordered, so open it, see what sticks out, and
                  reject it with a comment.
                </p>
              </div>
            )}
          </section>

          {/* Three pieces, each cut by its own number */}
          <section aria-label="At a glance" className="sm:max-xl:grid sm:max-xl:grid-cols-3">
            <div className="bg-order px-5 pb-3 pt-5 text-white">
              <h2 className="text-base font-bold">Approved</h2>
              <p className="num mt-1 text-[28px] font-bold leading-tight">
                {metrics ? formatMoney(metrics.approvedAmount, currency) : '…'}
              </p>
              <p className="text-[15px]">
                {metrics ? `${plural(metrics.approvedCount, 'invoice')}, ready to export` : ' '}
              </p>
            </div>
            <div className="relative bg-misfit text-white">
              {approved > 0 && (
                <CutEdge
                  value={approved}
                  color="order"
                  height={24}
                  maxScale={1.8}
                  inset={20}
                  className="sm:max-xl:hidden"
                />
              )}
              <Link
                to="/invoices"
                className={`block px-5 pb-5 sm:max-xl:pt-5 ${approved > 0 ? 'pt-2' : 'pt-5'}`}
              >
                <h2 className="text-base font-bold">Don’t fit their order</h2>
                <p className="num mt-1 text-[28px] font-bold leading-tight">
                  {metrics ? metrics.mismatchedCount : '…'}
                </p>
                <p className="text-[15px]">
                  {metrics
                    ? `of ${plural(metrics.totalInvoices, 'invoice')}, ${metrics.rejectedCount} rejected`
                    : ' '}
                </p>
              </Link>
            </div>
            <div className="bg-receipt px-5 pb-5 pt-4">
              <h2 className="text-base font-bold">On the books</h2>
              <p className="mt-1 flex flex-wrap gap-x-5 text-lg font-bold">
                <Link to="/suppliers" className="underline underline-offset-4">
                  {metrics ? plural(metrics.suppliersCount, 'supplier') : '…'}
                </Link>
                <Link to="/purchase-orders" className="underline underline-offset-4">
                  {metrics ? plural(metrics.poCount, 'order') : '…'}
                </Link>
              </p>
            </div>
          </section>
        </div>

        <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-2 lg:gap-8">
          <section aria-labelledby="slack-title" className="sheet">
            <h2 id="slack-title" className="h2">
              How loose a fit is allowed
            </h2>
            <p className="mt-2 text-base text-ink-muted">
              Small gaps come from rounding, tax and shipping. Inside these limits an invoice still
              counts as a fit.
            </p>
            <form onSubmit={handleSaveSettings} className="mt-5 space-y-5">
              <ToleranceFields
                idPrefix="dash-tolerance"
                currency={currency}
                amount={toleranceAmount}
                percentage={tolerancePct}
                disabled={!isAdmin}
                onAmount={setToleranceAmount}
                onPercentage={setTolerancePct}
              />
              {saveError && <ErrorNote>{saveError}</ErrorNote>}
              {isAdmin ? (
                <div className="flex flex-wrap items-center gap-4">
                  <button type="submit" disabled={isSaving} className="btn btn-primary">
                    {isSaving ? 'Saving…' : 'Save limits'}
                  </button>
                  {saveSuccess && <SavedNote>Limits saved</SavedNote>}
                </div>
              ) : (
                <p className="text-[15px] text-ink-muted">Only an admin can change these.</p>
              )}
            </form>
          </section>

          <section aria-labelledby="trail-title" className="sheet">
            <h2 id="trail-title" className="h2">
              Audit trail
            </h2>
            <p className="mt-2 text-base text-ink-muted">
              Every step is recorded and can’t be edited.
            </p>
            {recentLogs.length === 0 ? (
              <p className="mt-5 text-base">
                {metrics ? 'Nothing has happened yet.' : loadError ? 'Not loaded.' : 'Loading…'}
              </p>
            ) : (
              <ol className="mt-5 border-l-[10px] border-ink">
                {recentLogs.map((log) => (
                  <li
                    key={log.id}
                    className="relative flex flex-wrap items-baseline justify-between gap-x-4 py-2.5 pl-4"
                  >
                    <span
                      aria-hidden="true"
                      className="absolute -left-[8px] top-[13px] h-3.5 w-2 bg-white"
                      style={{ clipPath: 'polygon(100% 0, 0 50%, 100% 100%)' }}
                    />
                    <span className="min-w-0">
                      <span className="font-bold">{humanize(log.action)}</span>
                      <span className="block text-sm text-ink-muted">
                        {log.user ? `${log.user.name} (${log.user.role})` : 'System'}
                      </span>
                    </span>
                    <time dateTime={log.createdAt} className="num text-sm text-ink-muted">
                      {new Date(log.createdAt).toLocaleString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </time>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};

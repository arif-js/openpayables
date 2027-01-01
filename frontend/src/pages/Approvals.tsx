import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../api/client';
import { Amount, Empty, ErrorNote, Fit, Loading, PageHead } from '../components/ui';
import { formatMoney, plural, sameCurrencyTotal } from '../lib/format';
import { Invoice } from '../types';

/** Pending invoices, one row each. Also used on the dashboard. */
export const WaitingTable: React.FC<{ invoices: Invoice[] }> = ({ invoices }) => (
  <table role="table" className="tbl tbl-slips">
    <thead role="rowgroup">
      <tr role="row">
        <th scope="col">Invoice</th>
        <th scope="col">Fit</th>
        <th scope="col">Signs next</th>
        <th scope="col" className="text-right">
          Amount
        </th>
        <th scope="col">
          <span className="sr-only">Review</span>
        </th>
      </tr>
    </thead>
    <tbody role="rowgroup">
      {invoices.map((inv) => {
        const pendingStep = inv.approvalSteps?.find((s) => s.status === 'pending');
        return (
          <tr role="row" key={inv.id}>
            <td role="cell" className="max-lg:order-1 lg:w-[30%]">
              <span className="block text-base font-bold">{inv.invoiceNumber}</span>
              <span className="block text-sm text-ink-muted">
                {inv.supplier?.name || 'No supplier yet'}
              </span>
            </td>
            <td role="cell" className="slip-wide max-lg:order-3">
              <Fit invoice={inv} />
            </td>
            <td role="cell" className="self-center max-lg:order-4">
              <span className="text-ink-muted lg:hidden">Signs next: </span>
              <span className="font-bold capitalize">{pendingStep?.assignedRole || 'approver'}</span>
            </td>
            <td role="cell" className="text-right max-lg:order-2">
              <Amount value={inv.totalAmount} currency={inv.currency} className="text-base" />
            </td>
            <td role="cell" className="text-right max-lg:order-5">
              <Link
                to={`/invoices?inspect=${inv.id}`}
                aria-label={`Review ${inv.invoiceNumber || 'invoice'}`}
                className="btn btn-plain btn-sm"
              >
                Review
              </Link>
            </td>
          </tr>
        );
      })}
    </tbody>
  </table>
);

export const Approvals: React.FC = () => {
  const [invoices, setInvoices] = useState<Invoice[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadApprovals = async () => {
    try {
      setError(null);
      const data = await apiRequest<{ invoices: Invoice[] }>('/invoices?status=pending_approval');
      setInvoices(data.invoices);
    } catch (err: any) {
      setError(err.message || 'Failed to load the approvals');
    }
  };

  useEffect(() => {
    loadApprovals();
  }, []);

  const total = invoices
    ? sameCurrencyTotal(invoices.map((i) => ({ amount: i.totalAmount, currency: i.currency })))
    : null;

  return (
    <div>
      <PageHead
        color="ink"
        title="Approvals"
        intro="Invoices waiting for someone to sign them off."
        cut={
          invoices && invoices.length > 0
            ? total
              ? {
                  value: total.amount,
                  figure: formatMoney(total.amount, total.currency),
                  caption: `${plural(invoices.length, 'invoice')} waiting for sign-off`,
                }
              : {
                  value: invoices.length,
                  mode: 'count',
                  figure: String(invoices.length),
                  caption: 'invoices waiting, in more than one currency',
                }
            : null
        }
      />
      <div className="mt-3 space-y-3 px-3 sm:px-8 lg:px-0">
        {error && <ErrorNote onRetry={loadApprovals}>{error}</ErrorNote>}
        {!invoices ? (
          !error && <Loading label="Fetching what is waiting…" />
        ) : invoices.length === 0 ? (
          <Empty
            title="Nothing is waiting"
            action={
              <Link to="/invoices" className="btn btn-plain">
                See all invoices
              </Link>
            }
          >
            Every invoice has been signed off, sent back or rejected.
          </Empty>
        ) : (
          <WaitingTable invoices={invoices} />
        )}
      </div>
    </div>
  );
};

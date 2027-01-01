import React, { useEffect, useRef } from 'react';
import { AlertTriangle, Check, RotateCw, X } from 'lucide-react';
import { CutMode, describeCut } from '../lib/cuts';
import { formatMoney, shortReasons, STATUS_LABELS } from '../lib/format';
import { Invoice } from '../types';
import { CutEdge, MiniJoint, PieceColor } from './Cut';

/* ------------------------------------------------------------------ */
/* Page head: a slab whose edge is cut by the page's main number       */
/* ------------------------------------------------------------------ */

const HEAD_TONES: Record<PieceColor, string> = {
  bill: 'bg-bill text-ink',
  order: 'bg-order text-white on-dark',
  receipt: 'bg-receipt text-ink',
  ink: 'bg-ink text-white on-dark',
  sheet: 'bg-white text-ink',
};

export const PageHead: React.FC<{
  color: PieceColor;
  title: string;
  intro: string;
  /** The number that cuts the edge. Left out while it is unknown. */
  cut?: { value: number; mode?: CutMode; figure: string; caption: string } | null;
  actions?: React.ReactNode;
}> = ({ color, title, intro, cut, actions }) => (
  <header>
    <div className={`px-5 pb-4 pt-6 sm:px-8 sm:pt-8 ${HEAD_TONES[color]}`}>
      <h1 className="font-display text-[40px] font-bold leading-[0.95] sm:text-[56px]">{title}</h1>
      <p className="mt-2 max-w-[60ch] text-pretty text-base">{intro}</p>
      <div className="mt-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
        <p className="min-h-[60px]">
          {cut && (
            <>
              <span className="num block text-[34px] font-bold leading-none tracking-[-0.01em] sm:text-[46px]">
                {cut.figure}
              </span>
              <span className="mt-1.5 block text-[15px]">{cut.caption}</span>
            </>
          )}
        </p>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
    </div>
    <div className="flex min-h-[36px] flex-wrap items-start gap-x-4 px-5 sm:px-8">
      {cut && cut.value > 0 && (
        <>
          <CutEdge
            value={cut.value}
            mode={cut.mode}
            color={color}
            className="min-w-0 flex-[1_1_260px]"
          />
          {cut.mode !== 'count' && (
            <p className="max-w-full flex-none pt-1.5 text-sm text-ink-muted">
              The edge is cut to this amount: {describeCut(cut.value)}.
            </p>
          )}
        </>
      )}
    </div>
  </header>
);

/* ------------------------------------------------------------------ */
/* States                                                              */
/* ------------------------------------------------------------------ */

export const Loading: React.FC<{ label: string }> = ({ label }) => (
  <div role="status" className="bg-white px-5 pb-8 pt-0">
    <div className="flex h-7 items-start gap-[3px] overflow-hidden" aria-hidden="true">
      {Array.from({ length: 14 }, (_, i) => (
        <span
          key={i}
          className="h-7 w-5 origin-top animate-cut bg-ground"
          style={{
            clipPath: 'polygon(0 0, 100% 0, 68% 100%, 32% 100%)',
            animationDelay: `${i * 70}ms`,
          }}
        />
      ))}
    </div>
    <p className="mt-5 text-base text-ink-muted">{label}</p>
  </div>
);

export const Empty: React.FC<{ title: string; children: React.ReactNode; action?: React.ReactNode }> = ({
  title,
  children,
  action,
}) => (
  <div className="border-2 border-dashed border-rule px-5 py-10 sm:px-8">
    <h2 className="h2">{title}</h2>
    <p className="mt-2 max-w-[56ch] text-base text-ink-muted">{children}</p>
    {action && <div className="mt-5">{action}</div>}
  </div>
);

export const ErrorNote: React.FC<{ children: React.ReactNode; onRetry?: () => void; className?: string }> = ({
  children,
  onRetry,
  className = '',
}) => (
  <div
    role="alert"
    className={`flex flex-wrap items-center gap-x-3 gap-y-2 bg-misfit-soft px-4 py-3 text-[15px] text-[#8f170d] ${className}`}
  >
    <AlertTriangle className="h-5 w-5 flex-none" aria-hidden="true" />
    <span className="min-w-0 flex-1 basis-48">{children}</span>
    {onRetry && (
      <button type="button" onClick={onRetry} className="btn btn-plain btn-sm">
        <RotateCw className="h-4 w-4" aria-hidden="true" />
        Try again
      </button>
    )}
  </div>
);

export const SavedNote: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span role="status" className="inline-flex items-center gap-1.5 text-[15px] font-bold text-order">
    <Check className="h-5 w-5" aria-hidden="true" />
    {children}
  </span>
);

/* ------------------------------------------------------------------ */
/* Invoice status and fit                                              */
/* ------------------------------------------------------------------ */

const STATUS_TONES: Record<Invoice['status'], string> = {
  processing: 'bg-ground text-ink',
  needs_manual_entry: 'bg-white text-ink ring-2 ring-inset ring-ink',
  pending_approval: 'bg-bill-soft text-bill-deep',
  approved: 'bg-order text-white',
  rejected: 'bg-misfit-soft text-[#8f170d]',
};

export const StatusTag: React.FC<{ status: Invoice['status'] }> = ({ status }) => (
  <span
    className={`inline-block whitespace-nowrap rounded-[2px] px-2 py-1 text-sm font-bold leading-tight ${STATUS_TONES[status]}`}
  >
    {STATUS_LABELS[status] || status}
  </span>
);

export const Tag: React.FC<{ children: React.ReactNode; tone?: string }> = ({
  children,
  tone = 'bg-ground text-ink',
}) => (
  <span
    className={`inline-block whitespace-nowrap rounded-[2px] px-2 py-1 text-sm font-bold leading-tight ${tone}`}
  >
    {children}
  </span>
);

/** The fit of one invoice, drawn and in words. */
export const Fit: React.FC<{ invoice: Invoice; width?: number }> = ({ invoice, width }) => {
  const reasons = shortReasons(invoice.matchReasons);
  const clash = invoice.matchStatus === 'mismatched' || invoice.isDuplicate;
  const words = invoice.isDuplicate
    ? 'Possible duplicate'
    : {
        matched_3way: 'Fits order and delivery',
        matched_2way: 'Fits order',
        mismatched: 'Doesn’t fit',
        unmatched: 'No order linked',
      }[invoice.matchStatus];

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <MiniJoint
        top={invoice.purchaseOrder ? invoice.purchaseOrder.totalAmount : null}
        bottom={invoice.totalAmount ?? 0}
        locked={invoice.status === 'approved'}
        accepted={!/TOTAL_VARIANCE/.test(invoice.matchReasons || '')}
        width={width}
      />
      <div className="min-w-[120px] leading-snug">
        <span className={`font-bold ${clash ? 'text-misfit' : 'text-ink'}`}>{words}</span>
        {clash && reasons && !(invoice.isDuplicate && reasons === 'Duplicate') && (
          <span className="block text-sm text-ink-muted">{reasons}</span>
        )}
      </div>
    </div>
  );
};

export const Amount: React.FC<{ value?: number | null; currency: string; className?: string }> = ({
  value,
  currency,
  className = '',
}) => (
  <span className={`num whitespace-nowrap font-bold ${className}`}>
    {formatMoney(value, currency)}{' '}
    <span className="text-sm font-normal text-ink-muted">{currency}</span>
  </span>
);

/* ------------------------------------------------------------------ */
/* Dialog: native, so focus, Escape and the page behind are handled    */
/* ------------------------------------------------------------------ */

export const Dialog: React.FC<{
  title: string;
  labelledBy?: string;
  onClose: () => void;
  children: React.ReactNode;
  size?: 'sm' | 'md' | 'full';
  bare?: boolean;
}> = ({ title, labelledBy, onClose, children, size = 'sm', bare = false }) => {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
      if (dialog.open) dialog.close();
    };
  }, []);

  const sizes = {
    sm: 'sm:max-w-[520px] sm:max-h-[92dvh]',
    md: 'sm:max-w-[720px] sm:max-h-[92dvh]',
    full: 'h-[100dvh] lg:h-[94dvh] lg:max-w-[1280px]',
  }[size];

  return (
    <dialog
      ref={ref}
      aria-label={labelledBy ? undefined : title}
      aria-labelledby={labelledBy}
      onCancel={(e) => {
        // A file picker inside the dialog also fires "cancel"; only react to our own.
        if (e.target !== ref.current) return;
        e.preventDefault();
        onClose();
      }}
      className={`m-0 mt-auto max-h-[100dvh] w-full max-w-full overflow-hidden bg-ground p-0 text-ink sm:m-auto ${sizes}`}
    >
      {bare ? (
        children
      ) : (
        <div className="flex max-h-[inherit] flex-col">
          <div className="flex items-center justify-between gap-4 bg-ink py-3 pl-5 pr-3 text-white on-dark sm:pl-6">
            <h2 className="font-display text-[28px] font-bold leading-none">{title}</h2>
            <CloseButton onClick={onClose} />
          </div>
          <div className="overflow-y-auto p-5 sm:p-6">{children}</div>
        </div>
      )}
    </dialog>
  );
};

export const CloseButton: React.FC<{ onClick: () => void }> = ({ onClick }) => (
  <button
    type="button"
    onClick={onClick}
    aria-label="Close"
    className="inline-flex h-11 w-11 flex-none items-center justify-center rounded-[3px] hover:bg-white/15"
  >
    <X className="h-6 w-6" aria-hidden="true" />
  </button>
);

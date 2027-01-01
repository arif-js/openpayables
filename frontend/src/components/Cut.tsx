import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CutMode, layoutCut, notchedStripPath, toothPath } from '../lib/cuts';

const COLORS = {
  bill: '#FFBD2E',
  order: '#0C5A50',
  receipt: '#BFACF5',
  misfit: '#E0301E',
  ink: '#21172E',
  sheet: '#FFFFFF',
};

export type PieceColor = 'bill' | 'order' | 'receipt' | 'ink' | 'sheet';

function useWidth<T extends HTMLElement>(): [React.RefObject<T>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Rounded up, so a fractional column never shows a sliver at the end.
    const measure = () => setWidth(Math.ceil(el.getBoundingClientRect().width));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return [ref, width];
}

/* ------------------------------------------------------------------ */
/* The edge of a whole slab, cut by one number                        */
/* ------------------------------------------------------------------ */

export const CutEdge: React.FC<{
  value: number;
  mode?: CutMode;
  color: PieceColor;
  height?: number;
  maxScale?: number;
  inset?: number;
  className?: string;
}> = ({ value, mode = 'amount', color, height = 34, maxScale = 2.7, inset = 0, className }) => {
  const [ref, width] = useWidth<HTMLDivElement>();
  const cut = useMemo(() => layoutCut([value], mode), [value, mode]);
  const scale = cut.width > 0 ? Math.min(maxScale, Math.max(0, width - inset * 2) / cut.width) : 1;

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className={`overflow-x-clip ${className ?? ''}`}
      style={{ height }}
    >
      {width > 0 && cut.teeth.length > 0 && (
        <svg width={width} height={height} className="block" style={{ marginTop: -1 }}>
          {cut.teeth.map((t, i) => (
            <path key={i} d={toothPath(t, scale, inset, 0, height, 1)} fill={COLORS[color]} />
          ))}
        </svg>
      )}
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* The joint: order, invoice and delivery held against each other      */
/* ------------------------------------------------------------------ */

export interface Piece {
  label: string;
  detail?: React.ReactNode;
  figure: React.ReactNode;
  value: number;
  /** Draws attention to the figure, e.g. a unit price above the order. */
  flagged?: boolean;
}

interface JointProps {
  bill: Piece;
  /** null draws an empty outline where the order should be. */
  order: Piece | null;
  orderMissing?: string;
  /** undefined leaves the delivery out. */
  receipt?: Piece;
  mode?: CutMode;
  /** Signed off: the gap closes and the pieces lock. */
  locked?: boolean;
  /** The server accepted the difference, so extra teeth are not an error. */
  accepted?: boolean;
  large?: boolean;
  /** The middle piece is normally the invoice. Recording a delivery uses "receipt". */
  billTone?: 'bill' | 'receipt';
}

const Slab: React.FC<{ piece: Piece; tone: string; large?: boolean; first?: boolean; last?: boolean }> = ({
  piece,
  tone,
  large,
  first,
  last,
}) => (
  <div
    className={`flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-4 ${tone} ${
      large ? 'sm:px-6' : ''
    } ${first ? 'pt-3' : 'pt-1'} ${last ? 'pb-3' : 'pb-1'}`}
  >
    <span className="min-w-0 text-sm font-bold">
      {piece.label}
      {piece.detail && <span className="ml-2 font-normal opacity-90">{piece.detail}</span>}
    </span>
    <span
      className={`num font-bold ${large ? 'text-xl sm:text-2xl' : 'text-[17px]'} ${
        piece.flagged ? 'bg-misfit px-1.5 text-white' : ''
      }`}
    >
      {piece.figure}
    </span>
  </div>
);

export const Joint: React.FC<JointProps> = ({
  bill,
  order,
  orderMissing = 'No order linked',
  receipt,
  mode = 'amount',
  locked = false,
  accepted = false,
  large = false,
  billTone = 'bill',
}) => {
  const [ref, width] = useWidth<HTMLDivElement>();
  const depth = large ? 30 : 22;
  const gap = locked ? 0 : 6;
  const left = large ? 20 : 16;

  const cut = useMemo(
    () => layoutCut([order?.value ?? 0, bill.value, receipt?.value ?? 0], mode),
    [order?.value, bill.value, receipt?.value, mode]
  );
  // A handful of counted teeth can be much bigger than a long amount.
  const maxScale = mode === 'count' ? (large ? 4.4 : 2.6) : large ? 2.6 : 2;
  const scale =
    cut.width > 0
      ? Math.min(maxScale, Math.max(0, width - left * 2) / cut.width)
      : 1;

  const inOrder = cut.teeth.filter((t) => t.has[0]);
  const inBill = cut.teeth.filter((t) => t.has[1]);
  const inReceipt = cut.teeth.filter((t) => t.has[2]);

  const billTeeth = (against: number, compare: boolean, base: number, dir: 1 | -1) =>
    // Fitting teeth first, so a tooth that hits solid material is drawn on top.
    [...inBill]
      .sort((a, b) => Number(b.has[against]) - Number(a.has[against]))
      .map((t, i) => {
        const clash = compare && !t.has[against] && !accepted;
        return (
          <path
            key={i}
            d={toothPath(t, scale, left, base, depth, dir)}
            fill={clash ? COLORS.misfit : COLORS[billTone]}
            stroke={clash ? '#FFFFFF' : undefined}
            strokeWidth={clash ? 1.5 : undefined}
            strokeLinejoin="round"
          />
        );
      });

  return (
    <div ref={ref} className="isolate overflow-x-clip">
      {order ? (
        <div>
          <Slab piece={order} tone="bg-order text-white" large={large} first />
          <svg width={width} height={depth} className="block" aria-hidden="true">
            {width > 0 && (
              <path
                d={notchedStripPath(inOrder, scale, left, width, depth, 'bottom')}
                fill={COLORS.order}
              />
            )}
          </svg>
        </div>
      ) : (
        <div
          className="border-2 border-dashed border-rule px-4 py-3 text-sm font-bold text-ink-muted"
          style={{ marginBottom: depth }}
        >
          {orderMissing}
        </div>
      )}

      <div className="piece relative z-10" style={{ marginTop: -depth + (order ? gap : 0) }}>
        <svg width={width} height={depth} className="block overflow-visible" aria-hidden="true">
          {width > 0 && billTeeth(0, Boolean(order), depth + 0.5, -1)}
        </svg>
        <Slab
          piece={bill}
          tone={billTone === 'bill' ? 'bg-bill text-ink' : 'bg-receipt text-ink'}
          large={large}
          last={!receipt}
        />
        {receipt && (
          <svg width={width} height={depth} className="block overflow-visible" aria-hidden="true">
            {width > 0 && billTeeth(2, true, -0.5, 1)}
          </svg>
        )}
      </div>

      {receipt && (
        <div className="piece relative" style={{ marginTop: -depth + gap }}>
          <svg width={width} height={depth} className="block" aria-hidden="true">
            {width > 0 && (
              <path
                d={notchedStripPath(inReceipt, scale, left, width, depth, 'top')}
                fill={COLORS.receipt}
              />
            )}
          </svg>
          <Slab piece={receipt} tone="bg-receipt text-ink" large={large} last />
        </div>
      )}
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* The small joint used in tables                                      */
/* ------------------------------------------------------------------ */

export const MiniJoint: React.FC<{
  /** The piece with the notches. null draws an empty outline. */
  top: number | null;
  bottom: number;
  topColor?: PieceColor;
  bottomColor?: PieceColor;
  mode?: CutMode;
  locked?: boolean;
  accepted?: boolean;
  width?: number;
}> = ({
  top,
  bottom,
  topColor = 'order',
  bottomColor = 'bill',
  mode = 'amount',
  locked = false,
  accepted = false,
  width = 148,
}) => {
  const cut = useMemo(() => layoutCut([top ?? 0, bottom], mode), [top, bottom, mode]);
  const depth = 13;
  const band = 5;
  const gap = locked ? 0 : 3;
  const left = 5;
  const scale = cut.width > 0 ? Math.min(1.25, (width - left * 2) / cut.width) : 1;
  const height = band + depth + gap + band;
  const base = band + depth + gap;
  const teeth = cut.teeth.filter((t) => t.has[1]);

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="block max-w-full flex-none"
      aria-hidden="true"
    >
      {top === null ? (
        <path d={`M1 1H${width - 1}`} stroke="#8C819B" strokeWidth="2" strokeDasharray="5 4" />
      ) : (
        <>
          <rect width={width} height={band + 0.5} fill={COLORS[topColor]} />
          <g transform={`translate(0 ${band})`}>
            <path
              d={notchedStripPath(
                cut.teeth.filter((t) => t.has[0]),
                scale,
                left,
                width,
                depth,
                'bottom'
              )}
              fill={COLORS[topColor]}
            />
          </g>
        </>
      )}
      <rect y={base - 0.5} width={width} height={band + 0.5} fill={COLORS[bottomColor]} />
      {[...teeth]
        .sort((a, b) => Number(b.has[0]) - Number(a.has[0]))
        .map((t, i) => {
          const clash = top !== null && !t.has[0] && !accepted;
          return (
            <path
              key={i}
              d={toothPath(t, scale, left, base, depth, -1)}
              fill={clash ? COLORS.misfit : COLORS[bottomColor]}
              stroke={clash ? '#FFFFFF' : undefined}
              strokeWidth={clash ? 1 : undefined}
              strokeLinejoin="round"
            />
          );
        })}
    </svg>
  );
};

/** The app mark: two pieces that fit. */
export const Mark: React.FC<{ size?: number }> = ({ size = 36 }) => (
  <svg width={size} height={size} viewBox="0 0 36 36" aria-hidden="true" className="flex-none">
    <path d="M0 0H36V19H31L28.5 12L26 19H20L16.5 7H8.5L5 19H0Z" fill="#2F9C8B" />
    <path d="M0 36H36V22H31L28.5 15L26 22H20L16.5 10H8.5L5 22H0Z" fill="#FFBD2E" />
  </svg>
);

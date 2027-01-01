/**
 * Cuts: how a number becomes an edge.
 *
 * Before paper bills, a debt was cut into a stick. Wide notches stood for big
 * amounts and narrow ones for small amounts, and the two halves of the stick
 * only fitted each other if nobody had changed the number. This file does the
 * same for invoices, orders and deliveries.
 */

export type CutMode = 'amount' | 'count';

export interface Tooth {
  x: number;
  w: number;
  /** Depth as a share of the edge height, 0 to 1. */
  d: number;
  /** Width of the tip as a share of the tooth width. 0 is a point. */
  flat: number;
  /** Which of the compared numbers has this tooth, in input order. */
  has: boolean[];
}

export interface Cut {
  teeth: Tooth[];
  width: number;
}

interface Denomination {
  unit: number;
  name: string;
  w: number;
  d: number;
  flat: number;
}

const DENOMINATIONS: Denomination[] = [
  { unit: 1_000_000, name: 'million', w: 30, d: 1, flat: 0.8 },
  { unit: 100_000, name: 'hundred thousand', w: 24, d: 1, flat: 0.72 },
  { unit: 10_000, name: 'ten thousand', w: 19, d: 0.94, flat: 0.64 },
  { unit: 1_000, name: 'thousand', w: 14, d: 0.86, flat: 0.52 },
  { unit: 100, name: 'hundred', w: 9, d: 0.68, flat: 0.16 },
  { unit: 10, name: 'ten', w: 6, d: 0.48, flat: 0 },
  { unit: 1, name: 'one', w: 4, d: 0.32, flat: 0 },
];

const COUNT_TOOTH = { w: 9, d: 0.72, flat: 0.34 };
const CENTS_TOOTH = { w: 3, d: 0.22, flat: 0 };
const MAX_COUNT_TEETH = 40;
const MAX_TEETH_PER_UNIT = 30;
const TOOTH_GAP = 1.5;
const GROUP_GAP = 5;

const clean = (value: number): number =>
  Number.isFinite(value) ? Math.max(0, Math.round(value * 100) / 100) : 0;

function countsFor(whole: number): number[] {
  let rest = whole;
  return DENOMINATIONS.map((den) => {
    const count = Math.floor(rest / den.unit);
    rest -= count * den.unit;
    return Math.min(count, MAX_TEETH_PER_UNIT);
  });
}

/** Lays the teeth of several numbers on one shared grid, so they can be compared. */
export function layoutCut(input: number[], mode: CutMode = 'amount'): Cut {
  const values = input.map(clean);
  const wholes = values.map(Math.floor);
  const cents = values.map((v, i) => Math.round((v - wholes[i]) * 100));
  const teeth: Tooth[] = [];
  let x = 0;

  const add = (shape: { w: number; d: number; flat: number }, has: boolean[]) => {
    teeth.push({ x, ...shape, has });
    x += shape.w + TOOTH_GAP;
  };

  if (mode === 'count' && Math.max(...wholes) <= MAX_COUNT_TEETH) {
    const most = Math.max(...wholes);
    for (let i = 0; i < most; i += 1) {
      // Tallies are read in fives.
      if (i > 0 && i % 5 === 0) x += GROUP_GAP;
      add(
        COUNT_TOOTH,
        wholes.map((w) => i < w)
      );
    }
  } else {
    const all = wholes.map(countsFor);
    DENOMINATIONS.forEach((den, row) => {
      const most = Math.max(...all.map((counts) => counts[row]));
      if (most === 0) return;
      if (teeth.length > 0) x += GROUP_GAP;
      for (let i = 0; i < most; i += 1) {
        add(
          den,
          all.map((counts) => i < counts[row])
        );
      }
    });
  }

  // Cents: one shared sliver when they agree, one each when they don't.
  if (cents.some((c) => c > 0)) {
    if (teeth.length > 0) x += GROUP_GAP;
    if (cents.every((c) => c === cents[0])) {
      add(
        CENTS_TOOTH,
        cents.map(() => true)
      );
    } else {
      cents.forEach((c, i) => {
        if (c > 0)
          add(
            CENTS_TOOTH,
            cents.map((_, j) => j === i)
          );
      });
    }
  }

  return { teeth, width: Math.max(0, x - TOOTH_GAP) };
}

const round = (n: number): number => Math.round(n * 100) / 100;

/** One tooth, standing on `base` and pointing up (-1) or down (1). */
export function toothPath(
  tooth: Tooth,
  scale: number,
  left: number,
  base: number,
  height: number,
  direction: 1 | -1
): string {
  const x0 = left + tooth.x * scale;
  const w = tooth.w * scale;
  const tip = base + direction * tooth.d * height;
  const inset = (w * (1 - tooth.flat)) / 2;
  return `M${round(x0)} ${round(base)}L${round(x0 + inset)} ${round(tip)}L${round(
    x0 + w - inset
  )} ${round(tip)}L${round(x0 + w)} ${round(base)}Z`;
}

/** A strip `height` tall with its lower (or upper) edge notched. */
export function notchedStripPath(
  teeth: Tooth[],
  scale: number,
  left: number,
  width: number,
  height: number,
  edge: 'bottom' | 'top'
): string {
  const base = edge === 'bottom' ? height : 0;
  const far = edge === 'bottom' ? 0 : height;
  const dir = edge === 'bottom' ? -1 : 1;
  let path = `M0 ${far}L0 ${base}`;
  teeth.forEach((t) => {
    const x0 = left + t.x * scale;
    const w = t.w * scale;
    const tip = base + dir * t.d * height;
    const inset = (w * (1 - t.flat)) / 2;
    path += `L${round(x0)} ${base}L${round(x0 + inset)} ${round(tip)}L${round(
      x0 + w - inset
    )} ${round(tip)}L${round(x0 + w)} ${base}`;
  });
  return `${path}L${round(width)} ${base}L${round(width)} ${far}Z`;
}

/** "2 thousands, 9 hundreds, 7 tens": how to read an edge out loud. */
export function describeCut(value: number): string {
  const counts = countsFor(Math.floor(clean(value)));
  return DENOMINATIONS.map((den, i) =>
    counts[i] > 0 ? `${counts[i]} ${den.name}${counts[i] === 1 ? '' : 's'}` : ''
  )
    .filter(Boolean)
    .join(', ');
}

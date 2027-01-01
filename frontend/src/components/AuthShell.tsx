import React, { useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { Joint, Mark } from './Cut';
import { formatMoney } from '../lib/format';

const ORDERED = 4;
const PRICE = 300;

/** The sign-in screens: the product's idea on one side, the form on the other. */
export const AuthShell: React.FC<{
  title: string;
  intro: string;
  children: React.ReactNode;
}> = ({ title, intro, children }) => {
  const [billed, setBilled] = useState(ORDERED);
  const over = billed - ORDERED;

  return (
    <div className="flex min-h-screen flex-col lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <section className="on-dark order-2 flex flex-col justify-center bg-ink px-5 py-10 text-white sm:px-10 lg:order-1 lg:px-14">
        <p className="max-w-[12ch] font-display text-[clamp(44px,7vw,92px)] font-bold leading-[0.9]">
          Every bill has to fit its order.
        </p>
        <p className="mt-5 max-w-[46ch] text-lg text-[#d9d1e6]">
          OpenPayables holds each supplier invoice against what you ordered and what arrived. If
          someone billed you for more, you can see it before you sign.
        </p>

        <div className="mt-8 max-w-[560px]">
          <Joint
            mode="count"
            large
            order={{
              label: 'Ordered',
              detail: 'desk chairs',
              figure: ORDERED,
              value: ORDERED,
            }}
            bill={{
              label: 'Billed',
              detail: formatMoney(billed * PRICE),
              figure: billed,
              value: billed,
            }}
            receipt={{ label: 'Received', figure: ORDERED, value: ORDERED }}
          />
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="btn btn-clear w-11 px-0"
                aria-label="Bill one chair fewer"
                disabled={billed <= 1}
                onClick={() => setBilled((n) => n - 1)}
              >
                <Minus className="h-5 w-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                className="btn btn-clear w-11 px-0"
                aria-label="Bill one chair more"
                disabled={billed >= 10}
                onClick={() => setBilled((n) => n + 1)}
              >
                <Plus className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <p aria-live="polite" className="text-base">
              {over === 0 && 'It fits. Change the number billed and watch the edge.'}
              {over > 0 && `Doesn’t fit: billed for ${over} more than you ordered.`}
              {over < 0 && `Fits with room to spare: ${-over} not billed yet.`}
            </p>
          </div>
        </div>
      </section>

      <section className="order-1 flex flex-col justify-center px-5 py-8 sm:px-10 lg:order-2 lg:px-14">
        <div className="mx-auto w-full max-w-[440px]">
          <div className="flex items-center gap-3">
            <Mark size={40} />
            <span className="font-display text-[28px] font-bold leading-none">OpenPayables</span>
          </div>
          <h1 className="mt-8 font-display text-[44px] font-bold leading-[0.95]">{title}</h1>
          <p className="mt-2 text-base text-ink-muted">{intro}</p>
          <div className="mt-6">{children}</div>
        </div>
      </section>
    </div>
  );
};

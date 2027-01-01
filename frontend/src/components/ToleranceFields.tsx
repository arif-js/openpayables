import React from 'react';
import { formatMoney } from '../lib/format';

const EXAMPLE = 1320;

/** How far an invoice may be off and still fit. Used on the dashboard and in settings. */
export const ToleranceFields: React.FC<{
  idPrefix: string;
  currency: string;
  amount: number;
  percentage: number;
  disabled: boolean;
  onAmount: (value: number) => void;
  onPercentage: (value: number) => void;
}> = ({ idPrefix, currency, amount, percentage, disabled, onAmount, onPercentage }) => {
  // The engine allows whichever is larger.
  const slack = Math.max(Number(amount) || 0, (EXAMPLE * (Number(percentage) || 0)) / 100);

  return (
    <div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor={`${idPrefix}-amount`}>
            Fixed amount (±{currency})
          </label>
          <input
            id={`${idPrefix}-amount`}
            type="number"
            step="0.01"
            min="0"
            disabled={disabled}
            value={amount}
            onChange={(e) => onAmount(parseFloat(e.target.value) || 0)}
            className="field num"
          />
        </div>
        <div>
          <label className="label" htmlFor={`${idPrefix}-pct`}>
            Share of the order (±%)
          </label>
          <input
            id={`${idPrefix}-pct`}
            type="number"
            step="0.1"
            min="0"
            max="100"
            disabled={disabled}
            value={percentage}
            onChange={(e) => onPercentage(parseFloat(e.target.value) || 0)}
            className="field num"
          />
        </div>
      </div>
      <p className="hint num">
        The larger one counts. A {formatMoney(EXAMPLE, currency)} order fits an invoice from{' '}
        {formatMoney(Math.max(0, EXAMPLE - slack), currency)} to{' '}
        {formatMoney(EXAMPLE + slack, currency)}.
      </p>
    </div>
  );
};

import React from 'react';
import { Link } from 'react-router-dom';
import { UploadCloud } from 'lucide-react';
import { AI_PRESET_DEFAULTS, getClientAiSettings } from '../api/client';
import { MiniJoint } from './Cut';
import { Dialog, ErrorNote, Loading } from './ui';

export type SampleType = 'clean_match' | 'quantity_mismatch' | 'duplicate';

const SAMPLES: Array<{ type: SampleType; title: string; note: string; top: number; bottom: number }> = [
  { type: 'clean_match', title: 'One that fits', note: 'Matches PO-2026-001 in full', top: 1320, bottom: 1320 },
  { type: 'quantity_mismatch', title: 'One billed for too much', note: '15 billed, 10 on the order', top: 1100, bottom: 1650 },
  { type: 'duplicate', title: 'One sent twice', note: 'Same number as INV-2026-001', top: 1320, bottom: 1320 },
];

export const UploadDialog: React.FC<{
  demoMode: boolean;
  isSubmitting: boolean;
  error: string | null;
  onFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onSample: (type: SampleType) => void;
  onClose: () => void;
}> = ({ demoMode, isSubmitting, error, onFile, onSample, onClose }) => {
  const ai = getClientAiSettings();
  const reader =
    ai.mode === 'demo'
      ? 'the built in demo reader, no key needed'
      : ai.mode === 'server_default'
      ? 'the server’s own setup'
      : `${AI_PRESET_DEFAULTS[ai.mode].label} (${ai.model || AI_PRESET_DEFAULTS[ai.mode].defaultModel})`;

  return (
    <Dialog title="Add an invoice" onClose={onClose}>
      <div className="space-y-6">
        {error && <ErrorNote>{error}</ErrorNote>}

        {isSubmitting ? (
          <Loading label="Reading the invoice and holding it against its order…" />
        ) : (
          <>
            {demoMode ? (
              <p className="bg-bill-soft px-4 py-3 text-base text-bill-deep">
                <strong className="block text-ink">The public demo takes sample invoices only</strong>
                Your own files are switched off here to keep the demo clean and fast. The samples
                below go through the whole workflow.
              </p>
            ) : (
              <label className="relative block cursor-pointer border-2 border-dashed border-ink bg-white px-5 py-7 text-center transition-colors focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-ink hover:bg-bill-soft">
                <UploadCloud className="mx-auto h-8 w-8" aria-hidden="true" />
                <span className="mt-2 block text-lg font-bold">Choose a file or drop it here</span>
                <span className="block text-sm text-ink-muted">
                  PDF, PNG, JPG or WEBP, up to 10 MB
                </span>
                <input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.webp"
                  onChange={onFile}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
              </label>
            )}

            <div>
              <h3 className="text-base font-bold">
                {demoMode ? 'Pick a sample' : 'Or try a sample'}
              </h3>
              <div className="mt-2 space-y-[3px]">
                {SAMPLES.map((s) => (
                  <button
                    key={s.type}
                    type="button"
                    onClick={() => onSample(s.type)}
                    className="flex min-h-[60px] w-full flex-wrap items-center justify-between gap-x-4 gap-y-2 bg-white px-4 py-3 text-left transition-colors hover:bg-bill-soft"
                  >
                    <span>
                      <span className="block text-base font-bold">{s.title}</span>
                      <span className="block text-sm text-ink-muted">{s.note}</span>
                    </span>
                    <MiniJoint top={s.top} bottom={s.bottom} width={120} />
                  </button>
                ))}
              </div>
            </div>

            <p className="text-sm text-ink-muted">
              Read by {reader}.{' '}
              <Link to="/settings" className="font-bold text-ink underline underline-offset-4">
                Change how invoices are read
              </Link>
            </p>
          </>
        )}
      </div>
    </Dialog>
  );
};

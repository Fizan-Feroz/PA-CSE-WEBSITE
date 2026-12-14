import React from 'react';
import { CheckCircle2, Send, X } from 'lucide-react';

const BUTTON_CLASS =
  'btn-print inline-flex items-center gap-1.5 px-3 py-2 rounded-[2px] border-2 border-[#111111] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

// Shows what was just submitted. Approvers see "Publish now"; everyone else is told it waits.
export default function ContentReviewCard({ review, busy, onPublish, onDismiss }) {
  if (!review) return null;
  const { heading, rows, proposal, canApprove } = review;
  const needsHod = proposal?.needsRole === 'hod';

  return (
    <section
      aria-live="polite"
      aria-label="Submitted change"
      className="border-2 border-[#111111] rounded-[2px] bg-[#F0FDF4] shadow-print-sm p-3 sm:p-4 space-y-3 min-w-0"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2 min-w-0">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#166534]" />
          <div className="min-w-0">
            <h3 className="font-tech text-sm font-bold uppercase tracking-wider text-[#166534]">{heading}</h3>
            <p className="text-xs text-[#111111]/80 mt-0.5">
              {canApprove
                ? 'Check the details below, then publish it now.'
                : needsHod
                  ? 'Waiting for the HOD to approve. It is not public yet.'
                  : 'Waiting for the HOD to approve. It is not public yet.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss submitted change"
          className="p-0.5 hover:bg-[#111111]/10 rounded-[2px] cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {rows.length > 0 && (
        <dl className="grid gap-x-3 gap-y-1 text-xs sm:grid-cols-[max-content_1fr]">
          {rows.map(([label, value]) => (
            <React.Fragment key={label}>
              <dt className="font-tech font-bold uppercase tracking-wider text-[#111111]/70">{label}</dt>
              <dd className="break-words min-w-0">{String(value)}</dd>
            </React.Fragment>
          ))}
        </dl>
      )}

      {canApprove && proposal?.id && (
        <button
          type="button"
          onClick={() => onPublish(review)}
          disabled={busy}
          className={`${BUTTON_CLASS} bg-[#102D69] text-[#F6F2EB]`}
        >
          <Send className="w-3.5 h-3.5" />
          <span>{busy ? 'Publishing...' : 'Publish now'}</span>
        </button>
      )}
    </section>
  );
}

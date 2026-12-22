import React, { useState } from 'react';
import { Check, X, Clock, ShieldAlert, ChevronDown, ChevronUp, MessageSquare } from 'lucide-react';
import { canUserApprove } from './api';

const COLLECTION_LABELS = {
  notices: 'NOTICES',
  events: 'EVENTS',
  timetables: 'TIMETABLES',
  projects: 'PROJECTS',
  guides: 'PROJECT GUIDES',
  faculty: 'FACULTY DIRECTORY',
  courses: 'COURSES & SYLLABI',
  collegeInfo: 'COLLEGE INFO'
};

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function formatFieldValue(value) {
  if (value === undefined) return '(not set)';
  if (value === null) return 'null';
  if (typeof value === 'string') return value === '' ? '(empty)' : value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function formatTimestamp(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return String(isoString);
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function recordHintLabel(change) {
  const rec = isPlainObject(change?.after)
    ? change.after
    : isPlainObject(change?.before)
      ? change.before
      : null;
  if (!rec) return '';
  return rec.title || rec.name || rec.subject || rec.section || rec.code || '';
}

function getOpBadgeStyle(op) {
  if (op === 'add') return 'bg-cobalt text-paper-50';
  if (op === 'remove') return 'bg-danger text-paper-50';
  return 'bg-saffron text-ink';
}

function getStatusBadge(status) {
  if (status === 'published') {
    return {
      label: 'PUBLISHED',
      classes: 'bg-success text-paper-50'
    };
  }
  if (status === 'rejected') {
    return {
      label: 'REJECTED',
      classes: 'bg-danger text-paper-50'
    };
  }
  return {
    label: 'PENDING',
    classes: 'bg-saffron text-ink'
  };
}

function RecordFieldsBlock({ record, emptyLabel }) {
  if (!isPlainObject(record)) {
    return (
      <pre className="font-mono text-xs text-ink whitespace-pre-wrap break-words leading-relaxed">
        {record === undefined || record === null ? emptyLabel : formatFieldValue(record)}
      </pre>
    );
  }

  const entries = Object.entries(record);
  if (entries.length === 0) {
    return <p className="font-mono text-xs text-ink/65">{emptyLabel}</p>;
  }

  return (
    <dl className="space-y-1.5">
      {entries.map(([key, value]) => (
        <div key={key} className="min-w-0">
          <dt className="font-mono text-xs font-bold uppercase tracking-wider text-ink/70">
            {key}
          </dt>
          <dd className="font-mono text-xs text-ink whitespace-pre-wrap break-words">
            {formatFieldValue(value)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function ChangeDiffItem({ change, index }) {
  const [showUnchanged, setShowUnchanged] = useState(false);

  const op = change?.op || 'update';
  const collectionKey = change?.collection || 'content';
  const collectionLabel = COLLECTION_LABELS[collectionKey] || String(collectionKey).toUpperCase();
  const targetId = change?.id ? String(change.id) : '';
  const hint = recordHintLabel(change);

  const hasObjectDiff =
    op === 'update' && isPlainObject(change?.before) && isPlainObject(change?.after);

  let changedKeys = [];
  let unchangedKeys = [];

  if (hasObjectDiff) {
    const allKeys = Array.from(
      new Set([...Object.keys(change.before), ...Object.keys(change.after)])
    );
    allKeys.forEach((key) => {
      const same = JSON.stringify(change.before[key]) === JSON.stringify(change.after[key]);
      if (same) {
        unchangedKeys.push(key);
      } else {
        changedKeys.push(key);
      }
    });
  }

  return (
    <div className="border-2 border-ink rounded-[2px] bg-paper p-2.5 sm:p-3 min-w-0">
      <div className="flex flex-wrap items-center gap-1.5 pb-2 mb-2 border-b border-ink/25">
        <span className="font-mono text-xs font-bold text-ink/65">
          #{String(index + 1).padStart(2, '0')}
        </span>
        <span
          className={`font-tech text-xs font-bold uppercase tracking-wider px-1.5 py-0.5 border border-ink rounded-[2px] ${getOpBadgeStyle(op)}`}
        >
          {op}
        </span>
        <span className="font-tech text-xs font-bold uppercase tracking-wider px-1.5 py-0.5 bg-paper-50 border border-ink rounded-[2px] text-ink">
          {collectionLabel}
        </span>
        {targetId && (
          <span className="font-mono text-xs font-bold text-cobalt break-all">
            {targetId}
          </span>
        )}
        {hint && (
          <span className="text-xs font-medium text-ink/80 truncate max-w-full">
            · {String(hint)}
          </span>
        )}
      </div>

      {hasObjectDiff ? (
        <div className="space-y-2">
          {changedKeys.length === 0 ? (
            <p className="font-mono text-xs text-ink/70">
              No field differences detected.
            </p>
          ) : (
            changedKeys.map((key) => (
              <div
                key={key}
                className="border border-ink rounded-[2px] bg-paper-50 overflow-hidden"
              >
                <div className="px-2 py-1 bg-paper-200 border-b border-ink font-mono text-xs font-bold uppercase tracking-wider text-ink">
                  {key}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-ink">
                  <div className="p-2 bg-danger-bg-soft min-w-0">
                    <div className="font-tech text-xs font-bold uppercase tracking-widest text-danger mb-1">
                      BEFORE
                    </div>
                    <pre className="font-mono text-xs text-ink whitespace-pre-wrap break-words">
                      {formatFieldValue(change.before[key])}
                    </pre>
                  </div>
                  <div className="p-2 bg-[#EFF6FF] min-w-0">
                    <div className="font-tech text-xs font-bold uppercase tracking-widest text-cobalt mb-1">
                      AFTER
                    </div>
                    <pre className="font-mono text-xs text-ink whitespace-pre-wrap break-words">
                      {formatFieldValue(change.after[key])}
                    </pre>
                  </div>
                </div>
              </div>
            ))
          )}

          {unchangedKeys.length > 0 && (
            <div>
              <button
                type="button"
                onClick={() => setShowUnchanged((prev) => !prev)}
                className="inline-flex items-center gap-1 font-tech text-xs font-bold uppercase tracking-wider text-cobalt hover:underline cursor-pointer"
              >
                {showUnchanged ? (
                  <>
                    <ChevronUp className="w-3.5 h-3.5" />
                    Hide {unchangedKeys.length} unchanged field{unchangedKeys.length === 1 ? '' : 's'}
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-3.5 h-3.5" />
                    Show {unchangedKeys.length} unchanged field{unchangedKeys.length === 1 ? '' : 's'}
                  </>
                )}
              </button>
              {showUnchanged && (
                <div className="mt-1.5 p-2 border border-ink/40 rounded-[2px] bg-paper-50 space-y-1">
                  {unchangedKeys.map((key) => (
                    <div key={key} className="min-w-0">
                      <span className="font-mono text-xs font-bold uppercase text-ink/65 mr-1.5">
                        {key}:
                      </span>
                      <span className="font-mono text-xs text-ink/80 whitespace-pre-wrap break-words">
                        {formatFieldValue(change.after[key])}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 border border-ink rounded-[2px] overflow-hidden divide-y sm:divide-y-0 sm:divide-x divide-ink">
          <div className="p-2.5 bg-danger-bg-soft min-w-0">
            <div className="font-tech text-xs font-bold uppercase tracking-widest text-danger mb-1">
              BEFORE
            </div>
            <RecordFieldsBlock
              record={change?.before}
              emptyLabel="None (new entry)"
            />
          </div>
          <div className="p-2.5 bg-[#EFF6FF] min-w-0">
            <div className="font-tech text-xs font-bold uppercase tracking-widest text-cobalt mb-1">
              AFTER
            </div>
            <RecordFieldsBlock
              record={change?.after}
              emptyLabel="Removed (entry deleted)"
            />
          </div>
        </div>
      )}
    </div>
  );
}

export default function ProposalPreviewCard({
  proposal,
  me,
  onDecide,
  busyAction = '',
  compactMessage = false
}) {
  if (!proposal) return null;

  const statusInfo = getStatusBadge(proposal.status);
  const canApprove = canUserApprove(me, proposal);
  const isBusy = Boolean(busyAction);

  const changes =
    Array.isArray(proposal.preview) && proposal.preview.length > 0
      ? proposal.preview
      : Array.isArray(proposal.ops)
        ? proposal.ops.map((item) => ({
            collection: item.collection,
            id: item.id,
            op: item.op,
            before: null,
            after: item.fields || null
          }))
        : [];

  return (
    <article className="border-2 border-ink rounded-[2px] bg-paper-50 shadow-print-sm p-3 sm:p-4 space-y-3 min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5 mb-1">
            <span
              className={`font-tech text-xs font-bold uppercase tracking-wider px-1.5 py-0.5 border border-ink rounded-[2px] ${statusInfo.classes}`}
            >
              {statusInfo.label}
            </span>
            <span className="font-tech text-xs font-bold uppercase tracking-wider px-1.5 py-0.5 bg-paper-200 border border-ink rounded-[2px] text-ink">
              {proposal.source === 'whatsapp' ? 'WHATSAPP' : 'WEB'}
            </span>
            <span className="font-tech text-xs font-bold uppercase tracking-wider px-1.5 py-0.5 bg-paper border border-ink rounded-[2px] text-ink">
              {proposal.needsRole === 'hod' ? 'NEEDS HOD' : 'SELF-APPROVE'}
            </span>
          </div>
          <h3 className="font-sans text-sm sm:text-base font-semibold text-ink break-words">
            {proposal.summary || 'Proposed website update'}
          </h3>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink/75 font-mono">
        <span className="break-all">
          By: {proposal.by?.name || proposal.by?.username || 'Unknown'}
        </span>
        {proposal.createdAt && <span>{formatTimestamp(proposal.createdAt)}</span>}
      </div>

      {proposal.message && !compactMessage && (
        <div className="flex items-start gap-2 px-2.5 py-2 bg-paper border border-ink rounded-[2px] text-xs text-ink">
          <MessageSquare className="w-3.5 h-3.5 mt-0.5 shrink-0 text-cobalt" />
          <p className="whitespace-pre-wrap break-words min-w-0">{proposal.message}</p>
        </div>
      )}

      {changes.length > 0 ? (
        <div className="space-y-2.5">
          {changes.map((change, index) => (
            <ChangeDiffItem
              key={`${proposal.id || 'prop'}-${change.collection || 'col'}-${change.id || index}-${index}`}
              change={change}
              index={index}
            />
          ))}
        </div>
      ) : (
        <p className="font-mono text-xs text-ink/70">
          No field-level preview returned for this proposal.
        </p>
      )}

      {proposal.status === 'pending' && (
        <div className="pt-2 border-t-2 border-ink flex flex-wrap items-center justify-between gap-2">
          {canApprove ? (
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onDecide?.('approve', proposal)}
                className="btn-print flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-[2px] bg-cobalt hover:bg-cobalt-light disabled:opacity-60 text-paper-50 font-tech text-xs font-bold uppercase tracking-wider cursor-pointer"
              >
                <Check className="w-4 h-4 shrink-0" />
                <span>{busyAction === 'approve' ? 'APPROVING...' : 'APPROVE'}</span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onDecide?.('reject', proposal)}
                className="btn-print flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-[2px] bg-paper-50 hover:bg-danger-bg disabled:opacity-60 text-danger font-tech text-xs font-bold uppercase tracking-wider cursor-pointer"
              >
                <X className="w-4 h-4 shrink-0" />
                <span>{busyAction === 'reject' ? 'REJECTING...' : 'REJECT'}</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 w-full">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] bg-saffron border-2 border-ink font-tech text-xs font-bold tracking-wider text-ink">
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>waiting for HOD</span>
              </span>
              <span className="inline-flex items-center gap-1 text-xs text-ink/75">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-cobalt" />
                <span>HOD approval is required before publishing.</span>
              </span>
            </div>
          )}
        </div>
      )}
    </article>
  );
}

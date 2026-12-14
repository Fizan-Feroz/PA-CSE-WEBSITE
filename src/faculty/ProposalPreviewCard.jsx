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
  if (op === 'add') return 'bg-[#102D69] text-[#F6F2EB]';
  if (op === 'remove') return 'bg-[#991B1B] text-[#F6F2EB]';
  return 'bg-[#F5B700] text-[#111111]';
}

function getStatusBadge(status) {
  if (status === 'published') {
    return {
      label: 'PUBLISHED',
      classes: 'bg-[#166534] text-[#F6F2EB]'
    };
  }
  if (status === 'rejected') {
    return {
      label: 'REJECTED',
      classes: 'bg-[#991B1B] text-[#F6F2EB]'
    };
  }
  return {
    label: 'PENDING',
    classes: 'bg-[#F5B700] text-[#111111]'
  };
}

function RecordFieldsBlock({ record, emptyLabel }) {
  if (!isPlainObject(record)) {
    return (
      <pre className="font-mono text-xs text-[#111111] whitespace-pre-wrap break-words leading-relaxed">
        {record === undefined || record === null ? emptyLabel : formatFieldValue(record)}
      </pre>
    );
  }

  const entries = Object.entries(record);
  if (entries.length === 0) {
    return <p className="font-mono text-xs text-[#111111]/65">{emptyLabel}</p>;
  }

  return (
    <dl className="space-y-1.5">
      {entries.map(([key, value]) => (
        <div key={key} className="min-w-0">
          <dt className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#111111]/70">
            {key}
          </dt>
          <dd className="font-mono text-xs text-[#111111] whitespace-pre-wrap break-words">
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
    <div className="border-2 border-[#111111] rounded-[2px] bg-[#E6DED4] p-2.5 sm:p-3 min-w-0">
      <div className="flex flex-wrap items-center gap-1.5 pb-2 mb-2 border-b border-[#111111]/25">
        <span className="font-mono text-[10px] font-bold text-[#111111]/60">
          #{String(index + 1).padStart(2, '0')}
        </span>
        <span
          className={`font-tech text-[11px] font-bold uppercase tracking-wider px-1.5 py-0.5 border border-[#111111] rounded-[2px] ${getOpBadgeStyle(op)}`}
        >
          {op}
        </span>
        <span className="font-tech text-xs font-bold uppercase tracking-wider px-1.5 py-0.5 bg-[#F6F2EB] border border-[#111111] rounded-[2px] text-[#111111]">
          {collectionLabel}
        </span>
        {targetId && (
          <span className="font-mono text-[11px] font-bold text-[#102D69] break-all">
            {targetId}
          </span>
        )}
        {hint && (
          <span className="text-xs font-medium text-[#111111]/80 truncate max-w-full">
            · {String(hint)}
          </span>
        )}
      </div>

      {hasObjectDiff ? (
        <div className="space-y-2">
          {changedKeys.length === 0 ? (
            <p className="font-mono text-xs text-[#111111]/70">
              No field differences detected.
            </p>
          ) : (
            changedKeys.map((key) => (
              <div
                key={key}
                className="border border-[#111111] rounded-[2px] bg-[#F6F2EB] overflow-hidden"
              >
                <div className="px-2 py-1 bg-[#DCD2C6] border-b border-[#111111] font-mono text-[11px] font-bold uppercase tracking-wider text-[#111111]">
                  {key}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[#111111]">
                  <div className="p-2 bg-[#FEF2F2] min-w-0">
                    <div className="font-tech text-[10px] font-bold uppercase tracking-widest text-[#991B1B] mb-1">
                      BEFORE
                    </div>
                    <pre className="font-mono text-xs text-[#111111] whitespace-pre-wrap break-words">
                      {formatFieldValue(change.before[key])}
                    </pre>
                  </div>
                  <div className="p-2 bg-[#EFF6FF] min-w-0">
                    <div className="font-tech text-[10px] font-bold uppercase tracking-widest text-[#102D69] mb-1">
                      AFTER
                    </div>
                    <pre className="font-mono text-xs text-[#111111] whitespace-pre-wrap break-words">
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
                className="inline-flex items-center gap-1 font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69] hover:underline cursor-pointer"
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
                <div className="mt-1.5 p-2 border border-[#111111]/40 rounded-[2px] bg-[#F6F2EB] space-y-1">
                  {unchangedKeys.map((key) => (
                    <div key={key} className="min-w-0">
                      <span className="font-mono text-[10px] font-bold uppercase text-[#111111]/65 mr-1.5">
                        {key}:
                      </span>
                      <span className="font-mono text-xs text-[#111111]/80 whitespace-pre-wrap break-words">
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
        <div className="grid grid-cols-1 sm:grid-cols-2 border border-[#111111] rounded-[2px] overflow-hidden divide-y sm:divide-y-0 sm:divide-x divide-[#111111]">
          <div className="p-2.5 bg-[#FEF2F2] min-w-0">
            <div className="font-tech text-[10px] font-bold uppercase tracking-widest text-[#991B1B] mb-1">
              BEFORE
            </div>
            <RecordFieldsBlock
              record={change?.before}
              emptyLabel="None (new entry)"
            />
          </div>
          <div className="p-2.5 bg-[#EFF6FF] min-w-0">
            <div className="font-tech text-[10px] font-bold uppercase tracking-widest text-[#102D69] mb-1">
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
    <article className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print-sm p-3 sm:p-4 space-y-3 min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5 mb-1">
            <span
              className={`font-tech text-[11px] font-bold uppercase tracking-wider px-1.5 py-0.5 border border-[#111111] rounded-[2px] ${statusInfo.classes}`}
            >
              {statusInfo.label}
            </span>
            <span className="font-tech text-[11px] font-bold uppercase tracking-wider px-1.5 py-0.5 bg-[#DCD2C6] border border-[#111111] rounded-[2px] text-[#111111]">
              {proposal.source === 'whatsapp' ? 'WHATSAPP' : 'WEB'}
            </span>
            <span className="font-tech text-[11px] font-bold uppercase tracking-wider px-1.5 py-0.5 bg-[#E6DED4] border border-[#111111] rounded-[2px] text-[#111111]">
              {proposal.needsRole === 'hod' ? 'NEEDS HOD' : 'SELF-APPROVE'}
            </span>
          </div>
          <h3 className="font-sans text-sm sm:text-base font-semibold text-[#111111] break-words">
            {proposal.summary || 'Proposed website update'}
          </h3>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#111111]/75 font-mono">
        <span className="break-all">
          By: {proposal.by?.name || proposal.by?.username || 'Unknown'}
        </span>
        {proposal.createdAt && <span>{formatTimestamp(proposal.createdAt)}</span>}
      </div>

      {proposal.message && !compactMessage && (
        <div className="flex items-start gap-2 px-2.5 py-2 bg-[#E6DED4] border border-[#111111] rounded-[2px] text-xs text-[#111111]">
          <MessageSquare className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#102D69]" />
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
        <p className="font-mono text-xs text-[#111111]/70">
          No field-level preview returned for this proposal.
        </p>
      )}

      {proposal.status === 'pending' && (
        <div className="pt-2 border-t-2 border-[#111111] flex flex-wrap items-center justify-between gap-2">
          {canApprove ? (
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onDecide?.('approve', proposal)}
                className="btn-print flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-[2px] bg-[#102D69] hover:bg-[#163A96] disabled:opacity-60 text-[#F6F2EB] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer"
              >
                <Check className="w-4 h-4 shrink-0" />
                <span>{busyAction === 'approve' ? 'APPROVING...' : 'APPROVE'}</span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onDecide?.('reject', proposal)}
                className="btn-print flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-[2px] bg-[#F6F2EB] hover:bg-[#FEE2E2] disabled:opacity-60 text-[#991B1B] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer"
              >
                <X className="w-4 h-4 shrink-0" />
                <span>{busyAction === 'reject' ? 'REJECTING...' : 'REJECT'}</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 w-full">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] bg-[#F5B700] border-2 border-[#111111] font-tech text-xs font-bold tracking-wider text-[#111111]">
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>waiting for HOD</span>
              </span>
              <span className="inline-flex items-center gap-1 text-xs text-[#111111]/75">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-[#102D69]" />
                <span>HOD approval is required before publishing.</span>
              </span>
            </div>
          )}
        </div>
      )}
    </article>
  );
}

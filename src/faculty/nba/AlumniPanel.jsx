import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, Contact, ExternalLink, RefreshCw, ShieldCheck, Trash2, X } from 'lucide-react';
import { decideProposal, fetchContentCollections, submitContentOps } from '../api';
import { formatDateTime, routeApiError } from '../portalUtils';
import ContentReviewCard from '../ContentReviewCard';
import { removeOp } from '../contentUtils';
import { decideAlumniRequest, fetchAlumniRequests } from './alumniApi';
import { alumniLine, groupAlumniByBatch, safeProfileUrl } from './alumniUtils';

const BUTTON_CLASS =
  'btn-print inline-flex items-center gap-1.5 px-3 py-2 rounded-[2px] border-2 border-[#111111] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

function ProfileLink({ url }) {
  const safe = safeProfileUrl(url);
  if (!safe) return null;
  return (
    <a href={safe} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-[#102D69] underline break-all">
      <ExternalLink className="w-3 h-3 shrink-0" />
      <span>{safe}</span>
    </a>
  );
}

// HOD only: requests from the public "ask to be listed" form, and the published directory.
export default function AlumniPanel({ token, onSessionExpired, onPasswordChangeRequired }) {
  const [requests, setRequests] = useState([]);
  const [alumni, setAlumni] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [review, setReview] = useState(null);

  const handleError = useCallback(
    (err) => {
      if (routeApiError(err, { onSessionExpired, onPasswordChangeRequired })) return;
      setErrorMessage(err?.message || 'Something went wrong. Try again.');
    },
    [onSessionExpired, onPasswordChangeRequired]
  );

  const loadAll = useCallback(async () => {
    const [pending, collections] = await Promise.all([fetchAlumniRequests(token), fetchContentCollections(token)]);
    return {
      requests: Array.isArray(pending?.requests) ? pending.requests : [],
      alumni: Array.isArray(collections?.alumni) ? collections.alumni : []
    };
  }, [token]);

  useEffect(() => {
    let cancelled = false;
    loadAll()
      .then((next) => {
        if (cancelled) return;
        setRequests(next.requests);
        setAlumni(next.alumni);
      })
      .catch((err) => {
        if (!cancelled) handleError(err);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadAll, handleError]);

  function refresh() {
    setLoading(true);
    setErrorMessage('');
    return loadAll()
      .then((next) => {
        setRequests(next.requests);
        setAlumni(next.alumni);
      })
      .catch(handleError)
      .finally(() => setLoading(false));
  }

  const groups = useMemo(() => groupAlumniByBatch(alumni), [alumni]);

  async function decide(item, action) {
    if (action === 'reject' && !window.confirm(`Reject and delete the request from ${item.name}? Nothing is published.`)) return;
    setBusy(true);
    setErrorMessage('');
    setNotice('');
    try {
      await decideAlumniRequest(token, { id: item.id, action });
      setNotice(action === 'approve'
        ? `${item.name} is now listed. The public site shows it after the next page load.`
        : `The request from ${item.name} was deleted.`);
      await refresh();
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove(entry) {
    if (!window.confirm(`Remove ${entry.name} (${entry.batch}) from the public alumni list?`)) return;
    setBusy(true);
    setErrorMessage('');
    setNotice('');
    try {
      const result = await submitContentOps(token, { ops: [removeOp('alumni', entry.id)], note: 'Asked to be removed from the alumni list.' });
      setReview({
        heading: 'Removal from the alumni list submitted',
        rows: [['Name', entry.name], ['Batch', entry.batch]],
        proposal: result.proposal,
        canApprove: Boolean(result.canApprove)
      });
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  async function handlePublish(current) {
    if (!current.proposal?.id) return;
    setBusy(true);
    setErrorMessage('');
    try {
      const result = await decideProposal(token, { action: 'approve', id: current.proposal.id });
      if (!result.ok) {
        setErrorMessage(result.error || 'Could not publish this change.');
        return;
      }
      setNotice('Removed. The public site shows the change after the next page load.');
      setReview(null);
      await refresh();
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="alumni-panel-title"
      className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print p-4 sm:p-5 space-y-5 min-w-0"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 font-tech text-[11px] font-bold uppercase tracking-widest px-2 py-0.5 bg-[#F5B700] border border-[#111111] rounded-[2px]">
            <Contact className="w-3.5 h-3.5" />
            <span>HOD · ALUMNI</span>
          </div>
          <h2 id="alumni-panel-title" className="font-heading text-3xl font-bold uppercase tracking-tight leading-none mt-2">
            Alumni directory
          </h2>
          <p className="text-xs text-[#111111]/75 mt-1">
            Former students ask to be listed through the form on the public site. Nobody is listed until you approve.
          </p>
        </div>
        <button type="button" onClick={refresh} disabled={loading || busy} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      <div className="p-3 border-2 border-[#111111] rounded-[2px] bg-[#E6DED4] text-xs flex items-start gap-2">
        <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#102D69]" />
        <span>
          Approving publishes the name, batch, role, company, city and profile link exactly as sent. Check that a request
          looks genuine first (for example, that the profile link is the person&apos;s own). Requests left undecided are
          deleted after 180 days. When someone asks to be taken off, use Remove below.
        </span>
      </div>

      {errorMessage && (
        <div role="alert" className="p-3 border-2 border-[#111111] rounded-[2px] bg-[#FEF2F2] text-xs text-[#991B1B] font-medium flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="break-words">{errorMessage}</span>
        </div>
      )}
      {notice && (
        <div role="status" className="p-3 border-2 border-[#111111] rounded-[2px] bg-[#F0FDF4] text-xs text-[#166534] font-medium">
          {notice}
        </div>
      )}

      <ContentReviewCard review={review} busy={busy} onPublish={handlePublish} onDismiss={() => setReview(null)} />

      {loading && <p className="font-tech text-xs font-bold uppercase tracking-widest text-[#102D69]">Loading...</p>}

      {!loading && (
        <div className="space-y-3 min-w-0">
          <h3 className="font-tech text-sm font-bold uppercase tracking-wider">
            Waiting for you <span className="text-[#111111]/60">({requests.length})</span>
          </h3>
          {requests.length === 0 ? (
            <p className="text-xs text-[#111111]/70">No requests waiting.</p>
          ) : (
            <ul className="space-y-3 min-w-0">
              {requests.map((item) => (
                <li key={item.id} className="border-2 border-[#111111] rounded-[2px] bg-[#E6DED4] p-3 min-w-0">
                  <div className="flex flex-wrap items-start justify-between gap-3 min-w-0">
                    <div className="min-w-0 space-y-1 text-xs">
                      <p className="font-semibold text-sm break-words">
                        {item.name} <span className="font-mono text-[#102D69]">· {item.batch}</span>
                      </p>
                      {alumniLine(item) && <p className="break-words">{alumniLine(item)}</p>}
                      <ProfileLink url={item.profileUrl} />
                      <p className="text-[#111111]/60">Asked {formatDateTime(item.createdAt)}</p>
                    </div>
                    <div className="flex gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => decide(item, 'approve')}
                        disabled={busy}
                        aria-label={`Approve ${item.name}`}
                        className={`${BUTTON_CLASS} bg-[#102D69] text-[#F6F2EB]`}
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Approve</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => decide(item, 'reject')}
                        disabled={busy}
                        aria-label={`Reject ${item.name}`}
                        className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#991B1B]`}
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {!loading && (
        <div className="space-y-3 min-w-0">
          <h3 className="font-tech text-sm font-bold uppercase tracking-wider">
            Listed publicly <span className="text-[#111111]/60">({alumni.length})</span>
          </h3>
          {groups.length === 0 ? (
            <p className="text-xs text-[#111111]/70">Nobody is listed yet.</p>
          ) : (
            groups.map(([batch, people]) => (
              <div key={batch} className="space-y-2 min-w-0">
                <h4 className="font-mono text-xs font-bold text-[#102D69]">Batch {batch}</h4>
                <ul className="space-y-2 min-w-0">
                  {people.map((entry) => (
                    <li key={entry.id} className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] p-3 flex flex-wrap items-start justify-between gap-3 min-w-0">
                      <div className="min-w-0 space-y-1 text-xs">
                        <p className="font-semibold text-sm break-words">{entry.name}</p>
                        {alumniLine(entry) && <p className="break-words">{alumniLine(entry)}</p>}
                        <ProfileLink url={entry.profileUrl} />
                        <p className="text-[#111111]/60">Agreed to be listed {formatDateTime(entry.consentAt)}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemove(entry)}
                        disabled={busy}
                        aria-label={`Remove ${entry.name}`}
                        className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#991B1B] shrink-0`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </div>
      )}
    </section>
  );
}

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ScrollText,
  Filter,
  Download,
  RefreshCw,
  AlertTriangle,
  ChevronDown,
  RotateCcw
} from 'lucide-react';
import { PERMISSIONS } from '../../shared/permissions.js';
import { userCan, fetchLogs, fetchAccounts } from './api';
import {
  ACTIVITY_ACTIONS,
  getActionLabel,
  formatDateTime,
  buildActivityCsv
} from './portalUtils';

const EMPTY_FILTERS = {
  actor: '',
  action: '',
  from: '',
  to: ''
};

const DEFAULT_PAGE_LIMIT = 50;

export default function ActivityLogPanel({
  token,
  me,
  onSessionExpired,
  onPasswordChangeRequired,
  onWorkspaceDenied
}) {
  const canViewAll = userCan(me, PERMISSIONS.VIEW_ALL_LOGS);
  const canManageAccounts = userCan(me, PERMISSIONS.MANAGE_ACCOUNTS);

  const [draftFilters, setDraftFilters] = useState(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState(EMPTY_FILTERS);
  const [entries, setEntries] = useState([]);
  const [nextBefore, setNextBefore] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [knownUsernames, setKnownUsernames] = useState([]);

  const runFetchPage = useCallback(
    (activeToken, filters, beforeCursor = null, isCancelled = () => false) => {
      if (!activeToken) return Promise.resolve();
      const params = {
        actor: canViewAll ? filters.actor : '',
        action: filters.action,
        from: filters.from,
        to: filters.to,
        limit: DEFAULT_PAGE_LIMIT
      };
      if (beforeCursor !== null && beforeCursor !== undefined) {
        params.before = beforeCursor;
      }

      return fetchLogs(activeToken, params).then(
        (data) => {
          if (isCancelled()) return;
          const incoming = Array.isArray(data?.entries) ? data.entries : [];
          if (beforeCursor !== null && beforeCursor !== undefined) {
            setEntries((prev) => {
              const seen = new Set(prev.map((item) => item?.id));
              const extra = incoming.filter((item) => !seen.has(item?.id));
              return [...prev, ...extra];
            });
          } else {
            setEntries(incoming);
          }
          setNextBefore(
            data?.nextBefore !== undefined && data?.nextBefore !== null ? data.nextBefore : null
          );
          setErrorMessage('');
          setLoading(false);
          setLoadingMore(false);
        },
        (err) => {
          if (isCancelled()) return;
          setLoading(false);
          setLoadingMore(false);
          if (err?.status === 401) {
            onSessionExpired?.(err.message || 'Session expired. Please sign in again.');
            return;
          }
          if (err?.status === 403) {
            if (err.code === 'PASSWORD_CHANGE_REQUIRED') {
              onPasswordChangeRequired?.();
              return;
            }
            onWorkspaceDenied?.(err.message || 'Access denied.');
            return;
          }
          setErrorMessage(err?.message || 'Could not load activity log.');
        }
      );
    },
    [canViewAll, onSessionExpired, onPasswordChangeRequired, onWorkspaceDenied]
  );

  useEffect(() => {
    if (!token) return undefined;
    let cancelled = false;
    runFetchPage(token, EMPTY_FILTERS, null, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [token, runFetchPage]);

  // Optional actor autocomplete suggestions for HOD / accounts.manage holders.
  useEffect(() => {
    if (!token || !canViewAll || !canManageAccounts) return undefined;
    let cancelled = false;
    fetchAccounts(token).then(
      (data) => {
        if (cancelled) return;
        const names = (Array.isArray(data?.accounts) ? data.accounts : [])
          .map((acc) => acc?.username)
          .filter(Boolean);
        setKnownUsernames(names);
      },
      () => {
        // Ignore suggestion load errors; main log list handles auth/errors.
      }
    );
    return () => {
      cancelled = true;
    };
  }, [token, canViewAll, canManageAccounts]);

  const myUsername = me?.username || '';
  const actorSuggestions = useMemo(() => {
    const set = new Set(knownUsernames);
    if (myUsername) set.add(myUsername);
    entries.forEach((entry) => {
      if (entry?.actor) set.add(entry.actor);
    });
    set.add('(unknown)');
    return Array.from(set).sort();
  }, [knownUsernames, myUsername, entries]);

  const actionOptions = useMemo(() => {
    const known = new Set(ACTIVITY_ACTIONS.map((item) => item.value));
    const extras = [];
    entries.forEach((entry) => {
      if (entry?.action && !known.has(entry.action)) {
        known.add(entry.action);
        extras.push({ value: entry.action, label: entry.action });
      }
    });
    return [...ACTIVITY_ACTIONS, ...extras];
  }, [entries]);

  function handleApplyFilters(e) {
    e.preventDefault();
    if (!token || loading || loadingMore) return;
    const nextFilters = {
      actor: canViewAll ? draftFilters.actor.trim() : '',
      action: draftFilters.action,
      from: draftFilters.from,
      to: draftFilters.to
    };
    setAppliedFilters(nextFilters);
    setLoading(true);
    setErrorMessage('');
    runFetchPage(token, nextFilters, null);
  }

  function handleClearFilters() {
    if (!token || loading || loadingMore) return;
    setDraftFilters(EMPTY_FILTERS);
    setAppliedFilters(EMPTY_FILTERS);
    setLoading(true);
    setErrorMessage('');
    runFetchPage(token, EMPTY_FILTERS, null);
  }

  function handleRefresh() {
    if (!token || loading || loadingMore) return;
    setLoading(true);
    setErrorMessage('');
    runFetchPage(token, appliedFilters, null);
  }

  function handleLoadMore() {
    if (!token || nextBefore === null || loading || loadingMore) return;
    setLoadingMore(true);
    setErrorMessage('');
    runFetchPage(token, appliedFilters, nextBefore);
  }

  function handleExportCsv() {
    if (entries.length === 0) return;
    const csv = buildActivityCsv(entries);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const link = document.createElement('a');
    link.href = url;
    link.download = `pace-cse-activity-log-${dateStamp}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const hasActiveFilters = Boolean(
    (canViewAll && appliedFilters.actor) ||
      appliedFilters.action ||
      appliedFilters.from ||
      appliedFilters.to
  );

  return (
    <div className="space-y-4 min-w-0">
      {/* Header & Filters */}
      <section className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print p-3 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b-2 border-[#111111]">
          <div className="flex items-center gap-2 min-w-0">
            <ScrollText className="w-4 h-4 text-[#102D69] shrink-0" />
            <h2 className="font-tech text-xs sm:text-sm font-bold uppercase tracking-wider truncate">
              ACTIVITY LOG
            </h2>
            <span className="font-tech text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 bg-[#E6DED4] border border-[#111111] rounded-[2px] shrink-0">
              {canViewAll ? 'ALL USERS' : 'MY ACTIVITY'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={loading || loadingMore}
              className="btn-print inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[2px] bg-[#E6DED4] hover:bg-[#DCD2C6] disabled:opacity-50 font-tech text-xs font-bold uppercase tracking-wider cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>REFRESH</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={entries.length === 0}
              className="btn-print inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] bg-[#F5B700] hover:bg-[#E0A800] disabled:opacity-50 disabled:cursor-not-allowed text-[#111111] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>EXPORT CSV ({entries.length})</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleApplyFilters} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {canViewAll && (
              <div className="space-y-1">
                <label
                  htmlFor="log-filter-actor"
                  className="block font-tech text-xs font-bold uppercase tracking-wider"
                >
                  Person
                </label>
                <input
                  id="log-filter-actor"
                  type="text"
                  list="log-actor-suggestions"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={draftFilters.actor}
                  onChange={(e) =>
                    setDraftFilters((prev) => ({ ...prev, actor: e.target.value }))
                  }
                  placeholder="Username or (unknown)"
                  className="w-full px-2.5 py-1.5 bg-[#E6DED4] border-2 border-[#111111] rounded-[2px] text-xs font-mono focus:outline-none focus:bg-[#F6F2EB]"
                />
                <datalist id="log-actor-suggestions">
                  {actorSuggestions.map((actor) => (
                    <option key={actor} value={actor} />
                  ))}
                </datalist>
              </div>
            )}

            <div className="space-y-1">
              <label
                htmlFor="log-filter-action"
                className="block font-tech text-xs font-bold uppercase tracking-wider"
              >
                Action
              </label>
              <select
                id="log-filter-action"
                value={draftFilters.action}
                onChange={(e) =>
                  setDraftFilters((prev) => ({ ...prev, action: e.target.value }))
                }
                className="w-full px-2.5 py-1.5 bg-[#E6DED4] border-2 border-[#111111] rounded-[2px] text-xs font-sans focus:outline-none focus:bg-[#F6F2EB]"
              >
                <option value="">All actions</option>
                {actionOptions.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label} ({item.value})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="log-filter-from"
                className="block font-tech text-xs font-bold uppercase tracking-wider"
              >
                From date
              </label>
              <input
                id="log-filter-from"
                type="date"
                value={draftFilters.from}
                onChange={(e) =>
                  setDraftFilters((prev) => ({ ...prev, from: e.target.value }))
                }
                className="w-full px-2.5 py-1.5 bg-[#E6DED4] border-2 border-[#111111] rounded-[2px] text-xs font-mono focus:outline-none focus:bg-[#F6F2EB]"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="log-filter-to"
                className="block font-tech text-xs font-bold uppercase tracking-wider"
              >
                To date
              </label>
              <input
                id="log-filter-to"
                type="date"
                value={draftFilters.to}
                onChange={(e) =>
                  setDraftFilters((prev) => ({ ...prev, to: e.target.value }))
                }
                className="w-full px-2.5 py-1.5 bg-[#E6DED4] border-2 border-[#111111] rounded-[2px] text-xs font-mono focus:outline-none focus:bg-[#F6F2EB]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={loading || loadingMore}
                className="btn-print inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[2px] bg-[#102D69] hover:bg-[#163A96] disabled:opacity-50 text-[#F6F2EB] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer"
              >
                <Filter className="w-3.5 h-3.5" />
                <span>APPLY FILTERS</span>
              </button>
              <button
                type="button"
                onClick={handleClearFilters}
                disabled={loading || loadingMore}
                className="btn-print inline-flex items-center gap-1 px-3 py-1.5 rounded-[2px] bg-[#E6DED4] hover:bg-[#DCD2C6] disabled:opacity-50 font-tech text-xs font-bold uppercase tracking-wider cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>CLEAR</span>
              </button>
            </div>

            <p className="font-mono text-[11px] text-[#111111]/75">
              Showing {entries.length} row{entries.length === 1 ? '' : 's'}
              {hasActiveFilters ? ' (filtered)' : ''}
              {nextBefore !== null ? ' · more available' : ''}
            </p>
          </div>
        </form>
      </section>

      {errorMessage && (
        <div
          role="alert"
          className="border-2 border-[#111111] rounded-[2px] bg-[#FEF2F2] shadow-print-sm p-3 text-xs sm:text-sm text-[#991B1B] font-medium flex items-start gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="break-words">{errorMessage}</span>
        </div>
      )}

      {/* Results */}
      <section className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print min-w-0">
        {loading && entries.length === 0 ? (
          <div className="p-6 text-center font-mono text-xs text-[#111111]/75">
            Loading activity log...
          </div>
        ) : entries.length === 0 ? (
          <div className="p-5 text-xs text-[#111111]/75">
            No activity log entries match the selected filters.
          </div>
        ) : (
          <>
            {/* Mobile cards (< md) */}
            <ol className="md:hidden divide-y-2 divide-[#111111]">
              {entries.map((entry) => (
                <li key={entry.id} className="p-3 space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span
                        className={`font-tech text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 border border-[#111111] rounded-[2px] ${
                          entry.result === 'denied'
                            ? 'bg-[#991B1B] text-[#F6F2EB]'
                            : 'bg-[#166534] text-[#F6F2EB]'
                        }`}
                      >
                        {String(entry.result || 'ok').toUpperCase()}
                      </span>
                      <span className="font-tech text-xs font-bold uppercase tracking-wider text-[#102D69]">
                        {getActionLabel(entry.action)}
                      </span>
                    </div>
                    <span className="font-mono text-[10px] text-[#111111]/70">
                      #{entry.id}
                    </span>
                  </div>

                  <div className="font-mono text-[11px] text-[#111111]/75">
                    {formatDateTime(entry.at)}
                  </div>

                  <div className="text-xs space-y-0.5 break-words">
                    <div>
                      <span className="font-tech text-[10px] font-bold uppercase tracking-wider text-[#111111]/65 mr-1">
                        Actor:
                      </span>
                      <span className="font-mono font-semibold break-all">
                        {entry.actor || '—'}
                      </span>
                    </div>
                    <div>
                      <span className="font-tech text-[10px] font-bold uppercase tracking-wider text-[#111111]/65 mr-1">
                        Action:
                      </span>
                      <span className="font-mono break-all">{entry.action}</span>
                    </div>
                    {entry.target && (
                      <div>
                        <span className="font-tech text-[10px] font-bold uppercase tracking-wider text-[#111111]/65 mr-1">
                          Target:
                        </span>
                        <span className="font-mono break-all">{entry.target}</span>
                      </div>
                    )}
                    {entry.detail && (
                      <div className="text-[#111111]/85 pt-0.5 break-words">{entry.detail}</div>
                    )}
                  </div>
                </li>
              ))}
            </ol>

            {/* Desktop / Tablet Table (md+) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#DCD2C6] border-b-2 border-[#111111] font-tech text-[11px] font-bold uppercase tracking-wider text-[#111111]">
                    <th className="py-2.5 px-3 whitespace-nowrap">Time</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Person</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Action</th>
                    <th className="py-2.5 px-3">Target</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Result</th>
                    <th className="py-2.5 px-3">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#111111]/30">
                  {entries.map((entry) => (
                    <tr key={entry.id} className="hover:bg-[#E6DED4]/60 align-top">
                      <td className="py-2.5 px-3 font-mono text-[11px] whitespace-nowrap text-[#111111]/80">
                        <div>{formatDateTime(entry.at)}</div>
                        <div className="text-[10px] text-[#111111]/55">#{entry.id}</div>
                      </td>
                      <td className="py-2.5 px-3 font-mono font-semibold break-all max-w-[140px]">
                        {entry.actor || '—'}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-tech font-bold uppercase tracking-wider text-[#102D69]">
                          {getActionLabel(entry.action)}
                        </div>
                        <div className="font-mono text-[10px] text-[#111111]/65">
                          {entry.action}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono break-all max-w-[160px]">
                        {entry.target || '—'}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-block font-tech text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 border border-[#111111] rounded-[2px] ${
                            entry.result === 'denied'
                              ? 'bg-[#991B1B] text-[#F6F2EB]'
                              : 'bg-[#166534] text-[#F6F2EB]'
                          }`}
                        >
                          {String(entry.result || 'ok').toUpperCase()}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 break-words max-w-[280px] text-[#111111]/85">
                        {entry.detail || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {nextBefore !== null && (
          <div className="p-3 border-t-2 border-[#111111] bg-[#E6DED4] flex justify-center">
            <button
              type="button"
              onClick={handleLoadMore}
              disabled={loadingMore || loading}
              className="btn-print inline-flex items-center gap-1.5 px-4 py-2 rounded-[2px] bg-[#F6F2EB] hover:bg-[#F5B700] disabled:opacity-50 font-tech text-xs font-bold uppercase tracking-widest cursor-pointer"
            >
              <ChevronDown className="w-4 h-4" />
              <span>{loadingMore ? 'LOADING MORE...' : 'LOAD MORE'}</span>
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

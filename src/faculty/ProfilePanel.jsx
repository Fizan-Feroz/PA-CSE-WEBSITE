import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  User,
  BookOpen,
  KeyRound,
  History,
  RefreshCw,
  AlertTriangle,
  ExternalLink,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  ArrowRight
} from 'lucide-react';
import { ROLE_LABELS, isActive, effectivePermissions } from '../../shared/permissions.js';
import { fetchLogs } from './api';
import { formatDateTime, getActionLabel, PERMISSION_DESCRIPTIONS } from './portalUtils';
import ChangePasswordForm from './ChangePasswordForm';

export default function ProfilePanel({
  token,
  me,
  directoryEntries = [],
  onRefreshMe,
  onPasswordChanged,
  onOpenActivityLog,
  onShowTour,
  onSessionExpired,
  onPasswordChangeRequired,
  onWorkspaceDenied
}) {
  const [recentLogs, setRecentLogs] = useState([]);
  const [recentLoading, setRecentLoading] = useState(true);
  const [recentError, setRecentError] = useState('');
  const [isRefreshingMe, setIsRefreshingMe] = useState(false);

  const username = me?.username || '';

  const permissionsList = useMemo(() => {
    if (!me) return [];
    if (Array.isArray(me.effectivePermissions)) return me.effectivePermissions;
    return effectivePermissions(me);
  }, [me]);

  const directoryId = me?.directoryId || '';
  const linkedDirectoryEntry = useMemo(() => {
    if (!directoryId) return null;
    return directoryEntries.find((item) => item?.id === directoryId) || null;
  }, [directoryEntries, directoryId]);

  const runFetchRecent = useCallback(
    (activeToken, activeUsername, isCancelled = () => false) => {
      if (!activeToken || !activeUsername) return Promise.resolve();
      return fetchLogs(activeToken, { actor: activeUsername, limit: 10 }).then(
        (data) => {
          if (isCancelled()) return;
          setRecentLogs(Array.isArray(data?.entries) ? data.entries : []);
          setRecentError('');
          setRecentLoading(false);
        },
        (err) => {
          if (isCancelled()) return;
          setRecentLoading(false);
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
          setRecentError(err?.message || 'Could not load your recent activity.');
        }
      );
    },
    [onSessionExpired, onPasswordChangeRequired, onWorkspaceDenied]
  );

  useEffect(() => {
    if (!token || !username) return undefined;
    let cancelled = false;
    runFetchRecent(token, username, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [token, username, runFetchRecent]);

  function handleRefreshRecent() {
    if (!token || !username || recentLoading) return;
    setRecentLoading(true);
    setRecentError('');
    runFetchRecent(token, username);
  }

  async function handleRefreshProfile() {
    if (!onRefreshMe || isRefreshingMe) return;
    setIsRefreshingMe(true);
    try {
      await onRefreshMe();
    } finally {
      setIsRefreshingMe(false);
    }
  }

  const active = isActive(me);
  const roleLabel = ROLE_LABELS[me?.role] || String(me?.role || 'Faculty');

  return (
    <div className="space-y-4 min-w-0">
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
        {/* Account Details */}
        <section className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print min-w-0">
          <div className="px-3 sm:px-4 py-2.5 bg-[#DCD2C6] border-b-2 border-[#111111] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <User className="w-4 h-4 text-[#102D69] shrink-0" />
              <h2 className="font-tech text-xs sm:text-sm font-bold uppercase tracking-wider truncate">
                ACCOUNT DETAILS
              </h2>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {onShowTour && (
                <button
                  type="button"
                  onClick={onShowTour}
                  className="btn-print inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] bg-[#F6F2EB] hover:bg-[#E6DED4] font-tech text-[11px] font-bold uppercase tracking-wider cursor-pointer shrink-0"
                >
                  <span>SHOW TOUR</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleRefreshProfile}
                disabled={isRefreshingMe}
                className="btn-print inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] bg-[#F6F2EB] hover:bg-[#E6DED4] disabled:opacity-50 font-tech text-[11px] font-bold uppercase tracking-wider cursor-pointer shrink-0"
              >
                <RefreshCw className={`w-3 h-3 ${isRefreshingMe ? 'animate-spin' : ''}`} />
                <span>REFRESH</span>
              </button>
            </div>
          </div>

          <div className="p-3 sm:p-4 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-[#111111]/25">
              <div className="min-w-0">
                <h3 className="font-heading text-2xl sm:text-3xl font-bold uppercase tracking-tight leading-none break-words">
                  {me?.name || me?.username || 'Faculty Member'}
                </h3>
                <p className="font-mono text-xs text-[#111111]/75 mt-1 break-all">
                  @{me?.username}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`font-tech text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 border border-[#111111] rounded-[2px] ${
                    me?.role === 'hod'
                      ? 'bg-[#F5B700] text-[#111111]'
                      : 'bg-[#102D69] text-[#F6F2EB]'
                  }`}
                >
                  {roleLabel}
                </span>
                <span
                  className={`font-tech text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 border border-[#111111] rounded-[2px] ${
                    active ? 'bg-[#166534] text-[#F6F2EB]' : 'bg-[#991B1B] text-[#F6F2EB]'
                  }`}
                >
                  {active ? 'ACTIVE' : 'DISABLED'}
                </span>
              </div>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div className="p-2.5 bg-[#E6DED4] border border-[#111111] rounded-[2px] min-w-0">
                <dt className="font-tech text-[10px] font-bold uppercase tracking-widest text-[#111111]/70">
                  Phone (WhatsApp)
                </dt>
                <dd className="font-mono text-xs text-[#111111] mt-1 flex items-center gap-1.5 break-all">
                  <Phone className="w-3.5 h-3.5 text-[#102D69] shrink-0" />
                  <span>{me?.phone || 'Not linked'}</span>
                </dd>
              </div>

              <div className="p-2.5 bg-[#E6DED4] border border-[#111111] rounded-[2px] min-w-0">
                <dt className="font-tech text-[10px] font-bold uppercase tracking-widest text-[#111111]/70">
                  Account Created
                </dt>
                <dd className="font-mono text-xs text-[#111111] mt-1 break-words">
                  {me?.createdAt ? formatDateTime(me.createdAt) : 'Seeded account'}
                </dd>
              </div>
            </dl>

            <div className="space-y-2">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#102D69] shrink-0" />
                <h4 className="font-tech text-xs font-bold uppercase tracking-wider">
                  EFFECTIVE PERMISSIONS ({permissionsList.length})
                </h4>
              </div>
              {permissionsList.length === 0 ? (
                <p className="font-mono text-xs text-[#111111]/70">No permissions granted.</p>
              ) : (
                <ul className="space-y-1.5">
                  {permissionsList.map((perm) => (
                    <li
                      key={perm}
                      className="p-2 bg-[#E6DED4] border border-[#111111] rounded-[2px] flex flex-wrap items-baseline justify-between gap-1.5"
                    >
                      <span className="font-mono text-[11px] font-bold text-[#102D69]">
                        {perm}
                      </span>
                      <span className="text-xs text-[#111111]/80">
                        {PERMISSION_DESCRIPTIONS[perm] || perm}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>

        {/* Linked Directory Entry */}
        <section className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print min-w-0">
          <div className="px-3 sm:px-4 py-2.5 bg-[#DCD2C6] border-b-2 border-[#111111] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <BookOpen className="w-4 h-4 text-[#102D69] shrink-0" />
              <h2 className="font-tech text-xs sm:text-sm font-bold uppercase tracking-wider truncate">
                LINKED DIRECTORY ENTRY
              </h2>
            </div>
            <a
              href="/#faculty-section"
              className="inline-flex items-center gap-1 font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69] hover:underline shrink-0"
            >
              <span>PUBLIC DIRECTORY</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          <div className="p-3 sm:p-4">
            {!me?.directoryId ? (
              <div className="p-3 border border-dashed border-[#111111] rounded-[2px] bg-[#E6DED4]/60 text-xs text-[#111111]/80 space-y-1.5">
                <p className="font-semibold text-[#111111]">
                  No public faculty directory entry linked yet.
                </p>
                <p>
                  Linking your account to your entry in the department directory keeps your public
                  profile and faculty portal account connected. Ask the HOD to set your directory
                  link under People.
                </p>
              </div>
            ) : !linkedDirectoryEntry ? (
              <div className="p-3 border-2 border-[#111111] rounded-[2px] bg-[#FEF3C7] text-xs text-[#111111] space-y-1">
                <p className="font-bold">
                  Linked ID: <span className="font-mono">{me.directoryId}</span>
                </p>
                <p>
                  No matching faculty record was found in the current directory for this ID.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-[#111111]/25">
                  <div className="min-w-0">
                    <h3 className="font-heading text-2xl font-bold uppercase tracking-tight leading-none break-words">
                      {linkedDirectoryEntry.name}
                    </h3>
                    <p className="text-xs font-semibold text-[#102D69] mt-1 break-words">
                      {linkedDirectoryEntry.designation}
                    </p>
                    <p className="font-tech text-xs font-bold uppercase tracking-wider text-[#111111]/75 mt-0.5">
                      {linkedDirectoryEntry.department}
                    </p>
                  </div>
                  <span className="font-mono text-[11px] font-bold px-2 py-0.5 bg-[#E6DED4] border border-[#111111] rounded-[2px] shrink-0">
                    {linkedDirectoryEntry.id}
                  </span>
                </div>

                <dl className="space-y-2 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="p-2 bg-[#E6DED4] border border-[#111111] rounded-[2px]">
                      <dt className="font-tech text-[10px] font-bold uppercase tracking-widest text-[#111111]/70">
                        Qualification
                      </dt>
                      <dd className="font-medium mt-0.5 break-words">
                        {linkedDirectoryEntry.qualification || '—'}
                      </dd>
                    </div>
                    <div className="p-2 bg-[#E6DED4] border border-[#111111] rounded-[2px]">
                      <dt className="font-tech text-[10px] font-bold uppercase tracking-widest text-[#111111]/70">
                        Experience &amp; Publications
                      </dt>
                      <dd className="font-medium mt-0.5 break-words">
                        {linkedDirectoryEntry.experience || '—'}
                        {Number.isFinite(linkedDirectoryEntry.publications)
                          ? ` · ${linkedDirectoryEntry.publications} pubs`
                          : ''}
                      </dd>
                    </div>
                  </div>

                  <div className="p-2 bg-[#E6DED4] border border-[#111111] rounded-[2px]">
                    <dt className="font-tech text-[10px] font-bold uppercase tracking-widest text-[#111111]/70">
                      Specialization
                    </dt>
                    <dd className="mt-0.5 break-words">
                      {linkedDirectoryEntry.specialization || '—'}
                    </dd>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="p-2 bg-[#E6DED4] border border-[#111111] rounded-[2px] min-w-0">
                      <dt className="font-tech text-[10px] font-bold uppercase tracking-widest text-[#111111]/70">
                        Email
                      </dt>
                      <dd className="font-mono mt-0.5 flex items-center gap-1.5 break-all">
                        <Mail className="w-3.5 h-3.5 text-[#102D69] shrink-0" />
                        <span>{linkedDirectoryEntry.email || '—'}</span>
                      </dd>
                    </div>
                    <div className="p-2 bg-[#E6DED4] border border-[#111111] rounded-[2px] min-w-0">
                      <dt className="font-tech text-[10px] font-bold uppercase tracking-widest text-[#111111]/70">
                        Office
                      </dt>
                      <dd className="mt-0.5 flex items-start gap-1.5 break-words">
                        <MapPin className="w-3.5 h-3.5 text-[#102D69] shrink-0 mt-0.5" />
                        <span>{linkedDirectoryEntry.office || '—'}</span>
                      </dd>
                    </div>
                  </div>
                </dl>

                {Array.isArray(linkedDirectoryEntry.tags) && linkedDirectoryEntry.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {linkedDirectoryEntry.tags.map((tag) => (
                      <span
                        key={tag}
                        className="font-tech text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 bg-[#E6DED4] border border-[#111111] rounded-[2px]"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Change Password */}
        <section className="xl:col-span-5 border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print min-w-0">
          <div className="px-3 sm:px-4 py-2.5 bg-[#DCD2C6] border-b-2 border-[#111111] flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#102D69] shrink-0" />
            <h2 className="font-tech text-xs sm:text-sm font-bold uppercase tracking-wider truncate">
              CHANGE PASSWORD
            </h2>
          </div>
          <div className="p-3 sm:p-4">
            <ChangePasswordForm
              token={token}
              idPrefix="profile-pw"
              onPasswordChanged={onPasswordChanged}
              onSessionExpired={onSessionExpired}
            />
          </div>
        </section>

        {/* Own Recent Activity */}
        <section className="xl:col-span-7 border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print min-w-0">
          <div className="px-3 sm:px-4 py-2.5 bg-[#DCD2C6] border-b-2 border-[#111111] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <History className="w-4 h-4 text-[#102D69] shrink-0" />
              <h2 className="font-tech text-xs sm:text-sm font-bold uppercase tracking-wider truncate">
                MY RECENT ACTIVITY
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleRefreshRecent}
                disabled={recentLoading}
                className="btn-print inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] bg-[#F6F2EB] hover:bg-[#E6DED4] disabled:opacity-50 font-tech text-[11px] font-bold uppercase tracking-wider cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${recentLoading ? 'animate-spin' : ''}`} />
                <span>REFRESH</span>
              </button>
              {onOpenActivityLog && (
                <button
                  type="button"
                  onClick={onOpenActivityLog}
                  className="btn-print inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] bg-[#102D69] text-[#F6F2EB] font-tech text-[11px] font-bold uppercase tracking-wider cursor-pointer"
                >
                  <span>FULL LOG</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          <div className="p-3 sm:p-4 space-y-2.5">
            {recentError && (
              <div
                role="alert"
                className="p-3 border-2 border-[#111111] rounded-[2px] bg-[#FEF2F2] text-xs text-[#991B1B] font-medium flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="break-words">{recentError}</span>
              </div>
            )}

            {recentLoading && recentLogs.length === 0 ? (
              <p className="font-mono text-xs text-[#111111]/70 py-2">
                Loading your recent activity...
              </p>
            ) : recentLogs.length === 0 ? (
              <div className="p-3 border border-dashed border-[#111111] rounded-[2px] bg-[#E6DED4]/60 text-xs text-[#111111]/75">
                No recent activity recorded yet.
              </div>
            ) : (
              <ol className="space-y-2">
                {recentLogs.map((entry) => (
                  <li
                    key={entry.id}
                    className="p-2.5 border border-[#111111] rounded-[2px] bg-[#E6DED4] space-y-1 min-w-0"
                  >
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
                        <span className="font-mono text-[10px] text-[#111111]/65">
                          ({entry.action})
                        </span>
                      </div>
                      <span className="font-mono text-[10px] text-[#111111]/70">
                        {formatDateTime(entry.at)}
                      </span>
                    </div>

                    {(entry.target || entry.detail) && (
                      <div className="text-xs text-[#111111] break-words space-y-0.5">
                        {entry.target && (
                          <div className="font-mono text-[11px] break-all">
                            Target: {entry.target}
                          </div>
                        )}
                        {entry.detail && (
                          <div className="text-[#111111]/80 break-words">{entry.detail}</div>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

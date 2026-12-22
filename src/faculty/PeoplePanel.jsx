import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Users,
  UserPlus,
  RefreshCw,
  Edit3,
  KeyRound,
  UserX,
  UserCheck,
  Copy,
  Check,
  AlertTriangle,
  CheckCircle2,
  X,
  Search,
  Phone,
  BookOpen
} from 'lucide-react';
import {
  ROLE_LABELS,
  GRANTABLE_PERMISSIONS,
  PERMISSION_LABELS,
  isActive
} from '../../shared/permissions.js';
import {
  sameUser,
  fetchAccounts,
  createAccount,
  updateAccount,
  resetAccountPassword
} from './api';
import { copyToClipboard, formatDateTime } from './portalUtils';

const EMPTY_ADD_FORM = {
  username: '',
  name: '',
  role: 'faculty',
  phone: '',
  directoryId: '',
  permissions: []
};

export default function PeoplePanel({
  token,
  me,
  directoryEntries = [],
  onRefreshMe,
  onSessionExpired,
  onPasswordChangeRequired,
  onWorkspaceDenied
}) {
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [banner, setBanner] = useState(null); // { type: 'success'|'error', text: string }
  const [searchQuery, setSearchQuery] = useState('');

  // One-time temporary password display
  const [revealedSecret, setRevealedSecret] = useState(null); // { username, name, temporaryPassword, kind }
  const [copiedSecret, setCopiedSecret] = useState(false);

  // Add account state
  const [showAddForm, setShowAddForm] = useState(false);
  const [addForm, setAddForm] = useState(EMPTY_ADD_FORM);
  const [addError, setAddError] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  // Inline edit state
  const [editingUsername, setEditingUsername] = useState('');
  const [editForm, setEditForm] = useState(null);
  const [editError, setEditError] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Inline confirmation & busy row actions
  const [confirmAction, setConfirmAction] = useState(null); // { username, type: 'disable'|'reset' }
  const [busyUsername, setBusyUsername] = useState('');

  const directoryById = useMemo(() => {
    const map = new Map();
    directoryEntries.forEach((entry) => {
      if (entry?.id) map.set(entry.id, entry);
    });
    return map;
  }, [directoryEntries]);

  const handleApiError = useCallback(
    (err, fallbackText, setSpecificError) => {
      if (err?.status === 401) {
        onSessionExpired?.(err.message || 'Session expired. Please sign in again.');
        return;
      }
      if (err?.status === 403 && err.code === 'PASSWORD_CHANGE_REQUIRED') {
        onPasswordChangeRequired?.();
        return;
      }
      if (err?.status === 403 && !setSpecificError) {
        onWorkspaceDenied?.(err.message || fallbackText);
        return;
      }
      const message = err?.message || fallbackText;
      if (setSpecificError) {
        setSpecificError(message);
      } else {
        setBanner({ type: 'error', text: message });
      }
    },
    [onSessionExpired, onPasswordChangeRequired, onWorkspaceDenied]
  );

  const runFetchAccounts = useCallback(
    (activeToken, isCancelled = () => false) => {
      if (!activeToken) return Promise.resolve();
      return fetchAccounts(activeToken).then(
        (data) => {
          if (isCancelled()) return;
          setAccounts(Array.isArray(data?.accounts) ? data.accounts : []);
          setLoadError('');
          setLoading(false);
        },
        (err) => {
          if (isCancelled()) return;
          setLoading(false);
          if (err?.status === 401) {
            onSessionExpired?.(err.message || 'Session expired. Please sign in again.');
            return;
          }
          if (err?.status === 403) {
            if (err.code === 'PASSWORD_CHANGE_REQUIRED') {
              onPasswordChangeRequired?.();
              return;
            }
            setLoadError(err.message || 'You do not have permission to manage accounts.');
            return;
          }
          setLoadError(err?.message || 'Could not load accounts.');
        }
      );
    },
    [onSessionExpired, onPasswordChangeRequired]
  );

  useEffect(() => {
    if (!token) return undefined;
    let cancelled = false;
    runFetchAccounts(token, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [token, runFetchAccounts]);

  function handleRefresh() {
    if (!token || loading) return;
    setLoading(true);
    setLoadError('');
    runFetchAccounts(token);
  }

  function upsertAccountInList(account) {
    if (!account?.username) return;
    setAccounts((prev) => {
      const idx = prev.findIndex((item) => sameUser(item?.username, account.username));
      if (idx === -1) return [...prev, account];
      const next = [...prev];
      next[idx] = account;
      return next;
    });
  }

  function toggleAddPermission(perm) {
    setAddForm((prev) => {
      const has = prev.permissions.includes(perm);
      return {
        ...prev,
        permissions: has
          ? prev.permissions.filter((p) => p !== perm)
          : [...prev.permissions, perm]
      };
    });
  }

  function toggleEditPermission(perm) {
    setEditForm((prev) => {
      if (!prev) return prev;
      const has = prev.permissions.includes(perm);
      return {
        ...prev,
        permissions: has
          ? prev.permissions.filter((p) => p !== perm)
          : [...prev.permissions, perm]
      };
    });
  }

  async function handleAddSubmit(e) {
    e.preventDefault();
    if (isCreating) return;
    setAddError('');
    setBanner(null);

    const username = addForm.username.trim().toLowerCase();
    const name = addForm.name.trim();
    if (!username || !name) {
      setAddError('Username and full name are required.');
      return;
    }

    setIsCreating(true);
    try {
      const data = await createAccount(token, {
        username,
        name,
        role: addForm.role,
        phone: addForm.phone,
        directoryId: addForm.directoryId,
        permissions: addForm.permissions
      });
      if (data?.account) {
        upsertAccountInList(data.account);
      } else {
        await runFetchAccounts(token);
      }
      if (data?.temporaryPassword) {
        setRevealedSecret({
          username: data.account?.username || username,
          name: data.account?.name || name,
          temporaryPassword: data.temporaryPassword,
          kind: 'created'
        });
        setCopiedSecret(false);
      }
      setAddForm(EMPTY_ADD_FORM);
      setShowAddForm(false);
      setBanner({
        type: 'success',
        text: `Created account @${data?.account?.username || username}.`
      });
    } catch (err) {
      handleApiError(err, 'Could not create account.', setAddError);
    } finally {
      setIsCreating(false);
    }
  }

  function startEdit(account) {
    setConfirmAction(null);
    setEditError('');
    setEditingUsername(account.username);
    setEditForm({
      username: account.username,
      name: account.name || '',
      role: account.role || 'faculty',
      phone: account.phone || '',
      directoryId: account.directoryId || '',
      permissions: Array.isArray(account.permissions)
        ? account.permissions.filter((p) => GRANTABLE_PERMISSIONS.includes(p))
        : []
    });
  }

  function cancelEdit() {
    setEditingUsername('');
    setEditForm(null);
    setEditError('');
  }

  async function handleEditSubmit(e) {
    e.preventDefault();
    if (!editForm || isSavingEdit) return;
    setEditError('');
    setBanner(null);

    const trimmedName = editForm.name.trim();
    if (!trimmedName) {
      setEditError('Full name is required.');
      return;
    }

    setIsSavingEdit(true);
    try {
      const data = await updateAccount(token, {
        username: editForm.username,
        name: trimmedName,
        role: editForm.role,
        phone: editForm.phone,
        directoryId: editForm.directoryId,
        permissions: editForm.permissions
      });
      if (data?.account) {
        upsertAccountInList(data.account);
      } else {
        await runFetchAccounts(token);
      }
      if (sameUser(editForm.username, me?.username) && onRefreshMe) {
        await onRefreshMe();
      }
      setBanner({
        type: 'success',
        text: `Updated @${editForm.username}.`
      });
      cancelEdit();
    } catch (err) {
      handleApiError(err, 'Could not update account.', setEditError);
    } finally {
      setIsSavingEdit(false);
    }
  }

  async function handleToggleActive(account, nextActive) {
    if (!account?.username || busyUsername) return;
    setBusyUsername(account.username);
    setConfirmAction(null);
    setBanner(null);

    try {
      const data = await updateAccount(token, {
        username: account.username,
        active: nextActive
      });
      if (data?.account) {
        upsertAccountInList(data.account);
      } else {
        await runFetchAccounts(token);
      }
      if (sameUser(account.username, me?.username) && onRefreshMe) {
        await onRefreshMe();
      }
      setBanner({
        type: 'success',
        text: nextActive
          ? `Re-enabled @${account.username}.`
          : `Disabled @${account.username}.`
      });
    } catch (err) {
      handleApiError(err, `Could not ${nextActive ? 'enable' : 'disable'} @${account.username}.`);
    } finally {
      setBusyUsername('');
    }
  }

  async function handleResetPassword(account) {
    if (!account?.username || busyUsername) return;
    setBusyUsername(account.username);
    setConfirmAction(null);
    setBanner(null);

    try {
      const data = await resetAccountPassword(token, { username: account.username });
      if (data?.account) {
        upsertAccountInList(data.account);
      } else {
        await runFetchAccounts(token);
      }
      if (data?.temporaryPassword) {
        setRevealedSecret({
          username: data.account?.username || account.username,
          name: data.account?.name || account.name,
          temporaryPassword: data.temporaryPassword,
          kind: 'reset'
        });
        setCopiedSecret(false);
      }
      setBanner({
        type: 'success',
        text: `Password reset for @${account.username}.`
      });
    } catch (err) {
      handleApiError(err, `Could not reset password for @${account.username}.`);
    } finally {
      setBusyUsername('');
    }
  }

  async function handleCopySecret() {
    if (!revealedSecret?.temporaryPassword) return;
    const ok = await copyToClipboard(revealedSecret.temporaryPassword);
    if (ok) {
      setCopiedSecret(true);
      window.setTimeout(() => setCopiedSecret(false), 2000);
    } else {
      setBanner({
        type: 'error',
        text: 'Clipboard access was blocked. Select and copy the temporary password manually.'
      });
    }
  }

  const filteredAccounts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = [...accounts].sort((a, b) => {
      const aActive = isActive(a) ? 0 : 1;
      const bActive = isActive(b) ? 0 : 1;
      if (aActive !== bActive) return aActive - bActive;
      return String(a?.name || a?.username || '').localeCompare(
        String(b?.name || b?.username || '')
      );
    });
    if (!q) return list;
    return list.filter((acc) => {
      const dir = acc?.directoryId ? directoryById.get(acc.directoryId) : null;
      return (
        String(acc?.username || '').toLowerCase().includes(q) ||
        String(acc?.name || '').toLowerCase().includes(q) ||
        String(acc?.role || '').toLowerCase().includes(q) ||
        String(acc?.phone || '').toLowerCase().includes(q) ||
        String(acc?.directoryId || '').toLowerCase().includes(q) ||
        String(dir?.name || '').toLowerCase().includes(q)
      );
    });
  }, [accounts, searchQuery, directoryById]);

  const counts = useMemo(() => {
    let activeCount = 0;
    let hodCount = 0;
    accounts.forEach((acc) => {
      if (isActive(acc)) {
        activeCount += 1;
        if (acc.role === 'hod') hodCount += 1;
      }
    });
    return {
      total: accounts.length,
      active: activeCount,
      disabled: accounts.length - activeCount,
      hod: hodCount
    };
  }, [accounts]);

  return (
    <div className="space-y-4 min-w-0">
      {/* One-time Temporary Password Reveal */}
      {revealedSecret && (
        <section
          role="status"
          aria-live="polite"
          className="border-2 border-ink rounded-[2px] bg-warning-bg shadow-print p-3.5 sm:p-4 space-y-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1 min-w-0">
              <span className="inline-block font-tech text-xs font-bold uppercase tracking-widest px-2 py-0.5 bg-saffron border border-ink rounded-[2px]">
                TEMPORARY PASSWORD — SHOWN ONCE
              </span>
              <h2 className="font-heading text-2xl font-bold uppercase tracking-tight leading-none break-words">
                {revealedSecret.kind === 'created' ? 'ACCOUNT CREATED FOR' : 'PASSWORD RESET FOR'}{' '}
                {revealedSecret.name} (@{revealedSecret.username})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                setRevealedSecret(null);
                setCopiedSecret(false);
              }}
              aria-label="Dismiss temporary password"
              className="p-1 hover:bg-ink/10 rounded-[2px] cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <p className="text-xs text-ink/85 leading-relaxed">
            Share this temporary password securely. It is never stored in plain text and cannot be
            viewed again once dismissed. The user must change it on their next sign-in.
          </p>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <div className="flex-1 px-3 py-2 bg-paper-50 border-2 border-ink rounded-[2px] font-mono text-sm sm:text-base font-bold tracking-wide text-cobalt break-all select-all">
              {revealedSecret.temporaryPassword}
            </div>
            <button
              type="button"
              onClick={handleCopySecret}
              className="btn-print inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-[2px] bg-cobalt hover:bg-cobalt-light text-paper-50 font-tech text-xs font-bold uppercase tracking-widest cursor-pointer shrink-0"
            >
              {copiedSecret ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>COPIED</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  <span>COPY PASSWORD</span>
                </>
              )}
            </button>
          </div>
        </section>
      )}

      {/* Action Banner */}
      {banner && (
        <div
          role={banner.type === 'error' ? 'alert' : 'status'}
          className={`border-2 border-ink rounded-[2px] shadow-print-sm px-3 py-2 flex items-start justify-between gap-2 text-xs sm:text-sm ${
            banner.type === 'error'
              ? 'bg-danger-bg-soft text-danger'
              : 'bg-success-bg text-success'
          }`}
        >
          <div className="flex items-start gap-2 min-w-0">
            {banner.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span className="font-medium break-words">{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            aria-label="Dismiss notification"
            className="p-0.5 hover:bg-ink/10 rounded-[2px] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Toolbar & Summary */}
      <section className="border-2 border-ink rounded-[2px] bg-paper-50 shadow-print p-3 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b-2 border-ink">
          <div className="flex items-center gap-2 min-w-0">
            <Users className="w-4 h-4 text-cobalt shrink-0" />
            <h2 className="font-tech text-xs sm:text-sm font-bold uppercase tracking-wider truncate">
              FACULTY ACCOUNTS &amp; PERMISSIONS
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={loading}
              className="btn-print inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[2px] bg-paper hover:bg-paper-200 disabled:opacity-50 font-tech text-xs font-bold uppercase tracking-wider cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>REFRESH</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAddError('');
                setShowAddForm((prev) => !prev);
              }}
              className="btn-print inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] bg-cobalt hover:bg-cobalt-light text-paper-50 font-tech text-xs font-bold uppercase tracking-wider cursor-pointer"
            >
              {showAddForm ? (
                <>
                  <X className="w-3.5 h-3.5" />
                  <span>CLOSE FORM</span>
                </>
              ) : (
                <>
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>ADD ACCOUNT</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap gap-1.5 font-mono text-xs">
            <span className="px-2 py-0.5 bg-paper border border-ink rounded-[2px]">
              Total: <strong>{counts.total}</strong>
            </span>
            <span className="px-2 py-0.5 bg-success-bg border border-ink rounded-[2px] text-success">
              Active: <strong>{counts.active}</strong>
            </span>
            <span className="px-2 py-0.5 bg-warning-bg border border-ink rounded-[2px]">
              Active HODs: <strong>{counts.hod}</strong>
            </span>
            {counts.disabled > 0 && (
              <span className="px-2 py-0.5 bg-danger-bg-soft border border-ink rounded-[2px] text-danger">
                Disabled: <strong>{counts.disabled}</strong>
              </span>
            )}
          </div>

          <div className="w-full sm:w-64 relative">
            <label htmlFor="people-search" className="sr-only">
              Filter accounts
            </label>
            <Search className="w-3.5 h-3.5 text-ink/65 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="people-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, username, phone..."
              className="w-full pl-8 pr-2.5 py-1.5 bg-paper border-2 border-ink rounded-[2px] text-xs font-sans focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt focus:bg-paper-50"
            />
          </div>
        </div>
      </section>

      {/* Add Account Form */}
      {showAddForm && (
        <section className="border-2 border-ink rounded-[2px] bg-paper-50 shadow-print p-3.5 sm:p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 pb-2 border-b-2 border-ink">
            <h3 className="font-tech text-xs sm:text-sm font-bold uppercase tracking-wider text-cobalt">
              ADD NEW FACULTY / HOD ACCOUNT
            </h3>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              aria-label="Close add account form"
              className="p-1 hover:bg-ink/10 rounded-[2px] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {addError && (
            <div
              role="alert"
              className="p-3 border-2 border-ink rounded-[2px] bg-danger-bg-soft text-xs text-danger font-medium flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="break-words">{addError}</span>
            </div>
          )}

          <form onSubmit={handleAddSubmit} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="add-account-username"
                  className="block font-tech text-xs font-bold uppercase tracking-wider"
                >
                  Username
                </label>
                <input
                  id="add-account-username"
                  type="text"
                  required
                  autoCapitalize="none"
                  spellCheck={false}
                  value={addForm.username}
                  onChange={(e) => setAddForm((prev) => ({ ...prev, username: e.target.value }))}
                  placeholder="e.g. prof.anushree"
                  disabled={isCreating}
                  className="w-full px-3 py-2 bg-paper border-2 border-ink rounded-[2px] text-sm font-mono focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt focus:bg-paper-50"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="add-account-name"
                  className="block font-tech text-xs font-bold uppercase tracking-wider"
                >
                  Full name
                </label>
                <input
                  id="add-account-name"
                  type="text"
                  required
                  value={addForm.name}
                  onChange={(e) => setAddForm((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="e.g. Prof. Anushree Raj"
                  disabled={isCreating}
                  className="w-full px-3 py-2 bg-paper border-2 border-ink rounded-[2px] text-sm font-sans focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt focus:bg-paper-50"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="add-account-role"
                  className="block font-tech text-xs font-bold uppercase tracking-wider"
                >
                  Role
                </label>
                <select
                  id="add-account-role"
                  value={addForm.role}
                  onChange={(e) => setAddForm((prev) => ({ ...prev, role: e.target.value }))}
                  disabled={isCreating}
                  className="w-full px-3 py-2 bg-paper border-2 border-ink rounded-[2px] text-sm font-sans focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt focus:bg-paper-50"
                >
                  <option value="faculty">Faculty</option>
                  <option value="coordinator">Coordinator</option>
                  <option value="hod">HOD</option>
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="add-account-phone"
                  className="block font-tech text-xs font-bold uppercase tracking-wider"
                >
                  Phone (WhatsApp, optional)
                </label>
                <input
                  id="add-account-phone"
                  type="tel"
                  value={addForm.phone}
                  onChange={(e) => setAddForm((prev) => ({ ...prev, phone: e.target.value }))}
                  placeholder="+919876543210"
                  disabled={isCreating}
                  className="w-full px-3 py-2 bg-paper border-2 border-ink rounded-[2px] text-sm font-mono focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt focus:bg-paper-50"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="add-account-directory"
                className="block font-tech text-xs font-bold uppercase tracking-wider"
              >
                Directory link (optional)
              </label>
              <select
                id="add-account-directory"
                value={addForm.directoryId}
                onChange={(e) => setAddForm((prev) => ({ ...prev, directoryId: e.target.value }))}
                disabled={isCreating}
                className="w-full px-3 py-2 bg-paper border-2 border-ink rounded-[2px] text-sm font-sans focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt focus:bg-paper-50"
              >
                <option value="">— Not linked —</option>
                {directoryEntries.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.name} ({entry.id}) — {entry.designation}
                  </option>
                ))}
              </select>
            </div>

            <fieldset className="p-3 bg-paper border border-ink rounded-[2px] space-y-2">
              <legend className="font-tech text-xs font-bold uppercase tracking-wider px-1 bg-paper-50 border border-ink rounded-[2px]">
                Extra permissions
              </legend>
              {addForm.role === 'hod' ? (
                <p className="text-xs text-ink/75">
                  HOD accounts automatically hold all permissions.
                </p>
              ) : (
                <div className="space-y-2">
                  {GRANTABLE_PERMISSIONS.map((perm) => (
                    <label
                      key={perm}
                      htmlFor={`add-perm-${perm}`}
                      className="flex items-start gap-2 text-xs cursor-pointer"
                    >
                      <input
                        id={`add-perm-${perm}`}
                        type="checkbox"
                        checked={addForm.permissions.includes(perm)}
                        onChange={() => toggleAddPermission(perm)}
                        disabled={isCreating}
                        className="mt-0.5 w-4 h-4 accent-cobalt cursor-pointer shrink-0"
                      />
                      <span>
                        <strong className="font-mono">{perm}</strong> — {PERMISSION_LABELS[perm]}
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </fieldset>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={isCreating || !addForm.username.trim() || !addForm.name.trim()}
                className="btn-print inline-flex items-center gap-1.5 px-4 py-2 rounded-[2px] bg-cobalt hover:bg-cobalt-light disabled:opacity-50 text-paper-50 font-tech text-xs font-bold uppercase tracking-widest cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>{isCreating ? 'CREATING...' : 'CREATE ACCOUNT'}</span>
              </button>
              <button
                type="button"
                disabled={isCreating}
                onClick={() => {
                  setShowAddForm(false);
                  setAddError('');
                }}
                className="btn-print inline-flex items-center gap-1.5 px-3 py-2 rounded-[2px] bg-paper font-tech text-xs font-bold uppercase tracking-wider cursor-pointer"
              >
                CANCEL
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Load Error or Account List */}
      {loadError ? (
        <div
          role="alert"
          className="border-2 border-ink rounded-[2px] bg-danger-bg-soft shadow-print p-4 flex items-start gap-2 text-sm text-danger"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="break-words">{loadError}</span>
        </div>
      ) : loading && accounts.length === 0 ? (
        <div className="border-2 border-ink rounded-[2px] bg-paper-50 shadow-print p-6 text-center font-mono text-xs text-ink/75">
          Loading accounts...
        </div>
      ) : filteredAccounts.length === 0 ? (
        <div className="border-2 border-ink rounded-[2px] bg-paper-50 shadow-print p-5 text-xs text-ink/75">
          {accounts.length === 0
            ? 'No accounts found.'
            : 'No accounts match your search filter.'}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredAccounts.map((account) => {
            const active = isActive(account);
            const isSelf = sameUser(account.username, me?.username);
            const isEditing = sameUser(editingUsername, account.username);
            const isBusy = sameUser(busyUsername, account.username);
            const isConfirmingDisable =
              confirmAction?.type === 'disable' &&
              sameUser(confirmAction.username, account.username);
            const isConfirmingReset =
              confirmAction?.type === 'reset' &&
              sameUser(confirmAction.username, account.username);
            const dirEntry = account.directoryId ? directoryById.get(account.directoryId) : null;
            const roleLabel = ROLE_LABELS[account.role] || account.role;
            const extraPerms = Array.isArray(account.permissions) ? account.permissions : [];

            return (
              <article
                key={account.username}
                className={`border-2 border-ink rounded-[2px] shadow-print p-3.5 sm:p-4 space-y-3 min-w-0 ${
                  active ? 'bg-paper-50' : 'bg-paper-200'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                      <span
                        className={`font-tech text-xs font-bold uppercase tracking-wider px-1.5 py-0.5 border border-ink rounded-[2px] ${
                          account.role === 'hod'
                            ? 'bg-saffron text-ink'
                            : 'bg-cobalt text-paper-50'
                        }`}
                      >
                        {roleLabel}
                      </span>
                      <span
                        className={`font-tech text-xs font-bold uppercase tracking-wider px-1.5 py-0.5 border border-ink rounded-[2px] ${
                          active ? 'bg-success text-paper-50' : 'bg-danger text-paper-50'
                        }`}
                      >
                        {active ? 'ACTIVE' : 'DISABLED'}
                      </span>
                      {account.mustChangePassword && (
                        <span className="font-tech text-xs font-bold uppercase tracking-wider px-1.5 py-0.5 bg-warning-bg border border-ink rounded-[2px] text-ink">
                          TEMP PASSWORD
                        </span>
                      )}
                      {isSelf && (
                        <span className="font-tech text-xs font-bold uppercase tracking-wider px-1.5 py-0.5 bg-paper border border-ink rounded-[2px]">
                          YOU
                        </span>
                      )}
                    </div>
                    <h3 className="font-heading text-2xl font-bold uppercase tracking-tight leading-none break-words">
                      {account.name || account.username}
                    </h3>
                    <p className="font-mono text-xs text-ink/75 mt-0.5 break-all">
                      @{account.username}
                      {account.createdAt ? ` · Created ${formatDateTime(account.createdAt)}` : ''}
                    </p>
                  </div>

                  {!isEditing && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => startEdit(account)}
                        className="btn-print inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[2px] bg-paper hover:bg-saffron disabled:opacity-50 font-tech text-xs font-bold uppercase tracking-wider cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>EDIT</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          setConfirmAction(
                            isConfirmingReset
                              ? null
                              : { username: account.username, type: 'reset' }
                          )
                        }
                        className="btn-print inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[2px] bg-paper hover:bg-saffron disabled:opacity-50 font-tech text-xs font-bold uppercase tracking-wider cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>RESET PASSWORD</span>
                      </button>

                      {active ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            setConfirmAction(
                              isConfirmingDisable
                                ? null
                                : { username: account.username, type: 'disable' }
                            )
                          }
                          className="btn-print inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[2px] bg-paper-50 hover:bg-danger-bg text-danger disabled:opacity-50 font-tech text-xs font-bold uppercase tracking-wider cursor-pointer"
                        >
                          <UserX className="w-3.5 h-3.5" />
                          <span>DISABLE</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleToggleActive(account, true)}
                          className="btn-print inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[2px] bg-success-bg hover:bg-success-bg-strong text-success disabled:opacity-50 font-tech text-xs font-bold uppercase tracking-wider cursor-pointer"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>{isBusy ? 'ENABLING...' : 'ENABLE'}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Inline confirmations */}
                {isConfirmingReset && (
                  <div className="p-3 border-2 border-ink rounded-[2px] bg-warning-bg flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-medium">
                      Reset password for <strong>@{account.username}</strong>? Existing sessions
                      will stop working and a new one-time temporary password will be issued.
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleResetPassword(account)}
                        className="btn-print px-3 py-1 rounded-[2px] bg-cobalt text-paper-50 font-tech text-xs font-bold uppercase tracking-wider cursor-pointer"
                      >
                        {isBusy ? 'RESETTING...' : 'CONFIRM RESET'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmAction(null)}
                        className="btn-print px-3 py-1 rounded-[2px] bg-paper-50 font-tech text-xs font-bold uppercase tracking-wider cursor-pointer"
                      >
                        CANCEL
                      </button>
                    </div>
                  </div>
                )}

                {isConfirmingDisable && (
                  <div className="p-3 border-2 border-ink rounded-[2px] bg-danger-bg-soft flex flex-wrap items-center justify-between gap-2 text-xs text-danger">
                    <span className="font-medium">
                      Disable <strong>@{account.username}</strong>? They will lose portal and
                      WhatsApp access immediately.
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleToggleActive(account, false)}
                        className="btn-print px-3 py-1 rounded-[2px] bg-danger text-paper-50 font-tech text-xs font-bold uppercase tracking-wider cursor-pointer"
                      >
                        {isBusy ? 'DISABLING...' : 'CONFIRM DISABLE'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmAction(null)}
                        className="btn-print px-3 py-1 rounded-[2px] bg-paper-50 text-ink font-tech text-xs font-bold uppercase tracking-wider cursor-pointer"
                      >
                        CANCEL
                      </button>
                    </div>
                  </div>
                )}

                {/* Details or Edit Form */}
                {isEditing && editForm ? (
                  <form
                    onSubmit={handleEditSubmit}
                    className="p-3 border-2 border-ink rounded-[2px] bg-paper space-y-3"
                  >
                    <div className="font-tech text-xs font-bold uppercase tracking-wider text-cobalt">
                      EDIT @{account.username}
                    </div>

                    {editError && (
                      <div
                        role="alert"
                        className="p-2.5 border-2 border-ink rounded-[2px] bg-danger-bg-soft text-xs text-danger font-medium flex items-start gap-2"
                      >
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span className="break-words">{editError}</span>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label
                          htmlFor={`edit-name-${account.username}`}
                          className="block font-tech text-xs font-bold uppercase tracking-wider"
                        >
                          Full name
                        </label>
                        <input
                          id={`edit-name-${account.username}`}
                          type="text"
                          required
                          value={editForm.name}
                          onChange={(e) =>
                            setEditForm((prev) => ({ ...prev, name: e.target.value }))
                          }
                          disabled={isSavingEdit}
                          className="w-full px-3 py-1.5 bg-paper-50 border-2 border-ink rounded-[2px] text-sm font-sans focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
                        />
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor={`edit-role-${account.username}`}
                          className="block font-tech text-xs font-bold uppercase tracking-wider"
                        >
                          Role
                        </label>
                        <select
                          id={`edit-role-${account.username}`}
                          value={editForm.role}
                          onChange={(e) =>
                            setEditForm((prev) => ({ ...prev, role: e.target.value }))
                          }
                          disabled={isSavingEdit}
                          className="w-full px-3 py-1.5 bg-paper-50 border-2 border-ink rounded-[2px] text-sm font-sans focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
                        >
                          <option value="faculty">Faculty</option>
                          <option value="hod">HOD</option>
                          <option value="coordinator">Coordinator</option>
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor={`edit-phone-${account.username}`}
                          className="block font-tech text-xs font-bold uppercase tracking-wider"
                        >
                          Phone (WhatsApp)
                        </label>
                        <input
                          id={`edit-phone-${account.username}`}
                          type="tel"
                          value={editForm.phone}
                          onChange={(e) =>
                            setEditForm((prev) => ({ ...prev, phone: e.target.value }))
                          }
                          placeholder="+919876543210"
                          disabled={isSavingEdit}
                          className="w-full px-3 py-1.5 bg-paper-50 border-2 border-ink rounded-[2px] text-sm font-mono focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
                        />
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor={`edit-dir-${account.username}`}
                          className="block font-tech text-xs font-bold uppercase tracking-wider"
                        >
                          Directory link
                        </label>
                        <select
                          id={`edit-dir-${account.username}`}
                          value={editForm.directoryId}
                          onChange={(e) =>
                            setEditForm((prev) => ({ ...prev, directoryId: e.target.value }))
                          }
                          disabled={isSavingEdit}
                          className="w-full px-3 py-1.5 bg-paper-50 border-2 border-ink rounded-[2px] text-sm font-sans focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
                        >
                          <option value="">— Not linked —</option>
                          {editForm.directoryId && !directoryById.has(editForm.directoryId) && (
                            <option value={editForm.directoryId}>
                              {editForm.directoryId} (unlisted ID)
                            </option>
                          )}
                          {directoryEntries.map((entry) => (
                            <option key={entry.id} value={entry.id}>
                              {entry.name} ({entry.id})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <fieldset className="p-2.5 bg-paper-50 border border-ink rounded-[2px] space-y-1.5">
                      <legend className="font-tech text-xs font-bold uppercase tracking-wider px-1 bg-paper border border-ink rounded-[2px]">
                        Extra permissions
                      </legend>
                      {editForm.role === 'hod' ? (
                        <p className="text-xs text-ink/75">
                          HOD accounts automatically hold all permissions.
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {GRANTABLE_PERMISSIONS.map((perm) => (
                            <label
                              key={perm}
                              htmlFor={`edit-${account.username}-perm-${perm}`}
                              className="flex items-start gap-2 text-xs cursor-pointer"
                            >
                              <input
                                id={`edit-${account.username}-perm-${perm}`}
                                type="checkbox"
                                checked={editForm.permissions.includes(perm)}
                                onChange={() => toggleEditPermission(perm)}
                                disabled={isSavingEdit}
                                className="mt-0.5 w-4 h-4 accent-cobalt cursor-pointer shrink-0"
                              />
                              <span>
                                <strong className="font-mono">{perm}</strong> —{' '}
                                {PERMISSION_LABELS[perm]}
                              </span>
                            </label>
                          ))}
                        </div>
                      )}
                    </fieldset>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="submit"
                        disabled={isSavingEdit || !editForm.name.trim()}
                        className="btn-print px-3.5 py-1.5 rounded-[2px] bg-cobalt text-paper-50 disabled:opacity-50 font-tech text-xs font-bold uppercase tracking-wider cursor-pointer"
                      >
                        {isSavingEdit ? 'SAVING...' : 'SAVE CHANGES'}
                      </button>
                      <button
                        type="button"
                        disabled={isSavingEdit}
                        onClick={cancelEdit}
                        className="btn-print px-3 py-1.5 rounded-[2px] bg-paper-50 font-tech text-xs font-bold uppercase tracking-wider cursor-pointer"
                      >
                        CANCEL
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-xs pt-1 border-t border-ink/20">
                    <div className="flex items-center gap-1.5 min-w-0 break-all">
                      <Phone className="w-3.5 h-3.5 text-cobalt shrink-0" />
                      <span className="font-mono">{account.phone || 'No phone'}</span>
                    </div>

                    <div className="flex items-center gap-1.5 min-w-0">
                      <BookOpen className="w-3.5 h-3.5 text-cobalt shrink-0" />
                      <span className="truncate">
                        {dirEntry
                          ? `${dirEntry.name} (${dirEntry.id})`
                          : account.directoryId
                            ? `Directory ID: ${account.directoryId}`
                            : 'No directory link'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1 min-w-0">
                      {account.role === 'hod' ? (
                        <span className="font-mono text-xs text-ink/75">
                          All permissions (HOD)
                        </span>
                      ) : extraPerms.length === 0 ? (
                        <span className="font-mono text-xs text-ink/65">
                          {account.role === 'coordinator'
                            ? 'Coordinator: submit only'
                            : 'Standard faculty permissions'}
                        </span>
                      ) : (
                        extraPerms.map((perm) => (
                          <span
                            key={perm}
                            title={PERMISSION_LABELS[perm] || perm}
                            className="font-mono text-xs font-bold px-1.5 py-0.5 bg-paper border border-ink rounded-[2px] text-cobalt"
                          >
                            +{perm}
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

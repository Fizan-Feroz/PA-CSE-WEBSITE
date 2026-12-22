import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { ShieldCheck, RefreshCw, Check, Minus } from 'lucide-react';
import { ROLE_LABELS, GRANTABLE_PERMISSIONS, isActive } from '../../../shared/permissions.js';
import { fetchAccounts, updateAccount, fetchLogs } from '../api';
import { formatDateTime } from '../portalUtils';
import {
  ROLE_CHOICES,
  abilityLabel,
  buildRoleMatrix,
  cleanExtras,
  describeChange,
  extrasAllowed,
  isLastActiveHod,
  mergeHistory,
  sameSet
} from './rolesUtils';

const FIELD =
  'w-full px-3 py-2 bg-[#F6F2EB] border-2 border-[#111111] rounded-[2px] text-sm font-sans focus:outline-none focus:bg-white disabled:opacity-60';
const BTN =
  'px-3 py-2 border-2 border-[#111111] rounded-[2px] font-tech text-xs font-bold uppercase tracking-wider shadow-print active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:opacity-60 disabled:cursor-not-allowed';

export default function RolesPanel({
  token,
  me,
  onRefreshMe,
  onSessionExpired,
  onPasswordChangeRequired
}) {
  const [accounts, setAccounts] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [historyError, setHistoryError] = useState('');
  const [editing, setEditing] = useState(null); // { username, role, permissions }
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [notice, setNotice] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const matrix = useMemo(() => buildRoleMatrix(), []);

  const handleAuthError = useCallback(
    (err) => {
      if (err?.status === 401) {
        onSessionExpired?.(err.message || 'Session expired. Please sign in again.');
        return true;
      }
      if (err?.status === 403 && err.code === 'PASSWORD_CHANGE_REQUIRED') {
        onPasswordChangeRequired?.();
        return true;
      }
      return false;
    },
    [onSessionExpired, onPasswordChangeRequired]
  );

  useEffect(() => {
    if (!token) return undefined;
    let cancelled = false;
    Promise.all([
      fetchAccounts(token).then(
        (data) => ({ data }),
        (err) => ({ err })
      ),
      Promise.all([
        fetchLogs(token, { action: 'account.update', limit: 50 }),
        fetchLogs(token, { action: 'account.create', limit: 50 })
      ]).then(
        (results) => ({ results }),
        (err) => ({ err })
      )
    ]).then(([acc, logs]) => {
      if (cancelled) return;
      setLoading(false);
      if (acc.err) {
        if (!handleAuthError(acc.err)) setLoadError(acc.err.message || 'Could not load accounts.');
      } else {
        setAccounts(Array.isArray(acc.data?.accounts) ? acc.data.accounts : []);
        setLoadError('');
      }
      if (logs.err) {
        if (!handleAuthError(logs.err)) setHistoryError(logs.err.message || 'Could not load history.');
      } else {
        setHistory(mergeHistory(...logs.results.map((r) => (Array.isArray(r?.entries) ? r.entries : []))));
        setHistoryError('');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [token, reloadKey, handleAuthError]);

  const reload = () => {
    setLoading(true);
    setReloadKey((k) => k + 1);
  };

  const sorted = useMemo(
    () => [...accounts].sort((a, b) => String(a.name || a.username).localeCompare(String(b.name || b.username))),
    [accounts]
  );

  const current = editing ? accounts.find((a) => a.username === editing.username) : null;
  const changed =
    current && editing
      ? current.role !== editing.role ||
        !sameSet(cleanExtras(current.role, current.permissions), cleanExtras(editing.role, editing.permissions))
      : false;
  const change = current && editing ? describeChange(current, editing) : null;

  const startEdit = (account) => {
    setEditing({
      username: account.username,
      role: account.role,
      permissions: cleanExtras(account.role, account.permissions)
    });
    setConfirming(false);
    setSaveError('');
    setNotice('');
  };

  const cancelEdit = () => {
    setEditing(null);
    setConfirming(false);
    setSaveError('');
  };

  const save = async () => {
    if (!editing || saving) return;
    setSaving(true);
    setSaveError('');
    try {
      await updateAccount(token, {
        username: editing.username,
        role: editing.role,
        permissions: cleanExtras(editing.role, editing.permissions)
      });
      setNotice(`Saved changes for ${editing.username}.`);
      setEditing(null);
      setConfirming(false);
      reload();
      if (editing.username === me?.username) onRefreshMe?.();
    } catch (err) {
      if (!handleAuthError(err)) setSaveError(err?.message || 'Could not save the change.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="space-y-6 min-w-0" aria-labelledby="roles-heading">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="roles-heading" className="font-heading text-3xl uppercase flex items-center gap-2">
          <ShieldCheck className="w-6 h-6" aria-hidden="true" /> Roles
        </h2>
        <button type="button" onClick={reload} disabled={loading} className={`${BTN} bg-[#F6F2EB] flex items-center gap-2`}>
          <RefreshCw className="w-4 h-4" aria-hidden="true" /> Refresh
        </button>
      </header>

      {notice && (
        <p role="status" className="p-3 border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] text-sm">
          {notice}
        </p>
      )}

      <div className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print">
        <h3 className="font-tech text-sm font-bold uppercase tracking-wider p-3 border-b-2 border-[#111111]">
          Who can do what
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[480px]">
            <caption className="sr-only">Abilities of each role. Faculty can also be given extra abilities one by one.</caption>
            <thead>
              <tr className="border-b-2 border-[#111111] text-left font-tech text-xs uppercase tracking-wider">
                <th scope="col" className="p-2">Ability</th>
                {ROLE_CHOICES.map((r) => (
                  <th key={r.value} scope="col" className="p-2 text-center">{r.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {matrix.map((row) => (
                <tr key={row.permission} className="border-b border-[#111111]/30">
                  <th scope="row" className="p-2 text-left font-sans font-normal">
                    {row.label}
                    {GRANTABLE_PERMISSIONS.includes(row.permission) && (
                      <span className="block text-xs text-[#111111]/70">HOD can give this to one Faculty member.</span>
                    )}
                  </th>
                  {row.cells.map((cell) => (
                    <td key={cell.role} className="p-2 text-center">
                      {cell.allowed ? (
                        <Check className="w-4 h-4 inline" aria-label="Yes" />
                      ) : (
                        <Minus className="w-4 h-4 inline text-[#111111]/40" aria-label="No" />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="space-y-3">
        <h3 className="font-tech text-sm font-bold uppercase tracking-wider">People</h3>
        {loadError ? (
          <p role="alert" className="p-3 border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] text-sm">{loadError}</p>
        ) : loading && accounts.length === 0 ? (
          <p className="text-sm">Loading accounts...</p>
        ) : (
          <ul className="space-y-3">
            {sorted.map((account) => {
              const isEditing = editing?.username === account.username;
              const lastHod = isLastActiveHod(account, accounts);
              const active = isActive(account);
              const extras = cleanExtras(account.role, account.permissions);
              const idBase = `roles-${account.username}`;
              return (
                <li key={account.username} className="p-3 border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] space-y-3 min-w-0">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold break-words">{account.name}</p>
                      <p className="font-mono text-xs break-all">{account.username}</p>
                    </div>
                    <div className="text-right text-xs font-tech uppercase tracking-wider">
                      <span className="px-2 py-0.5 border-2 border-[#111111] rounded-[2px] bg-[#E6DED4]">
                        {ROLE_LABELS[account.role] || account.role}
                      </span>
                      {!active && <span className="block mt-1">Disabled</span>}
                    </div>
                  </div>
                  {!isEditing && (
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-xs flex-1 min-w-[10rem]">
                        {account.role === 'hod'
                          ? 'All abilities'
                          : account.role === 'coordinator'
                            ? 'Coordinator: submit only'
                            : extras.length
                              ? `Extra: ${extras.map(abilityLabel).join('; ')}`
                              : 'No extra abilities'}
                      </p>
                      <button
                        type="button"
                        onClick={() => startEdit(account)}
                        aria-label={`Change role or abilities for ${account.name}`}
                        className={`${BTN} bg-[#F5B700]`}
                      >
                        Change
                      </button>
                    </div>
                  )}
                  {isEditing && (
                    <div className="space-y-3">
                      <div className="space-y-1">
                        <label htmlFor={`${idBase}-role`} className="block font-tech text-xs font-bold uppercase tracking-wider">
                          Role
                        </label>
                        <select
                          id={`${idBase}-role`}
                          value={editing.role}
                          disabled={lastHod || saving}
                          aria-describedby={lastHod ? `${idBase}-why` : undefined}
                          onChange={(e) => {
                            const role = e.target.value;
                            setConfirming(false);
                            setEditing((prev) => ({ ...prev, role, permissions: cleanExtras(role, prev.permissions) }));
                          }}
                          className={FIELD}
                        >
                          {ROLE_CHOICES.map((r) => (
                            <option key={r.value} value={r.value}>{r.label}</option>
                          ))}
                        </select>
                        {lastHod && (
                          <p id={`${idBase}-why`} className="text-xs">
                            Locked: this is the only active HOD. Make someone else HOD first.
                          </p>
                        )}
                      </div>
                      <fieldset className="p-3 border border-[#111111] rounded-[2px] bg-[#E6DED4] space-y-2" disabled={saving}>
                        <legend className="font-tech text-xs font-bold uppercase tracking-wider px-1">Extra abilities</legend>
                        {extrasAllowed(editing.role) ? (
                          GRANTABLE_PERMISSIONS.map((perm) => (
                            <label key={perm} htmlFor={`${idBase}-${perm}`} className="flex items-start gap-2 text-sm cursor-pointer">
                              <input
                                id={`${idBase}-${perm}`}
                                type="checkbox"
                                className="mt-1"
                                checked={editing.permissions.includes(perm)}
                                onChange={(e) => {
                                  setConfirming(false);
                                  setEditing((prev) => ({
                                    ...prev,
                                    permissions: e.target.checked
                                      ? [...prev.permissions, perm]
                                      : prev.permissions.filter((p) => p !== perm)
                                  }));
                                }}
                              />
                              <span>{abilityLabel(perm)}</span>
                            </label>
                          ))
                        ) : (
                          <p className="text-sm">
                            {editing.role === 'hod'
                              ? 'HOD already has every ability.'
                              : 'Coordinators can only submit. Extras are not available.'}
                          </p>
                        )}
                      </fieldset>

                      {confirming && change && (
                        <div role="alert" className="p-3 border-2 border-[#111111] rounded-[2px] bg-[#F5B700]/30 text-sm space-y-1">
                          <p className="font-bold">Confirm change for {account.name}</p>
                          <p>
                            Gains:{' '}
                            {change.gains.length ? change.gains.map(abilityLabel).join('; ') : 'nothing'}
                          </p>
                          <p>
                            Loses:{' '}
                            {change.loses.length ? change.loses.map(abilityLabel).join('; ') : 'nothing'}
                          </p>
                        </div>
                      )}
                      {saveError && (
                        <p role="alert" className="p-2 border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] text-sm">{saveError}</p>
                      )}
                      <div className="flex flex-wrap gap-2">
                        {confirming ? (
                          <button type="button" onClick={save} disabled={saving} className={`${BTN} bg-[#102D69] text-[#F6F2EB]`}>
                            {saving ? 'Saving...' : 'Confirm and save'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirming(true)}
                            disabled={!changed || saving}
                            className={`${BTN} bg-[#F5B700]`}
                          >
                            Review change
                          </button>
                        )}
                        <button type="button" onClick={cancelEdit} disabled={saving} className={`${BTN} bg-[#F6F2EB]`}>
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print">
        <h3 className="font-tech text-sm font-bold uppercase tracking-wider p-3 border-b-2 border-[#111111]">
          Change history
        </h3>
        {historyError ? (
          <p role="alert" className="p-3 text-sm">{historyError}</p>
        ) : history.length === 0 ? (
          <p className="p-3 text-sm">{loading ? 'Loading history...' : 'No account changes recorded yet.'}</p>
        ) : (
          <ul className="divide-y divide-[#111111]/30">
            {history.map((entry) => (
              <li key={entry.id} className="p-3 text-sm space-y-0.5 min-w-0">
                <p className="font-mono text-xs">{formatDateTime(entry.at)}</p>
                <p className="break-words">
                  <span className="font-bold">{entry.actor || 'unknown'}</span>{' '}
                  {entry.detail === 'forbidden'
                    ? `was refused: tried to ${entry.action === 'account.create' ? 'create' : 'change'}`
                    : entry.action === 'account.create' ? 'created' : 'changed'}{' '}
                  <span className="font-bold break-all">{entry.target || 'an account'}</span>
                </p>
                {entry.detail && entry.detail !== 'forbidden' && <p className="text-xs break-words text-[#111111]/85">{entry.detail}</p>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

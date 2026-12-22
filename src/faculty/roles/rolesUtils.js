import {
  PERMISSIONS,
  GRANTABLE_PERMISSIONS,
  SIGN_IN_ROLES,
  ROLE_LABELS,
  effectivePermissions,
  isActive
} from '../../../shared/permissions.js';

// Plain-words name for every ability (the four grantable ones keep the wording used in People).
export const ABILITY_LABELS = {
  [PERMISSIONS.SUBMIT_CONTENT]: 'Propose changes to the website',
  [PERMISSIONS.APPROVE_OWN]: 'Approve own small changes',
  [PERMISSIONS.APPROVE_ALL]: 'Approve and undo anyone’s changes, including HOD-level ones',
  [PERMISSIONS.MANAGE_CLASSES]: 'Assign courses and class teachers',
  [PERMISSIONS.MANAGE_ALL_STUDENTS]: 'Manage students in every class',
  [PERMISSIONS.VIEW_ALL_LOGS]: 'See everyone’s activity log',
  [PERMISSIONS.MANAGE_ACCOUNTS]: 'Manage accounts and roles'
};

export const ABILITY_ORDER = [
  PERMISSIONS.SUBMIT_CONTENT,
  PERMISSIONS.APPROVE_OWN,
  PERMISSIONS.APPROVE_ALL,
  PERMISSIONS.MANAGE_CLASSES,
  PERMISSIONS.MANAGE_ALL_STUDENTS,
  PERMISSIONS.VIEW_ALL_LOGS,
  PERMISSIONS.MANAGE_ACCOUNTS
];

export const ROLE_CHOICES = SIGN_IN_ROLES.map((role) => ({ value: role, label: ROLE_LABELS[role] }));

export function abilityLabel(permission) {
  return ABILITY_LABELS[permission] || permission;
}

// Rows for the role x ability table, from the shared rules.
export function buildRoleMatrix() {
  const byRole = SIGN_IN_ROLES.map((role) => ({
    role,
    perms: new Set(effectivePermissions({ role, active: true }))
  }));
  return ABILITY_ORDER.map((permission) => ({
    permission,
    label: abilityLabel(permission),
    cells: byRole.map(({ role, perms }) => ({ role, allowed: perms.has(permission) }))
  }));
}

// Extras only count for roles that can hold them (not HOD, not Coordinator).
export function extrasAllowed(role) {
  return role === 'faculty';
}

export function cleanExtras(role, extras) {
  if (!extrasAllowed(role) || !Array.isArray(extras)) return [];
  return GRANTABLE_PERMISSIONS.filter((p) => extras.includes(p));
}

// What changes for a person if they move from `before` to `{ role, permissions }`.
export function describeChange(account, { role, permissions }) {
  const before = effectivePermissions(account);
  const after = effectivePermissions({
    role,
    active: true,
    permissions: cleanExtras(role, permissions)
  });
  return {
    gains: after.filter((p) => !before.includes(p)),
    loses: before.filter((p) => !after.includes(p))
  };
}

export function isLastActiveHod(account, accounts) {
  if (!account || account.role !== 'hod' || !isActive(account)) return false;
  return accounts.filter((a) => a.role === 'hod' && isActive(a)).length <= 1;
}

export function sameSet(a, b) {
  const x = Array.isArray(a) ? a : [];
  const y = Array.isArray(b) ? b : [];
  return x.length === y.length && x.every((item) => y.includes(item));
}

// Newest first; entries from both log queries merged and de-duplicated.
export function mergeHistory(...lists) {
  const seen = new Set();
  const out = [];
  lists.flat().forEach((entry) => {
    if (!entry || seen.has(entry.id)) return;
    seen.add(entry.id);
    out.push(entry);
  });
  return out.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
}

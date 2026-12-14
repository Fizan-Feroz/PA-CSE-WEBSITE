// Who may do what. Used by the server (which enforces it) and the Faculty Desk
// (which only uses it to decide what to show). Pure ESM.

export const PERMISSIONS = {
  MANAGE_ACCOUNTS: 'accounts.manage',
  MANAGE_CLASSES: 'classes.manage',
  MANAGE_ALL_STUDENTS: 'students.manageAll',
  VIEW_ALL_LOGS: 'logs.viewAll',
  SUBMIT_CONTENT: 'content.submit',
  APPROVE_OWN: 'content.approveOwn',
  APPROVE_ALL: 'content.approveAll'
};

const ROLE_PERMISSIONS = {
  hod: Object.values(PERMISSIONS),
  faculty: [PERMISSIONS.SUBMIT_CONTENT, PERMISSIONS.APPROVE_OWN],
  // Submit only. Cannot sign in until the submission forms exist.
  coordinator: [PERMISSIONS.SUBMIT_CONTENT]
};

export const SIGN_IN_ROLES = ['hod', 'faculty', 'coordinator'];

export const ROLE_LABELS = { hod: 'HOD', faculty: 'Faculty', coordinator: 'Coordinator' };

// Extras the HOD may give one person. Managing accounts is never one of them.
export const GRANTABLE_PERMISSIONS = [
  PERMISSIONS.VIEW_ALL_LOGS,
  PERMISSIONS.APPROVE_ALL,
  PERMISSIONS.MANAGE_CLASSES,
  PERMISSIONS.MANAGE_ALL_STUDENTS
];

export const PERMISSION_LABELS = {
  [PERMISSIONS.MANAGE_CLASSES]: 'Assign courses and class teachers',
  [PERMISSIONS.MANAGE_ALL_STUDENTS]: 'Manage students in every class',
  [PERMISSIONS.VIEW_ALL_LOGS]: 'See everyone’s activity log',
  [PERMISSIONS.APPROVE_ALL]: 'Approve and undo anyone’s changes, including HOD-level ones'
};

// Accounts saved before `active` existed stay active.
export function isActive(account) {
  return Boolean(account) && account.active !== false;
}

export function canSignIn(account) {
  return isActive(account) && SIGN_IN_ROLES.includes(account.role);
}

export function effectivePermissions(account) {
  if (!isActive(account) || !Object.hasOwn(ROLE_PERMISSIONS, account.role)) return [];
  const extras = Array.isArray(account.permissions)
    ? account.permissions.filter((p) => GRANTABLE_PERMISSIONS.includes(p))
    : [];
  return [...new Set([...ROLE_PERMISSIONS[account.role], ...extras])];
}

export function can(account, permission) {
  return effectivePermissions(account).includes(permission);
}

// Which notices a visitor sees. Display only: published content is public either way.
// student is {semester, section} from the USN or college sign-in, or null for a visitor.

export function noticeMatchesAudience(notice, student) {
  const audience = notice.audience || 'everyone';
  if (audience === 'everyone') return true;
  if (audience.startsWith('sem-')) return Number(audience.slice(4)) === student?.semester;
  return audience === student?.section;
}

// today is 'YYYY-MM-DD'. A notice shows from publishAt up to and including expiresAt.
export function visibleNotices(notices, { today, student = null }) {
  return notices
    .filter((n) => (!n.publishAt || n.publishAt <= today) && (!n.expiresAt || n.expiresAt >= today))
    .filter((n) => noticeMatchesAudience(n, student))
    .sort((a, b) => Number(b.pinned === 'yes') - Number(a.pinned === 'yes'));
}

// The visitor's local calendar day.
export function todayIso(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

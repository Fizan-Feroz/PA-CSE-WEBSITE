// Which notices a visitor sees. The server withholds notices outside their dates from the public;
// the audience choice is display only.
// student is {semester, section} from the USN or college sign-in, or null for a visitor.

export function noticeMatchesAudience(notice, student) {
  const audience = notice.audience || 'everyone';
  if (audience === 'everyone') return true;
  if (audience.startsWith('sem-')) return Number(audience.slice(4)) === student?.semester;
  return audience === student?.section;
}

// today is 'YYYY-MM-DD'. A notice shows from publishAt up to and including expiresAt.
export function isNoticeLive(notice, today) {
  return (!notice.publishAt || notice.publishAt <= today) && (!notice.expiresAt || notice.expiresAt >= today);
}

export function visibleNotices(notices, { today, student = null }) {
  return notices
    .filter((n) => isNoticeLive(n, today))
    .filter((n) => noticeMatchesAudience(n, student))
    .sort((a, b) => Number(b.pinned === 'yes') - Number(a.pinned === 'yes'));
}

// The calendar day in timeZone, or the local one when it is not given.
export function todayIso(now = new Date(), timeZone) {
  // en-CA writes dates as YYYY-MM-DD.
  if (timeZone) return new Intl.DateTimeFormat('en-CA', { timeZone }).format(now);
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// The notices one viewer may be sent. Staff get everything. Anyone else gets live notices only:
// a visitor those for everyone, a signed-in student also those for their own semester or section.
// student is {semester, section} or null.
export function noticesForViewer(notices, { today, student = null, staff = false }) {
  if (staff) return notices;
  return notices.filter((n) => isNoticeLive(n, today) && noticeMatchesAudience(n, student));
}

// Pure summaries for the HOD dashboard cards. Runs in node (tests) and the browser.
import { ACADEMIC_YEAR, academicYearOf } from '../../../shared/nba.js';

const list = (value) => (Array.isArray(value) ? value : []);
const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);

export function yearOfAchievement(record) {
  const stated = typeof record?.academicYear === 'string' ? record.academicYear.trim() : '';
  return ACADEMIC_YEAR.test(stated) ? stated : academicYearOf(record?.date || '');
}

// collections: achievements, placements, outcomes, alumni. today: YYYY-MM-DD.
export function summarizeEvidence(collections, today) {
  const academicYear = academicYearOf(today);
  const thisYear = list(collections?.achievements).filter((r) => yearOfAchievement(r) === academicYear);
  const placements = list(collections?.placements);
  const sumOffers = (kind) =>
    placements.filter((r) => r?.kind === kind).reduce((total, r) => total + num(r?.offers), 0);
  const outcomes = collections?.outcomes && typeof collections.outcomes === 'object' ? collections.outcomes : {};

  return {
    academicYear,
    achievements: {
      total: thisYear.length,
      faculty: thisYear.filter((r) => r?.owner === 'faculty').length,
      student: thisYear.filter((r) => r?.owner === 'student').length
    },
    placements: {
      years: [...new Set(placements.map((r) => String(r?.academicYear || '').trim()).filter(Boolean))].sort(),
      offers: sumOffers('placement'),
      internships: sumOffers('internship'),
      higherStudies: sumOffers('higher-studies')
    },
    outcomes: {
      peos: list(outcomes.peos).length,
      pos: list(outcomes.pos).length,
      psos: list(outcomes.psos).length
    },
    alumni: list(collections?.alumni).length
  };
}

export function summarizeFeedback(forms) {
  const all = list(forms);
  const by = (status) => all.filter((f) => f?.status === status).length;
  return {
    total: all.length,
    open: by('open'),
    upcoming: by('upcoming'),
    closed: by('closed'),
    responses: all.reduce((total, f) => total + num(f?.responseCount), 0)
  };
}

export function summarizeRegistrations(events) {
  const all = list(events);
  return {
    events: all.length,
    registered: all.reduce((total, e) => total + num(e?.registered), 0),
    attended: all.reduce((total, e) => total + num(e?.attended), 0)
  };
}

// pending: proposals waiting for a decision, newest first.
export function summarizeApprovals(pending, limit = 3) {
  const all = list(pending).filter((p) => p?.status === 'pending' || p?.status === undefined);
  const sorted = [...all].sort((a, b) => String(b?.createdAt || '').localeCompare(String(a?.createdAt || '')));
  return {
    count: all.length,
    latest: sorted.slice(0, limit).map((p) => ({
      id: String(p?.id || ''),
      summary: String(p?.summary || 'Content change'),
      by: String(p?.by?.name || p?.by?.username || ''),
      createdAt: String(p?.createdAt || '')
    }))
  };
}

export function shortCommit(commit) {
  const text = typeof commit === 'string' ? commit.trim() : '';
  return /^[0-9a-f]{7,40}$/i.test(text) ? text.slice(0, 7) : text.slice(0, 40);
}

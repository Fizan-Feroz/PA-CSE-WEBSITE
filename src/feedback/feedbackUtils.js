// Pure helpers for the feedback panel, the student block and the public page.
import { toCsv } from '../../shared/nba.js';
import { currentTerm, semesterOfSection } from '../../shared/usn.js';
import { todayIso } from '../../shared/notices.js';
import { VTU_SCHEMES, SCHEME_IDS } from '../data/vtuSchemes.js';

export const MIN_RESPONSES = 5;
export const MAX_COS = 12;
export const MAX_QUESTIONS = 15;
export const MAX_STUDENT_COMMENT = 500;
export const MAX_PUBLIC_COMMENT = 1000;

export const KIND_LABELS = { 'course-exit': 'Course exit', stakeholder: 'Stakeholder' };
export const STATUS_LABELS = { open: 'Open', upcoming: 'Upcoming', closed: 'Closed' };
export const AUDIENCE_LABELS = { alumni: 'Alumni', employer: 'Employers', parent: 'Parents', other: 'Others' };

// How well the course helped: the three-point scale VTU course exit surveys use.
export const COURSE_EXIT_SCALE = [
  { value: 1, label: 'Low' },
  { value: 2, label: 'Moderate' },
  { value: 3, label: 'High' }
];
export const STAKEHOLDER_SCALE = [
  { value: 1, label: 'Strongly disagree' },
  { value: 2, label: 'Disagree' },
  { value: 3, label: 'Neutral' },
  { value: 4, label: 'Agree' },
  { value: 5, label: 'Strongly agree' }
];

// Starting statements per audience; faculty edit them before the form goes out.
export const SAMPLE_QUESTIONS = {
  alumni: [
    'The programme prepared me well for my career or higher studies.',
    'The curriculum covered the skills my work needs.',
    'Laboratory work and projects were useful after graduation.',
    'The department encouraged ethics, teamwork and communication.'
  ],
  employer: [
    'Graduates from the department have sound technical knowledge.',
    'Graduates solve problems and learn new tools on their own.',
    'Graduates communicate and work well in teams.',
    'Graduates act professionally and ethically.'
  ],
  parent: [
    'The department keeps us informed about our ward’s progress.',
    'Teaching and laboratory facilities are good.',
    'The department supports placements and higher studies.'
  ],
  other: ['The department’s programme meets the needs of industry and society.']
};

export const todayInIndia = (now = new Date()) => todayIso(now, 'Asia/Kolkata');

export function addDays(iso, days) {
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return iso;
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// "2026-27 odd" for the term running now.
export function currentTermLabel(now = new Date()) {
  const { academicYear, odd } = currentTerm(now);
  return `${academicYear}-${String((academicYear + 1) % 100).padStart(2, '0')} ${odd ? 'odd' : 'even'}`;
}

// Courses of a section's semester in both schemes, for the course picker.
export function coursesForSection(section) {
  const semester = semesterOfSection(section);
  if (!semester) return [];
  const seen = new Set();
  const list = [];
  for (const id of SCHEME_IDS) {
    for (const course of VTU_SCHEMES[id]?.semesters?.[semester] || []) {
      if (seen.has(course.code)) continue;
      seen.add(course.code);
      list.push({ code: course.code, title: course.title, scheme: id });
    }
  }
  return list;
}

export function emptyEditor(kind, now = new Date()) {
  const today = todayInIndia(now);
  const base = { kind, title: '', intro: '', opensAt: today, closesAt: addDays(today, 14) };
  if (kind === 'course-exit') {
    return {
      ...base,
      courseCode: '',
      section: '',
      term: currentTermLabel(now),
      cos: [1, 2, 3, 4, 5].map((n) => ({ id: `CO${n}`, text: '' }))
    };
  }
  return { ...base, audience: 'alumni', questions: [...SAMPLE_QUESTIONS.alumni] };
}

export function editorFromForm(form) {
  const base = {
    kind: form.kind,
    title: form.title || '',
    intro: form.intro || '',
    opensAt: form.opensAt || '',
    closesAt: form.closesAt || ''
  };
  if (form.kind === 'course-exit') {
    return {
      ...base,
      courseCode: form.courseCode || '',
      section: form.section || '',
      term: form.term || '',
      cos: (form.cos || []).map((co) => ({ id: co.id, text: co.text }))
    };
  }
  return { ...base, audience: form.audience || 'other', questions: [...(form.questions || [])] };
}

// The request body for create or edit; blank CO and question rows are dropped.
export function editorToBody(editor) {
  const base = {
    kind: editor.kind,
    title: editor.title.trim(),
    intro: editor.intro.trim(),
    opensAt: editor.opensAt,
    closesAt: editor.closesAt
  };
  if (editor.kind === 'course-exit') {
    return {
      ...base,
      courseCode: editor.courseCode.trim().toUpperCase(),
      section: editor.section.trim().toUpperCase(),
      term: editor.term.trim().toLowerCase(),
      cos: editor.cos.filter((co) => co.text.trim()).map((co) => ({ id: co.id.trim().toUpperCase(), text: co.text.trim() }))
    };
  }
  return { ...base, audience: editor.audience, questions: editor.questions.map((q) => q.trim()).filter(Boolean) };
}

// The next free CO number, so removing CO2 and adding again gives CO6, not a second CO5.
export function nextCoId(cos) {
  const used = new Set(cos.map((co) => co.id));
  for (let n = 1; n <= 19; n += 1) if (!used.has(`CO${n}`)) return `CO${n}`;
  return '';
}

export function shareLink(origin, id) {
  return `${String(origin || '').replace(/\/+$/, '')}/feedback/${encodeURIComponent(id)}`;
}

export function describeForm(form) {
  if (form.kind === 'course-exit') {
    return [form.courseCode, form.courseTitle, form.section, form.term].filter(Boolean).join(' · ');
  }
  return `For ${AUDIENCE_LABELS[form.audience] || form.audience}`;
}

// Results as CSV: one row per CO or statement, then the comments.
export function resultsCsv(form, results) {
  const scale = form.kind === 'course-exit' ? COURSE_EXIT_SCALE : STAKEHOLDER_SCALE;
  const items = form.kind === 'course-exit' ? results.cos || [] : results.questions || [];
  const rows = [
    ['Form', form.title],
    [form.kind === 'course-exit' ? 'Course' : 'Audience', describeForm(form)],
    ['Answers', results.responseCount],
    [],
    [
      form.kind === 'course-exit' ? 'CO' : 'No.',
      form.kind === 'course-exit' ? 'Course outcome' : 'Statement',
      'Average',
      'Ratings',
      ...scale.map((s) => `${s.value} (${s.label})`)
    ]
  ];
  items.forEach((item, index) => {
    rows.push([
      item.id || index + 1,
      item.text,
      item.average ?? '',
      item.count,
      ...scale.map((s) => item.distribution?.[s.value] ?? 0)
    ]);
  });
  if (results.comments?.length) {
    rows.push([], ['Comments']);
    for (const comment of results.comments) rows.push([comment]);
  }
  return toCsv(rows);
}

export function csvFileName(form) {
  const stem = form.kind === 'course-exit' ? `${form.courseCode}-${form.section}-exit-survey` : `${form.audience}-feedback`;
  return `${stem.replace(/[^A-Za-z0-9-]+/g, '-')}.csv`;
}

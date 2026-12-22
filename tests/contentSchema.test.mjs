import appearanceJson from '../src/data/content/appearance.json' with { type: 'json' };
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COLLECTIONS, validateRecord, validateContent } from '../shared/contentSchema.js';
import * as data from '../src/data/cseData.js';

const current = {
  notices: data.STUDENT_NOTICES,
  events: data.UPCOMING_EVENTS,
  timetables: data.SECTION_TIMETABLES,
  projects: data.STUDENT_PROJECTS,
  guides: data.GUIDES,
  faculty: data.FACULTY_MEMBERS,
  courses: data.COURSES_SYLLABI,
  collegeInfo: data.COLLEGE_INFO,
  gallery: [],
  labs: data.LABORATORIES,
  quickLinks: data.STUDENT_QUICK_LINKS,
  milestones: data.DEPARTMENT_MILESTONES,
  achievements: [],
  placements: [],
  outcomes: { peos: [], pos: [], psos: [] },
  labExercises: [],
  alumni: [],
  appearance: appearanceJson
};

const notice = current.notices[0];
const course = current.courses[0];
const guide = current.guides[0];
const withUrl = (url) => ({ ...course, materials: [{ ...course.materials[0], url }] });

test('current content validates clean', () => {
  assert.deepEqual(Object.keys(current), Object.keys(COLLECTIONS));
  assert.deepEqual(validateContent(current), []);
});

test('bad fields fail', () => {
  const missing = { ...notice };
  delete missing.title;
  for (const record of [
    { ...notice, extra: 'x' },
    { ...notice, title: 5 },
    { ...notice, title: '  ' },
    missing,
    JSON.parse(JSON.stringify(notice).replace('{', '{"__proto__":1,')),
    null
  ]) {
    assert.notDeepEqual(validateRecord('notices', record), [], JSON.stringify(record));
  }
  assert.notDeepEqual(validateRecord('courses', { ...course, materials: [{ ...course.materials[0], x: 1 }] }), []);
  assert.notDeepEqual(validateRecord('courses', { ...course, credits: '3' }), []);
  assert.notDeepEqual(validateRecord('constructor', {}), []);
  assert.notDeepEqual(validateContent({ bogus: [] }), []);
  assert.notDeepEqual(validateContent({ notices: {} }), []);
  assert.notDeepEqual(validateContent({ notices: [notice, notice] }), []);
});

test('banned terms fail, at any depth', () => {
  for (const term of ['prize pool', 'Admit One', 'ENTRY PASS', 'Hackathon  Clock']) {
    assert.notDeepEqual(validateRecord('notices', { ...notice, summary: `Win the ${term}!` }), [], term);
    const nested = { ...course, materials: [{ ...course.materials[0], content: term }] };
    assert.notDeepEqual(validateRecord('courses', nested), [], term);
  }
  assert.deepEqual(validateRecord('notices', { ...notice, summary: 'Smart India Hackathon Finalist' }), []);
});

test('url fields allow only safe schemes', () => {
  for (const url of ['', 'https://pace.edu.in', 'http://vtu.ac.in/x', 'mailto:hod_cs@pace.edu.in', '#curriculum-section', '/api/files/abc-123.pdf']) {
    assert.deepEqual(validateRecord('courses', withUrl(url)), [], url);
  }
  for (const url of ['javascript:alert(1)', 'JavaScript:alert(1)', ' javascript:alert(1)', 'data:text/html,x', '//evil.example', '/api/files/..', '/api/files/../chat']) {
    assert.notDeepEqual(validateRecord('courses', withUrl(url)), [], url);
  }
  const info = current.collegeInfo;
  const bad = { ...info, contact: { ...info.contact, website: 'javascript:alert(1)' } };
  assert.notDeepEqual(validateRecord('collegeInfo', bad), []);
});

test('notice pointing at a missing section fails', () => {
  const notice = { id: 'n', category: 'C', priority: 'P', date: 'D', title: 'T', summary: 'S', actionText: 'A', targetId: 'domains-section' };
  assert.ok(validateRecord('notices', notice).some((e) => e.includes('targetId')));
});

test('guides schema validates starter guides and enforces step, url, and banned term rules', () => {
  assert.equal(COLLECTIONS.guides.hodOnly, false);
  assert.equal(COLLECTIONS.guides.idField, 'id');
  assert.equal(current.guides.length, 4);

  const validWithEmptyCodeAndUrl = {
    ...guide,
    id: 'guide-test',
    steps: [{ title: 'Plan project', detail: 'Outline folders first.', code: '' }],
    resources: [{ label: 'Optional Note', url: '' }]
  };
  assert.deepEqual(validateRecord('guides', validWithEmptyCodeAndUrl), []);

  const missingDuration = { ...guide };
  delete missingDuration.duration;

  for (const bad of [
    missingDuration,
    { ...guide, extra: 'nope' },
    { ...guide, prerequisites: ['   '] },
    { ...guide, stack: [123] },
    { ...guide, steps: [{ title: '', detail: 'Step body', code: '' }] },
    { ...guide, steps: [{ title: 'Step 1', detail: '  ', code: '' }] },
    { ...guide, steps: [{ title: 'Step 1', detail: 'Ok', code: 42 }] },
    { ...guide, steps: [{ title: 'Step 1', detail: 'Ok', code: '', extra: true }] },
    { ...guide, resources: [{ label: 'Docs', url: 'javascript:alert(1)' }] },
    { ...guide, resources: [{ label: '', url: 'https://react.dev/' }] },
    { ...guide, steps: [{ title: 'Step 1', detail: 'Win the prize pool!', code: '' }] },
    { ...guide, steps: [{ title: 'Step 1', detail: 'Ok', code: '// Admit One' }] },
    { ...guide, resources: [{ label: 'Entry Pass Link', url: 'https://react.dev/' }] }
  ]) {
    assert.notDeepEqual(validateRecord('guides', bad), [], JSON.stringify(bad));
  }
});

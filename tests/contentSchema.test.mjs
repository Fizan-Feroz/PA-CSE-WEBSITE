import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COLLECTIONS, validateRecord, validateContent } from '../shared/contentSchema.js';
import * as data from '../src/data/cseData.js';

const current = {
  notices: data.STUDENT_NOTICES,
  events: data.UPCOMING_EVENTS,
  timetables: data.SECTION_TIMETABLES,
  projects: data.STUDENT_PROJECTS,
  faculty: data.FACULTY_MEMBERS,
  courses: data.COURSES_SYLLABI,
  collegeInfo: data.COLLEGE_INFO
};

const notice = current.notices[0];
const course = current.courses[0];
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

import test from 'node:test';
import assert from 'node:assert/strict';
import { validateRecord } from '../shared/contentSchema.js';
import { todayIso, visibleNotices } from '../shared/notices.js';

const base = {
  id: 'n1', category: 'EXAMS', priority: 'NEW', date: 'Dec 15, 2026', title: 'T', summary: 'S',
  actionText: 'OPEN', targetId: 'curriculum-section'
};
const ids = (list, student) => visibleNotices(list, { today: '2026-12-15', student }).map((n) => n.id);

test('audience, publish window and pinning', () => {
  const list = [
    base,
    { ...base, id: 'sem', audience: 'sem-5' },
    { ...base, id: 'sec', audience: 'CSE-5A', pinned: 'yes' },
    { ...base, id: 'later', publishAt: '2026-12-16' },
    { ...base, id: 'gone', expiresAt: '2026-12-14' },
    { ...base, id: 'lastday', expiresAt: '2026-12-15' }
  ];
  assert.deepEqual(ids(list, null), ['n1', 'lastday']);
  assert.deepEqual(ids(list, { semester: 5, section: 'CSE-5A' }), ['sec', 'n1', 'sem', 'lastday']);
  assert.equal(todayIso(new Date(2026, 0, 3, 23, 30)), '2026-01-03');
});

test('optional fields are accepted and checked', () => {
  assert.deepEqual(validateRecord('notices', base), []);
  assert.deepEqual(validateRecord('notices', { ...base, audience: 'sem-3', pinned: 'yes', publishAt: '' }), []);
  assert.equal(validateRecord('notices', { ...base, audience: 'all' }).length, 1);
  assert.equal(validateRecord('notices', { ...base, publishAt: '2026-02-30' }).length, 1);
  assert.equal(validateRecord('notices', { ...base, publishAt: '2026-12-20', expiresAt: '2026-12-01' }).length, 1);
  assert.equal(validateRecord('notices', { ...base, extra: 'x' }).length, 1);
});

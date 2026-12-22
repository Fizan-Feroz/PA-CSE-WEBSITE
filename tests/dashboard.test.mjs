import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  shortCommit,
  summarizeApprovals,
  summarizeEvidence,
  summarizeFeedback,
  summarizeRegistrations,
  yearOfAchievement
} from '../src/faculty/nba/dashboardUtils.js';

test('evidence counts this academic year by owner, placement years and offers, outcomes and alumni', () => {
  const summary = summarizeEvidence(
    {
      achievements: [
        { id: 'a', owner: 'faculty', academicYear: '2026-27', date: '2026-07-01' },
        { id: 'b', owner: 'student', academicYear: '', date: '2026-12-01' },
        { id: 'c', owner: 'student', academicYear: '2025-26', date: '2026-03-01' },
        { id: 'd', owner: 'faculty', date: '2026-05-31' }
      ],
      placements: [
        { academicYear: '2025-26', kind: 'placement', offers: 12 },
        { academicYear: '2024-25', kind: 'placement', offers: 9 },
        { academicYear: '2025-26', kind: 'internship', offers: 4 },
        { academicYear: '2025-26', kind: 'higher-studies', offers: 2 }
      ],
      outcomes: { peos: [{ id: 'PEO1' }], pos: new Array(12).fill({}), psos: [{}, {}] },
      alumni: [{ id: 'x' }]
    },
    '2026-12-22'
  );
  assert.equal(summary.academicYear, '2026-27');
  assert.deepEqual(summary.achievements, { total: 2, faculty: 1, student: 1 });
  assert.deepEqual(summary.placements, { years: ['2024-25', '2025-26'], offers: 21, internships: 4, higherStudies: 2 });
  assert.deepEqual(summary.outcomes, { peos: 1, pos: 12, psos: 2 });
  assert.equal(summary.alumni, 1);
});

test('evidence copes with missing collections', () => {
  const summary = summarizeEvidence({}, '2027-01-05');
  assert.equal(summary.academicYear, '2026-27');
  assert.equal(summary.achievements.total, 0);
  assert.deepEqual(summary.placements.years, []);
  assert.deepEqual(summary.outcomes, { peos: 0, pos: 0, psos: 0 });
  assert.equal(yearOfAchievement({ academicYear: 'soon', date: '2026-06-01' }), '2026-27');
});

test('feedback, registrations and approvals summaries', () => {
  assert.deepEqual(
    summarizeFeedback([
      { status: 'open', responseCount: 10 },
      { status: 'open', responseCount: 3 },
      { status: 'closed', responseCount: 40 },
      { status: 'upcoming' }
    ]),
    { total: 4, open: 2, upcoming: 1, closed: 1, responses: 53 }
  );
  assert.deepEqual(summarizeFeedback(undefined), { total: 0, open: 0, upcoming: 0, closed: 0, responses: 0 });
  assert.deepEqual(
    summarizeRegistrations([{ registered: 30, attended: 25 }, { registered: 5 }]),
    { events: 2, registered: 35, attended: 25 }
  );
  const approvals = summarizeApprovals([
    { id: 'p1', status: 'pending', createdAt: '2026-12-01T00:00:00Z', summary: 'Old', by: { name: 'A' } },
    { id: 'p2', status: 'pending', createdAt: '2026-12-03T00:00:00Z', summary: 'New', by: { username: 'b' } },
    { id: 'p3', status: 'approved', createdAt: '2026-12-04T00:00:00Z' }
  ]);
  assert.equal(approvals.count, 2);
  assert.deepEqual(approvals.latest.map((p) => [p.id, p.by]), [['p2', 'b'], ['p1', 'A']]);
  assert.equal(shortCommit('933ff65abcdef0123'), '933ff65');
  assert.equal(shortCommit(undefined), '');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateRecord, validateContent } from '../shared/contentSchema.js';
import { toCsv } from '../shared/nba.js';
import {
  NBA_PO_HEADINGS,
  achievementCsvRows,
  achievementDiffRows,
  achievementFields,
  achievementYears,
  categoryCounts,
  checkAchievementForm,
  checkOutcomeTexts,
  emptyAchievementForm,
  filterAchievements,
  groupByAcademicYear,
  hasOutcomes,
  normalizeOutcomes,
  outcomeDiffRows,
  outcomesFromTexts,
  outcomesUpdateOp,
  publicPeople,
  sortAchievements
} from '../shared/nbaRecords.js';

// Test fixtures only; the shipped data files stay empty.
const base = {
  id: 'ach-1',
  title: 'Test record',
  category: 'publication',
  owner: 'faculty',
  people: 'Person A',
  date: '2025-07-10',
  academicYear: '2025-26',
  description: ''
};

test('a valid achievement passes', () => {
  assert.deepEqual(validateRecord('achievements', base), []);
  assert.deepEqual(validateRecord('achievements', { ...base, evidenceUrl: 'https://drive.google.com/x', nbaCriterion: '5' }), []);
  assert.deepEqual(validateRecord('achievements', { ...base, evidenceUrl: '/api/files/abc.pdf' }), []);
});

test('achievement category, owner, date and academic year are checked', () => {
  const bad = [
    { ...base, category: 'sports' },
    { ...base, owner: 'alumni' },
    { ...base, date: '2025-13-01' },
    { ...base, date: '10-07-2025' },
    { ...base, academicYear: '2025-2026' },
    { ...base, academicYear: '2024-25' },
    { ...base, date: '2026-05-31', academicYear: '2026-27' },
    { ...base, evidenceUrl: 'javascript:alert(1)' }
  ];
  for (const record of bad) {
    assert.notDeepEqual(validateRecord('achievements', record), [], JSON.stringify(record));
  }
  // May belongs to the year that started the June before; June starts a new one.
  assert.deepEqual(validateRecord('achievements', { ...base, date: '2026-05-31', academicYear: '2025-26' }), []);
  assert.deepEqual(validateRecord('achievements', { ...base, date: '2026-06-01', academicYear: '2026-27' }), []);
});

test('outcomes: ids match their list, are unique, text is capped', () => {
  const good = { peos: [{ id: 'PEO1', text: 'a' }], pos: [{ id: 'PO1', text: 'b' }, { id: 'PO12', text: 'c' }], psos: [{ id: 'PSO1', text: 'd' }] };
  assert.deepEqual(validateRecord('outcomes', good), []);
  assert.deepEqual(validateContent({ outcomes: { peos: [], pos: [], psos: [] } }), []);
  const bad = [
    { ...good, peos: [{ id: 'PO1', text: 'a' }] },
    { ...good, pos: [{ id: 'PSO1', text: 'a' }] },
    { ...good, psos: [{ id: 'PEO1', text: 'a' }] },
    { ...good, pos: [{ id: 'PO1', text: 'a' }, { id: 'PO1', text: 'b' }] },
    { ...good, pos: [{ id: 'po1', text: 'a' }] },
    { ...good, pos: [{ id: 'PO0', text: 'a' }] },
    { ...good, pos: [{ id: 'PO', text: 'a' }] },
    { ...good, peos: [{ id: 'PEO1', text: 'x'.repeat(601) }] },
    { ...good, peos: [{ id: 'PEO1', text: '' }] }
  ];
  for (const record of bad) {
    assert.notDeepEqual(validateRecord('outcomes', record), [], JSON.stringify(record));
  }
  assert.deepEqual(validateRecord('outcomes', { ...good, peos: [{ id: 'PEO1', text: 'x'.repeat(600) }] }), []);
});

const list = [
  { ...base, id: 'a', date: '2024-08-01', academicYear: '2024-25', category: 'fdp' },
  { ...base, id: 'b', date: '2025-09-01', academicYear: '2025-26', owner: 'student', people: 'Student X' },
  { ...base, id: 'c', date: '2025-07-01', academicYear: '2025-26', category: 'award' },
  { ...base, id: 'd', date: '2025-09-01', academicYear: '2025-26' }
];

test('achievements sort, filter and group newest first', () => {
  assert.deepEqual(sortAchievements(list).map((r) => r.id), ['b', 'd', 'c', 'a']);
  assert.deepEqual(achievementYears(list), ['2025-26', '2024-25']);
  assert.deepEqual(filterAchievements(list, { owner: 'student' }).map((r) => r.id), ['b']);
  assert.deepEqual(filterAchievements(list, { year: '2025-26', category: 'publication' }).map((r) => r.id), ['b', 'd']);
  assert.deepEqual(groupByAcademicYear(list).map((g) => [g.year, g.items.length]), [['2025-26', 3], ['2024-25', 1]]);
  assert.deepEqual(categoryCounts(list), { publication: 2, fdp: 1, award: 1 });
  assert.deepEqual(sortAchievements(null), []);
});

test('student names stay hidden until approved', () => {
  assert.equal(publicPeople(list[1], false), 'Student achievement');
  assert.equal(publicPeople(list[1], true), 'Student X');
  assert.equal(publicPeople(list[0], false), 'Person A');
});

test('achievement form fills the academic year from the date', () => {
  const form = { ...emptyAchievementForm(), title: ' T ', category: 'patent', people: 'P', date: '2026-01-15' };
  assert.equal(checkAchievementForm(form), '');
  const fields = achievementFields(form);
  assert.equal(fields.academicYear, '2025-26');
  assert.equal(fields.title, 'T');
  assert.deepEqual(validateRecord('achievements', { id: 'x', ...fields }), []);
  assert.match(checkAchievementForm({ ...form, category: '' }), /category/);
  assert.match(checkAchievementForm({ ...form, date: '' }), /date/);
  assert.match(checkAchievementForm({ ...form, evidenceUrl: 'ftp://x' }), /Evidence/);
  assert.equal(checkAchievementForm({ ...form, evidenceUrl: '/api/files/abc-1.pdf' }), '');
  const rows = achievementDiffRows({ ...fields, title: 'New' }, fields);
  assert.deepEqual(rows, [['Title', 'New']]);
});

test('achievement CSV has SAR columns and neutralises formulas', () => {
  const rows = achievementCsvRows([{ ...base, title: '=HYPERLINK("x")', evidenceUrl: '/api/files/a.pdf' }], { origin: 'https://example.org' });
  assert.deepEqual(rows[0].slice(0, 8), ['Academic year', 'Owner', 'People', 'Category', 'Title', 'Date', 'NBA criterion', 'Evidence']);
  assert.equal(rows[1][7], 'https://example.org/api/files/a.pdf');
  assert.equal(rows[1][3], 'Publication');
  assert.ok(toCsv(rows).includes(`"'=HYPERLINK(""x"")"`));
});

test('outcomes number by position, check text and diff', () => {
  assert.equal(NBA_PO_HEADINGS.length, 12);
  const next = outcomesFromTexts({ peos: ['one'], pos: NBA_PO_HEADINGS, psos: [] });
  assert.deepEqual(next.pos.map((p) => p.id), Array.from({ length: 12 }, (_, i) => `PO${i + 1}`));
  assert.deepEqual(validateRecord('outcomes', next), []);
  assert.match(checkOutcomeTexts({ peos: ['a', ' '], pos: [], psos: [] }), /PEO2/);
  assert.match(checkOutcomeTexts({ peos: [], pos: ['x'.repeat(601)], psos: [] }), /PO1/);
  assert.equal(checkOutcomeTexts({ peos: ['a'], pos: [], psos: [] }), '');
  const current = { peos: [{ id: 'PEO1', text: 'one' }, { id: 'PEO2', text: 'two' }], pos: [], psos: [] };
  assert.deepEqual(outcomeDiffRows(next, current).slice(0, 3), [['PEO2', '(removed)'], ['PO1', 'Engineering knowledge'], ['PO2', 'Problem analysis']]);
  assert.equal(hasOutcomes({ peos: [], pos: [], psos: [] }), false);
  assert.equal(hasOutcomes(next), true);
  assert.deepEqual(normalizeOutcomes(null), { peos: [], pos: [], psos: [] });
  assert.deepEqual(outcomesUpdateOp(next).collection, 'outcomes');
});

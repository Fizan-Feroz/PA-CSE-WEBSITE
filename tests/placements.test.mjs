import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateRecord } from '../shared/contentSchema.js';
import { PLACEMENT_KINDS, ACADEMIC_YEAR } from '../shared/nba.js';
import {
  checkPlacementForm,
  placementCsvRows,
  placementFields,
  placementTotals,
  recentAcademicYears,
  yearsWithRecords
} from '../src/faculty/nba/placementsUtils.js';

const row = (fields = {}) => ({
  id: 'pl-1',
  academicYear: '2025-26',
  company: 'Example Co',
  kind: 'placement',
  offers: 3,
  ctcLpa: '4.5',
  notes: '',
  ...fields
});

test('a placement record validates', () => {
  assert.deepEqual(validateRecord('placements', row()), []);
  assert.deepEqual(validateRecord('placements', row({ ctcLpa: '' })), []);
  const bare = row();
  delete bare.ctcLpa;
  delete bare.notes;
  assert.deepEqual(validateRecord('placements', bare), []);
  assert.deepEqual(validateRecord('placements', row({ kind: 'higher-studies', company: 'MTech, Example University', ctcLpa: '' })), []);
  assert.deepEqual(validateRecord('placements', row({ kind: 'internship', ctcLpa: '0.8' })), []);
  assert.deepEqual(validateRecord('placements', row({ academicYear: '1999-00' })), []);
});

test('bad placement records fail', () => {
  for (const bad of [
    row({ kind: 'job' }),
    row({ academicYear: '2025-27' }),
    row({ academicYear: '2025' }),
    row({ offers: 0 }),
    row({ offers: 2.5 }),
    row({ offers: '3' }),
    row({ ctcLpa: '0' }),
    row({ ctcLpa: '-4' }),
    row({ ctcLpa: '4.555' }),
    row({ ctcLpa: 'four' }),
    row({ ctcLpa: 4.5 }),
    row({ kind: 'higher-studies', ctcLpa: '5' }),
    row({ company: ' ' }),
    row({ studentName: 'x' })
  ]) {
    assert.notDeepEqual(validateRecord('placements', bad), [], JSON.stringify(bad));
  }
});

test('the schema check stays in step with shared/nba.js', () => {
  for (const kind of Object.keys(PLACEMENT_KINDS)) {
    assert.deepEqual(validateRecord('placements', row({ kind, ctcLpa: '' })), [], kind);
  }
  assert.ok(ACADEMIC_YEAR.test('2025-26'));
});

test('alumni records: batch, consent time and https-only profile links', () => {
  const alum = { id: 'alum-1', name: 'Test Person', batch: '2020', consentAt: '2026-12-22T06:00:00.000Z' };
  assert.deepEqual(validateRecord('alumni', alum), []);
  assert.deepEqual(validateRecord('alumni', { ...alum, profileUrl: 'https://example.com/x', city: '' }), []);
  for (const bad of [
    { ...alum, batch: '20' },
    { ...alum, batch: '1990' },
    { ...alum, consentAt: 'yesterday' },
    { ...alum, consentAt: '' },
    { ...alum, profileUrl: 'http://example.com' },
    { ...alum, profileUrl: 'mailto:a@b.c' },
    { ...alum, profileUrl: '#x' },
    { ...alum, name: 'x'.repeat(81) }
  ]) {
    assert.notDeepEqual(validateRecord('alumni', bad), [], JSON.stringify(bad));
  }
});

test('per-year totals count offers, distinct companies, internships and higher studies', () => {
  const records = [
    row({ id: 'a', company: 'Example Co', offers: 3 }),
    row({ id: 'b', company: 'example co ', offers: 2 }),
    row({ id: 'c', company: 'Other Ltd', kind: 'internship', offers: 4 }),
    row({ id: 'd', company: 'Example University', kind: 'higher-studies', offers: 1, ctcLpa: '' }),
    row({ id: 'e', academicYear: '2024-25', offers: 9 })
  ];
  assert.deepEqual(placementTotals(records, '2025-26'), {
    offers: 5,
    companies: 2,
    internships: 4,
    higherStudies: 1,
    highestCtc: 4.5
  });
  assert.deepEqual(yearsWithRecords(records), ['2025-26', '2024-25']);
  assert.deepEqual(placementTotals([], '2025-26'), { offers: 0, companies: 0, internships: 0, higherStudies: 0, highestCtc: 0 });
});

test('form check and fields', () => {
  const form = { company: ' Example Co ', kind: 'placement', offers: '2', ctcLpa: ' 6 ', notes: ' x ' };
  assert.equal(checkPlacementForm(form), '');
  assert.deepEqual(placementFields(form, '2025-26'), {
    academicYear: '2025-26', company: 'Example Co', kind: 'placement', offers: 2, ctcLpa: '6', notes: 'x'
  });
  assert.equal(placementFields({ ...form, kind: 'higher-studies' }, '2025-26').ctcLpa, '');
  assert.match(checkPlacementForm({ ...form, company: '' }), /company/i);
  assert.match(checkPlacementForm({ ...form, kind: 'higher-studies', company: '' }), /university/i);
  assert.match(checkPlacementForm({ ...form, offers: '0' }), /offers/i);
  assert.match(checkPlacementForm({ ...form, offers: '1.5' }), /offers/i);
  assert.match(checkPlacementForm({ ...form, ctcLpa: 'abc' }), /CTC/);
  assert.equal(checkPlacementForm({ ...form, ctcLpa: '' }), '');
});

test('recent academic years and CSV rows', () => {
  assert.deepEqual(recentAcademicYears(new Date('2026-12-22T00:00:00Z'), 3), ['2026-27', '2025-26', '2024-25']);
  assert.deepEqual(recentAcademicYears(new Date('2026-03-01T00:00:00Z'), 2), ['2025-26', '2024-25']);
  const rows = placementCsvRows([row({ notes: '=cmd' }), row({ id: 'z', academicYear: '2024-25', company: 'B' })]);
  assert.deepEqual(rows[0], ['Academic year', 'Company / university', 'Kind', 'Offers', 'CTC (LPA)', 'Notes']);
  assert.equal(rows.length, 3);
  assert.equal(rows[1][0], '2024-25');
  assert.equal(rows[1][2], PLACEMENT_KINDS.placement);
});

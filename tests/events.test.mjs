import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { parseEventDate, eventRange, splitByDate, formatEventRange } from '../shared/events.js';

const events = JSON.parse(readFileSync(new URL('../src/data/content/events.json', import.meta.url), 'utf8'));

test('parseEventDate: single days, padded and case-insensitive', () => {
  assert.deepEqual(parseEventDate('Nov 12, 2026'), { start: '2026-11-12', end: '2026-11-12' });
  assert.deepEqual(parseEventDate('  Dec 5, 2026 '), { start: '2026-12-05', end: '2026-12-05' });
  assert.deepEqual(parseEventDate('NOV. 12 2026'), { start: '2026-11-12', end: '2026-11-12' });
  assert.deepEqual(parseEventDate('february 29, 2024'), { start: '2024-02-29', end: '2024-02-29' });
  assert.deepEqual(parseEventDate('Sept 1, 2026'), { start: '2026-09-01', end: '2026-09-01' });
});

test('parseEventDate: ISO days', () => {
  assert.deepEqual(parseEventDate('2026-11-12'), { start: '2026-11-12', end: '2026-11-12' });
  assert.deepEqual(parseEventDate('2026-1-2'), { start: '2026-01-02', end: '2026-01-02' });
});

test('parseEventDate: same-month ranges with en dash, hyphen or "to"', () => {
  for (const text of ['Nov 20–21, 2026', 'Nov 20-21, 2026', 'Nov 20 - 21 2026', 'November 20 to 21, 2026']) {
    assert.deepEqual(parseEventDate(text), { start: '2026-11-20', end: '2026-11-21' }, text);
  }
});

test('parseEventDate: cross-month and cross-year ranges', () => {
  assert.deepEqual(parseEventDate('Nov 30 – Dec 2, 2026'), { start: '2026-11-30', end: '2026-12-02' });
  assert.deepEqual(parseEventDate('Nov 30-Dec 2, 2026'), { start: '2026-11-30', end: '2026-12-02' });
  assert.deepEqual(parseEventDate('Dec 30 – Jan 2, 2027'), { start: '2026-12-30', end: '2027-01-02' });
  assert.deepEqual(parseEventDate('Dec 30, 2026 – Jan 2, 2027'), { start: '2026-12-30', end: '2027-01-02' });
  assert.deepEqual(parseEventDate('Dec 30, 2026 – Jan 2'), { start: '2026-12-30', end: '2027-01-02' });
});

test('parseEventDate: rejects impossible or unknown dates', () => {
  for (const text of [
    '',
    '   ',
    'TBD',
    'Nov 12',
    'Nov 12,',
    '2026-13-01',
    '2026-02-29',
    '2026-02-30',
    '2026-11-31',
    'Feb 29, 2026',
    'Feb 30, 2026',
    'Apr 31, 2026',
    'Nov 0, 2026',
    'Nov 32, 2026',
    'Nov 20 – 31, 2026',
    'Nov 21–20, 2026',
    '2026-11-12T10:00',
    '13 Nov 2026',
    'Nov 20 & 21, 2026',
    null,
    undefined,
    42,
    {},
    []
  ]) {
    assert.equal(parseEventDate(text), null, String(text));
  }
  // Leap years follow the calendar rule, not just divisibility by four.
  assert.ok(parseEventDate('Feb 29, 2000'));
  assert.equal(parseEventDate('Feb 29, 1900'), null);
});

test('every date in events.json parses to a valid range', () => {
  assert.ok(events.length > 0);
  for (const event of events) {
    const range = parseEventDate(event.date);
    assert.ok(range, `${event.id}: ${event.date}`);
    assert.ok(range.start <= range.end, event.id);
  }
});

test('eventRange: explicit ISO fields win, otherwise the free-text date', () => {
  assert.deepEqual(eventRange({ date: 'Nov 12, 2026', startDate: '2026-12-01', endDate: '2026-12-03' }), {
    start: '2026-12-01',
    end: '2026-12-03'
  });
  assert.deepEqual(eventRange({ date: 'Nov 12, 2026', startDate: '2026-12-01' }), {
    start: '2026-12-01',
    end: '2026-12-01'
  });
  assert.deepEqual(eventRange({ date: 'Nov 12, 2026', endDate: '2026-12-05' }), {
    start: '2026-12-05',
    end: '2026-12-05'
  });
  assert.deepEqual(eventRange({ date: 'Nov 12, 2026', startDate: 'not-a-date' }), {
    start: '2026-11-12',
    end: '2026-11-12'
  });
  assert.deepEqual(eventRange({ startDate: '2026-12-05', endDate: '2026-12-01' }), {
    start: '2026-12-01',
    end: '2026-12-05'
  });
  assert.equal(eventRange({ date: 'TBD' }), null);
  assert.equal(eventRange(null), null);
  assert.equal(eventRange(undefined), null);
  for (const event of events) assert.ok(eventRange(event), event.id);
});

test('splitByDate: buckets by end date, sorts, and does not mutate', () => {
  const input = [
    { id: 'late', startDate: '2026-12-18', endDate: '2026-12-18' },
    { id: 'ending-today', startDate: '2026-11-14', endDate: '2026-11-15' },
    { id: 'past-new', startDate: '2026-11-10', endDate: '2026-11-12' },
    { id: 'undated', date: 'TBD' },
    { id: 'soon', startDate: '2026-11-16', endDate: '2026-11-17' },
    { id: 'past-old', startDate: '2026-10-01', endDate: '2026-10-02' },
    { id: 'free-text', date: 'Nov 20–21, 2026' }
  ];
  const snapshot = structuredClone(input);
  const { upcoming, past, undated } = splitByDate(input, '2026-11-15');

  assert.deepEqual(upcoming.map((event) => event.id), ['ending-today', 'soon', 'free-text', 'late']);
  assert.deepEqual(past.map((event) => event.id), ['past-new', 'past-old']);
  assert.deepEqual(undated.map((event) => event.id), ['undated']);
  assert.deepEqual(input, snapshot);
});

test('splitByDate: events.json around the conference', () => {
  const before = splitByDate(events, '2026-11-15');
  assert.deepEqual(before.past.map((event) => event.id), ['ev-2']);
  assert.deepEqual(before.upcoming.map((event) => event.id), ['ev-1', 'ev-3', 'ev-4']);
  assert.deepEqual(before.undated, []);

  // The last day of ev-1 is still upcoming; the day after it is past.
  const lastDay = splitByDate(events, '2026-11-21');
  assert.deepEqual(lastDay.upcoming.map((event) => event.id), ['ev-1', 'ev-3', 'ev-4']);
  const after = splitByDate(events, '2026-11-22');
  assert.deepEqual(after.past.map((event) => event.id), ['ev-1', 'ev-2']);
  assert.deepEqual(after.upcoming.map((event) => event.id), ['ev-3', 'ev-4']);
});

test('splitByDate: empty input, missing dates and invalid today', () => {
  assert.deepEqual(splitByDate([], '2026-11-15'), { upcoming: [], past: [], undated: [] });
  assert.deepEqual(splitByDate(undefined, '2026-11-15'), { upcoming: [], past: [], undated: [] });
  assert.deepEqual(splitByDate([{ id: 'x' }], '2026-11-15').undated, [{ id: 'x' }]);
  for (const today of ['', '15-11-2026', '2026-02-30', null, undefined]) {
    assert.throws(() => splitByDate([], today), TypeError, String(today));
  }
});

test('formatEventRange: single day, same month, cross month and cross year', () => {
  assert.equal(formatEventRange('2026-11-12', '2026-11-12'), 'Nov 12, 2026');
  assert.equal(formatEventRange('2026-11-12'), 'Nov 12, 2026');
  assert.equal(formatEventRange('2026-11-20', '2026-11-21'), 'Nov 20–21, 2026');
  assert.equal(formatEventRange('2026-11-30', '2026-12-02'), 'Nov 30 – Dec 2, 2026');
  assert.equal(formatEventRange('2026-12-30', '2027-01-02'), 'Dec 30, 2026 – Jan 2, 2027');
  assert.equal(formatEventRange('2026-11-21', '2026-11-20'), 'Nov 20–21, 2026');
});

test('formatEventRange: invalid input gives an empty string', () => {
  assert.equal(formatEventRange('bad', '2026-11-20'), '');
  assert.equal(formatEventRange('2026-02-30', '2026-11-20'), '');
  assert.equal(formatEventRange('2026-11-20', 'nope'), '');
  assert.equal(formatEventRange(null), '');
});

test('events.json dates round-trip through formatEventRange', () => {
  for (const event of events) {
    const range = eventRange(event);
    assert.ok(range, event.id);
    assert.deepEqual(parseEventDate(formatEventRange(range.start, range.end)), range, event.id);
  }
});

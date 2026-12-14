// Event date helpers. Events keep their date as free text ("Nov 20–21, 2026"),
// so everything is parsed into plain ISO days ('YYYY-MM-DD') before comparing.
// Pure ESM, no imports: shared by the browser bundle and the node tests.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const MONTH_INDEX = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11
};

const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

const MONTH_SOURCE = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const MONTH_DAY_SOURCE = `(${MONTH_SOURCE})\\.?\\s+(\\d{1,2})`;
const YEAR_SOURCE = '(\\d{4})';
// En dash, em dash, hyphen or the word "to".
const RANGE_SEPARATOR_SOURCE = '\\s*(?:[-\u2013\u2014]|to)\\s*';

const ISO_PATTERN = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;
const SINGLE_DATE_PATTERN = new RegExp(`^${MONTH_DAY_SOURCE},?\\s+${YEAR_SOURCE}$`, 'i');
const SAME_MONTH_RANGE_PATTERN = new RegExp(`^${MONTH_DAY_SOURCE}${RANGE_SEPARATOR_SOURCE}(\\d{1,2}),?\\s+${YEAR_SOURCE}$`, 'i');
const FULL_RANGE_PATTERN = new RegExp(
  `^${MONTH_DAY_SOURCE}(?:,?\\s+${YEAR_SOURCE})?${RANGE_SEPARATOR_SOURCE}${MONTH_DAY_SOURCE}(?:,?\\s+${YEAR_SOURCE})?$`,
  'i'
);

function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function pad(value, width) {
  return String(value).padStart(width, '0');
}

// 'YYYY-MM-DD' for a real calendar day, or null for an impossible one.
function makeIsoDay(year, monthIndex, day) {
  if (!Number.isInteger(year) || !Number.isInteger(monthIndex) || !Number.isInteger(day)) return null;
  if (year < 1000 || year > 9999 || monthIndex < 0 || monthIndex > 11 || day < 1) return null;
  const lastDay = monthIndex === 1 && isLeapYear(year) ? 29 : DAYS_IN_MONTH[monthIndex];
  if (day > lastDay) return null;
  return `${pad(year, 4)}-${pad(monthIndex + 1, 2)}-${pad(day, 2)}`;
}

function parseIsoDay(value) {
  const match = ISO_PATTERN.exec(String(value ?? '').trim());
  if (!match) return null;
  return makeIsoDay(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function monthIndex(name) {
  return MONTH_INDEX[name.toLowerCase()];
}

function isoParts(iso) {
  const [year, month, day] = iso.split('-').map(Number);
  return { year, month: month - 1, day };
}

function compare(first, second) {
  return first < second ? -1 : first > second ? 1 : 0;
}

// Free text to { start, end } ISO days, or null when the text is not a date.
// "Nov 12, 2026", "Nov 20–21, 2026", "Nov 30 – Dec 2, 2026" and "2026-11-12"
// all parse; a missing year on one side of a range is inferred from the other.
export function parseEventDate(text) {
  if (typeof text !== 'string') return null;
  const value = text.trim().replace(/\s+/g, ' ');
  if (!value) return null;

  const iso = parseIsoDay(value);
  if (iso) return { start: iso, end: iso };

  let match = SAME_MONTH_RANGE_PATTERN.exec(value);
  if (match) {
    const [, month, startDay, endDay, year] = match;
    const index = monthIndex(month);
    const start = makeIsoDay(Number(year), index, Number(startDay));
    const end = makeIsoDay(Number(year), index, Number(endDay));
    return start && end && start <= end ? { start, end } : null;
  }

  match = FULL_RANGE_PATTERN.exec(value);
  if (match) {
    const [, startMonth, startDay, startYear, endMonth, endDay, endYear] = match;
    const startIndex = monthIndex(startMonth);
    const endIndex = monthIndex(endMonth);
    let startYearValue = startYear ? Number(startYear) : null;
    let endYearValue = endYear ? Number(endYear) : null;
    if (!startYearValue && !endYearValue) return null;
    // A range that ends in an earlier month crossed the new year.
    if (!startYearValue) startYearValue = endYearValue - (startIndex > endIndex ? 1 : 0);
    if (!endYearValue) endYearValue = startYearValue + (endIndex < startIndex ? 1 : 0);
    const start = makeIsoDay(startYearValue, startIndex, Number(startDay));
    const end = makeIsoDay(endYearValue, endIndex, Number(endDay));
    return start && end && start <= end ? { start, end } : null;
  }

  match = SINGLE_DATE_PATTERN.exec(value);
  if (match) {
    const [, month, day, year] = match;
    const isoDate = makeIsoDay(Number(year), monthIndex(month), Number(day));
    return isoDate ? { start: isoDate, end: isoDate } : null;
  }

  return null;
}

// The ISO range of one event: startDate/endDate win when present, otherwise
// the free-text date is parsed. An inverted pair is returned in order.
export function eventRange(event) {
  if (!event || typeof event !== 'object') return null;
  const start = parseIsoDay(event.startDate);
  const end = parseIsoDay(event.endDate);
  if (start && end) return start <= end ? { start, end } : { start: end, end: start };
  if (start) return { start, end: start };
  if (end) return { start: end, end };
  return parseEventDate(event.date);
}

// Buckets events around today ('YYYY-MM-DD'). An event is past only after its
// end date, so an event ending today is still upcoming. Upcoming is soonest
// first, past is newest first, and undated holds events whose date cannot be
// parsed. The input array and its events are never modified.
export function splitByDate(events, today) {
  const day = parseIsoDay(today);
  if (!day) throw new TypeError(`today must be a real 'YYYY-MM-DD' date, got ${JSON.stringify(today)}`);

  const upcoming = [];
  const past = [];
  const undated = [];

  (Array.isArray(events) ? events : []).forEach((event, index) => {
    const range = eventRange(event);
    if (!range) undated.push(event);
    else if (range.end < day) past.push({ event, range, index });
    else upcoming.push({ event, range, index });
  });

  upcoming.sort(
    (a, b) => compare(a.range.start, b.range.start) || compare(a.range.end, b.range.end) || a.index - b.index
  );
  past.sort(
    (a, b) => compare(b.range.end, a.range.end) || compare(b.range.start, a.range.start) || a.index - b.index
  );

  return {
    upcoming: upcoming.map((entry) => entry.event),
    past: past.map((entry) => entry.event),
    undated
  };
}

// Display text for an ISO range: "Nov 12, 2026", "Nov 20–21, 2026" or
// "Nov 30 – Dec 2, 2026". Invalid dates give an empty string; a reversed
// range is shown in order.
export function formatEventRange(start, end) {
  const hasEnd = end !== undefined && end !== null && end !== '';
  const first = parseIsoDay(start);
  const last = hasEnd ? parseIsoDay(end) : first;
  if (!first || !last) return '';

  const [from, to] = first <= last ? [first, last] : [last, first];
  const a = isoParts(from);
  const b = isoParts(to);
  if (from === to) return `${MONTHS[a.month]} ${a.day}, ${a.year}`;
  if (a.year === b.year && a.month === b.month) return `${MONTHS[a.month]} ${a.day}–${b.day}, ${a.year}`;
  const startLabel = a.year === b.year ? `${MONTHS[a.month]} ${a.day}` : `${MONTHS[a.month]} ${a.day}, ${a.year}`;
  return `${startLabel} – ${MONTHS[b.month]} ${b.day}, ${b.year}`;
}

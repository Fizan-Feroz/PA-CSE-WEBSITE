// Course outcome (CO) and programme outcome (PO/PSO) attainment from ERP marks. Pure ESM.
//
// Everything here runs in the faculty member's browser. Student marks are never sent to the
// server and never stored: only the course SETUP (columns, max marks, weights, CO-PO map) is.
//
// Method (the usual VTU / NBA sheet, theory and lab alike):
// 1. For each CO and each side (CIE, SEE), a student's CO score is the sum of their marks in the
//    items mapped to that CO across all assessments of that side, over the sum of those items'
//    max marks. An assessment where all of that CO's items are absent is left out for that
//    student; an absent item next to marked items counts as 0. A student absent in every
//    assessment of that side for the CO is excluded (counted as absent).
// 2. % at target = students whose CO score is at or above targetPercent, over students counted.
// 3. Level = highest level whose minPercent the class % reaches (default 70/60/50 -> 3/2/1, else 0).
// 4. Direct = (cieWeight * CIE level + seeWeight * SEE level) / (cieWeight + seeWeight); when one
//    side has no items or no students, the other side alone.
// 5. Indirect = course exit survey average for the CO (1-3), used directly as a level.
//    Final = (directWeight * direct + indirectWeight * indirect) / (directWeight + indirectWeight),
//    or direct alone when there is no indirect value for the CO.
// 6. PO/PSO attainment = sum(map * CO final) / sum(map) over COs mapped (1-3) with a final value.

export const DEFAULT_TARGET_PERCENT = 60;
export const DEFAULT_LEVELS = [
  { level: 3, minPercent: 70 },
  { level: 2, minPercent: 60 },
  { level: 1, minPercent: 50 }
];
export const DEFAULT_OUTCOMES = [
  'PO1', 'PO2', 'PO3', 'PO4', 'PO5', 'PO6', 'PO7', 'PO8', 'PO9', 'PO10', 'PO11', 'PO12',
  'PSO1', 'PSO2', 'PSO3'
];
export const ALL_COS = '*';
export const ABSENT_MARKS = ['', 'AB', 'A', 'ABS', 'ABSENT', '-', '--'];
const ABSENT_SET = new Set(ABSENT_MARKS);
const EPS = 1e-9;

export function defaultAssessments(kind = 'theory') {
  if (kind === 'lab') {
    return [
      { id: 'cie-record', name: 'Continuous evaluation', type: 'CIE', items: [] },
      { id: 'cie-test', name: 'Lab test', type: 'CIE', items: [] },
      { id: 'see', name: 'SEE (practical)', type: 'SEE', items: [] }
    ];
  }
  return [
    { id: 'ia1', name: 'IA 1', type: 'CIE', items: [] },
    { id: 'ia2', name: 'IA 2', type: 'CIE', items: [] },
    { id: 'aat', name: 'Assignment / AAT', type: 'CIE', items: [] },
    { id: 'see', name: 'SEE', type: 'SEE', items: [] }
  ];
}

const str = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const num = (v, fallback) => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
};

// Fills defaults and drops anything malformed, so a setup loaded from storage or a JSON file is
// safe to use. Never carries marks.
export function normalizeSetup(input = {}) {
  const src = input && typeof input === 'object' ? input : {};
  const kind = src.kind === 'lab' ? 'lab' : 'theory';
  const cos = Array.isArray(src.cos)
    ? src.cos
        .map((c) => ({ id: str(c?.id, 12).toUpperCase(), text: str(c?.text, 400) }))
        .filter((c) => /^CO\d{1,2}$/.test(c.id))
    : [];
  const seenCo = new Set();
  const uniqueCos = cos.filter((c) => (seenCo.has(c.id) ? false : seenCo.add(c.id)));

  const assessments = Array.isArray(src.assessments)
    ? src.assessments
        .map((a, i) => ({
          id: str(a?.id, 40) || `a${i + 1}`,
          name: str(a?.name, 80) || `Assessment ${i + 1}`,
          type: a?.type === 'SEE' ? 'SEE' : 'CIE',
          items: Array.isArray(a?.items)
            ? a.items
                .map((it) => ({
                  column: typeof it?.column === 'string' ? it.column.slice(0, 200) : '',
                  co: it?.co === ALL_COS ? ALL_COS : str(it?.co, 12).toUpperCase(),
                  maxMarks: num(it?.maxMarks, 0)
                }))
                .filter((it) => it.column)
            : []
        }))
    : defaultAssessments(kind);

  const levels = Array.isArray(src.levels) && src.levels.length
    ? src.levels
        .map((l) => ({ level: num(l?.level, NaN), minPercent: num(l?.minPercent, NaN) }))
        .filter((l) => Number.isFinite(l.level) && Number.isFinite(l.minPercent))
    : DEFAULT_LEVELS.map((l) => ({ ...l }));

  const outcomes = Array.isArray(src.outcomes) && src.outcomes.length
    ? [...new Set(src.outcomes.map((o) => str(o, 12).toUpperCase()).filter(Boolean))]
    : [...DEFAULT_OUTCOMES];

  const poMap = {};
  if (src.poMap && typeof src.poMap === 'object') {
    for (const [co, row] of Object.entries(src.poMap)) {
      const coId = str(co, 12).toUpperCase();
      if (!/^CO\d{1,2}$/.test(coId) || !row || typeof row !== 'object') continue;
      const clean = {};
      for (const [po, v] of Object.entries(row)) {
        const n = Math.round(num(v, 0));
        if (n >= 1 && n <= 3) clean[str(po, 12).toUpperCase()] = n;
      }
      poMap[coId] = clean;
    }
  }

  return {
    version: 1,
    courseCode: str(src.courseCode, 20).toUpperCase(),
    courseTitle: str(src.courseTitle, 160),
    scheme: str(src.scheme, 10),
    semester: str(String(src.semester ?? ''), 4),
    section: str(src.section, 20).toUpperCase(),
    batch: str(src.batch, 20),
    term: str(src.term, 40),
    kind,
    cos: uniqueCos,
    assessments,
    usnColumn: typeof src.usnColumn === 'string' ? src.usnColumn.slice(0, 200) : '',
    targetPercent: num(src.targetPercent, DEFAULT_TARGET_PERCENT),
    levels,
    cieWeight: num(src.cieWeight, 50),
    seeWeight: num(src.seeWeight, 50),
    directWeight: num(src.directWeight, 80),
    indirectWeight: num(src.indirectWeight, 20),
    outcomes,
    poMap
  };
}

export function setupStorageKey(setup) {
  const part = (v) => String(v || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '') || 'NONE';
  return `pace-cse-attainment-setup:${part(setup?.courseCode)}:${part(setup?.section)}:${setup?.kind === 'lab' ? 'lab' : 'theory'}`;
}

// ---------------------------------------------------------------------------------------------
// CSV

// RFC 4180 style: quoted fields may hold commas, quotes ("") and newlines. Handles a UTF-8 BOM
// and CRLF / LF / CR line ends. Returns an array of rows (arrays of strings); a trailing empty
// line is dropped.
export function parseCsv(text) {
  let src = String(text ?? '');
  if (src.charCodeAt(0) === 0xfeff) src = src.slice(1);
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let i = 0;
  const pushRow = () => {
    row.push(field);
    rows.push(row);
    row = [];
    field = '';
  };
  while (i < src.length) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += ch;
      i += 1;
      continue;
    }
    if (ch === '"' && field === '') {
      inQuotes = true;
      i += 1;
    } else if (ch === ',') {
      row.push(field);
      field = '';
      i += 1;
    } else if (ch === '\r') {
      pushRow();
      i += src[i + 1] === '\n' ? 2 : 1;
    } else if (ch === '\n') {
      pushRow();
      i += 1;
    } else {
      field += ch;
      i += 1;
    }
  }
  if (field !== '' || row.length) pushRow();
  return rows;
}

const isBlankRow = (row) => !row || row.every((c) => String(c).trim() === '');

// ERP exports often have a title block above the real header. Picks the first row (of the first
// 20) that names a USN / register number column, else the first row with the most filled cells.
export function detectHeaderRow(rows) {
  const limit = Math.min(rows.length, 20);
  for (let i = 0; i < limit; i += 1) {
    if (rows[i].some((c) => /\b(usn|reg(istration|ister)?\.?\s*(no|number)?|roll\s*no)\b/i.test(String(c)))) return i;
  }
  let best = 0;
  let bestCount = -1;
  for (let i = 0; i < limit; i += 1) {
    const count = rows[i].filter((c) => String(c).trim() !== '').length;
    if (count > bestCount) {
      best = i;
      bestCount = count;
    }
  }
  return best;
}

// Turns parsed rows into { headers, records } where each record is keyed by header. Empty headers
// become "Column N" and repeated ones get " (2)", " (3)" so that every column has a unique name.
export function tableFromRows(rows, headerIndex = detectHeaderRow(rows)) {
  const headerRow = rows[headerIndex] || [];
  const width = rows.slice(headerIndex).reduce((w, r) => Math.max(w, r.length), 0);
  const used = new Map();
  const headers = [];
  for (let c = 0; c < width; c += 1) {
    const base = String(headerRow[c] ?? '').replace(/\s+/g, ' ').trim() || `Column ${c + 1}`;
    const n = (used.get(base) || 0) + 1;
    used.set(base, n);
    headers.push(n === 1 ? base : `${base} (${n})`);
  }
  const records = [];
  for (const row of rows.slice(headerIndex + 1)) {
    if (isBlankRow(row)) continue;
    const rec = {};
    headers.forEach((h, c) => {
      rec[h] = String(row[c] ?? '').trim();
    });
    records.push(rec);
  }
  return { headers, records };
}

export function guessUsnColumn(headers) {
  return (
    headers.find((h) => /\busn\b/i.test(h)) ||
    headers.find((h) => /reg(istration|ister)?\.?\s*(no|number)/i.test(h)) ||
    headers.find((h) => /roll/i.test(h)) ||
    ''
  );
}

// ---------------------------------------------------------------------------------------------
// Marks

// 'absent' for AB / A / - / blank, 'invalid' for other text, else a number.
export function readMark(value) {
  const text = String(value ?? '').trim();
  if (ABSENT_SET.has(text.toUpperCase())) return { kind: 'absent' };
  const n = Number(text);
  if (!Number.isFinite(n)) return { kind: 'invalid', text };
  return { kind: 'mark', value: n };
}

const itemCos = (item, coIds) =>
  item.co === ALL_COS ? coIds : Array.isArray(item.co) ? item.co : [item.co];

export function levelFor(percent, levels = DEFAULT_LEVELS) {
  if (percent === null || percent === undefined || !Number.isFinite(percent)) return null;
  const sorted = [...levels].sort((a, b) => b.minPercent - a.minPercent);
  for (const l of sorted) {
    if (percent + EPS >= l.minPercent) return l.level;
  }
  return 0;
}

function weighted(pairs) {
  let sum = 0;
  let wsum = 0;
  for (const [w, v] of pairs) {
    if (v === null || v === undefined || !Number.isFinite(v) || !(w > 0)) continue;
    sum += w * v;
    wsum += w;
  }
  return wsum > 0 ? sum / wsum : null;
}

function sideStats(setup, coId, side, records, coIds) {
  const groups = setup.assessments
    .filter((a) => a.type === side)
    .map((a) => a.items.filter((it) => itemCos(it, coIds).includes(coId)))
    .filter((items) => items.length > 0);
  if (!groups.length) return null;
  let counted = 0;
  let absent = 0;
  let above = 0;
  for (const rec of records) {
    let marks = 0;
    let max = 0;
    let present = false;
    for (const items of groups) {
      let gMarks = 0;
      let gMax = 0;
      let gPresent = false;
      for (const it of items) {
        const m = readMark(rec[it.column]);
        gMax += Number(it.maxMarks) || 0;
        if (m.kind === 'mark') {
          gMarks += m.value;
          gPresent = true;
        }
      }
      if (gPresent) {
        marks += gMarks;
        max += gMax;
        present = true;
      }
    }
    if (!present || max <= 0) {
      absent += 1;
      continue;
    }
    counted += 1;
    // marks * 100 >= target * max avoids rounding noise at the boundary.
    if (marks * 100 + EPS >= setup.targetPercent * max) above += 1;
  }
  const percent = counted ? (above * 100) / counted : null;
  return { counted, absent, above, percent, level: levelFor(percent, setup.levels) };
}

// rows: records keyed by column header (see tableFromRows). Options: usnColumn (rows with an
// empty USN are skipped), indirect: { CO1: 2.6, ... } on a 1-3 scale.
export function computeAttainment(setupInput, rows, { usnColumn, indirect } = {}) {
  const setup = normalizeSetup(setupInput);
  const usnCol = usnColumn ?? setup.usnColumn;
  const records = (rows || []).filter((r) => !usnCol || String(r?.[usnCol] ?? '').trim() !== '');
  const coIds = setup.cos.map((c) => c.id);
  const notes = [];
  let anyIndirect = false;
  const cos = setup.cos.map((co) => {
    const cie = sideStats(setup, co.id, 'CIE', records, coIds);
    const see = sideStats(setup, co.id, 'SEE', records, coIds);
    const coNotes = [];
    const cieLevel = cie?.level ?? null;
    const seeLevel = see?.level ?? null;
    const direct = weighted([
      [setup.cieWeight, cieLevel],
      [setup.seeWeight, seeLevel]
    ]);
    if (direct !== null && (cieLevel === null || seeLevel === null)) {
      coNotes.push(cieLevel === null ? 'No CIE data: direct uses SEE only.' : 'No SEE data: direct uses CIE only.');
    }
    const rawIndirect = indirect && Object.hasOwn(indirect, co.id) ? Number(indirect[co.id]) : NaN;
    const ind = Number.isFinite(rawIndirect) && rawIndirect > 0 ? rawIndirect : null;
    let final = null;
    let basis = 'none';
    if (direct !== null && ind !== null) {
      final = weighted([
        [setup.directWeight, direct],
        [setup.indirectWeight, ind]
      ]);
      basis = 'direct+indirect';
      anyIndirect = true;
    } else if (direct !== null) {
      final = direct;
      basis = 'direct';
      if (setup.indirectWeight > 0) coNotes.push('No indirect (survey) value: final is direct only.');
    } else {
      coNotes.push('No marks mapped or no students counted for this CO.');
    }
    return { id: co.id, text: co.text, cie, see, direct, indirect: ind, final, basis, notes: coNotes };
  });
  if (!anyIndirect) notes.push('No course exit survey values: final attainment is direct attainment only.');
  return { cos, students: records.length, skippedRows: (rows || []).length - records.length, notes };
}

export function coFinals(result) {
  return Object.fromEntries((result?.cos || []).map((c) => [c.id, c.final]));
}

// coFinal: { CO1: 2.4, ... }. Returns [{ id, value, weightSum, cos }] in outcome order; outcomes
// with no mapping (or only to COs without a final value) get value null.
export function computePoAttainment(coFinal, poMap, outcomes) {
  const ids = outcomes && outcomes.length
    ? outcomes
    : [...new Set(Object.values(poMap || {}).flatMap((row) => Object.keys(row || {})))];
  return ids.map((po) => {
    let sum = 0;
    let weightSum = 0;
    const cos = [];
    for (const [co, row] of Object.entries(poMap || {})) {
      const w = Number(row?.[po]) || 0;
      const att = coFinal?.[co];
      if (w <= 0 || att === null || att === undefined || !Number.isFinite(att)) continue;
      sum += w * att;
      weightSum += w;
      cos.push(co);
    }
    return { id: po, value: weightSum > 0 ? sum / weightSum : null, weightSum, cos };
  });
}

// Survey results ({ cos: [{ id, average, count }] }) to an indirect map.
export function indirectFromSurvey(results) {
  const out = {};
  for (const c of results?.cos || []) {
    const id = str(c?.id, 12).toUpperCase();
    const avg = Number(c?.average);
    if (/^CO\d{1,2}$/.test(id) && Number.isFinite(avg) && (c?.count ?? 1) > 0) out[id] = avg;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Validation: each problem is { level: 'error' | 'warning', message }. Errors stop the results.

const err = (message) => ({ level: 'error', message });
const warn = (message) => ({ level: 'warning', message });

export function validateSetup(setupInput) {
  const s = normalizeSetup(setupInput);
  const problems = [];
  if (!s.courseCode) problems.push(err('Enter the course code.'));
  if (!s.cos.length) problems.push(err('Add at least one course outcome (CO1, CO2, ...).'));
  const coIds = new Set(s.cos.map((c) => c.id));
  const items = s.assessments.flatMap((a) => a.items.map((it) => ({ ...it, assessment: a.name })));
  if (!items.length) problems.push(err('Map at least one marks column to an assessment and CO.'));
  const seenColumns = new Set();
  for (const it of items) {
    if (it.co !== ALL_COS && !coIds.has(it.co)) {
      problems.push(err(`Column "${it.column}" (${it.assessment}) is mapped to ${it.co || 'no CO'}, which is not in the CO list.`));
    }
    if (!(it.maxMarks > 0)) problems.push(err(`Column "${it.column}" needs max marks above 0.`));
    if (seenColumns.has(it.column)) problems.push(err(`Column "${it.column}" is mapped more than once.`));
    seenColumns.add(it.column);
  }
  if (!(s.targetPercent > 0 && s.targetPercent <= 100)) problems.push(err('Target % must be between 1 and 100.'));
  if (!s.levels.length) problems.push(err('Add at least one attainment level.'));
  for (const l of s.levels) {
    if (l.minPercent < 0 || l.minPercent > 100) problems.push(err(`Level ${l.level} threshold must be 0-100%.`));
  }
  if (new Set(s.levels.map((l) => l.level)).size !== s.levels.length) problems.push(err('Each level number must be used once.'));
  const sorted = [...s.levels].sort((a, b) => b.level - a.level);
  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i].minPercent >= sorted[i - 1].minPercent) {
      problems.push(err(`Level ${sorted[i].level} threshold should be below level ${sorted[i - 1].level}'s.`));
    }
  }
  if (s.cieWeight < 0 || s.seeWeight < 0 || s.cieWeight + s.seeWeight <= 0) problems.push(err('CIE and SEE weights must be 0 or more and not both 0.'));
  if (s.directWeight < 0 || s.indirectWeight < 0 || s.directWeight + s.indirectWeight <= 0) problems.push(err('Direct and indirect weights must be 0 or more and not both 0.'));
  for (const co of s.cos) {
    const mapped = items.some((it) => it.co === ALL_COS || it.co === co.id);
    if (items.length && !mapped) problems.push(warn(`${co.id} has no marks columns mapped, so it gets no attainment.`));
    const sides = new Set(s.assessments.filter((a) => a.items.some((it) => it.co === ALL_COS || it.co === co.id)).map((a) => a.type));
    if (mapped && sides.size === 1) problems.push(warn(`${co.id} has only ${[...sides][0]} columns; direct attainment uses that side alone.`));
    if (!Object.values(s.poMap[co.id] || {}).some((v) => v > 0)) problems.push(warn(`${co.id} is not mapped to any PO or PSO.`));
  }
  return problems;
}

// Checks the marks table against the setup. Lists at most `limit` cell problems of each kind.
export function validateMarks(setupInput, table, { usnColumn, limit = 8 } = {}) {
  const s = normalizeSetup(setupInput);
  const headers = table?.headers || [];
  const records = table?.records || [];
  const usnCol = usnColumn ?? s.usnColumn;
  const problems = [];
  const headerSet = new Set(headers);
  if (!records.length) problems.push(err('The marks file has no student rows under the header row.'));
  if (!usnCol) problems.push(err('Choose the USN column.'));
  else if (!headerSet.has(usnCol)) problems.push(err(`USN column "${usnCol}" is not in this file.`));
  const items = s.assessments.flatMap((a) => a.items);
  const missing = items.filter((it) => !headerSet.has(it.column)).map((it) => it.column);
  if (missing.length) {
    problems.push(err(`Mapped columns missing from this file: ${missing.slice(0, limit).map((c) => `"${c}"`).join(', ')}${missing.length > limit ? ` and ${missing.length - limit} more` : ''}.`));
  }
  const above = [];
  const invalid = [];
  const negative = [];
  const seenUsn = new Map();
  let blankUsn = 0;
  records.forEach((rec, idx) => {
    const usn = usnCol ? String(rec[usnCol] ?? '').trim() : '';
    if (usnCol && !usn) {
      blankUsn += 1;
      return;
    }
    const who = usn || `row ${idx + 1}`;
    if (usn) seenUsn.set(usn.toUpperCase(), (seenUsn.get(usn.toUpperCase()) || 0) + 1);
    for (const it of items) {
      if (!headerSet.has(it.column)) continue;
      const m = readMark(rec[it.column]);
      if (m.kind === 'invalid') invalid.push(`${who} "${it.column}" = "${m.text}"`);
      else if (m.kind === 'mark' && m.value < 0) negative.push(`${who} "${it.column}" = ${m.value}`);
      else if (m.kind === 'mark' && it.maxMarks > 0 && m.value > it.maxMarks + EPS) {
        above.push(`${who} "${it.column}" = ${m.value} (max ${it.maxMarks})`);
      }
    }
  });
  const list = (arr) => arr.slice(0, limit).join('; ') + (arr.length > limit ? `; and ${arr.length - limit} more` : '');
  if (above.length) problems.push(err(`Marks above max marks (check the max marks you set): ${list(above)}.`));
  if (negative.length) problems.push(err(`Negative marks: ${list(negative)}.`));
  if (invalid.length) problems.push(err(`Marks that are not numbers (use AB for absent): ${list(invalid)}.`));
  const dupes = [...seenUsn.entries()].filter(([, n]) => n > 1).map(([u]) => u);
  if (dupes.length) problems.push(warn(`USNs listed more than once (each row is counted): ${dupes.slice(0, limit).join(', ')}${dupes.length > limit ? ` and ${dupes.length - limit} more` : ''}.`));
  if (blankUsn) problems.push(warn(`${blankUsn} row${blankUsn === 1 ? '' : 's'} with no USN will be skipped (totals or notes rows).`));
  return problems;
}

export function validateIndirect(indirect, coIds = []) {
  const problems = [];
  const known = new Set(coIds);
  for (const [co, v] of Object.entries(indirect || {})) {
    if (v === '' || v === null || v === undefined) continue;
    const n = Number(v);
    if (coIds.length && !known.has(co)) problems.push(err(`Survey value for ${co}, which is not in the CO list.`));
    if (!Number.isFinite(n) || n < 1 || n > 3) problems.push(err(`Survey average for ${co} must be between 1 and 3.`));
  }
  return problems;
}

// ---------------------------------------------------------------------------------------------
// Column mapping helpers for the UI

// { column: { assessmentId, co, maxMarks } } from the setup's assessments.
export function columnMappings(setupInput) {
  const out = {};
  for (const a of setupInput?.assessments || []) {
    for (const it of a.items || []) out[it.column] = { assessmentId: a.id, co: it.co, maxMarks: it.maxMarks };
  }
  return out;
}

// Rebuilds assessments' items from a column mapping, keeping header order. A mapping without an
// assessment is dropped (column unused).
export function applyColumnMappings(setupInput, mappings, headerOrder = []) {
  const order = new Map(headerOrder.map((h, i) => [h, i]));
  const assessments = (setupInput.assessments || []).map((a) => ({ ...a, items: [] }));
  const byId = new Map(assessments.map((a) => [a.id, a]));
  for (const [column, m] of Object.entries(mappings || {})) {
    const a = m && byId.get(m.assessmentId);
    if (!a) continue;
    a.items.push({ column, co: m.co || '', maxMarks: num(m.maxMarks, 0) });
  }
  for (const a of assessments) {
    a.items.sort((x, y) => (order.get(x.column) ?? 1e9) - (order.get(y.column) ?? 1e9));
  }
  return { ...setupInput, assessments };
}

// Best guesses from header text: "CO2", "SEE", "IA1"/"Test 1", and max marks like "(10)" or "/10".
export function guessColumnMapping(header, setupInput) {
  const h = String(header || '');
  const coMatch = h.match(/\bCO\s*-?\s*(\d{1,2})\b/i);
  const maxMatch = h.match(/(?:\/|\(|\[|out of\s*|max\.?\s*)(\d{1,3}(?:\.\d+)?)\s*[)\]]?\s*$/i);
  const assessments = setupInput?.assessments || [];
  let assessmentId = '';
  if (/\bsee\b|semester end|external|\bese\b/i.test(h)) assessmentId = assessments.find((a) => a.type === 'SEE')?.id || '';
  else {
    const n = h.match(/\b(?:ia|cie|test|internal)\s*-?\s*(\d)\b/i)?.[1];
    if (n) assessmentId = assessments.filter((a) => a.type === 'CIE')[Number(n) - 1]?.id || '';
    else if (/assign|aat|quiz/i.test(h)) assessmentId = assessments.find((a) => a.type === 'CIE' && /assign|aat|quiz/i.test(a.name))?.id || '';
  }
  return {
    assessmentId,
    co: coMatch ? `CO${Number(coMatch[1])}` : '',
    maxMarks: maxMatch ? Number(maxMatch[1]) : ''
  };
}

// ---------------------------------------------------------------------------------------------
// Output

export function fmt(value, digits = 2) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '-';
  return value.toFixed(digits);
}

// Rows for toCsv (shared/nba.js): course details, settings, CO table, PO/PSO row and CO-PO map.
// Aggregates only; no student rows.
export function resultsCsvRows(setupInput, result, poResult) {
  const s = normalizeSetup(setupInput);
  const levelText = [...s.levels].sort((a, b) => b.level - a.level).map((l) => `L${l.level} >= ${l.minPercent}%`).join('; ');
  // Blank, not '-', for missing values: toCsv would quote a leading '-'.
  const cell = (v) => (v === null || v === undefined || !Number.isFinite(v) ? '' : v.toFixed(2));
  const rows = [
    ['CO attainment', `${s.courseCode} ${s.courseTitle}`.trim()],
    ['Section', s.section, 'Batch', s.batch, 'Kind', s.kind === 'lab' ? 'Lab' : 'Theory'],
    ['Students', result.students, 'Target %', s.targetPercent, 'Levels', levelText],
    ['CIE : SEE', `${s.cieWeight} : ${s.seeWeight}`, 'Direct : Indirect', `${s.directWeight} : ${s.indirectWeight}`],
    [],
    ['CO', 'CIE students', 'CIE absent', 'CIE % at target', 'CIE level', 'SEE students', 'SEE absent', 'SEE % at target', 'SEE level', 'Direct', 'Indirect', 'Final', 'Basis']
  ];
  for (const c of result.cos) {
    rows.push([
      c.id,
      c.cie ? c.cie.counted : '', c.cie ? c.cie.absent : '', cell(c.cie?.percent), c.cie?.level ?? '',
      c.see ? c.see.counted : '', c.see ? c.see.absent : '', cell(c.see?.percent), c.see?.level ?? '',
      cell(c.direct), cell(c.indirect), cell(c.final), c.basis
    ]);
  }
  rows.push([]);
  rows.push(['Outcome', ...poResult.map((p) => p.id)]);
  rows.push(['Attainment', ...poResult.map((p) => cell(p.value))]);
  rows.push([]);
  rows.push(['CO-PO map', ...s.outcomes]);
  for (const co of s.cos) rows.push([co.id, ...s.outcomes.map((po) => s.poMap[co.id]?.[po] || '')]);
  for (const n of result.notes) rows.push(['Note', n]);
  return rows;
}

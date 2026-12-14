// Pure helper: turns temporary password slips into a CSV document.
// No storage, no network, no DOM.

const HEADER = ['usn', 'name', 'temporaryPassword'];

// Cells containing a comma, a double quote or a line break must be quoted.
const NEEDS_QUOTING = /[",\r\n]/;

// Spreadsheet formula injection guard: =, +, -, @, tab or carriage return.
const FORMULA_LEAD = /^[=+\-@\t\r]/;

function toCell(value) {
  let text = value === null || value === undefined ? '' : String(value);
  if (FORMULA_LEAD.test(text)) text = `'${text}`;
  if (NEEDS_QUOTING.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

/**
 * Serialise slips into CSV text.
 * @param {Array<{usn?: string, name?: string, temporaryPassword?: string}>} slips
 * @returns {string} header + one line per slip, lines joined with CRLF
 */
export function slipsCsv(slips) {
  const rows = [HEADER];
  const list = Array.isArray(slips) ? slips : [];
  for (const slip of list) {
    rows.push([slip?.usn, slip?.name, slip?.temporaryPassword]);
  }
  return rows.map((row) => row.map(toCell).join(',')).join('\r\n');
}

export default slipsCsv;

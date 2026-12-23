// Keyboard: a 4 x 4 key matrix scanned one column at a time.
// Codes are the standard USB HID keyboard usage codes.

export const KEYBOARD_PARTS = [
  { id: 'keys', name: 'Keys and switches', text: 'Each key sits where one column wire crosses one row wire. Pressing it joins the two.' },
  { id: 'switch', name: 'Switch, cut open', text: 'One switch made bigger. Pressing the key lets two metal contacts touch.' },
  { id: 'columns', name: 'Column wires', text: 'The controller sends a signal down one column at a time.' },
  { id: 'rows', name: 'Row wires', text: 'The controller checks which rows the signal comes back on.' },
  { id: 'controller', name: 'Keyboard controller', text: 'A small processor inside the keyboard that scans the wires and looks up key codes.' },
  { id: 'cable', name: 'USB cable', text: 'Carries key reports to the computer. Wireless keyboards send similar reports by radio.' },
  { id: 'screen', name: 'Computer', text: 'The operating system turns key codes into characters using the chosen layout.' }
];

const letter = (c) => ({ id: c.toLowerCase(), label: c, code: 4 + c.charCodeAt(0) - 65 });
export const KEY_ROWS = [
  ['Q', 'W', 'E', 'R'].map(letter),
  ['A', 'S', 'D', 'F'].map(letter),
  ['Z', 'X', 'C', 'V'].map(letter),
  [
    { id: 'shift', label: 'Shift', modifier: 0x02 },
    { id: 'space', label: 'Space', code: 0x2c },
    { id: 'enter', label: 'Enter', code: 0x28 },
    { id: 'back', label: 'Back', code: 0x2a }
  ]
];
export const KEYS = KEY_ROWS.flatMap((row, r) => row.map((key, c) => ({ ...key, row: r, col: c })));
export const findKey = (id) => KEYS.find((k) => k.id === id);
export const hex = (n) => n.toString(16).toUpperCase().padStart(2, '0');

export function typeKey(text, id, shift) {
  if (id === 'back') return text.slice(0, -1);
  const add = id === 'space' ? ' ' : id === 'enter' ? '\n' : shift ? id.toUpperCase() : id;
  return (text + add).slice(-40);
}

export function pressSteps(id, shift, text) {
  const key = findKey(id);
  if (!key || key.modifier) return [];
  const down = shift ? ['shift', id] : [id];
  const base = { down, column: null, rows: [], report: null, screenText: text, outcome: '' };
  const steps = [
    { ...base, title: `${key.label} goes down`, text: `Its switch joins column ${key.col + 1} to row ${key.row + 1}.${shift ? ' Shift is held too, joining column 1 to row 4.' : ''} The controller does not know yet.`, active: ['keys', 'switch'] }
  ];
  for (let col = 0; col < 4; col += 1) {
    const hits = down.map(findKey).filter((k) => k.col === col);
    const rows = hits.map((k) => k.row);
    steps.push({
      ...base,
      title: `Scan column ${col + 1}`,
      text: hits.length
        ? `The signal comes back on row ${rows.map((r) => r + 1).join(' and row ')}: ${hits.map((k) => k.label).join(' and ')} ${hits.length > 1 ? 'are' : 'is'} down.`
        : 'Nothing comes back, so no key in this column is down.',
      active: hits.length ? ['columns', 'rows', 'controller'] : ['columns', 'controller'],
      column: col,
      rows
    });
  }
  const report = [shift ? 0x02 : 0, 0, key.code, 0, 0, 0, 0, 0];
  const after = typeKey(text, id, shift);
  const effect = id === 'back' ? 'removes the last character' : id === 'enter' ? 'starts a new line' : id === 'space' ? 'adds a space' : `shows "${shift ? key.label : id}" (character code ${(shift ? key.label : id).charCodeAt(0)})`;
  steps.push(
    { ...base, title: 'Check it is a real press', text: 'Metal contacts bounce for a few milliseconds. The controller waits for a steady signal so one press is not counted twice (debouncing).', active: ['controller'] },
    { ...base, title: `Look up code ${hex(key.code)}`, text: `Column ${key.col + 1}, row ${key.row + 1} means key code ${hex(key.code)} (hex). This is a position on the keyboard, not a letter.`, active: ['controller'], report },
    { ...base, title: 'Send the USB report', text: `Eight bytes go to the computer: ${report.map(hex).join(' ')}. The first byte is for keys such as Shift, the third is the key code.`, active: ['controller', 'cable'], report },
    { ...base, title: 'The computer reacts', text: `The operating system looks up the code in the keyboard layout and ${effect}.`, active: ['screen'], report, screenText: after, outcome: 'ok' }
  );
  return steps;
}

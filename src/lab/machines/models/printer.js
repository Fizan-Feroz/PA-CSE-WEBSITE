// Laser printer: the six stages that put toner on paper, and what one broken part does to the page.
// Uses the common method where the laser removes charge and toner sticks to the discharged spots.

export const PRINTER_PARTS = [
  { id: 'drum', name: 'Drum', text: 'A light-sensitive cylinder. It holds charge in the dark and loses it where light falls.' },
  { id: 'charge', name: 'Charge roller', text: 'Gives the whole drum surface an even negative charge.' },
  { id: 'laser', name: 'Laser', text: 'Switches on and off as it sweeps across the drum, one row of dots at a time.' },
  { id: 'mirror', name: 'Spinning mirror', text: 'A many-sided mirror. Each face sweeps the laser dot once across the drum.' },
  { id: 'toner', name: 'Toner and developer roller', text: 'Toner is fine plastic powder with colour in it. The developer roller brings it, negatively charged, to the drum.' },
  { id: 'transfer', name: 'Transfer roller', text: 'Sits behind the paper with a positive charge and pulls toner off the drum.' },
  { id: 'paper', name: 'Paper', text: 'Moves at the same speed as the drum surface so the picture is not stretched.' },
  { id: 'tray', name: 'Tray and pick-up roller', text: 'A rubber roller grips the top sheet and starts it on its way.' },
  { id: 'fuser', name: 'Fuser', text: 'A hot roller and a pressure roller, about 200 °C, that melt the toner into the paper.' },
  { id: 'cleaner', name: 'Cleaning blade', text: 'Scrapes leftover toner off the drum before the next turn.' }
];

export const FAULTS = [
  { id: 'none', label: 'Everything works' },
  { id: 'toner', label: 'Toner is empty' },
  { id: 'laser', label: 'Laser is dead' },
  { id: 'charge', label: 'Charge roller is dead' },
  { id: 'fuser', label: 'Fuser stays cold' }
];

export const MAX_TEXT = 10;
export const cleanText = (raw) => String(raw ?? '').replace(/[^\x20-\x7E]/g, '').slice(0, MAX_TEXT);

// drum: clean | charged | latent | toned | black. page: blank | loose | fused | black | smudged.
export function printSteps(rawText, faultId = 'none') {
  const text = cleanText(rawText).trim() || 'PACE CSE';
  const fault = FAULTS.some((f) => f.id === faultId) ? faultId : 'none';
  const steps = [];
  const add = (title, body, active, drum, page, paper, extra = {}) =>
    steps.push({ title, text: body, active, drum, page, paper, print: text, beam: false, empty: fault === 'toner', cold: fault === 'fuser', outcome: '', ...extra });
  const dots = Math.round((210 / 25.4) * 600);

  add('Turn the page into dots', `The printer works out which dots are black. At 600 dots per inch, one row across an A4 page has about ${dots} dots.`, ['laser'], 'clean', 'blank', 0);

  const charged = fault !== 'charge';
  add('1. Charge', charged ? 'The charge roller gives the drum an even negative charge.' : 'The charge roller is dead, so the drum has no charge at all.', ['charge', 'drum'], charged ? 'charged' : 'clean', 'blank', 0);

  const lit = fault !== 'laser';
  const latent = charged && lit ? 'latent' : charged ? 'charged' : 'clean';
  add('2. Expose', !lit ? 'The laser is dead, so no spot on the drum loses its charge.' : charged ? 'The laser lights each dot that should be black. Those spots lose their charge, leaving an invisible picture.' : 'The laser draws the page, but there is no charge to remove, so no picture is made.', ['laser', 'mirror', 'drum'], latent, 'blank', 0.1, { beam: lit });

  const hasToner = fault !== 'toner';
  const toned = !hasToner ? latent : !charged ? 'black' : lit ? 'toned' : 'charged';
  add('3. Develop', !hasToner ? 'The cartridge is empty, so nothing sticks to the picture on the drum.' : !charged ? 'Nothing on the drum pushes the toner away, so it sticks everywhere.' : lit ? 'Toner and the charged areas are both negative, so they repel. Toner sticks only where the laser removed the charge.' : 'The whole drum is still negative, so it repels all the toner.', ['toner', 'drum'], toned, 'blank', 0.25);

  const loose = toned === 'toned' ? 'loose' : toned === 'black' ? 'black' : 'blank';
  add('4. Transfer', loose === 'blank' ? 'The paper passes under the drum, but there is no toner to pull off.' : 'The transfer roller pulls the toner from the drum onto the paper. It is only resting there as powder.', ['transfer', 'paper', 'drum'], toned, loose, 0.55);

  const hot = fault !== 'fuser';
  const page = !hot && loose === 'loose' ? 'smudged' : loose === 'loose' ? 'fused' : loose;
  add('5. Fuse', hot ? 'The hot fuser melts any toner and presses it into the paper.' : 'The fuser is cold, so the toner stays as loose powder.', ['fuser', 'paper'], 'clean', hot ? page : loose, 0.85);
  add('6. Clean', 'The blade scrapes the drum so the last picture does not show up again.', ['cleaner', 'drum'], 'clean', hot ? page : loose, 1);

  const verdict = {
    fused: ['Page printed', 'The text is melted into the paper and will not rub off.'],
    smudged: ['The page smudges', 'The text is there, but it wipes off when touched. That points to the fuser.'],
    black: ['A solid black page', 'Toner stuck everywhere. That points to the charge roller.'],
    blank: ['A blank page', fault === 'laser' ? 'No picture was drawn on the drum. A blank page can mean the laser, or simply empty toner.' : 'The picture was drawn but there was nothing to print it with. Check the toner first.']
  }[page];
  add(verdict[0], verdict[1], ['paper'], 'clean', page, 1, { outcome: page === 'fused' ? 'ok' : 'fail' });
  return steps;
}

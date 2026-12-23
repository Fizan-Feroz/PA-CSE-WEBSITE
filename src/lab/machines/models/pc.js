// Desktop PC: fit or remove parts, press power, see how far start-up gets.
// Pure data and functions (no React, no three.js). Every step names the parts it lights up.

export const PC_PARTS = [
  { id: 'psu', name: 'Power supply', removable: true, text: 'Turns mains AC into the low DC voltages (12 V, 5 V, 3.3 V) the other parts need.' },
  { id: 'motherboard', name: 'Motherboard', text: 'The main circuit board. It connects every part and holds the firmware chip that starts the computer.' },
  { id: 'cpu', name: 'CPU', removable: true, text: 'Runs program instructions: fetch, decode, execute, billions of times a second.' },
  { id: 'cooler', name: 'CPU cooler', removable: true, text: 'A metal heatsink and fan that carry heat away from the CPU.' },
  { id: 'ram', name: 'RAM', removable: true, text: 'Fast working memory for running programs. It is emptied when power goes off.' },
  { id: 'gpu', name: 'Graphics card', removable: true, text: 'Draws the picture and sends it to the monitor.' },
  { id: 'ssd', name: 'SSD', removable: true, text: 'Keeps files and the operating system, even without power.' },
  { id: 'fans', name: 'Case fans', text: 'Pull cool air in at the front and push warm air out at the back.' },
  { id: 'monitor', name: 'Monitor', text: 'Shows the picture sent by the graphics card.' }
];

export const REMOVABLE = PC_PARTS.filter((p) => p.removable).map((p) => p.id);

// Returns { fitted, error }. The cooler sits on top of the CPU, so their order matters.
export function togglePart(fitted, id) {
  if (!REMOVABLE.includes(id)) return { fitted, error: 'This part stays in place.' };
  const has = fitted.includes(id);
  if (has && id === 'cpu' && fitted.includes('cooler')) {
    return { fitted, error: 'The cooler sits on top of the CPU. Remove the cooler first.' };
  }
  if (!has && id === 'cooler' && !fitted.includes('cpu')) {
    return { fitted, error: 'The cooler clamps onto the CPU. Fit the CPU first.' };
  }
  return { fitted: has ? fitted.filter((p) => p !== id) : [...fitted, id], error: '' };
}

export function bootSteps(fitted) {
  const has = (id) => fitted.includes(id);
  const steps = [];
  const add = (title, text, active, extra = {}) =>
    steps.push({ title, text, active, power: true, screen: [], outcome: '', ...extra });
  const fail = (title, text, active, extra = {}) => add(title, text, active, { outcome: 'fail', ...extra });

  if (!has('psu')) {
    fail('Nothing happens', 'There is no power supply, so no part gets electricity. No lights, no fans.', ['motherboard'], { power: false });
    return steps;
  }
  add('Power on', 'The power button tells the power supply to start. When its voltages are steady it sends a "power good" signal to the motherboard.', ['psu', 'motherboard']);

  if (!has('cpu')) {
    fail('Lights on, but nothing starts', 'The board has power, but there is no CPU to run the first instruction.', ['motherboard']);
    return steps;
  }
  add('CPU wakes up', 'The CPU always begins at one fixed address. That address leads to the firmware (UEFI/BIOS) chip on the motherboard.', ['cpu', 'motherboard']);

  if (!has('cooler')) {
    fail('Shut down: too hot', 'With no cooler the CPU heats up within seconds. It switches itself off to avoid damage.', ['cpu'], { power: false, hot: true });
    return steps;
  }
  if (!has('ram')) {
    fail('Beeps, no picture', 'The self-test (POST) finds no RAM. The firmware needs memory to go on, so it stops and signals with beeps or a warning light.', ['motherboard', 'cpu']);
    return steps;
  }
  add('Self-test finds the RAM', 'The power-on self-test (POST) sets up the RAM and checks the main parts.', ['cpu', 'ram']);

  if (!has('gpu')) {
    fail('Running, but no picture', 'The CPU in this model has no built-in graphics. Without a graphics card nothing can be sent to the monitor.', ['monitor']);
    return steps;
  }
  add('First picture', 'The graphics card is ready, so the firmware can show its start-up screen.', ['gpu', 'monitor'], { screen: ['POST OK', 'RAM OK'] });

  if (!has('ssd')) {
    fail('No bootable device', 'The firmware works, but it finds no drive holding an operating system.', ['motherboard', 'monitor'], { screen: ['NO BOOT', 'DEVICE'] });
    return steps;
  }
  add('Find the boot loader', 'The firmware reads a small program, the boot loader, from the SSD and runs it.', ['ssd', 'cpu'], { screen: ['LOADING', 'BOOT...'] });
  add('Load the operating system', 'The boot loader copies the operating system kernel from the SSD into RAM. The CPU runs it from there.', ['ssd', 'ram', 'cpu'], { screen: ['STARTING', 'OS...'] });
  add('Ready to use', 'The operating system starts its services and shows the login screen.', ['monitor'], { screen: ['WELCOME'], outcome: 'ok' });
  return steps;
}

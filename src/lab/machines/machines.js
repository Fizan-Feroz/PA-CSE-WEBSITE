import { PC_PARTS } from './models/pc.js';
import { CPU_PARTS } from './models/cpu.js';
import { HDD_PARTS } from './models/hdd.js';
import { KEYBOARD_PARTS } from './models/keyboard.js';
import { PRINTER_PARTS } from './models/printer.js';

// Every machine in the 3D Machines tab. To add one: a model in models/, a scene in scenes/index.js,
// an explanation for every part in details.js,
// a panel in panels/ (listed in MachinesTab.jsx) and a line here.
export const MACHINES = [
  { id: 'pc', label: 'Desktop PC', task: 'Take parts out, press power and see how far it gets.', parts: PC_PARTS, note: 'Simplified: a real start-up has many more checks, and many CPUs can show a picture without a graphics card.' },
  { id: 'cpu', label: 'CPU & memory', task: 'Run a small program one step at a time.', parts: CPU_PARTS, note: 'Simplified: real CPUs have many registers, use caches and work on several instructions at once.', more: { href: '/lab?tab=sims&sim=comporg', label: 'Cache and pipeline simulator' } },
  { id: 'hdd', label: 'Hard disk', task: 'Pick a track and sector, then watch the drive find it.', parts: HDD_PARTS, note: 'Slowed down so you can see it. The arm times are example values, and real disks have far more tracks and sectors.', more: { href: '/lab?tab=sims&sim=os2', label: 'Disk scheduling simulator' } },
  { id: 'keyboard', label: 'Keyboard', task: 'Press a key and follow it to the screen.', parts: KEYBOARD_PARTS, note: 'Simplified: a full keyboard has about 100 keys, and scans them all many times a second.' },
  { id: 'printer', label: 'Laser printer', task: 'Print a word, then break a part and see what the page looks like.', parts: PRINTER_PARTS, note: 'Simplified: in a real printer all the stages happen at once as the drum turns.' }
];

export const MACHINE_IDS = MACHINES.map((m) => m.id);

// Hard disk: seek to a track, wait for the sector to turn round, read it.
// Angles are in turns and keep counting up. Sector s starts under the head when angle mod 1 = s / SECTORS.

export const TRACKS = 10;
export const SECTORS = 12;
export const RPMS = [5400, 7200, 15000];

export const HDD_PARTS = [
  { id: 'platter', name: 'Platter', text: 'A smooth disk with a thin magnetic coating. Bits are stored as tiny magnetised spots.' },
  { id: 'spindle', name: 'Spindle motor', text: 'Turns the platters at a constant speed for as long as the drive is running.' },
  { id: 'arm', name: 'Actuator arm', text: 'Swings the head across the platter to the right track.' },
  { id: 'head', name: 'Read/write head', text: 'Floats nanometres above the surface and senses the magnetised spots passing under it.' },
  { id: 'coil', name: 'Voice coil', text: 'A coil between strong magnets. Changing its current moves the arm.' },
  { id: 'magnet', name: 'Magnets', text: 'Strong permanent magnets below and above the coil. The top one is cut away here.' },
  { id: 'ramp', name: 'Parking ramp', text: 'Where the head rests, off the platter, when the drive is not in use.' },
  { id: 'sector', name: 'Target sector', text: 'The piece of a track being asked for. A sector is the smallest block a drive reads or writes.' },
  { id: 'board', name: 'Controller', text: 'Takes requests from the computer, moves the arm and sends the data back.' }
];

export const revolutionMs = (rpm) => 60000 / rpm;
export const averageLatencyMs = (rpm) => revolutionMs(rpm) / 2;
// Example arm: 2 ms to start and settle, plus 0.6 ms for each track crossed.
export const seekMs = (distance) => (distance === 0 ? 0 : 2 + 0.6 * distance);

const wrap = (x) => {
  const f = ((x % 1) + 1) % 1;
  return f > 1 - 1e-9 || f < 1e-9 ? 0 : f;
};
const ms = (x) => `${x.toFixed(2)} ms`;

export function readSector({ rpm, head, angle, track, sector }) {
  const rev = revolutionMs(rpm);
  const seek = seekMs(Math.abs(track - head));
  const afterSeek = angle + seek / rev;
  const waitTurns = wrap(sector / SECTORS - wrap(afterSeek));
  const latency = waitTurns * rev;
  const transfer = rev / SECTORS;
  const afterWait = afterSeek + waitTurns;
  const end = afterWait + 1 / SECTORS;
  const total = seek + latency + transfer;
  const base = { target: { track, sector }, outcome: '', reading: false };
  const steps = [
    { ...base, title: 'Request arrives', text: `The computer asks for track ${track}, sector ${sector}. The head is over track ${head}.`, active: ['board', 'sector'], head, angle, clock: 0 },
    { ...base, title: seek ? `Seek: ${ms(seek)}` : 'No seek needed', text: seek ? `The voice coil swings the arm across ${Math.abs(track - head)} track${Math.abs(track - head) === 1 ? '' : 's'}. The platter keeps turning meanwhile.` : 'The head is already on the right track, so the arm stays still.', active: ['coil', 'arm', 'head'], head: track, angle: afterSeek, clock: seek },
    { ...base, title: latency ? `Wait for the sector: ${ms(latency)}` : 'No wait', text: latency ? `The head can only wait while the platter brings sector ${sector} round. This is rotational latency.` : `Sector ${sector} is arriving under the head right now.`, active: ['platter', 'sector'], head: track, angle: afterWait, clock: seek + latency },
    { ...base, title: `Read: ${ms(transfer)}`, text: `Sector ${sector} passes under the head and its bits are read.`, active: ['head', 'sector'], head: track, angle: end, clock: total, reading: true },
    { ...base, title: `Done in ${ms(total)}`, text: 'The controller checks the data for errors and sends it to the computer.', active: ['board'], head: track, angle: end, clock: total, outcome: 'ok' }
  ];
  return { steps, seek, latency, transfer, total, head: track, angle: end };
}

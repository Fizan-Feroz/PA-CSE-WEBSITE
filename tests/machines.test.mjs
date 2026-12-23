import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MACHINES } from '../src/lab/machines/machines.js';
import { DETAILS } from '../src/lab/machines/details.js';
import { REMOVABLE, bootSteps, togglePart } from '../src/lab/machines/models/pc.js';
import { PROGRAMS, runProgram } from '../src/lab/machines/models/cpu.js';
import { RPMS, SECTORS, averageLatencyMs, readSector } from '../src/lab/machines/models/hdd.js';
import { KEYS, pressSteps } from '../src/lab/machines/models/keyboard.js';
import { FAULTS, printSteps } from '../src/lab/machines/models/printer.js';

const last = (a) => a[a.length - 1];
const without = (...ids) => REMOVABLE.filter((p) => !ids.includes(p));
const partIds = (id) => new Set(MACHINES.find((m) => m.id === id).parts.map((p) => p.id));

function checkSteps(machine, steps) {
  const known = partIds(machine);
  assert.ok(steps.length > 0);
  for (const s of steps) {
    assert.ok(s.title && s.text, 'title and text');
    assert.ok(s.active.length > 0, s.title);
    for (const id of s.active) assert.ok(known.has(id), `${machine}: unknown part ${id}`);
  }
  assert.ok(last(steps).outcome, 'last step has an outcome');
  assert.ok(steps.slice(0, -1).every((s) => !s.outcome), 'only the last step has an outcome');
}

test('every part has a longer explanation, and no explanation is left over', () => {
  for (const m of MACHINES) {
    assert.deepEqual(Object.keys(DETAILS[m.id]).sort(), m.parts.map((p) => p.id).sort(), m.id);
    for (const [id, d] of Object.entries(DETAILS[m.id])) assert.ok(d.how.length > 80 && d.look.length > 30, `${m.id} ${id}`);
  }
});

test('pc: every combination of parts ends in one outcome, and only the full PC boots', () => {
  for (let mask = 0; mask < 2 ** REMOVABLE.length; mask += 1) {
    const fitted = REMOVABLE.filter((_, i) => mask & (1 << i));
    const steps = bootSteps(fitted);
    checkSteps('pc', steps);
    assert.equal(last(steps).outcome === 'ok', fitted.length === REMOVABLE.length);
  }
});

test('pc: each missing part stops start-up at its own point', () => {
  const end = (...ids) => last(bootSteps(without(...ids)));
  assert.match(end('psu').title, /Nothing/);
  assert.equal(end('psu').power, false);
  assert.match(end('cooler').title, /too hot/);
  assert.match(end('ram').title, /Beeps/);
  assert.match(end('gpu').title, /no picture/);
  assert.match(end('ssd').title, /bootable/);
});

test('pc: cooler and CPU order is enforced', () => {
  assert.match(togglePart(without(), 'cpu').error, /cooler first/);
  assert.match(togglePart(without('cooler', 'cpu'), 'cooler').error, /CPU first/);
  assert.deepEqual(togglePart(without('cooler'), 'cpu').fitted.includes('cpu'), false);
});

test('cpu: programs leave the right answer in cell 15', () => {
  const cases = [['add', 7, 5, 12], ['sub', 5, 9, -4], ['mul', 6, 4, 24], ['mul', 0, 1, 0]];
  for (const [id, a, b, want] of cases) {
    const steps = runProgram(id, a, b);
    checkSteps('cpu', steps);
    assert.equal(last(steps).mem[15], want, id);
  }
});

test('cpu: bad inputs are cleaned and every program still halts', () => {
  for (const p of PROGRAMS) {
    for (const v of ['', 'abc', -5, 1e9, NaN]) assert.equal(last(runProgram(p.id, v, v)).outcome, 'ok');
  }
});

test('hdd: latency, seek and transfer', () => {
  assert.equal(averageLatencyMs(7200).toFixed(2), '4.17');
  const r = readSector({ rpm: 7200, head: 0, angle: 0, track: 0, sector: 6 });
  assert.equal(r.seek, 0);
  assert.ok(Math.abs(r.latency - 60000 / 7200 / 2) < 1e-9);
  checkSteps('hdd', r.steps);
});

test('hdd: the sector is under the head when reading starts, and the next sector needs no wait', () => {
  for (const rpm of RPMS) {
    let state = { head: 3, angle: 0.37 };
    for (let i = 0; i < 40; i += 1) {
      const sector = (i * 7) % SECTORS;
      const r = readSector({ rpm, ...state, track: (i * 3) % 10, sector });
      const off = (r.steps[2].angle - sector / SECTORS) % 1;
      assert.ok(Math.min(Math.abs(off), 1 - Math.abs(off)) < 1e-6);
      assert.ok(r.latency >= 0 && r.latency < 60000 / rpm);
      const next = readSector({ rpm, head: r.head, angle: r.angle, track: r.head, sector: (sector + 1) % SECTORS });
      assert.equal(next.latency, 0);
      state = r;
    }
  }
});

test('keyboard: scan finds the key, and the report uses USB codes', () => {
  for (const k of KEYS.filter((key) => !key.modifier)) {
    for (const shift of [false, true]) {
      const steps = pressSteps(k.id, shift, 'ab');
      checkSteps('keyboard', steps);
      const found = steps.filter((s) => s.column !== null).flatMap((s) => s.rows.map((r) => `${r},${s.column}`));
      assert.ok(found.includes(`${k.row},${k.col}`));
      assert.equal(found.length, shift ? 2 : 1);
    }
  }
  const a = last(pressSteps('a', true, ''));
  assert.deepEqual(a.report.slice(0, 3), [2, 0, 4]);
  assert.equal(a.screenText, 'A');
  assert.equal(last(pressSteps('back', false, 'ab')).screenText, 'a');
  assert.deepEqual(pressSteps('shift', false, ''), []);
});

test('printer: each fault gives its own page', () => {
  const page = (f) => last(printSteps('Hi', f)).page;
  for (const f of FAULTS) checkSteps('printer', printSteps('Hi', f.id));
  assert.deepEqual(FAULTS.map((f) => page(f.id)), ['fused', 'blank', 'blank', 'black', 'smudged']);
  assert.equal(printSteps('   ')[0].print, 'PACE CSE');
});

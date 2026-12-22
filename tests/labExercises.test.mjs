import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  LAB_SIM_IDS,
  checkExerciseParams,
  exerciseHref,
  parseExerciseLink
} from '../shared/labSims.js';
import { validateRecord } from '../shared/contentSchema.js';

const exercise = (extra = {}) => ({
  id: 'lx-1',
  title: 'Trace SSTF',
  sim: 'os2',
  params: 'in.section=disk&in.disk_algo=sstf',
  instructions: 'Find the total head movement.',
  ...extra
});

test('simulator ids match the simulators tab registry', () => {
  const tab = fs.readFileSync(new URL('../src/lab/sims/SimulatorsTab.jsx', import.meta.url), 'utf8');
  const viewIds = [...tab.matchAll(/^\s{2}(\w+): lazy\(/gm)].map((m) => m[1]);
  assert.deepEqual([...viewIds].sort(), [...LAB_SIM_IDS].sort());
});

test('checkExerciseParams accepts in.* pairs and refuses anything else', () => {
  assert.equal(checkExerciseParams(''), '');
  assert.equal(checkExerciseParams('in.section=disk&in.disk_requests=98%2C183%2C37'), '');
  assert.equal(checkExerciseParams('in.caesar_text=ATTACK+AT+DAWN&in.kmap_minterms=A%27B'), '');
  for (const bad of [
    'tab=code',
    'sim=os',
    'in.x=javascript%3Aalert(1)',
    'in.x=JavaScript:alert(1)',
    'in.x=1&in.x=2',
    'in.x=%E0%A4%A',
    'in.x=a b',
    'in.x=<script>',
    'in.1x=1',
    'in.x=%01',
    `in.x=${'a'.repeat(1001)}`,
    'x'.repeat(4001),
    'novalue'
  ]) {
    assert.notEqual(checkExerciseParams(bad), '', bad);
  }
  assert.notEqual(checkExerciseParams(42), '');
});

test('parseExerciseLink keeps the simulator and its inputs only', () => {
  const parsed = parseExerciseLink(
    'https://example.test/lab?tab=sims&sim=crypto&in.section=caesar&in.caesar_text=HELLO+WORLD&evil=1#frag'
  );
  assert.equal(parsed.error, '');
  assert.equal(parsed.sim, 'crypto');
  assert.equal(parsed.params, 'in.section=caesar&in.caesar_text=HELLO%20WORLD');
  assert.equal(checkExerciseParams(parsed.params), '');
  assert.equal(parseExerciseLink('sim=nope&in.a=1').error, 'Unknown simulator "nope".');
  assert.match(parseExerciseLink('/lab?sim=os&in.a=javascript:x').error, /not allowed/);
  assert.deepEqual(parseExerciseLink(''), { sim: '', params: '', error: '' });
});

test('exerciseHref builds a /lab link only for safe exercises', () => {
  assert.equal(exerciseHref(exercise()), '/lab?tab=sims&sim=os2&in.section=disk&in.disk_algo=sstf');
  assert.equal(exerciseHref(exercise({ params: '' })), '/lab?tab=sims&sim=os2');
  assert.equal(exerciseHref(exercise({ sim: 'nope' })), '');
  assert.equal(exerciseHref(exercise({ params: 'in.x=javascript:1' })), '');
});

test('labExercises schema checks sim, params and due date', () => {
  assert.deepEqual(validateRecord('labExercises', exercise()), []);
  assert.deepEqual(validateRecord('labExercises', exercise({ course: 'BCS303', dueDate: '2027-01-15' })), []);
  assert.equal(validateRecord('labExercises', exercise({ sim: 'quantum' })).length, 1);
  assert.equal(validateRecord('labExercises', exercise({ params: 'tab=code' })).length, 1);
  assert.ok(validateRecord('labExercises', exercise({ dueDate: '15-01-2027' })).length > 0);
  assert.equal(validateRecord('labExercises', exercise({ title: '' })).length, 1);
});

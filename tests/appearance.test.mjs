import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createFileStore } from '../server/lib/store.mjs';
import { createPipeline, loadBaseContent } from '../server/lib/pipeline.mjs';
import { validateOps, requiredRole, canApprove } from '../server/lib/ops.mjs';
import { ACCENT_PRESETS, APPEARANCE_DEFAULTS, HOME_SECTIONS, validateRecord } from '../shared/contentSchema.js';
import { activeBanner, isSectionVisible, sectionOrder } from '../src/settings/appearance.js';
import { cleanSettings, DEFAULT_SETTINGS } from '../src/settings/displayPrefs.js';

const baseContent = await loadBaseContent();
const hod = { username: 'hod_cs@pace.edu.in', phone: '+919876543210', name: 'HOD', role: 'hod' };
const alice = { username: 'alice@pace.edu.in', phone: '+919876543211', name: 'Alice', role: 'faculty' };
const PAPER_50 = '#F6F2EB';

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test('every accent preset keeps paper-50 text at 4.5:1 or better', () => {
  assert.ok(Object.keys(ACCENT_PRESETS).length >= 4 && Object.keys(ACCENT_PRESETS).length <= 5);
  for (const [id, p] of Object.entries(ACCENT_PRESETS)) {
    assert.ok(contrast(p.cobalt, PAPER_50) >= 4.5, `${id} cobalt ${contrast(p.cobalt, PAPER_50).toFixed(2)}`);
    assert.ok(contrast(p.cobaltLight, PAPER_50) >= 4.5, `${id} cobaltLight ${contrast(p.cobaltLight, PAPER_50).toFixed(2)}`);
  }
});

test('the bundled appearance equals the site as it is today and validates', () => {
  assert.deepEqual(baseContent.appearance, APPEARANCE_DEFAULTS);
  assert.deepEqual(validateRecord('appearance', baseContent.appearance), []);
  assert.equal(ACCENT_PRESETS.cobalt.cobalt, '#102D69');
});

test('appearance validation rejects bad accent, tone, date, sections and long text', () => {
  const ok = baseContent.appearance;
  const bad = (patch) => validateRecord('appearance', { ...structuredClone(ok), ...patch });
  assert.deepEqual(bad({ accent: 'maroon' }), []);
  assert.notDeepEqual(bad({ accent: '#ff00ff' }), []);
  assert.notDeepEqual(bad({ headline: 'x'.repeat(121) }), []);
  assert.notDeepEqual(bad({ banner: { text: 'Hi', tone: 'loud', until: '' } }), []);
  assert.notDeepEqual(bad({ banner: { text: 'Hi', tone: 'info', until: '31/12/2026' } }), []);
  assert.deepEqual(bad({ banner: { text: 'Holiday', tone: 'notice', until: '2026-12-31' } }), []);
  assert.notDeepEqual(bad({ banner: { text: 'prize pool', tone: 'info', until: '' } }), []);
  assert.notDeepEqual(bad({ sectionOrder: ['hero', 'hero'] }), []);
  assert.notDeepEqual(bad({ sectionOrder: ['nope'] }), []);
  assert.notDeepEqual(bad({ hiddenSections: ['hero'] }), []);
  assert.notDeepEqual(bad({ hiddenSections: ['student-hub-section'] }), []);
  assert.notDeepEqual(bad({ hiddenSections: ['footer'] }), []);
  assert.deepEqual(bad({ hiddenSections: ['alumni-section'] }), []);
  assert.notDeepEqual(bad({ unknownField: 1 }), []);
});

test('only the HOD can approve an appearance change, and ops validation applies', () => {
  const ops = [{ op: 'update', collection: 'appearance', id: null, fields: { accent: 'forest' } }];
  assert.equal(validateOps(ops, baseContent).ok, true);
  assert.equal(requiredRole(ops), 'hod');
  const proposal = { status: 'pending', ops, needsRole: 'hod', by: { username: alice.username } };
  assert.equal(canApprove(alice, proposal), false);
  assert.equal(canApprove(hod, proposal), true);
  const badOps = [{ op: 'update', collection: 'appearance', id: null, fields: { hiddenSections: ['hero'] } }];
  assert.equal(validateOps(badOps, baseContent).ok, false);
  assert.equal(validateOps([{ op: 'remove', collection: 'appearance', id: null }], baseContent).ok, false);
});

let tempRoot;
beforeEach(async () => {
  const baseTmp = process.env.ORCH_TMP || os.tmpdir();
  await fs.mkdir(baseTmp, { recursive: true });
  tempRoot = await fs.mkdtemp(path.join(baseTmp, 'pace-appearance-test-'));
});
afterEach(async () => {
  await fs.rm(tempRoot, { recursive: true, force: true });
});

test('appearance goes through propose, HOD approval, history and undo', async () => {
  const store = createFileStore(path.join(tempRoot, 'data'));
  await store.setAllowlist([hod, alice]);
  const pipeline = createPipeline({
    store,
    baseContent,
    agent: {
      async proposeOps() {
        return {
          reply: 'ok',
          summary: 'Change accent',
          ops: [{ op: 'update', collection: 'appearance', id: null, fields: { accent: 'plum', headline: 'Welcome back' } }]
        };
      }
    }
  });
  const draft = await pipeline.propose({ user: alice, text: 'Plum accent', source: 'web' });
  assert.equal(draft.proposal.needsRole, 'hod');
  const denied = await pipeline.decide({ user: alice, action: 'approve', id: draft.proposal.id });
  assert.equal(denied.ok, false);
  const approved = await pipeline.decide({ user: hod, action: 'approve', id: draft.proposal.id });
  assert.equal(approved.ok, true);
  assert.equal(approved.version, 1);
  const undone = await pipeline.decide({ user: hod, action: 'undo' });
  assert.equal(undone.ok, true);
  assert.equal(undone.version, 0);
});

test('section order and hiding: locked sections stay, unknown or missing ids are repaired', () => {
  const all = HOME_SECTIONS.map((s) => s.id);
  assert.deepEqual(sectionOrder(APPEARANCE_DEFAULTS), all);
  assert.deepEqual(sectionOrder(undefined), all);
  const hidden = { ...APPEARANCE_DEFAULTS, hiddenSections: ['faculty-section', 'hero', 'footer', 'student-hub-section'] };
  assert.ok(!sectionOrder(hidden).includes('faculty-section'));
  for (const id of ['hero', 'footer', 'student-hub-section']) assert.ok(sectionOrder(hidden).includes(id));
  assert.equal(isSectionVisible(hidden, 'faculty-section'), false);
  assert.equal(isSectionVisible(hidden, 'hero'), true);
  const moved = { ...APPEARANCE_DEFAULTS, sectionOrder: ['gallery-section', 'junk', 'hero'] };
  const order = sectionOrder(moved);
  assert.equal(order[0], 'hero');
  assert.equal(order[1], 'gallery-section');
  assert.equal(order.length, all.length);
});

test('banner shows until its last day, inclusive', () => {
  const a = { ...APPEARANCE_DEFAULTS, banner: { text: 'Closed', tone: 'info', until: '2026-12-25' } };
  assert.ok(activeBanner(a, new Date(2026, 11, 25)));
  assert.equal(activeBanner(a, new Date(2026, 11, 26)), null);
  assert.equal(activeBanner(APPEARANCE_DEFAULTS), null);
});

test('visitor settings fall back to defaults for anything unknown', () => {
  assert.deepEqual(cleanSettings(null), DEFAULT_SETTINGS);
  assert.deepEqual(cleanSettings({ textSize: 'huge', contrast: 'yes', motion: 'x', spacing: 'wide' }), DEFAULT_SETTINGS);
  assert.equal(cleanSettings({ textSize: 'larger', contrast: true }).textSize, 'larger');
});

test('a hidden section also hides links into it, and the hero and footer keep their places', async () => {
  const { isTargetVisible, sectionOrder } = await import('../src/settings/appearance.js');
  const look = { sectionOrder: ['footer', 'faculty-section', 'hero'], hiddenSections: ['projects-section', 'curriculum-section'] };
  assert.equal(isTargetVisible(look, '#curriculum-section'), false);
  assert.equal(isTargetVisible(look, 'events-section'), false);
  assert.equal(isTargetVisible(look, 'timetable-panel'), true);
  assert.equal(isTargetVisible(look, '/lab'), true);
  const order = sectionOrder(look);
  assert.equal(order[0], 'hero');
  assert.equal(order[1], 'faculty-section');
  assert.equal(order.at(-1), 'footer');
  assert.ok(!order.includes('projects-section'));
});

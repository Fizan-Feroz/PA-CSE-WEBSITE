import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadBaseContent } from '../server/lib/pipeline.mjs';
import {
  validateOps,
  requiredRole,
  canApprove,
  applyOps,
  buildPreview
} from '../server/lib/ops.mjs';

const baseContent = await loadBaseContent();
const sampleNotice = baseContent.notices[0];
const sampleCourse = baseContent.courses[0];
const sampleGuide = baseContent.guides[0];

const hodUser = {
  username: 'hod_cs@pace.edu.in',
  phone: '+919876543210',
  name: 'Dr. Sharmila Kumari M.',
  role: 'hod'
};
const facultyA = {
  username: 'alice@pace.edu.in',
  phone: '+919876543211',
  name: 'Prof. Alice',
  role: 'faculty'
};
const facultyB = {
  username: 'bob@pace.edu.in',
  phone: '+919876543212',
  name: 'Prof. Bob',
  role: 'faculty'
};

test('valid add, update, and remove operations validate and apply without mutation', () => {
  const beforeSnapshot = JSON.stringify(baseContent);

  const addNoticeOp = {
    op: 'add',
    collection: 'notices',
    id: 'not-99',
    fields: {
      ...sampleNotice,
      id: 'not-99',
      title: 'IA-2 Timetable Released'
    }
  };
  assert.deepEqual(validateOps([addNoticeOp], baseContent), { ok: true, errors: [] });

  const updated = applyOps(baseContent, [addNoticeOp]);
  assert.equal(updated.notices.length, baseContent.notices.length + 1);
  assert.equal(updated.notices.at(-1).id, 'not-99');
  assert.equal(JSON.stringify(baseContent), beforeSnapshot);

  const partialCollegeUpdate = {
    op: 'update',
    collection: 'collegeInfo',
    id: null,
    fields: { vision: 'Updated department vision statement.' }
  };
  assert.deepEqual(validateOps([partialCollegeUpdate], baseContent), { ok: true, errors: [] });
  const preview = buildPreview(baseContent, [partialCollegeUpdate]);
  assert.equal(preview.length, 1);
  assert.equal(preview[0].before.vision, baseContent.collegeInfo.vision);
  assert.equal(preview[0].after.vision, 'Updated department vision statement.');
  assert.equal(preview[0].after.name, baseContent.collegeInfo.name);
});

test('bad fields fail validation', () => {
  const badOps = [
    [],
    [{ op: 'add', collection: 'notices', id: 'not-bad', fields: { title: 'Only title' } }],
    [{ op: 'add', collection: 'notices', id: 'not-bad2', fields: { ...sampleNotice, id: 'not-bad2', extraField: 'nope' } }],
    [{ op: 'update', collection: 'notices', id: sampleNotice.id, fields: { title: '   ' } }],
    [{ op: 'update', collection: 'notices', id: sampleNotice.id, fields: { id: 'not-renamed', title: 'X' } }],
    [{ op: 'add', collection: 'notices', id: sampleNotice.id, fields: { ...sampleNotice } }],
    [{ op: 'update', collection: 'notices', id: 'not-missing', fields: { title: 'Missing' } }],
    [{ op: 'update', collection: 'courses', id: sampleCourse.code, fields: { credits: '4' } }],
    [{ op: 'add', collection: 'collegeInfo', id: null, fields: baseContent.collegeInfo }],
    [{ op: 'remove', collection: 'collegeInfo', id: null }],
    [{ op: 'update', collection: 'courses', id: sampleCourse.code, fields: { materials: [{ ...sampleCourse.materials[0], url: 'javascript:alert(1)' }] } }],
    [JSON.parse('{"op":"update","collection":"notices","id":"not-1","fields":{"__proto__":{"polluted":true},"title":"Safe"}}')]
  ];

  for (const ops of badOps) {
    const res = validateOps(ops, baseContent);
    assert.equal(res.ok, false, `Expected failure for ${JSON.stringify(ops)}`);
    assert.ok(res.errors.length > 0);
  }
});

test('unknown collection and invalid op names fail validation', () => {
  for (const collection of ['bogus', 'constructor', 'toString', '__proto__', '']) {
    const res = validateOps(
      [{ op: 'add', collection, id: 'x-1', fields: { id: 'x-1' } }],
      baseContent
    );
    assert.equal(res.ok, false, `Expected rejection for collection "${collection}"`);
  }

  const badAction = validateOps(
    [{ op: 'upsert', collection: 'notices', id: 'not-1', fields: { title: 'Hi' } }],
    baseContent
  );
  assert.equal(badAction.ok, false);
});

test('banned terms fail in any field, while Smart India Hackathon stays allowed', () => {
  for (const term of ['prize pool', 'Admit One', 'ENTRY PASS', 'Hackathon  Clock']) {
    const res = validateOps(
      [{ op: 'update', collection: 'notices', id: sampleNotice.id, fields: { summary: `Join now for ${term}!` } }],
      baseContent
    );
    assert.equal(res.ok, false, `Expected banned term "${term}" to fail`);
  }

  const allowed = validateOps(
    [{ op: 'update', collection: 'notices', id: sampleNotice.id, fields: { summary: 'Smart India Hackathon Finalist briefing' } }],
    baseContent
  );
  assert.equal(allowed.ok, true);
});

test('requiredRole enforces faculty vs hod permissions accurately', () => {
  assert.equal(
    requiredRole([{ op: 'add', collection: 'notices', id: 'not-9', fields: { ...sampleNotice, id: 'not-9' } }]),
    'faculty'
  );
  assert.equal(
    requiredRole([{ op: 'update', collection: 'events', id: baseContent.events[0].id, fields: { venue: 'Hall B' } }]),
    'faculty'
  );
  assert.equal(
    requiredRole([{ op: 'update', collection: 'timetables', id: baseContent.timetables[0].section, fields: { room: 'Room 109' } }]),
    'faculty'
  );
  assert.equal(
    requiredRole([{ op: 'update', collection: 'projects', id: baseContent.projects[0].id, fields: { status: 'Completed' } }]),
    'faculty'
  );
  assert.equal(
    requiredRole([{ op: 'add', collection: 'guides', id: 'guide-99', fields: { ...sampleGuide, id: 'guide-99' } }]),
    'faculty'
  );
  assert.equal(
    requiredRole([{ op: 'update', collection: 'guides', id: sampleGuide.id, fields: { duration: '4 hours' } }]),
    'faculty'
  );
  assert.equal(requiredRole([{ op: 'remove', collection: 'guides', id: sampleGuide.id }]), 'hod');
  assert.equal(
    requiredRole([{ op: 'update', collection: 'courses', id: sampleCourse.code, fields: { materials: sampleCourse.materials } }]),
    'faculty'
  );

  // Any remove, faculty, collegeInfo, course add, or non-materials course edit requires HOD.
  assert.equal(requiredRole([{ op: 'remove', collection: 'notices', id: sampleNotice.id }]), 'hod');
  assert.equal(
    requiredRole([{ op: 'update', collection: 'faculty', id: baseContent.faculty[0].id, fields: { office: 'Room 101' } }]),
    'hod'
  );
  assert.equal(
    requiredRole([{ op: 'update', collection: 'collegeInfo', id: null, fields: { principal: 'Dr. X' } }]),
    'hod'
  );
  assert.equal(
    requiredRole([{ op: 'add', collection: 'courses', id: 'BCS999', fields: { ...sampleCourse, code: 'BCS999' } }]),
    'hod'
  );
  assert.equal(
    requiredRole([{ op: 'update', collection: 'courses', id: sampleCourse.code, fields: { title: 'Renamed', materials: sampleCourse.materials } }]),
    'hod'
  );
});

test('canApprove enforces own-proposal rule, hod-only gate, and pending status', () => {
  const facultyProp = {
    id: 'prop-1',
    status: 'pending',
    by: { username: 'Alice@pace.edu.in', name: facultyA.name, role: 'faculty' },
    ops: [{ op: 'update', collection: 'notices', id: sampleNotice.id, fields: { title: 'Updated Notice' } }],
    needsRole: 'faculty'
  };

  assert.equal(canApprove(facultyA, facultyProp), true);
  assert.equal(canApprove(facultyB, facultyProp), false);
  assert.equal(canApprove(hodUser, facultyProp), true);
  assert.equal(canApprove(facultyA, { ...facultyProp, status: 'published' }), false);

  // Even if stored needsRole were forged to 'faculty', server recomputes requiredRole(ops).
  const hodPropForged = {
    id: 'prop-2',
    status: 'pending',
    by: { username: facultyA.username, name: facultyA.name, role: 'faculty' },
    ops: [{ op: 'remove', collection: 'notices', id: sampleNotice.id }],
    needsRole: 'faculty'
  };

  assert.equal(canApprove(facultyA, hodPropForged), false);
  assert.equal(canApprove(hodUser, hodPropForged), true);
});

test('dropping a course material needs HOD', () => {
  const ops = [{ op: 'update', collection: 'courses', id: 'X', fields: { materials: [] } }];
  const preview = [{ collection: 'courses', op: 'update', before: { materials: [{ id: 'm1' }] }, after: { materials: [] } }];
  assert.equal(requiredRole(ops), 'faculty');
  assert.equal(requiredRole(ops, preview), 'hod');
});

test('guides add, update, validation, and approval permissions work like projects', () => {
  const beforeSnapshot = JSON.stringify(baseContent);

  const addGuideOp = {
    op: 'add',
    collection: 'guides',
    id: 'guide-99',
    fields: {
      ...sampleGuide,
      id: 'guide-99',
      title: 'CLI Tool in Rust',
      domain: 'Systems Programming',
      steps: [{ title: 'Init crate', detail: 'Run cargo new.', code: 'cargo new my-cli' }]
    }
  };
  assert.deepEqual(validateOps([addGuideOp], baseContent), { ok: true, errors: [] });

  const applied = applyOps(baseContent, [addGuideOp]);
  assert.equal(applied.guides.length, baseContent.guides.length + 1);
  assert.equal(applied.guides.at(-1).id, 'guide-99');
  assert.equal(JSON.stringify(baseContent), beforeSnapshot);

  const updateGuideOp = {
    op: 'update',
    collection: 'guides',
    id: sampleGuide.id,
    fields: { duration: '3-4 hours' }
  };
  assert.deepEqual(validateOps([updateGuideOp], baseContent), { ok: true, errors: [] });
  const preview = buildPreview(baseContent, [updateGuideOp]);
  assert.equal(preview[0].collection, 'guides');
  assert.equal(preview[0].after.duration, '3-4 hours');

  for (const badGuideOp of [
    { op: 'add', collection: 'guides', id: 'guide-bad', fields: { title: 'Incomplete' } },
    {
      op: 'update',
      collection: 'guides',
      id: sampleGuide.id,
      fields: { resources: [{ label: 'Bad Link', url: 'javascript:alert(1)' }] }
    },
    {
      op: 'update',
      collection: 'guides',
      id: sampleGuide.id,
      fields: { steps: [{ title: 'Step', detail: ' ', code: '' }] }
    }
  ]) {
    assert.equal(validateOps([badGuideOp], baseContent).ok, false);
  }

  const facultyGuideProp = {
    id: 'prop-guide-1',
    status: 'pending',
    by: { username: facultyA.username, name: facultyA.name, role: 'faculty' },
    ops: [addGuideOp],
    needsRole: 'faculty'
  };
  assert.equal(canApprove(facultyA, facultyGuideProp), true);
  assert.equal(canApprove(facultyB, facultyGuideProp), false);
  assert.equal(canApprove(hodUser, facultyGuideProp), true);

  const removeGuideProp = {
    id: 'prop-guide-2',
    status: 'pending',
    by: { username: facultyA.username, name: facultyA.name, role: 'faculty' },
    ops: [{ op: 'remove', collection: 'guides', id: sampleGuide.id }],
    needsRole: 'faculty'
  };
  assert.equal(canApprove(facultyA, removeGuideProp), false);
  assert.equal(canApprove(hodUser, removeGuideProp), true);
});

// Pure DBMS-theory engines (VTU BCS403): FD closure, keys, minimal cover,
// normal forms + decomposition, B+ tree insert/delete, conflict serializability.
// Every export is pure (never mutates inputs). Bad input returns { error: 'text' }, never throws.
// Stepwise exports return [{ ...state, note: 'plain-English explanation', done: boolean }].
//
// Shared input shapes:
//   attrs: ['A','B','C'] | 'ABC' | 'roll,name,dept' (commas/spaces => multi-letter names)
//   fds:   ['A->B', 'AB->C', 'A,B->C'] or [{ lhs: ['A'], rhs: ['B','C'] }] ('→' also accepted)

const MAX_ATTRS = 12;

class InputError extends Error {}

function fail(msg) {
  throw new InputError(msg);
}

function guard(fn) {
  try {
    return fn();
  } catch (e) {
    if (e instanceof InputError) return { error: e.message };
    throw e;
  }
}

// ---------------------------------------------------------------- parsing

function parseAttrList(src, label) {
  let list;
  if (Array.isArray(src)) {
    list = src.map((a) => (typeof a === 'string' ? a.trim() : ''));
  } else if (typeof src === 'string') {
    const t = src.trim();
    list = /[,\s]/.test(t) ? t.split(/[,\s]+/) : t.split('');
  } else {
    fail(`${label} must be a list of attribute names.`);
  }
  if (list.some((a) => !a)) fail(`${label} contains an empty attribute name.`);
  return list;
}

function parseUniverse(attrs) {
  const list = parseAttrList(attrs, 'Attributes');
  if (list.length === 0) fail('Attributes cannot be empty.');
  if (new Set(list).size !== list.length) fail('Attributes contain duplicates.');
  if (list.length > MAX_ATTRS) fail(`At most ${MAX_ATTRS} attributes are supported.`);
  return list;
}

function parseFds(fds, universe) {
  if (!Array.isArray(fds)) fail('Functional dependencies must be a list.');
  const known = new Set(universe);
  return fds.map((fd, i) => {
    let lhs;
    let rhs;
    if (typeof fd === 'string') {
      const parts = fd.split(/->|→/);
      if (parts.length !== 2) fail(`FD ${i + 1} ("${fd}") must look like "A->B".`);
      lhs = parseAttrList(parts[0], `FD ${i + 1} left side`);
      rhs = parseAttrList(parts[1], `FD ${i + 1} right side`);
    } else if (fd && typeof fd === 'object') {
      lhs = parseAttrList(fd.lhs, `FD ${i + 1} left side`);
      rhs = parseAttrList(fd.rhs, `FD ${i + 1} right side`);
    } else {
      fail(`FD ${i + 1} must be a string or { lhs, rhs }.`);
    }
    for (const a of [...lhs, ...rhs]) {
      if (!known.has(a)) fail(`FD ${i + 1} uses unknown attribute "${a}".`);
    }
    return { lhs: order(lhs, universe), rhs: order(rhs, universe) };
  });
}

// Deduplicate and sort a set of attributes into universe order.
function order(set, universe) {
  const s = new Set(set);
  return universe.filter((a) => s.has(a));
}

function fdText(fd, universe) {
  const join = (xs) => (universe.every((a) => a.length === 1) ? xs.join('') : xs.join(','));
  return `${join(fd.lhs)} → ${join(fd.rhs)}`;
}

function setText(xs, universe) {
  return universe.every((a) => a.length === 1) ? `{${xs.join('')}}` : `{${xs.join(', ')}}`;
}

const subsetOf = (a, b) => a.every((x) => b.includes(x));
const sameSet = (a, b) => a.length === b.length && subsetOf(a, b);

function closureOf(x, fds, universe) {
  let cur = order(x, universe);
  let changed = true;
  while (changed) {
    changed = false;
    for (const fd of fds) {
      if (subsetOf(fd.lhs, cur) && !subsetOf(fd.rhs, cur)) {
        cur = order([...cur, ...fd.rhs], universe);
        changed = true;
      }
    }
  }
  return cur;
}

function markLastDone(steps) {
  return steps.map((s, i) => ({ ...s, done: i === steps.length - 1 }));
}

// All subsets of `list`, smallest first, each in list order.
function subsetsBySize(list) {
  const out = [];
  const n = list.length;
  for (let mask = 0; mask < 1 << n; mask++) {
    out.push(list.filter((_, i) => mask & (1 << i)));
  }
  return out.sort((a, b) => a.length - b.length);
}

// ---------------------------------------------------------------- 1. closure

/** attributeClosure(attrs, fds, x) -> [{ closure:string[], fired:string|null, note, done }] ; x = attribute list/string. */
export function attributeClosure(attrs, fds, x) {
  return guard(() => {
    const universe = parseUniverse(attrs);
    const F = parseFds(fds, universe);
    const start = parseAttrList(x, 'Closure seed');
    for (const a of start) if (!universe.includes(a)) fail(`Unknown attribute "${a}" in closure seed.`);
    let cur = order(start, universe);
    const steps = [
      { closure: cur, fired: null, note: `Start with ${setText(cur, universe)}⁺ = ${setText(cur, universe)}.` }
    ];
    const used = new Set();
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = 0; i < F.length; i++) {
        const fd = F[i];
        if (used.has(i)) continue;
        if (subsetOf(fd.lhs, cur)) {
          used.add(i);
          if (!subsetOf(fd.rhs, cur)) {
            const added = fd.rhs.filter((a) => !cur.includes(a));
            cur = order([...cur, ...fd.rhs], universe);
            changed = true;
            steps.push({
              closure: cur,
              fired: fdText(fd, universe),
              note: `${fdText(fd, universe)} applies (left side is inside the closure), adding ${added.join(', ')}. Closure = ${setText(cur, universe)}.`
            });
          }
        }
      }
    }
    const isSuper = cur.length === universe.length;
    steps.push({
      closure: cur,
      fired: null,
      note: `No more FDs add anything. ${setText(order(start, universe), universe)}⁺ = ${setText(cur, universe)}${isSuper ? ', which is every attribute, so it is a superkey.' : '.'}`
    });
    return markLastDone(steps);
  });
}

// ---------------------------------------------------------------- 2. candidate keys

function findKeys(universe, F) {
  const keys = [];
  for (const sub of subsetsBySize(universe)) {
    if (sub.length === 0) continue;
    if (keys.some((k) => subsetOf(k, sub))) continue;
    if (closureOf(sub, F, universe).length === universe.length) keys.push(sub);
  }
  return keys;
}

/** candidateKeys(attrs, fds) -> { candidateKeys:string[][], prime:string[], nonPrime:string[], note } */
export function candidateKeys(attrs, fds) {
  return guard(() => {
    const universe = parseUniverse(attrs);
    const F = parseFds(fds, universe);
    const keys = findKeys(universe, F);
    const prime = order(keys.flat(), universe);
    const nonPrime = universe.filter((a) => !prime.includes(a));
    return {
      candidateKeys: keys,
      prime,
      nonPrime,
      note: `Candidate key${keys.length === 1 ? '' : 's'}: ${keys.map((k) => setText(k, universe)).join(', ')}. Prime attributes: ${prime.join(', ') || 'none'}.`
    };
  });
}

// ---------------------------------------------------------------- 3. minimal cover

/** minimalCover(attrs, fds) -> [{ fds:string[], phase:'split'|'lhs'|'redundant'|'final', note, done }] ; last step fds is the canonical cover. */
export function minimalCover(attrs, fds) {
  return guard(() => {
    const universe = parseUniverse(attrs);
    const F0 = parseFds(fds, universe);
    const show = (list) => list.map((fd) => fdText(fd, universe));
    const steps = [];

    // 1. split right sides into single attributes (drop trivial pieces and duplicates)
    let F = [];
    for (const fd of F0) {
      for (const a of fd.rhs) {
        if (fd.lhs.includes(a)) continue;
        if (!F.some((g) => sameSet(g.lhs, fd.lhs) && g.rhs[0] === a)) F.push({ lhs: fd.lhs, rhs: [a] });
      }
    }
    steps.push({ fds: show(F), phase: 'split', note: 'Step 1: split every right side into single attributes (trivial pieces dropped).' });

    // 2. remove extraneous left-side attributes
    for (let i = 0; i < F.length; i++) {
      let lhs = F[i].lhs;
      for (const a of [...lhs]) {
        if (lhs.length < 2) break;
        const reduced = lhs.filter((x) => x !== a);
        if (closureOf(reduced, F, universe).includes(F[i].rhs[0])) {
          lhs = reduced;
          F = F.map((fd, j) => (j === i ? { lhs, rhs: fd.rhs } : fd));
          steps.push({
            fds: show(F),
            phase: 'lhs',
            note: `Step 2: in ${fdText({ lhs: order([...reduced, a], universe), rhs: F[i].rhs }, universe)}, ${a} is extraneous because ${setText(reduced, universe)}⁺ already contains ${F[i].rhs[0]}. Removed.`
          });
        }
      }
    }
    const dedup = [];
    for (const fd of F) if (!dedup.some((g) => sameSet(g.lhs, fd.lhs) && g.rhs[0] === fd.rhs[0])) dedup.push(fd);
    F = dedup;

    // 3. remove redundant FDs
    for (let i = 0; i < F.length; ) {
      const rest = F.filter((_, j) => j !== i);
      if (closureOf(F[i].lhs, rest, universe).includes(F[i].rhs[0])) {
        steps.push({
          fds: show(rest),
          phase: 'redundant',
          note: `Step 3: ${fdText(F[i], universe)} is redundant (the other FDs already imply it). Removed.`
        });
        F = rest;
      } else {
        i++;
      }
    }
    steps.push({ fds: show(F), phase: 'final', note: `Minimal cover: { ${show(F).join(', ')} }.` });
    return markLastDone(steps);
  });
}

// ---------------------------------------------------------------- 4. normal forms

/**
 * checkNormalForm(attrs, fds) -> { candidateKeys, prime, nonPrime, form:'1NF'|'2NF'|'3NF'|'BCNF',
 *   violations:{ '2NF':[{fd,reason}], '3NF':[...], BCNF:[...] }, notes:string[] }  (relation assumed to be in 1NF)
 */
export function checkNormalForm(attrs, fds) {
  return guard(() => {
    const universe = parseUniverse(attrs);
    const F = parseFds(fds, universe);
    const keys = findKeys(universe, F);
    const prime = order(keys.flat(), universe);
    const nonPrime = universe.filter((a) => !prime.includes(a));
    const isSuper = (x) => closureOf(x, F, universe).length === universe.length;
    const violations = { '2NF': [], '3NF': [], BCNF: [] };

    const nontrivial = F.map((fd) => ({ lhs: fd.lhs, rhs: fd.rhs.filter((a) => !fd.lhs.includes(a)) })).filter(
      (fd) => fd.rhs.length > 0
    );

    for (const fd of nontrivial) {
      if (!isSuper(fd.lhs)) {
        violations.BCNF.push({ fd: fdText(fd, universe), reason: `${setText(fd.lhs, universe)} is not a superkey.` });
        const bad = fd.rhs.filter((a) => nonPrime.includes(a));
        if (bad.length) {
          violations['3NF'].push({
            fd: fdText(fd, universe),
            reason: `${setText(fd.lhs, universe)} is not a superkey and ${bad.join(', ')} is non-prime.`
          });
        }
      }
    }

    // 2NF: a non-prime attribute depending on a proper subset of a candidate key.
    for (const key of keys) {
      if (key.length < 2) continue;
      for (const sub of subsetsBySize(key)) {
        if (sub.length === 0 || sub.length === key.length) continue;
        const dep = closureOf(sub, F, universe).filter((a) => nonPrime.includes(a));
        if (dep.length && !violations['2NF'].some((v) => v.fd === `${fdText({ lhs: sub, rhs: dep }, universe)}`)) {
          violations['2NF'].push({
            fd: fdText({ lhs: sub, rhs: dep }, universe),
            reason: `Partial dependency: ${dep.join(', ')} depends on ${setText(sub, universe)}, only part of key ${setText(key, universe)}.`
          });
        }
      }
    }

    let form = 'BCNF';
    if (violations['2NF'].length) form = '1NF';
    else if (violations['3NF'].length) form = '2NF';
    else if (violations.BCNF.length) form = '3NF';

    const notes = [`Candidate keys: ${keys.map((k) => setText(k, universe)).join(', ')}.`];
    notes.push(
      violations['2NF'].length ? 'Fails 2NF: there are partial dependencies.' : 'Passes 2NF: no non-prime attribute depends on part of a key.'
    );
    notes.push(
      violations['3NF'].length ? 'Fails 3NF: a non-prime attribute depends on a non-key.' : 'Passes 3NF: every FD has a superkey on the left or a prime attribute on the right.'
    );
    notes.push(violations.BCNF.length ? 'Fails BCNF: some left side is not a superkey.' : 'Passes BCNF: every left side is a superkey.');
    notes.push(`Highest normal form: ${form}.`);

    return { candidateKeys: keys, prime, nonPrime, form, violations, notes };
  });
}

// FDs of F+ projected on `sub` (single-attribute right sides, X not including A).
function projectFds(sub, F, universe) {
  const out = [];
  for (const x of subsetsBySize(sub)) {
    if (x.length === 0) continue;
    const cl = closureOf(x, F, universe).filter((a) => sub.includes(a) && !x.includes(a));
    if (cl.length) out.push({ lhs: x, rhs: cl });
  }
  return out;
}

/**
 * decomposeBCNF(attrs, fds) -> [{ relations:string[][], violating:string|null, note, done }] ; last step relations are the BCNF schemas.
 * Lossless by construction; dependencies may not be preserved.
 */
export function decomposeBCNF(attrs, fds) {
  return guard(() => {
    const universe = parseUniverse(attrs);
    const F = parseFds(fds, universe);
    let rels = [universe];
    const steps = [{ relations: rels, violating: null, note: `Start with R${setText(universe, universe)}.` }];
    for (let guardCount = 0; guardCount < 50; guardCount++) {
      let split = null;
      for (let i = 0; i < rels.length && !split; i++) {
        const r = rels[i];
        for (const x of subsetsBySize(r)) {
          if (x.length === 0 || x.length === r.length) continue;
          const cl = closureOf(x, F, universe).filter((a) => r.includes(a));
          if (cl.length > x.length && cl.length < r.length) {
            split = { i, x, cl };
            break;
          }
        }
      }
      if (!split) break;
      const r = rels[split.i];
      const r1 = order(split.cl, universe);
      const r2 = order([...r.filter((a) => !split.cl.includes(a)), ...split.x], universe);
      const dep = { lhs: split.x, rhs: split.cl.filter((a) => !split.x.includes(a)) };
      rels = [...rels.slice(0, split.i), r1, r2, ...rels.slice(split.i + 1)];
      steps.push({
        relations: rels,
        violating: fdText(dep, universe),
        note: `${setText(r, universe)} violates BCNF through ${fdText(dep, universe)} (${setText(split.x, universe)} is not a superkey there). Split into ${setText(r1, universe)} and ${setText(r2, universe)}.`
      });
    }
    steps.push({
      relations: rels,
      violating: null,
      note: `Every relation is in BCNF: ${rels.map((r) => setText(r, universe)).join(', ')}.`
    });
    return markLastDone(steps);
  });
}

/**
 * decompose3NF(attrs, fds) -> [{ relations:string[][], note, done }] ; synthesis from the minimal cover (lossless + dependency preserving).
 */
export function decompose3NF(attrs, fds) {
  return guard(() => {
    const universe = parseUniverse(attrs);
    const cover = minimalCover(attrs, fds);
    if (cover.error) return cover;
    const F = parseFds(cover[cover.length - 1].fds, universe);
    const steps = [{ relations: [], note: `Minimal cover: { ${cover[cover.length - 1].fds.join(', ')} }.` }];

    // group by left side
    const groups = [];
    for (const fd of F) {
      const g = groups.find((x) => sameSet(x.lhs, fd.lhs));
      if (g) g.rhs.push(fd.rhs[0]);
      else groups.push({ lhs: fd.lhs, rhs: [fd.rhs[0]] });
    }
    let rels = [];
    for (const g of groups) {
      const r = order([...g.lhs, ...g.rhs], universe);
      rels.push(r);
      steps.push({
        relations: [...rels],
        note: `Group FDs with left side ${setText(g.lhs, universe)}: relation ${setText(r, universe)}.`
      });
    }

    // drop relations contained in another
    const kept = rels.filter((r, i) => !rels.some((s, j) => j !== i && subsetOf(r, s) && (s.length > r.length || j < i)));
    if (kept.length !== rels.length) {
      rels = kept;
      steps.push({ relations: [...rels], note: 'Removed relations that are contained inside another relation.' });
    }

    // ensure a candidate key is present (lossless join)
    const keys = findKeys(universe, F);
    if (!rels.some((r) => keys.some((k) => subsetOf(k, r)))) {
      rels = [...rels, keys[0]];
      steps.push({
        relations: [...rels],
        note: `No relation contains a candidate key, so add ${setText(keys[0], universe)} to keep the join lossless.`
      });
    }

    // attributes in no FD at all must still be stored (they belong to every key)
    const covered = new Set(rels.flat());
    const missing = universe.filter((a) => !covered.has(a));
    if (missing.length) {
      rels = [...rels, keys[0]];
      steps.push({ relations: [...rels], note: `Attributes ${missing.join(', ')} are in no FD; add key relation ${setText(keys[0], universe)}.` });
    }

    steps.push({
      relations: rels,
      note: `3NF decomposition: ${rels.map((r) => setText(r, universe)).join(', ')}.`
    });
    return markLastDone(steps);
  });
}

// Exposed for views that want to show projected FDs per decomposed relation.
/** projectedFds(attrs, fds, subset) -> string[] ; FDs of F+ that hold inside `subset`. */
export function projectedFds(attrs, fds, subset) {
  return guard(() => {
    const universe = parseUniverse(attrs);
    const F = parseFds(fds, universe);
    const sub = order(parseAttrList(subset, 'Subset'), universe);
    return projectFds(sub, F, universe).map((fd) => fdText(fd, universe));
  });
}

// ---------------------------------------------------------------- 5. B+ tree

// Node shapes: leaf { leaf:true, keys:number[] } ; internal { leaf:false, keys:number[], children:Node[] }.
// order m = max children of an internal node. Max keys per node = m-1.
// Min keys: leaf ceil((m-1)/2), internal ceil(m/2)-1.
// Leaf split on overflow (m keys): left keeps ceil(m/2) keys, right gets the rest, first key of right is COPIED up.
// Internal split on overflow (m keys): key at index floor(m/2) is MOVED up.

const clone = (n) =>
  n.leaf ? { leaf: true, keys: [...n.keys] } : { leaf: false, keys: [...n.keys], children: n.children.map(clone) };

function checkOrder(order_) {
  if (!Number.isInteger(order_) || order_ < 3 || order_ > 8) fail('B+ tree order must be an integer from 3 to 8.');
}

function checkKey(k) {
  if (typeof k !== 'number' || !Number.isInteger(k)) fail('B+ tree keys must be integers.');
}

function childIndex(node, key) {
  let i = 0;
  while (i < node.keys.length && key >= node.keys[i]) i++;
  return i;
}

function insertInto(node, key, m, events) {
  if (node.leaf) {
    const at = node.keys.findIndex((k) => k > key);
    node.keys.splice(at === -1 ? node.keys.length : at, 0, key);
    events.push(`Put ${key} into leaf [${node.keys.join(', ')}].`);
    if (node.keys.length > m - 1) {
      const cut = Math.ceil(node.keys.length / 2);
      const right = { leaf: true, keys: node.keys.slice(cut) };
      node.keys = node.keys.slice(0, cut);
      events.push(`Leaf overflows: split into [${node.keys.join(', ')}] and [${right.keys.join(', ')}]; copy ${right.keys[0]} up.`);
      return { sep: right.keys[0], right };
    }
    return null;
  }
  const i = childIndex(node, key);
  const up = insertInto(node.children[i], key, m, events);
  if (!up) return null;
  node.keys.splice(i, 0, up.sep);
  node.children.splice(i + 1, 0, up.right);
  if (node.keys.length > m - 1) {
    const mid = Math.floor(node.keys.length / 2);
    const sep = node.keys[mid];
    const right = { leaf: false, keys: node.keys.slice(mid + 1), children: node.children.slice(mid + 1) };
    node.keys = node.keys.slice(0, mid);
    node.children = node.children.slice(0, mid + 1);
    events.push(`Internal node overflows: move ${sep} up, leaving [${node.keys.join(', ')}] and [${right.keys.join(', ')}].`);
    return { sep, right };
  }
  return null;
}

function hasKey(node, key) {
  let n = node;
  while (!n.leaf) n = n.children[childIndex(n, key)];
  return n.keys.includes(key);
}

function minKeys(node, m) {
  return node.leaf ? Math.ceil((m - 1) / 2) : Math.ceil(m / 2) - 1;
}

function fixUnderflow(parent, i, m, events) {
  const child = parent.children[i];
  if (child.keys.length >= minKeys(child, m)) return;
  const left = i > 0 ? parent.children[i - 1] : null;
  const right = i < parent.children.length - 1 ? parent.children[i + 1] : null;
  if (left && left.keys.length > minKeys(left, m)) {
    if (child.leaf) {
      child.keys.unshift(left.keys.pop());
      parent.keys[i - 1] = child.keys[0];
    } else {
      child.keys.unshift(parent.keys[i - 1]);
      child.children.unshift(left.children.pop());
      parent.keys[i - 1] = left.keys.pop();
    }
    events.push(`Node underflows: borrow from the left sibling; separator becomes ${parent.keys[i - 1]}.`);
  } else if (right && right.keys.length > minKeys(right, m)) {
    if (child.leaf) {
      child.keys.push(right.keys.shift());
      parent.keys[i] = right.keys[0];
    } else {
      child.keys.push(parent.keys[i]);
      child.children.push(right.children.shift());
      parent.keys[i] = right.keys.shift();
    }
    events.push(`Node underflows: borrow from the right sibling; separator becomes ${parent.keys[i]}.`);
  } else {
    const li = left ? i - 1 : i;
    const a = parent.children[li];
    const b = parent.children[li + 1];
    if (a.leaf) {
      a.keys = [...a.keys, ...b.keys];
    } else {
      a.keys = [...a.keys, parent.keys[li], ...b.keys];
      a.children = [...a.children, ...b.children];
    }
    parent.keys.splice(li, 1);
    parent.children.splice(li + 1, 1);
    events.push(`Node underflows and siblings cannot lend: merge into [${a.keys.join(', ')}].`);
  }
}

function deleteFrom(node, key, m, events) {
  if (node.leaf) {
    node.keys.splice(node.keys.indexOf(key), 1);
    events.push(`Removed ${key} from its leaf.`);
    return;
  }
  const i = childIndex(node, key);
  deleteFrom(node.children[i], key, m, events);
  fixUnderflow(node, i, m, events);
}

/** bplusRun(order, ops) -> [{ tree, op, events:string[], height, note, done }] ; order 3-8, ops = [{type:'insert'|'delete', key:int}] ; node = {leaf,keys,children?}. */
export function bplusRun(order_, ops) {
  return guard(() => {
    checkOrder(order_);
    if (!Array.isArray(ops)) fail('Operations must be a list.');
    let tree = { leaf: true, keys: [] };
    const height = (n) => (n.leaf ? 1 : 1 + height(n.children[0]));
    const steps = [
      { tree: clone(tree), op: null, events: [], height: 1, note: `Empty B+ tree of order ${order_} (max ${order_ - 1} keys per node).` }
    ];
    for (const op of ops) {
      if (!op || (op.type !== 'insert' && op.type !== 'delete')) fail('Each operation needs type "insert" or "delete".');
      checkKey(op.key);
      const next = clone(tree);
      const events = [];
      if (op.type === 'insert') {
        if (hasKey(next, op.key)) fail(`Key ${op.key} is already in the tree.`);
        const up = insertInto(next, op.key, order_, events);
        if (up) {
          tree = { leaf: false, keys: [up.sep], children: [next, up.right] };
          events.push(`Root split: new root [${up.sep}].`);
        } else {
          tree = next;
        }
      } else {
        if (!hasKey(next, op.key)) fail(`Key ${op.key} is not in the tree.`);
        deleteFrom(next, op.key, order_, events);
        tree = next;
        if (!tree.leaf && tree.keys.length === 0) {
          tree = tree.children[0];
          events.push('Root has no keys left: its only child becomes the new root.');
        }
      }
      steps.push({
        tree: clone(tree),
        op: { type: op.type, key: op.key },
        events,
        height: height(tree),
        note: `${op.type === 'insert' ? 'Insert' : 'Delete'} ${op.key}. ${events.join(' ')}`
      });
    }
    return markLastDone(steps);
  });
}

// ---------------------------------------------------------------- 6. serializability

function parseSchedule(schedule) {
  if (!Array.isArray(schedule) || schedule.length === 0) fail('Schedule must be a non-empty list of operations.');
  return schedule.map((s, i) => {
    if (typeof s === 'string') {
      const m = /^\s*([RrWw])\s*(\d+)\s*\(\s*([A-Za-z_][A-Za-z0-9_]*)\s*\)\s*$/.exec(s);
      if (!m) fail(`Operation ${i + 1} ("${s}") must look like "R1(A)" or "W2(B)".`);
      return { op: m[1].toUpperCase(), txn: Number(m[2]), item: m[3] };
    }
    if (s && typeof s === 'object' && (s.op === 'R' || s.op === 'W') && Number.isInteger(s.txn) && s.item) {
      return { op: s.op, txn: s.txn, item: String(s.item) };
    }
    return fail(`Operation ${i + 1} must be "R1(A)" text or { op, txn, item }.`);
  });
}

function findCycle(nodes, edges) {
  const adj = new Map(nodes.map((n) => [n, edges.filter((e) => e.from === n).map((e) => e.to)]));
  const state = new Map();
  const stack = [];
  let found = null;
  const dfs = (n) => {
    state.set(n, 1);
    stack.push(n);
    for (const m of adj.get(n)) {
      if (found) return;
      if (state.get(m) === 1) {
        found = [...stack.slice(stack.indexOf(m)), m];
        return;
      }
      if (!state.get(m)) dfs(m);
    }
    stack.pop();
    state.set(n, 2);
  };
  for (const n of nodes) if (!state.get(n) && !found) dfs(n);
  return found;
}

function topoOrder(nodes, edges) {
  const indeg = new Map(nodes.map((n) => [n, 0]));
  for (const e of edges) indeg.set(e.to, indeg.get(e.to) + 1);
  const out = [];
  const ready = nodes.filter((n) => indeg.get(n) === 0);
  while (ready.length) {
    ready.sort((a, b) => a - b);
    const n = ready.shift();
    out.push(n);
    for (const e of edges.filter((x) => x.from === n)) {
      indeg.set(e.to, indeg.get(e.to) - 1);
      if (indeg.get(e.to) === 0) ready.push(e.to);
    }
  }
  return out;
}

/**
 * conflictSerializability(schedule) -> [{ index, opText, nodes:number[], edges:[{from,to,item,why}], newEdges, serializable?, cycle?, serialOrder?, note, done }]
 * schedule = ['R1(A)','W2(A)',...] or [{op:'R'|'W',txn:int,item}]. Last step carries serializable (bool), cycle (txn list|null), serialOrder (txn list|null).
 */
export function conflictSerializability(schedule) {
  return guard(() => {
    const ops = parseSchedule(schedule);
    const nodes = [...new Set(ops.map((o) => o.txn))].sort((a, b) => a - b);
    const edges = [];
    const steps = [
      { index: -1, opText: null, nodes, edges: [], newEdges: [], note: `Transactions: ${nodes.map((n) => `T${n}`).join(', ')}. Add an edge Ti → Tj when an earlier operation of Ti conflicts with a later one of Tj.` }
    ];
    ops.forEach((cur, j) => {
      const newEdges = [];
      for (let i = 0; i < j; i++) {
        const p = ops[i];
        if (p.txn === cur.txn || p.item !== cur.item || (p.op === 'R' && cur.op === 'R')) continue;
        if (edges.some((e) => e.from === p.txn && e.to === cur.txn)) continue;
        const e = { from: p.txn, to: cur.txn, item: cur.item, why: `${p.op}${p.txn}(${p.item}) before ${cur.op}${cur.txn}(${cur.item})` };
        edges.push(e);
        newEdges.push(e);
      }
      const opText = `${cur.op}${cur.txn}(${cur.item})`;
      steps.push({
        index: j,
        opText,
        nodes,
        edges: edges.map((e) => ({ ...e })),
        newEdges: newEdges.map((e) => ({ ...e })),
        note: newEdges.length
          ? `${opText} conflicts: ${newEdges.map((e) => `T${e.from} → T${e.to} (${e.why})`).join('; ')}.`
          : `${opText}: no new conflict edge.`
      });
    });
    const cycle = findCycle(nodes, edges);
    const serialOrder = cycle ? null : topoOrder(nodes, edges);
    steps.push({
      index: ops.length,
      opText: null,
      nodes,
      edges: edges.map((e) => ({ ...e })),
      newEdges: [],
      serializable: !cycle,
      cycle,
      serialOrder,
      note: cycle
        ? `The precedence graph has a cycle ${cycle.map((n) => `T${n}`).join(' → ')}, so the schedule is NOT conflict serializable.`
        : `The precedence graph is acyclic, so the schedule is conflict serializable. Equivalent serial order: ${serialOrder.map((n) => `T${n}`).join(' → ')}.`
    });
    return markLastDone(steps);
  });
}

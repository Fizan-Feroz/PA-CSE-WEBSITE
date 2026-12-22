import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  nfaToDfa, minimizeDfa, regexToNfa, nfaAccepts, runPda, runTm, tapeText, cfgDerive, parseGrammar, treeYield, TM_PRESETS
} from '../src/lab/sims/automata2.js';

const last = (a) => a[a.length - 1];

test('nfaToDfa: strings ending in "ab" gives 3 DFA states (hand-worked subsets)', () => {
  const nfa = {
    states: ['q0', 'q1', 'q2'], alphabet: ['a', 'b'], start: 'q0', accept: ['q2'],
    delta: { q0: { a: ['q0', 'q1'], b: ['q0'] }, q1: { b: ['q2'] } }
  };
  const copy = JSON.stringify(nfa);
  const steps = nfaToDfa(nfa);
  assert.equal(JSON.stringify(nfa), copy, 'input not mutated');
  const { dfa } = last(steps);
  assert.equal(last(steps).done, true);
  // A={q0}, B={q0,q1}, C={q0,q2}
  assert.deepEqual(dfa.states, ['A', 'B', 'C']);
  assert.deepEqual(dfa.delta, { A: { a: 'B', b: 'A' }, B: { a: 'B', b: 'C' }, C: { a: 'B', b: 'A' } });
  assert.deepEqual(dfa.accept, ['C']);
  const ds = last(steps).dfaStates;
  assert.deepEqual(ds.map((s) => s.set), [['q0'], ['q0', 'q1'], ['q0', 'q2']]);
});

test('nfaToDfa: epsilon-closure and dead state', () => {
  // q0 -ε-> q1, q1 -a-> q2 ; accept q2
  const nfa = { states: ['q0', 'q1', 'q2'], alphabet: ['a'], start: 'q0', accept: ['q2'], delta: { q0: { ε: ['q1'] }, q1: { a: ['q2'] } } };
  const { dfa, dfaStates } = last(nfaToDfa(nfa));
  assert.deepEqual(dfaStates[0].set, ['q0', 'q1']);
  assert.equal(dfa.states.length, 3); // {q0,q1}, {q2}, ∅
  assert.ok(dfa.states.includes('∅'));
  assert.equal(dfa.delta['∅'].a, '∅');
});

test('nfaToDfa: bad input returns {error}', () => {
  assert.ok(nfaToDfa({}).error);
  assert.ok(nfaToDfa(null).error);
  assert.ok(nfaToDfa({ states: ['q'], alphabet: ['a'], start: 'z', accept: [], delta: {} }).error);
});

test('minimizeDfa: Hopcroft-Ullman example merges a≡e, b≡h (d unreachable, dropped)', () => {
  const dfa = {
    states: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], alphabet: ['0', '1'], start: 'a', accept: ['c'],
    delta: {
      a: { 0: 'b', 1: 'f' }, b: { 0: 'g', 1: 'c' }, c: { 0: 'a', 1: 'c' }, d: { 0: 'c', 1: 'g' },
      e: { 0: 'h', 1: 'f' }, f: { 0: 'c', 1: 'g' }, g: { 0: 'g', 1: 'e' }, h: { 0: 'g', 1: 'c' }
    }
  };
  const steps = minimizeDfa(dfa);
  const end = last(steps);
  assert.equal(end.done, true);
  // d is unreachable from a? a->b,f ; b->g,c ; f->c,g ; g->e ; so d is unreachable and dropped
  assert.deepEqual(end.removed, ['d']);
  const groups = end.groups.map((g) => g.join('')).sort();
  assert.deepEqual(groups, ['ae', 'bh', 'c', 'f', 'g']);
  assert.equal(end.dfa.states.length, 5);
  assert.equal(end.dfa.start, 'a,e');
  assert.deepEqual(end.dfa.accept, ['c']);
  assert.equal(end.dfa.delta['a,e'][0], 'b,h');
});

test('minimizeDfa: already minimal, and incomplete DFA error', () => {
  const dfa = { states: ['p', 'q'], alphabet: ['a'], start: 'p', accept: ['q'], delta: { p: { a: 'q' }, q: { a: 'p' } } };
  assert.equal(last(minimizeDfa(dfa)).dfa.states.length, 2);
  assert.ok(minimizeDfa({ ...dfa, delta: { p: { a: 'q' } } }).error);
});

test('regexToNfa: Thompson sizes and language', () => {
  const union = last(regexToNfa('a|b')).nfa;
  assert.equal(union.states.length, 6); // 2 + 2 + new start/end
  const star = last(regexToNfa('a*')).nfa;
  assert.equal(star.states.length, 4);
  const cat = last(regexToNfa('ab')).nfa;
  assert.equal(cat.states.length, 4);
  const re = last(regexToNfa('(a|b)*abb')).nfa; // textbook (a|b)*abb
  for (const s of ['abb', 'aabb', 'babb', 'ababb']) assert.equal(nfaAccepts(re, s), true, s);
  for (const s of ['', 'ab', 'abba', 'bb']) assert.equal(nfaAccepts(re, s), false, s);
  const plus = last(regexToNfa('a+b?')).nfa;
  assert.equal(nfaAccepts(plus, 'aaab'), true);
  assert.equal(nfaAccepts(plus, 'b'), false);
});

test('regexToNfa: errors', () => {
  for (const bad of ['', '(a', 'a)', '*a', 'a||b', 'a|']) assert.ok(regexToNfa(bad).error, bad);
});

const pdaFinal = {
  states: ['q0', 'q1', 'q2'], start: 'q0', startStack: 'Z', accept: ['q2'], mode: 'final',
  transitions: [
    { from: 'q0', read: 'a', pop: 'Z', to: 'q0', push: 'AZ' },
    { from: 'q0', read: 'a', pop: 'A', to: 'q0', push: 'AA' },
    { from: 'q0', read: 'b', pop: 'A', to: 'q1', push: '' },
    { from: 'q1', read: 'b', pop: 'A', to: 'q1', push: '' },
    { from: 'q1', read: '', pop: 'Z', to: 'q2', push: 'Z' }
  ]
};

test('runPda: a^n b^n by final state, stack trace for aabb', () => {
  const steps = runPda(pdaFinal, 'aabb');
  const stacks = steps.map((s) => s.stack.join(''));
  assert.deepEqual(stacks, ['Z', 'AZ', 'AAZ', 'AZ', 'Z', 'Z']);
  assert.equal(last(steps).accepted, true);
  assert.equal(last(steps).state, 'q2');
  assert.equal(runPda(pdaFinal, '', {}).at(-1).accepted, false); // q0 only, not final
  for (const s of ['aab', 'abb', 'ba', 'aabbb']) assert.equal(last(runPda(pdaFinal, s)).accepted, false, s);
});

test('runPda: empty-stack acceptance and errors', () => {
  const empty = {
    states: ['q0', 'q1'], start: 'q0', startStack: 'Z', mode: 'empty', accept: [],
    transitions: [
      { from: 'q0', read: 'a', pop: 'Z', to: 'q0', push: 'AZ' },
      { from: 'q0', read: 'a', pop: 'A', to: 'q0', push: 'AA' },
      { from: 'q0', read: 'b', pop: 'A', to: 'q1', push: '' },
      { from: 'q1', read: 'b', pop: 'A', to: 'q1', push: '' },
      { from: 'q1', read: '', pop: 'Z', to: 'q1', push: '' }
    ]
  };
  assert.equal(last(runPda(empty, 'aabb')).accepted, true);
  assert.equal(last(runPda(empty, 'aab')).accepted, false);
  assert.ok(runPda(null, 'a').error);
  assert.ok(runPda({ ...empty, mode: 'x' }, 'a').error);
});

test('runTm: a^n b^n accepts aabb, rejects aab, abb, and accepts empty', () => {
  const ok = runTm('anbn', 'aabb');
  assert.equal(last(ok).accepted, true);
  assert.equal(tapeText(ok[0]), 'aabb');
  assert.equal(tapeText(last(ok)), 'XXYY');
  assert.equal(last(runTm('anbn', 'aab')).accepted, false);
  assert.equal(last(runTm('anbn', 'abb')).accepted, false);
  assert.equal(last(runTm('anbn', 'ba')).accepted, false);
  assert.equal(last(runTm('anbn', '')).accepted, true);
  assert.equal(last(runTm('anbn', 'ab')).halted, true);
});

test('runTm: binary increment 1011 -> 1100, 111 -> 1000, 0 -> 1', () => {
  const cases = [['1011', '1100'], ['111', '1000'], ['0', '1'], ['100', '101']];
  for (const [inp, out] of cases) {
    const steps = runTm('binaryIncrement', inp);
    assert.equal(last(steps).accepted, true, inp);
    assert.equal(tapeText(last(steps)), out, inp);
  }
});

test('runTm: errors and step limit', () => {
  assert.ok(runTm('nope', '1').error);
  assert.ok(runTm('anbn', 'a_b').error);
  const loop = { start: 's', accept: [], blank: '_', transitions: [{ from: 's', read: '_', to: 's', write: '_', move: 'R' }] };
  const steps = runTm(loop, '', 20);
  assert.equal(last(steps).halted, true);
  assert.equal(last(steps).accepted, false);
  assert.ok(TM_PRESETS.anbn.transitions.length > 0);
});

test('cfgDerive: S -> aSb | ε leftmost for aabb (textbook)', () => {
  const g = 'S -> aSb | ε';
  const steps = cfgDerive(g, 'aabb', 'leftmost');
  assert.deepEqual(steps.map((s) => s.form), ['S', 'aSb', 'aaSbb', 'aabb']);
  assert.equal(treeYield(last(steps).tree), 'aabb');
  assert.equal(last(steps).tree.symbol, 'S');
  assert.equal(last(steps).done, true);
  assert.ok(cfgDerive(g, 'aab').error);
  assert.deepEqual(cfgDerive(g, '').map((s) => s.form), ['S', 'ε']);
});

test('cfgDerive: expression grammar, leftmost vs rightmost differ, same tree yield', () => {
  // E -> E+T | T ; T -> T*F | F ; F -> (E) | i  (Aho/Sethi/Ullman); derive i+i*i
  const g = parseGrammar('E -> E+T | T\nT -> T*F | F\nF -> (E) | i');
  const lm = cfgDerive(g, 'i+i*i', 'leftmost');
  const rm = cfgDerive(g, 'i+i*i', 'rightmost');
  assert.deepEqual(lm.map((s) => s.form), ['E', 'E+T', 'T+T', 'F+T', 'i+T', 'i+T*F', 'i+F*F', 'i+i*F', 'i+i*i']);
  assert.deepEqual(rm.map((s) => s.form), ['E', 'E+T', 'E+T*F', 'E+T*i', 'E+F*i', 'E+i*i', 'T+i*i', 'F+i*i', 'i+i*i']);
  assert.equal(treeYield(last(lm).tree), 'i+i*i');
  assert.equal(treeYield(last(rm).tree), 'i+i*i');
  assert.deepEqual(last(lm).tree, last(rm).tree, 'same unique parse tree');
});

test('parseGrammar: errors', () => {
  assert.ok(parseGrammar('').error);
  assert.ok(parseGrammar('s -> a').error);
  assert.ok(cfgDerive(null, 'a').error);
  assert.ok(cfgDerive('S -> a', 'a', 'sideways').error);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  caesar, vigenere, playfairSquare, playfairDigraphs, playfair, hill2,
  modPow, rsaKeygen, rsaEncrypt, rsaDecrypt, diffieHellman, sdes, sdesKeys, modInverse, gcd,
} from '../src/lab/sims/crypto.js';

const last = (a) => a[a.length - 1];

test('caesar: ATTACKATDAWN shift 3 -> DWWDFNDWGDZQ and back', () => {
  const enc = caesar('Attack at dawn', 3);
  assert.equal(last(enc).result, 'DWWDFNDWGDZQ');
  assert.equal(last(enc).done, true);
  assert.equal(last(caesar('DWWDFNDWGDZQ', 3, true)).result, 'ATTACKATDAWN');
  assert.equal(last(caesar('XYZ', -3)).result, 'UVW');
  assert.ok(caesar('', 3).error);
  assert.ok(caesar('abc', 1.5).error);
});

test('vigenere: Wikipedia ATTACKATDAWN / LEMON -> LXFOPVEFRNHR', () => {
  const enc = vigenere('ATTACKATDAWN', 'LEMON');
  assert.equal(last(enc).result, 'LXFOPVEFRNHR');
  assert.equal(enc[0].keyChar, 'L');
  assert.equal(last(vigenere('LXFOPVEFRNHR', 'LEMON', true)).result, 'ATTACKATDAWN');
  assert.ok(vigenere('abc', '123').error);
});

test('playfair: Wikipedia key MONARCHY, INSTRUMENTS -> GATLMZCLRQTX', () => {
  assert.deepEqual(playfairSquare('monarchy').map((r) => r.join('')), ['MONAR', 'CHYBD', 'EFGIK', 'LPQST', 'UVWXZ']);
  assert.deepEqual(playfairDigraphs('instruments'), ['IN', 'ST', 'RU', 'ME', 'NT', 'SX']);
  assert.deepEqual(playfairDigraphs('balloon'), ['BA', 'LX', 'LO', 'ON']);
  // Wikipedia pads with Z: INSTRUMENTSZ -> GATLMZCLRQTX; our default X pad gives SX -> XA (same column wraps)
  assert.equal(last(playfair('instrumentsz', 'monarchy')).result, 'GATLMZCLRQTX');
  assert.equal(last(playfair('instruments', 'monarchy')).result, 'GATLMZCLRQXA');
  assert.equal(last(playfair('GATLMZCLRQTX', 'monarchy', true)).result, 'INSTRUMENTSZ');
  assert.ok(playfair('abc', '').error);
  assert.ok(playfair('abc', 'key', true).error);
});

test('hill2: HELP with key [[3,3],[2,5]] -> HIAT (textbook), decrypt round-trips', () => {
  const key = [[3, 3], [2, 5]];
  const enc = hill2('HELP', key);
  assert.equal(last(enc).result, 'HIAT');
  assert.equal(enc.length, 2);
  assert.equal(last(hill2('HIAT', key, true)).result, 'HELP');
  assert.ok(hill2('HELP', [[2, 4], [1, 2]]).error, 'singular key rejected');
  assert.ok(hill2('HELP', [[1, 2, 3], [4, 5, 6]]).error);
});

test('number helpers: modInverse and gcd', () => {
  assert.equal(modInverse(17, 3120), 2753);
  assert.equal(modInverse(2, 4), null);
  assert.equal(gcd(48, 18), 6);
});

test('rsa: p=61 q=53 e=17 -> n=3233 phi=3120 d=2753; m=65 -> c=2790 (Wikipedia)', () => {
  const k = last(rsaKeygen(61, 53, 17));
  assert.equal(k.n, 3233);
  assert.equal(k.phi, 3120);
  assert.equal(k.d, 2753);
  assert.deepEqual(k.publicKey, { e: 17, n: 3233 });
  assert.equal(last(rsaEncrypt(65, 17, 3233)).result, 2790);
  assert.equal(last(rsaDecrypt(2790, 2753, 3233)).result, 65);
  assert.ok(rsaKeygen(60, 53, 17).error);
  assert.ok(rsaKeygen(61, 53, 12).error, 'e not coprime to phi');
  assert.ok(rsaEncrypt(3233, 17, 3233).error);
});

test('modPow: square-and-multiply 5^13 mod 23 = 21 with bit trace', () => {
  const s = modPow(5, 13, 23);
  // 13 = 1101b; 5^13 = 1220703125; mod 23 = 21; trace 1->5->(25%23=2)*5=10->100%23=8->64%23=18*5=90%23=21
  assert.equal(s[0].bits, '1101');
  assert.equal(last(s).result, 21);
  assert.deepEqual(s.slice(1).map((x) => x.result), [5, 10, 8, 21]);
  assert.equal(last(modPow(7, 0, 13)).result, 1);
  assert.ok(modPow(2, -1, 5).error);
});

test('diffie-hellman: p=23 g=5 a=6 b=15 -> A=8 B=19 secret=2 (textbook)', () => {
  const f = last(diffieHellman(23, 5, 6, 15));
  assert.equal(f.A, 8);
  assert.equal(f.B, 19);
  assert.equal(f.sharedA, 2);
  assert.equal(f.sharedB, 2);
  assert.equal(f.match, true);
  assert.ok(diffieHellman(24, 5, 6, 15).error);
  assert.ok(diffieHellman(23, 30, 6, 15).error);
});

test('s-des: key 1010000010 gives K1=10100100 K2=01000011 (Stallings)', () => {
  const k = sdesKeys('1010000010');
  assert.equal(k.k1, '10100100');
  assert.equal(k.k2, '01000011');
  assert.ok(sdesKeys('101').error);
});

test('s-des: Stallings plaintext 01110010 -> ciphertext 01110111, decrypts back', () => {
  const enc = sdes('01110010', '1010000010');
  assert.equal(enc[1].stage, 'IP');
  assert.equal(last(enc).bits, '01110111');
  assert.equal(last(sdes('01110111', '1010000010', true)).bits, '01110010');
  assert.ok(sdes('0111', '1010000010').error);
});

test('purity: inputs are not mutated', () => {
  const key = [[3, 3], [2, 5]];
  hill2('HELP', key);
  assert.deepEqual(key, [[3, 3], [2, 5]]);
});

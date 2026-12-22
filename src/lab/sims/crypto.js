// Pure step-by-step Cryptography engines (VTU BCS703). EDUCATIONAL ONLY: toy
// ciphers and tiny numbers, never use any of this to protect real data.
// Stepwise functions return [{ ...state, note, done }] and never mutate input.
// Bad input returns { error: 'text' } instead of throwing.

const A = 65;
const bad = (error) => ({ error });
const mod = (a, m) => ((a % m) + m) % m;
const isInt = (n) => typeof n === 'number' && Number.isInteger(n);
const finish = (steps) => steps.map((s, i) => ({ ...s, done: i === steps.length - 1 }));
const letters = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z]/g, '');
const chr = (n) => String.fromCharCode(A + n);

/** gcd(a, b) -> number */
export function gcd(a, b) {
  a = Math.abs(a); b = Math.abs(b);
  while (b) [a, b] = [b, a % b];
  return a;
}

/** modInverse(a, m) -> number | null (extended Euclid) */
export function modInverse(a, m) {
  let [r0, r1, t0, t1] = [m, mod(a, m), 0, 1];
  while (r1) {
    const q = Math.floor(r0 / r1);
    [r0, r1] = [r1, r0 - q * r1];
    [t0, t1] = [t1, t0 - q * t1];
  }
  return r0 === 1 ? mod(t0, m) : null;
}

/** isPrime(n) -> boolean */
export function isPrime(n) {
  if (!isInt(n) || n < 2) return false;
  for (let i = 2; i * i <= n; i++) if (n % i === 0) return false;
  return true;
}

// ---------------------------------------------------------------- Caesar
/** caesar(text: string, shift: integer, decrypt?: boolean) -> steps [{index, input, output, shift, result, note, done}] | {error} */
export function caesar(text, shift, decrypt = false) {
  if (!isInt(shift)) return bad('Shift must be an integer.');
  const s = letters(text);
  if (!s) return bad('Enter at least one letter A-Z.');
  const k = mod(decrypt ? -shift : shift, 26);
  let result = '';
  const steps = [];
  for (let i = 0; i < s.length; i++) {
    const x = s.charCodeAt(i) - A;
    const y = (x + k) % 26;
    result += chr(y);
    steps.push({
      index: i, input: s[i], output: chr(y), shift: k, result,
      note: `${s[i]} = ${x}; (${x} ${decrypt ? '-' : '+'} ${mod(shift, 26)}) mod 26 = ${y} = ${chr(y)}.`,
    });
  }
  return finish(steps);
}

// -------------------------------------------------------------- Vigenere
/** vigenere(text: string, key: string, decrypt?: boolean) -> steps [{index, input, keyChar, output, result, note, done}] | {error} */
export function vigenere(text, key, decrypt = false) {
  const s = letters(text);
  const k = letters(key);
  if (!s) return bad('Enter at least one letter A-Z.');
  if (!k) return bad('Key must contain at least one letter A-Z.');
  let result = '';
  const steps = [];
  for (let i = 0; i < s.length; i++) {
    const x = s.charCodeAt(i) - A;
    const kc = k[i % k.length];
    const kv = kc.charCodeAt(0) - A;
    const y = mod(decrypt ? x - kv : x + kv, 26);
    result += chr(y);
    steps.push({
      index: i, input: s[i], keyChar: kc, output: chr(y), result,
      note: `${s[i]}=${x}, key ${kc}=${kv}; (${x} ${decrypt ? '-' : '+'} ${kv}) mod 26 = ${y} = ${chr(y)}.`,
    });
  }
  return finish(steps);
}

// -------------------------------------------------------------- Playfair
/** playfairSquare(key: string) -> string[5][5] of letters (I/J merged) | {error} */
export function playfairSquare(key) {
  const k = letters(key).replace(/J/g, 'I');
  if (!k) return bad('Key must contain at least one letter A-Z.');
  const seen = [];
  for (const c of k + 'ABCDEFGHIKLMNOPQRSTUVWXYZ') if (!seen.includes(c)) seen.push(c);
  return Array.from({ length: 5 }, (_, r) => seen.slice(r * 5, r * 5 + 5));
}

/** playfairDigraphs(text: string) -> string[] of 2-letter pairs (J->I, doubles split with X, odd end padded with X) */
export function playfairDigraphs(text) {
  const s = letters(text).replace(/J/g, 'I');
  const pairs = [];
  for (let i = 0; i < s.length;) {
    const a = s[i];
    const b = s[i + 1];
    if (b === undefined) { pairs.push(a + 'X'); i += 1; }
    else if (a === b) { pairs.push(a + 'X'); i += 1; }
    else { pairs.push(a + b); i += 2; }
  }
  return pairs;
}

/** playfair(text: string, key: string, decrypt?: boolean) -> steps [{square, pair, rule, output, result, note, done}] | {error} */
export function playfair(text, key, decrypt = false) {
  const square = playfairSquare(key);
  if (square.error) return square;
  if (!letters(text)) return bad('Enter at least one letter A-Z.');
  const pairs = decrypt ? (letters(text).replace(/J/g, 'I').match(/../g) ?? []) : playfairDigraphs(text);
  if (decrypt && letters(text).length % 2) return bad('Ciphertext must have an even number of letters.');
  const pos = {};
  square.forEach((row, r) => row.forEach((c, cc) => { pos[c] = [r, cc]; }));
  const d = decrypt ? -1 : 1;
  let result = '';
  const steps = [];
  for (const pair of pairs) {
    const [r1, c1] = pos[pair[0]];
    const [r2, c2] = pos[pair[1]];
    let o1, o2, rule;
    if (r1 === r2) {
      rule = 'same row';
      o1 = square[r1][mod(c1 + d, 5)]; o2 = square[r2][mod(c2 + d, 5)];
    } else if (c1 === c2) {
      rule = 'same column';
      o1 = square[mod(r1 + d, 5)][c1]; o2 = square[mod(r2 + d, 5)][c2];
    } else {
      rule = 'rectangle';
      o1 = square[r1][c2]; o2 = square[r2][c1];
    }
    const output = o1 + o2;
    result += output;
    steps.push({
      square, pair, rule, output, result,
      note: `${pair}: ${rule}${rule === 'rectangle' ? ' (swap columns)' : ` (take letter ${decrypt ? 'left/above' : 'right/below'})`} -> ${output}.`,
    });
  }
  return finish(steps);
}

// ------------------------------------------------------------------ Hill
/** hill2(text: string, key: [[a,b],[c,d]], decrypt?: boolean) -> steps [{pair, vector, output, result, key, note, done}] | {error} */
export function hill2(text, key, decrypt = false) {
  if (!Array.isArray(key) || key.length !== 2 || key.some((r) => !Array.isArray(r) || r.length !== 2 || !r.every(isInt))) {
    return bad('Key must be a 2x2 matrix of integers.');
  }
  const s = letters(text);
  if (!s) return bad('Enter at least one letter A-Z.');
  const [[a, b], [c, d]] = key.map((r) => r.map((x) => mod(x, 26)));
  const det = mod(a * d - b * c, 26);
  const inv = modInverse(det, 26);
  if (inv === null) return bad(`Key is not invertible mod 26 (det = ${det}, gcd(det, 26) = ${gcd(det, 26)}).`);
  let m = [[a, b], [c, d]];
  if (decrypt) m = [[mod(d * inv, 26), mod(-b * inv, 26)], [mod(-c * inv, 26), mod(a * inv, 26)]];
  const padded = s.length % 2 ? s + 'X' : s;
  let result = '';
  const steps = [];
  for (let i = 0; i < padded.length; i += 2) {
    const v = [padded.charCodeAt(i) - A, padded.charCodeAt(i + 1) - A];
    const o = [mod(m[0][0] * v[0] + m[0][1] * v[1], 26), mod(m[1][0] * v[0] + m[1][1] * v[1], 26)];
    const output = chr(o[0]) + chr(o[1]);
    result += output;
    steps.push({
      pair: padded.slice(i, i + 2), vector: v, output, result, key: m,
      note: `${padded.slice(i, i + 2)} = [${v}]; K x v = [${m[0][0]}*${v[0]}+${m[0][1]}*${v[1]}, ${m[1][0]}*${v[0]}+${m[1][1]}*${v[1]}] mod 26 = [${o}] = ${output}.`,
    });
  }
  return finish(steps);
}

// ------------------------------------------------------------------- RSA
/** modPow(base: int, exp: int >= 0, modulus: int >= 2) -> steps [{bit, exp bits, square, multiplied, result, note, done}] | {error} (square-and-multiply, MSB first) */
export function modPow(base, exp, modulus) {
  if (![base, exp, modulus].every(isInt) || base < 0 || exp < 0 || modulus < 2) {
    return bad('base and exp must be integers >= 0 and modulus an integer >= 2.');
  }
  const bits = exp.toString(2);
  let r = 1;
  const steps = [{ bit: null, bits, index: -1, result: r, multiplied: false, note: `Write exp ${exp} in binary: ${bits}. Start with result = 1.` }];
  for (let i = 0; i < bits.length; i++) {
    const sq = (r * r) % modulus;
    let note = `bit ${bits[i]}: square ${r}^2 mod ${modulus} = ${sq}`;
    r = sq;
    const multiplied = bits[i] === '1';
    if (multiplied) {
      const prod = (r * (base % modulus)) % modulus;
      note += `; bit is 1 so multiply by ${base}: ${r} x ${base} mod ${modulus} = ${prod}`;
      r = prod;
    }
    steps.push({ bit: Number(bits[i]), bits, index: i, result: r, multiplied, note: note + '.' });
  }
  return finish(steps);
}

/** rsaKeygen(p: prime, q: prime, e: int) -> steps [{p,q,n,phi,e,d,note,done}] (last step has public {e,n} and private {d,n}) | {error}; small primes only (educational) */
export function rsaKeygen(p, q, e) {
  if (!isInt(p) || !isInt(q) || !isInt(e)) return bad('p, q and e must be integers.');
  if (!isPrime(p) || !isPrime(q)) return bad('p and q must both be prime.');
  if (p === q) return bad('p and q must be different primes.');
  if (p > 1000 || q > 1000) return bad('Use primes up to 1000 (educational sizes only).');
  const n = p * q;
  const phi = (p - 1) * (q - 1);
  if (e <= 1 || e >= phi || gcd(e, phi) !== 1) return bad(`e must satisfy 1 < e < ${phi} and gcd(e, ${phi}) = 1.`);
  const d = modInverse(e, phi);
  return finish([
    { p, q, note: `Pick primes p = ${p}, q = ${q}.` },
    { p, q, n, note: `n = p x q = ${n}.` },
    { p, q, n, phi, note: `phi(n) = (p-1)(q-1) = ${phi}.` },
    { p, q, n, phi, e, note: `Choose e = ${e}; gcd(e, phi) = 1 so it is valid.` },
    { p, q, n, phi, e, d, publicKey: { e, n }, privateKey: { d, n }, note: `d = e^-1 mod phi = ${d} (check: ${e} x ${d} mod ${phi} = ${(e * d) % phi}). Public (${e}, ${n}), private (${d}, ${n}). Educational only.` },
  ]);
}

/** rsaEncrypt(m: int, e: int, n: int) -> modPow steps (last .result is ciphertext) | {error} */
export function rsaEncrypt(m, e, n) {
  if (!isInt(m) || m < 0 || m >= n) return bad('Message must be an integer with 0 <= m < n.');
  return modPow(m, e, n);
}

/** rsaDecrypt(c: int, d: int, n: int) -> modPow steps (last .result is plaintext) | {error} */
export function rsaDecrypt(c, d, n) {
  if (!isInt(c) || c < 0 || c >= n) return bad('Ciphertext must be an integer with 0 <= c < n.');
  return modPow(c, d, n);
}

// ----------------------------------------------------------- Diffie-Hellman
/** diffieHellman(p: prime, g: int, a: int, b: int) -> steps [{p,g,a,b,A,B,sharedA,sharedB,note,done}] | {error} */
export function diffieHellman(p, g, a, b) {
  if (![p, g, a, b].every(isInt)) return bad('p, g, a and b must be integers.');
  if (!isPrime(p) || p > 100000) return bad('p must be a prime up to 100000.');
  if (g < 2 || g >= p) return bad('g must satisfy 2 <= g < p.');
  if (a < 1 || a >= p - 1 || b < 1 || b >= p - 1) return bad('Secrets a and b must satisfy 1 <= x < p-1.');
  const pw = (x, y) => Number(BigInt(x) ** BigInt(y) % BigInt(p));
  const A_ = pw(g, a);
  const B_ = pw(g, b);
  const sA = pw(B_, a);
  const sB = pw(A_, b);
  return finish([
    { p, g, note: `Public parameters: prime p = ${p}, generator g = ${g}.` },
    { p, g, a, b, note: `Alice picks secret a = ${a}; Bob picks secret b = ${b} (never sent).` },
    { p, g, a, b, A: A_, B: B_, note: `Alice sends A = g^a mod p = ${g}^${a} mod ${p} = ${A_}; Bob sends B = g^b mod p = ${B_}.` },
    { p, g, a, b, A: A_, B: B_, sharedA: sA, sharedB: sB, match: sA === sB, note: `Alice: B^a mod p = ${sA}. Bob: A^b mod p = ${sB}. ${sA === sB ? 'Both get the same shared secret.' : 'Mismatch (should not happen).'}` },
  ]);
}

// ------------------------------------------------------------------ S-DES
const P10 = [3, 5, 2, 7, 4, 10, 1, 9, 8, 6];
const P8 = [6, 3, 7, 4, 8, 5, 10, 9];
const IP = [2, 6, 3, 1, 4, 8, 5, 7];
const IPI = [4, 1, 3, 5, 7, 2, 8, 6];
const EP = [4, 1, 2, 3, 2, 3, 4, 1];
const P4 = [2, 4, 3, 1];
const S0 = [[1, 0, 3, 2], [3, 2, 1, 0], [0, 2, 1, 3], [3, 1, 3, 2]];
const S1 = [[0, 1, 2, 3], [2, 0, 1, 3], [3, 0, 1, 0], [2, 1, 0, 3]];
const perm = (bits, table) => table.map((i) => bits[i - 1]).join('');
const xor = (a, b) => [...a].map((c, i) => (c === b[i] ? '0' : '1')).join('');
const rotl = (s, n) => s.slice(n) + s.slice(0, n);
const sbox = (box, b) => box[parseInt(b[0] + b[3], 2)][parseInt(b[1] + b[2], 2)].toString(2).padStart(2, '0');

function sdesFk(bits, k) {
  const l = bits.slice(0, 4);
  const r = bits.slice(4);
  const ep = perm(r, EP);
  const x = xor(ep, k);
  const s = sbox(S0, x.slice(0, 4)) + sbox(S1, x.slice(4));
  const p4 = perm(s, P4);
  const nl = xor(l, p4);
  return { l, r, ep, x, s, p4, out: nl + r };
}

/** sdesKeys(key: 10-bit string) -> {k1, k2, steps} | {error} (steps = key schedule note list) */
export function sdesKeys(key) {
  if (!/^[01]{10}$/.test(String(key))) return bad('Key must be exactly 10 bits (0/1).');
  const p10 = perm(key, P10);
  const l1 = rotl(p10.slice(0, 5), 1), r1 = rotl(p10.slice(5), 1);
  const k1 = perm(l1 + r1, P8);
  const l2 = rotl(l1, 2), r2 = rotl(r1, 2);
  const k2 = perm(l2 + r2, P8);
  return { k1, k2, p10, steps: [`P10(${key}) = ${p10}`, `LS-1 -> ${l1} ${r1}; P8 -> K1 = ${k1}`, `LS-2 -> ${l2} ${r2}; P8 -> K2 = ${k2}`] };
}

/** sdes(block: 8-bit string, key: 10-bit string, decrypt?: boolean) -> steps [{stage, bits, note, done}] (last .bits is the result) | {error}; educational toy cipher */
export function sdes(block, key, decrypt = false) {
  if (!/^[01]{8}$/.test(String(block))) return bad('Block must be exactly 8 bits (0/1).');
  const ks = sdesKeys(key);
  if (ks.error) return ks;
  const [first, second] = decrypt ? [ks.k2, ks.k1] : [ks.k1, ks.k2];
  const steps = [
    { stage: 'keys', bits: block, k1: ks.k1, k2: ks.k2, note: `Key schedule: ${ks.steps.join('; ')}. ${decrypt ? 'Decrypting, so K2 is used first.' : ''}`.trim() },
  ];
  const ip = perm(block, IP);
  steps.push({ stage: 'IP', bits: ip, note: `Initial permutation IP(${block}) = ${ip}.` });
  const f1 = sdesFk(ip, first);
  steps.push({ stage: 'round1', bits: f1.out, ...f1, note: `Round 1 with ${decrypt ? 'K2' : 'K1'} = ${first}: E/P(R) = ${f1.ep}, XOR key = ${f1.x}, S-boxes = ${f1.s}, P4 = ${f1.p4}, L XOR P4 = ${f1.out.slice(0, 4)}.` });
  const sw = f1.out.slice(4) + f1.out.slice(0, 4);
  steps.push({ stage: 'swap', bits: sw, note: `Swap halves: ${sw}.` });
  const f2 = sdesFk(sw, second);
  steps.push({ stage: 'round2', bits: f2.out, ...f2, note: `Round 2 with ${decrypt ? 'K1' : 'K2'} = ${second}: E/P(R) = ${f2.ep}, XOR key = ${f2.x}, S-boxes = ${f2.s}, P4 = ${f2.p4}, L XOR P4 = ${f2.out.slice(0, 4)}.` });
  const out = perm(f2.out, IPI);
  steps.push({ stage: 'IP-1', bits: out, note: `Inverse permutation gives ${decrypt ? 'plaintext' : 'ciphertext'} ${out}.` });
  return finish(steps);
}

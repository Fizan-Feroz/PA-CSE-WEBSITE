import React, { useState } from 'react';
import { useSimForm, useSimInput } from './simInputs.js';
import { AlertTriangle, KeyRound, ShieldAlert } from 'lucide-react';
import StepPlayer from '../StepPlayer.jsx';
import {
  caesar, diffieHellman, hill2, modPow, playfair, rsaDecrypt, rsaEncrypt, rsaKeygen, sdes, vigenere
} from './crypto.js';

const CARD = 'rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] shadow-print p-4';
const WELL = 'rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] p-3';
const BTN = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] border-2 border-[#111111] shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-40 disabled:cursor-default';
const INPUT = 'w-full rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] px-2.5 py-1.5 font-mono text-xs outline-none focus:bg-white';
const LABEL = 'block font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69] mb-1';

const FEATURES = [
  { id: 'caesar', label: 'Caesar', hint: 'Shift every letter by a fixed amount mod 26.' },
  { id: 'vigenere', label: 'Vigenere', hint: 'Repeating-key polyalphabetic shift.' },
  { id: 'playfair', label: 'Playfair', hint: '5x5 key square, encrypts letter pairs.' },
  { id: 'hill', label: 'Hill 2x2', hint: 'Matrix multiplication mod 26 on letter pairs.' },
  { id: 'rsa', label: 'RSA', hint: 'Key generation and square-and-multiply.' },
  { id: 'dh', label: 'Diffie-Hellman', hint: 'Two parties agree on a shared secret.' },
  { id: 'sdes', label: 'S-DES', hint: 'Simplified DES on an 8-bit block.' }
];

const PRESETS = {
  caesar: [
    { label: 'Classic (shift 3)', text: 'ATTACK AT DAWN', shift: '3', dec: false },
    { label: 'Decrypt DWWDFN', text: 'DWWDFN', shift: '3', dec: true },
    { label: 'ROT13', text: 'HELLO WORLD', shift: '13', dec: false }
  ],
  vigenere: [
    { label: 'LEMON', text: 'ATTACKATDAWN', key: 'LEMON', dec: false },
    { label: 'Decrypt LXFOPVEFRNHR', text: 'LXFOPVEFRNHR', key: 'LEMON', dec: true },
    { label: 'KEY', text: 'HELLO', key: 'KEY', dec: false }
  ],
  playfair: [
    { label: 'MONARCHY', text: 'INSTRUMENTS', key: 'MONARCHY', dec: false },
    { label: 'Double letters', text: 'BALLOON', key: 'PLAYFAIR EXAMPLE', dec: false },
    { label: 'Decrypt', text: 'GATLMZCLRQXA', key: 'MONARCHY', dec: true }
  ],
  hill: [
    { label: 'Key [[3,3],[2,5]]', text: 'HELP', key: ['3', '3', '2', '5'], dec: false },
    { label: 'Decrypt HIAT', text: 'HIAT', key: ['3', '3', '2', '5'], dec: true },
    { label: 'Not invertible', text: 'TEST', key: ['2', '4', '6', '8'], dec: false }
  ],
  rsa: [
    { label: 'p=61 q=53 e=17', p: '61', q: '53', e: '17', m: '65', d: '2753', n: '3233', c: '2790' },
    { label: 'p=3 q=11 e=7', p: '3', q: '11', e: '7', m: '5', d: '3', n: '33', c: '14' },
    { label: 'Bad: p not prime', p: '15', q: '11', e: '7', m: '5', d: '3', n: '33', c: '14' }
  ],
  dh: [
    { label: 'p=23 g=5', p: '23', g: '5', a: '6', b: '15' },
    { label: 'p=97 g=5', p: '97', g: '5', a: '36', b: '58' },
    { label: 'Bad: g too big', p: '23', g: '30', a: '6', b: '15' }
  ],
  sdes: [
    { label: 'Textbook', block: '10111101', key: '1010000010', dec: false },
    { label: 'Decrypt it back', block: '00010001', key: '1010000010', dec: true },
    { label: 'Bad: 7-bit block', block: '1011110', key: '1010000010', dec: false }
  ]
};

const ENC_NOTE = 'Educational toy ciphers only. Never use these to protect real data.';

function Field({ label, value, onChange, hint, mono = true, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className={LABEL}>{label}</span>
      <input className={`${INPUT} ${mono ? '' : 'font-body'}`} value={value} onChange={(e) => onChange(e.target.value)} spellCheck={false} />
      {hint ? <span className="block mt-1 text-[11px] text-[#111111]/70">{hint}</span> : null}
    </label>
  );
}

function ModeToggle({ dec, setDec }) {
  return (
    <div className="flex gap-2" role="group" aria-label="Direction">
      {[['Encrypt', false], ['Decrypt', true]].map(([label, v]) => (
        <button
          key={label}
          type="button"
          aria-pressed={dec === v}
          onClick={() => setDec(v)}
          className={`${BTN} ${dec === v ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#F6F2EB] hover:bg-[#F5B700]'}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function Presets({ items, onPick }) {
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((p) => (
        <button key={p.label} type="button" onClick={() => onPick(p)} className={`${BTN} bg-[#F5B700] hover:bg-[#F6F2EB]`}>
          {p.label}
        </button>
      ))}
    </div>
  );
}

function ErrorBox({ message }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-[2px] border-2 border-[#111111] bg-[#F5B700] p-3 text-xs font-bold">
      <AlertTriangle className="w-4 h-4 shrink-0 mt-px" />
      <span>{message}</span>
    </div>
  );
}

function NoteBox({ note }) {
  return <p className="rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] p-3 text-xs leading-relaxed break-words">{note}</p>;
}

// Shows the error or a StepPlayer for a step list. `sig` restarts playback.
function Stage({ steps, sig, render }) {
  if (!steps) return null;
  if (steps.error) return <ErrorBox message={steps.error} />;
  return (
    <StepPlayer
      key={sig}
      steps={steps}
      render={(s, i) => (
        <div className="space-y-3">
          {render(s, i)}
          <NoteBox note={s.note} />
        </div>
      )}
    />
  );
}

// A row of letter / bit tiles; `active` highlights one index, `upto` fills tiles before a count.
function Tiles({ label, items, active = -1, tone = 'paper', size = 'w-7 h-8' }) {
  const toneCls = tone === 'out' ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#F6F2EB]';
  return (
    <div>
      <span className={LABEL}>{label}</span>
      <div className="flex flex-wrap gap-1">
        {items.map((c, i) => (
          <span
            key={`${i}-${c}`}
            className={`${size} inline-flex items-center justify-center rounded-[2px] border-2 border-[#111111] font-mono text-xs font-bold ${i === active ? 'bg-[#F5B700]' : toneCls}`}
          >
            {c}
          </span>
        ))}
        {items.length === 0 ? <span className="font-mono text-xs text-[#111111]/60">-</span> : null}
      </div>
    </div>
  );
}

const lettersOnly = (s) => String(s).toUpperCase().replace(/[^A-Z]/g, '');
const parseInt10 = (s) => (/^-?\d+$/.test(String(s).trim()) ? Number(String(s).trim()) : NaN);
const sigOf = (...a) => JSON.stringify(a);

// ----------------------------------------------------------------- Caesar
function CaesarView() {
  const [text, setText] = useSimInput('caesar_text', 'ATTACK AT DAWN');
  const [shift, setShift] = useSimInput('caesar_shift', '3');
  const [dec, setDec] = useSimInput('caesar_dec', false);
  const sh = parseInt10(shift);
  const steps = Number.isNaN(sh) ? { error: 'Shift must be an integer.' } : caesar(text, sh, dec);
  const alphabet = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
  return (
    <div className="space-y-4">
      <Presets items={PRESETS.caesar} onPick={(p) => { setText(p.text); setShift(p.shift); setDec(p.dec); }} />
      <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
        <Field label={dec ? 'Ciphertext' : 'Plaintext'} value={text} onChange={setText} />
        <Field label="Shift" value={shift} onChange={setShift} />
      </div>
      <ModeToggle dec={dec} setDec={setDec} />
      <Stage
        steps={steps}
        sig={sigOf('c', text, shift, dec)}
        render={(s) => {
          const src = lettersOnly(text);
          const k = s.shift;
          const shifted = alphabet.map((_, i) => alphabet[(i + k) % 26]);
          const from = s.input.charCodeAt(0) - 65;
          return (
            <div className="space-y-3">
              <div className={WELL}>
                <span className={LABEL}>Alphabet wheel (top maps to bottom)</span>
                <div className="overflow-x-auto">
                  <svg viewBox="0 0 520 70" className="min-w-[520px] w-full" role="img" aria-label={`Caesar shift ${k}: ${s.input} maps to ${s.output}`}>
                    {alphabet.map((c, i) => (
                      <g key={c}>
                        <rect x={i * 20} y={4} width={20} height={26} fill={i === from ? '#F5B700' : '#F6F2EB'} stroke="#111111" strokeWidth="2" />
                        <text x={i * 20 + 10} y={22} textAnchor="middle" fontSize="12" fontFamily="monospace" fontWeight="700">{c}</text>
                        <rect x={i * 20} y={38} width={20} height={26} fill={i === from ? '#F5B700' : '#102D69'} stroke="#111111" strokeWidth="2" />
                        <text x={i * 20 + 10} y={56} textAnchor="middle" fontSize="12" fontFamily="monospace" fontWeight="700" fill={i === from ? '#111111' : '#F6F2EB'}>{shifted[i]}</text>
                      </g>
                    ))}
                    <line x1={from * 20 + 10} y1={30} x2={from * 20 + 10} y2={38} stroke="#111111" strokeWidth="2" />
                  </svg>
                </div>
              </div>
              <Tiles label="Input" items={[...src]} active={s.index} />
              <Tiles label="Output so far" items={[...s.result]} active={s.index} tone="out" />
            </div>
          );
        }}
      />
    </div>
  );
}

// --------------------------------------------------------------- Vigenere
function VigenereView() {
  const [text, setText] = useSimInput('vig_text', 'ATTACKATDAWN');
  const [key, setKey] = useSimInput('vig_key', 'LEMON');
  const [dec, setDec] = useSimInput('vig_dec', false);
  const steps = vigenere(text, key, dec);
  return (
    <div className="space-y-4">
      <Presets items={PRESETS.vigenere} onPick={(p) => { setText(p.text); setKey(p.key); setDec(p.dec); }} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={dec ? 'Ciphertext' : 'Plaintext'} value={text} onChange={setText} />
        <Field label="Key" value={key} onChange={setKey} />
      </div>
      <ModeToggle dec={dec} setDec={setDec} />
      <Stage
        steps={steps}
        sig={sigOf('v', text, key, dec)}
        render={(s) => {
          const src = lettersOnly(text);
          const k = lettersOnly(key);
          const kRow = [...src].map((_, i) => k[i % k.length]);
          return (
            <div className="space-y-3">
              <Tiles label="Input" items={[...src]} active={s.index} />
              <Tiles label="Repeated key" items={kRow} active={s.index} />
              <Tiles label="Output so far" items={[...s.result]} active={s.index} tone="out" />
            </div>
          );
        }}
      />
    </div>
  );
}

// --------------------------------------------------------------- Playfair
function PlayfairView() {
  const [text, setText] = useSimInput('pf_text', 'INSTRUMENTS');
  const [key, setKey] = useSimInput('pf_key', 'MONARCHY');
  const [dec, setDec] = useSimInput('pf_dec', false);
  const steps = playfair(text, key, dec);
  return (
    <div className="space-y-4">
      <Presets items={PRESETS.playfair} onPick={(p) => { setText(p.text); setKey(p.key); setDec(p.dec); }} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={dec ? 'Ciphertext (even length)' : 'Plaintext'} value={text} onChange={setText} />
        <Field label="Key" value={key} onChange={setKey} hint="J is merged with I." />
      </div>
      <ModeToggle dec={dec} setDec={setDec} />
      <Stage
        steps={steps}
        sig={sigOf('p', text, key, dec)}
        render={(s) => (
          <div className="grid gap-3 sm:grid-cols-[auto_1fr] items-start">
            <div className={WELL}>
              <span className={LABEL}>Key square</span>
              <div className="inline-grid grid-cols-5 gap-1">
                {s.square.flat().map((c, i) => (
                  <span
                    key={i}
                    className={`w-8 h-8 inline-flex items-center justify-center rounded-[2px] border-2 border-[#111111] font-mono text-sm font-bold ${s.pair.includes(c) ? 'bg-[#F5B700]' : s.output.includes(c) ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#F6F2EB]'}`}
                  >
                    {c}
                  </span>
                ))}
              </div>
              <p className="mt-2 text-[11px]">Yellow = input pair, blue = output pair.</p>
            </div>
            <div className="space-y-3">
              <Tiles label={`Pair (${s.rule})`} items={[...s.pair]} />
              <Tiles label="Output pair" items={[...s.output]} tone="out" />
              <Tiles label="Result so far" items={[...s.result]} tone="out" />
            </div>
          </div>
        )}
      />
    </div>
  );
}

// ------------------------------------------------------------------- Hill
function HillView() {
  const [text, setText] = useSimInput('hill_text', 'HELP');
  const [key, setKey] = useState(['3', '3', '2', '5']);
  const [dec, setDec] = useSimInput('hill_dec', false);
  const nums = key.map(parseInt10);
  const steps = nums.some(Number.isNaN)
    ? { error: 'Every key entry must be an integer.' }
    : hill2(text, [[nums[0], nums[1]], [nums[2], nums[3]]], dec);
  const setCell = (i, v) => setKey((k) => k.map((x, j) => (j === i ? v : x)));
  return (
    <div className="space-y-4">
      <Presets items={PRESETS.hill} onPick={(p) => { setText(p.text); setKey(p.key); setDec(p.dec); }} />
      <div className="grid gap-3 sm:grid-cols-[1fr_auto] items-end">
        <Field label={dec ? 'Ciphertext' : 'Plaintext'} value={text} onChange={setText} hint="An odd length is padded with X." />
        <div>
          <span className={LABEL}>Key matrix</span>
          <div className="grid grid-cols-2 gap-1 w-36">
            {key.map((v, i) => (
              <input key={i} aria-label={`Key row ${Math.floor(i / 2) + 1} col ${(i % 2) + 1}`} className={`${INPUT} text-center`} value={v} onChange={(e) => setCell(i, e.target.value)} />
            ))}
          </div>
        </div>
      </div>
      <ModeToggle dec={dec} setDec={setDec} />
      <Stage
        steps={steps}
        sig={sigOf('h', text, key, dec)}
        render={(s) => {
          const [[a, b], [c, d]] = s.key;
          const o = [s.output.charCodeAt(0) - 65, s.output.charCodeAt(1) - 65];
          return (
            <div className="space-y-3">
              <div className={`${WELL} overflow-x-auto`}>
                <span className={LABEL}>{dec ? 'Inverse key' : 'Key'} x vector = output (mod 26)</span>
                <svg viewBox="0 0 360 90" className="min-w-[320px] w-full max-w-md" role="img" aria-label="Hill matrix multiplication">
                  <text x="10" y="52" fontSize="60" fontFamily="serif">[</text>
                  {[[a, 28, 36], [b, 68, 36], [c, 28, 70], [d, 68, 70]].map(([v, x, y], i) => (
                    <text key={i} x={x} y={y} textAnchor="middle" fontSize="18" fontFamily="monospace" fontWeight="700">{v}</text>
                  ))}
                  <text x="92" y="52" fontSize="60" fontFamily="serif">]</text>
                  <text x="125" y="58" fontSize="22" fontWeight="700">x</text>
                  <rect x="150" y="12" width="70" height="66" fill="#F5B700" stroke="#111111" strokeWidth="2" />
                  <text x="185" y="40" textAnchor="middle" fontSize="18" fontFamily="monospace" fontWeight="700">{s.vector[0]}</text>
                  <text x="185" y="68" textAnchor="middle" fontSize="18" fontFamily="monospace" fontWeight="700">{s.vector[1]}</text>
                  <text x="238" y="58" fontSize="22" fontWeight="700">=</text>
                  <rect x="265" y="12" width="70" height="66" fill="#102D69" stroke="#111111" strokeWidth="2" />
                  <text x="300" y="40" textAnchor="middle" fontSize="18" fontFamily="monospace" fontWeight="700" fill="#F6F2EB">{o[0]}</text>
                  <text x="300" y="68" textAnchor="middle" fontSize="18" fontFamily="monospace" fontWeight="700" fill="#F6F2EB">{o[1]}</text>
                </svg>
              </div>
              <Tiles label="Pair" items={[...s.pair]} />
              <Tiles label="Output so far" items={[...s.result]} tone="out" />
            </div>
          );
        }}
      />
    </div>
  );
}

// -------------------------------------------------------------------- RSA
function ModPowStage({ steps, sig }) {
  return (
    <Stage
      steps={steps}
      sig={sig}
      render={(s) => (
        <div className="space-y-3">
          <Tiles label="Exponent bits (MSB first)" items={[...s.bits]} active={s.index} />
          <div className={WELL}>
            <span className={LABEL}>Running result</span>
            <span className="font-tech text-3xl font-bold">{s.result}</span>
            {s.bit !== null ? <span className="ml-3 font-mono text-xs">{s.multiplied ? 'square + multiply' : 'square only'}</span> : null}
          </div>
        </div>
      )}
    />
  );
}

function RsaView() {
  const [mode, setMode] = useSimInput('rsa_mode', 'keygen', ['keygen', 'enc', 'dec', 'pow']);
  const [f, setF] = useSimForm('rsa', PRESETS.rsa[0]);
  const set = (k) => (v) => setF((o) => ({ ...o, [k]: v }));
  const [p, q, e, m, d, n, c] = ['p', 'q', 'e', 'm', 'd', 'n', 'c'].map((k) => parseInt10(f[k]));
  const anyNaN = (...v) => v.some(Number.isNaN);
  const intErr = { error: 'Every field must be an integer.' };
  let steps;
  if (mode === 'keygen') steps = anyNaN(p, q, e) ? intErr : rsaKeygen(p, q, e);
  else if (mode === 'enc') steps = anyNaN(m, e, n) ? intErr : rsaEncrypt(m, e, n);
  else if (mode === 'dec') steps = anyNaN(c, d, n) ? intErr : rsaDecrypt(c, d, n);
  else steps = anyNaN(p, q, e) ? intErr : modPow(p, q, e);
  const MODES = [['keygen', 'Key generation'], ['enc', 'Encrypt'], ['dec', 'Decrypt'], ['pow', 'Square-and-multiply']];
  const fields = {
    keygen: [['p', 'Prime p'], ['q', 'Prime q'], ['e', 'Public exponent e']],
    enc: [['m', 'Message m (< n)'], ['e', 'Exponent e'], ['n', 'Modulus n']],
    dec: [['c', 'Ciphertext c (< n)'], ['d', 'Private exponent d'], ['n', 'Modulus n']],
    pow: [['p', 'Base'], ['q', 'Exponent'], ['e', 'Modulus']]
  }[mode];
  return (
    <div className="space-y-4">
      <Presets items={PRESETS.rsa} onPick={setF} />
      <div className="flex flex-wrap gap-2" role="group" aria-label="RSA operation">
        {MODES.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={mode === id} onClick={() => setMode(id)} className={`${BTN} ${mode === id ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#F6F2EB] hover:bg-[#F5B700]'}`}>
            {label}
          </button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {fields.map(([k, label]) => <Field key={k} label={label} value={f[k]} onChange={set(k)} />)}
      </div>
      {mode === 'keygen' ? (
        <Stage
          steps={steps}
          sig={sigOf('r', mode, f.p, f.q, f.e)}
          render={(s, i) => {
            const rows = [['p', s.p], ['q', s.q], ['n', s.n], ['phi', s.phi], ['e', s.e], ['d', s.d]];
            return (
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {rows.map(([k, v]) => (
                  <div key={k} className={`${WELL} ${v !== undefined && ((k === 'p' && i === 0) || (k === 'n' && i === 1) || (k === 'phi' && i === 2) || (k === 'e' && i === 3) || (k === 'd' && i === 4)) ? '!bg-[#F5B700]' : ''}`}>
                    <span className={LABEL}>{k}</span>
                    <span className="font-tech text-2xl font-bold">{v ?? '?'}</span>
                  </div>
                ))}
              </div>
            );
          }}
        />
      ) : (
        <ModPowStage steps={steps} sig={sigOf('r', mode, f)} />
      )}
      <p className="flex items-center gap-1.5 text-[11px]"><ShieldAlert className="w-3.5 h-3.5" /> Tiny primes only (up to 1000). {ENC_NOTE}</p>
    </div>
  );
}

// ---------------------------------------------------------- Diffie-Hellman
function DhView() {
  const [f, setF] = useSimForm('dh', PRESETS.dh[0]);
  const set = (k) => (v) => setF((o) => ({ ...o, [k]: v }));
  const [p, g, a, b] = ['p', 'g', 'a', 'b'].map((k) => parseInt10(f[k]));
  const steps = [p, g, a, b].some(Number.isNaN) ? { error: 'Every field must be an integer.' } : diffieHellman(p, g, a, b);
  return (
    <div className="space-y-4">
      <Presets items={PRESETS.dh} onPick={setF} />
      <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
        <Field label="Prime p" value={f.p} onChange={set('p')} />
        <Field label="Generator g" value={f.g} onChange={set('g')} />
        <Field label="Alice secret a" value={f.a} onChange={set('a')} />
        <Field label="Bob secret b" value={f.b} onChange={set('b')} />
      </div>
      <Stage
        steps={steps}
        sig={sigOf('dh', f)}
        render={(s) => {
          const val = (v) => (v === undefined ? '?' : v);
          const party = (x, name, secret, pub, shared, color) => (
            <g>
              <rect x={x} y="10" width="130" height="130" fill="#F6F2EB" stroke="#111111" strokeWidth="2" />
              <rect x={x} y="10" width="130" height="24" fill={color} stroke="#111111" strokeWidth="2" />
              <text x={x + 65} y="27" textAnchor="middle" fontSize="13" fontWeight="700" fill="#F6F2EB">{name}</text>
              <text x={x + 10} y="58" fontSize="12" fontFamily="monospace">secret: {val(secret)}</text>
              <text x={x + 10} y="82" fontSize="12" fontFamily="monospace">public: {val(pub)}</text>
              <text x={x + 10} y="106" fontSize="12" fontFamily="monospace">shared:</text>
              <text x={x + 10} y="128" fontSize="18" fontFamily="monospace" fontWeight="700">{val(shared)}</text>
            </g>
          );
          return (
            <div className={`${WELL} overflow-x-auto`}>
              <svg viewBox="0 0 400 150" className="min-w-[320px] w-full max-w-lg" role="img" aria-label="Diffie-Hellman exchange between Alice and Bob">
                {party(0, 'Alice', s.a, s.A, s.sharedA, '#102D69')}
                {party(270, 'Bob', s.b, s.B, s.sharedB, '#991B1B')}
                <text x="200" y="40" textAnchor="middle" fontSize="11" fontFamily="monospace">p={s.p} g={s.g}</text>
                {s.A !== undefined ? (
                  <g>
                    <line x1="135" y1="70" x2="265" y2="70" stroke="#111111" strokeWidth="2" markerEnd="url(#dh-arrow)" />
                    <text x="200" y="64" textAnchor="middle" fontSize="12" fontFamily="monospace">A={s.A}</text>
                    <line x1="265" y1="100" x2="135" y2="100" stroke="#111111" strokeWidth="2" markerEnd="url(#dh-arrow)" />
                    <text x="200" y="118" textAnchor="middle" fontSize="12" fontFamily="monospace">B={s.B}</text>
                  </g>
                ) : null}
                <defs>
                  <marker id="dh-arrow" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#111111" /></marker>
                </defs>
              </svg>
              {s.match !== undefined ? <p className="mt-2 text-xs font-bold">{s.match ? 'Shared secrets match.' : 'Shared secrets differ.'}</p> : null}
            </div>
          );
        }}
      />
      <p className="flex items-center gap-1.5 text-[11px]"><ShieldAlert className="w-3.5 h-3.5" /> {ENC_NOTE}</p>
    </div>
  );
}

// ------------------------------------------------------------------ S-DES
function SdesView() {
  const [f, setF] = useSimForm('sdes', PRESETS.sdes[0]);
  const set = (k) => (v) => setF((o) => ({ ...o, [k]: v }));
  const steps = sdes(f.block.trim(), f.key.trim(), f.dec);
  return (
    <div className="space-y-4">
      <Presets items={PRESETS.sdes} onPick={setF} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={f.dec ? 'Ciphertext block (8 bits)' : 'Plaintext block (8 bits)'} value={f.block} onChange={set('block')} />
        <Field label="Key (10 bits)" value={f.key} onChange={set('key')} />
      </div>
      <ModeToggle dec={f.dec} setDec={(v) => set('dec')(v)} />
      <Stage
        steps={steps}
        sig={sigOf('s', f)}
        render={(s, i) => {
          const stages = ['keys', 'IP', 'round1', 'swap', 'round2', 'IP-1'];
          return (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-1" aria-label="Pipeline">
                {stages.map((st, j) => (
                  <span key={st} className={`px-2 py-1 rounded-[2px] border-2 border-[#111111] font-tech text-[11px] font-bold uppercase ${j === i ? 'bg-[#F5B700]' : j < i ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#F6F2EB]'}`}>
                    {st}
                  </span>
                ))}
              </div>
              <Tiles label={s.stage === 'keys' ? 'Input block' : `Bits after ${s.stage}`} items={[...s.bits]} tone="out" size="w-6 h-8" />
              {s.stage === 'keys' ? (
                <div className="grid grid-cols-2 gap-2">
                  <div className={WELL}><span className={LABEL}>K1</span><span className="font-mono text-sm font-bold">{s.k1}</span></div>
                  <div className={WELL}><span className={LABEL}>K2</span><span className="font-mono text-sm font-bold">{s.k2}</span></div>
                </div>
              ) : null}
              {s.ep ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[['L', s.l], ['R', s.r], ['E/P(R)', s.ep], ['XOR key', s.x], ['S-boxes', s.s], ['P4', s.p4]].map(([k, v]) => (
                    <div key={k} className={WELL}><span className={LABEL}>{k}</span><span className="font-mono text-xs font-bold break-all">{v}</span></div>
                  ))}
                </div>
              ) : null}
            </div>
          );
        }}
      />
      <p className="flex items-center gap-1.5 text-[11px]"><ShieldAlert className="w-3.5 h-3.5" /> {ENC_NOTE}</p>
    </div>
  );
}

const VIEWS = { caesar: CaesarView, vigenere: VigenereView, playfair: PlayfairView, hill: HillView, rsa: RsaView, dh: DhView, sdes: SdesView };

export default function CryptoSim() {
  const [feature, setFeature] = useSimInput('section', 'caesar', Object.keys(VIEWS));
  const View = VIEWS[feature];
  const info = FEATURES.find((x) => x.id === feature);
  return (
    <section className={CARD} aria-label="Cryptography simulator">
      <div className="flex items-center gap-2 mb-1">
        <KeyRound className="w-5 h-5 text-[#102D69]" />
        <h3 className="font-display text-2xl font-bold uppercase leading-none">Cryptography</h3>
        <span className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">VTU BCS703</span>
      </div>
      <p className="text-xs mb-3">{info.hint}</p>
      <div className="flex flex-wrap gap-2 mb-4" role="tablist" aria-label="Cryptography features">
        {FEATURES.map((x) => (
          <button
            key={x.id}
            type="button"
            role="tab"
            aria-selected={feature === x.id}
            onClick={() => setFeature(x.id)}
            className={`${BTN} ${feature === x.id ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#F6F2EB] hover:bg-[#F5B700]'}`}
          >
            {x.label}
          </button>
        ))}
      </div>
      <View key={feature} />
    </section>
  );
}

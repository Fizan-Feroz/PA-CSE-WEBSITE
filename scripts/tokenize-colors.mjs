// Rewrites Tailwind arbitrary colours in src/**/*.{js,jsx} to theme tokens
// (text-[#111111]/70 -> text-ink/70) and raises faint ink text to >= 4.5:1.
// Idempotent. Usage: node scripts/tokenize-colors.mjs [--check]
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../src', import.meta.url));
const SKIP = new Set(['HeroStage3D.jsx', 'TimelineObservatory3D.jsx']);
const TOKENS = {
  '111111': 'ink', 'F6F2EB': 'paper-50', 'E6DED4': 'paper', 'DCD2C6': 'paper-200',
  '102D69': 'cobalt', '163A96': 'cobalt-light', '204B99': 'cobalt-light', 'F5B700': 'saffron',
  'E0A800': 'saffron-dark', '991B1B': 'danger', 'FEE2E2': 'danger-bg', 'FEF2F2': 'danger-bg-soft',
  '166534': 'success', 'F0FDF4': 'success-bg', '15803D': 'success-bright', 'DCFCE7': 'success-bg-strong',
  'B45309': 'warning', 'FEF3C7': 'warning-bg', 'FFFFFF': 'white',
};
const PREFIX = '(?:text|bg|border(?:-[trblxyse])?|ring|ring-offset|outline|fill|stroke|accent|divide|placeholder|from|via|to|decoration|caret|shadow)';
const CLASS_RE = new RegExp(`(^|[\\s"'\`:!])(${PREFIX})-\\[#([0-9A-Fa-f]{6})\\]`, 'g');
const SHADOW_RE = /(shadow-\[[^\]\s]*?)_#([0-9A-Fa-f]{6})(?=[\]_])/g;
// minimum alpha (percent) for ink text: 4.5:1 on paper, paper-50 and paper-200
const MIN_TEXT_ALPHA = 65;
// visible keyboard focus replaces a bare removed outline
const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt';
const FAINT_RE = /\b((?:[a-z0-9-]+:)*)(text|placeholder)-ink\/(\d{1,2})\b/g;

export function transform(src) {
  let out = src.replace(CLASS_RE, (m, pre, p, hex) => {
    const t = TOKENS[hex.toUpperCase()];
    return t ? `${pre}${p}-${t}` : m;
  });
  out = out.replace(SHADOW_RE, (m, head, hex) => {
    const t = TOKENS[hex.toUpperCase()];
    return t && t !== 'white' ? `${head}_var(--${t})` : m;
  });
  out = out.replace(/\bfocus:outline-none\b/g, FOCUS_RING);
  out = out.replace(/\btext-\[(?:8|9|10|11)px\]/g, 'text-xs');
  out = out.replace(FAINT_RE, (m, v, p, n) => (+n < MIN_TEXT_ALPHA ? `${v}${p}-ink/${MIN_TEXT_ALPHA}` : m));
  return out;
}

function walk(dir, acc = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, acc);
    else if (/\.jsx?$/.test(f) && !SKIP.has(f)) acc.push(p);
  }
  return acc;
}

const check = process.argv.includes('--check');
let changed = 0;
for (const f of walk(ROOT)) {
  const a = readFileSync(f, 'utf8');
  const b = transform(a);
  if (a !== b) {
    changed++;
    if (!check) writeFileSync(f, b);
    console.log((check ? 'would change ' : 'updated ') + relative(ROOT, f));
  }
}
console.log(`${changed} file(s) ${check ? 'need changes' : 'updated'}`);
if (check && changed) process.exit(1);

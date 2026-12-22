// Simulator ids and lab exercise links. Pure ESM with no imports, so the content schema (server),
// the faculty desk and the /lab page all read the same list without pulling in React.
// Keep in step with the registry in src/lab/sims/SimulatorsTab.jsx.

export const LAB_SIMS = [
  { id: 'ds', group: 'Data Structures', label: 'Data Structures' },
  { id: 'os', group: 'Operating Systems', label: 'CPU & Paging' },
  { id: 'os2', group: 'Operating Systems', label: 'Deadlock, Memory & Disk' },
  { id: 'logic', group: 'Digital Logic', label: 'K-Map & Flip-flops' },
  { id: 'sorting', group: 'Algorithms', label: 'Sorting & Search' },
  { id: 'graphs', group: 'Algorithms', label: 'Graphs' },
  { id: 'algo2', group: 'Algorithms', label: 'DP, Backtracking, Huffman' },
  { id: 'automata', group: 'Theory of Computation', label: 'DFA / NFA' },
  { id: 'automata2', group: 'Theory of Computation', label: 'NFA→DFA, PDA, Turing' },
  { id: 'networks', group: 'Computer Networks', label: 'Networking' },
  { id: 'net2', group: 'Computer Networks', label: 'ARQ, TCP, CIDR, Link-state' },
  { id: 'comporg', group: 'Computer Organization', label: 'Cache, Booth, Pipeline' },
  { id: 'dbms', group: 'Database Systems', label: 'Normal Forms, B+ Tree, Serializability' },
  { id: 'crypto', group: 'Cryptography', label: 'Ciphers, RSA, DH' },
  { id: 'ml', group: 'Machine Learning', label: 'k-means, KNN, ID3' },
  { id: 'parallel', group: 'Parallel Computing', label: 'Amdahl, OpenMP, MPI' },
  { id: 'discrete', group: 'Discrete Maths', label: 'Logic, Relations, Euler' }
];

export const LAB_SIM_IDS = LAB_SIMS.map((s) => s.id);

// Simulator inputs travel in the URL as in.<name>=<value>, next to tab=sims and sim=<id>.
export const INPUT_PREFIX = 'in.';
export const MAX_PARAMS_CHARS = 4000;
export const MAX_INPUT_CHARS = 1000;
const INPUT_KEY = /^in\.[A-Za-z][\w]{0,39}$/;

export function simLabel(id) {
  const sim = LAB_SIMS.find((s) => s.id === id);
  return sim ? `${sim.group}: ${sim.label}` : id;
}

// Control characters other than tab and newline.
function hasControlChars(text) {
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if ((code < 32 && code !== 9 && code !== 10) || code === 127) return true;
  }
  return false;
}

function decode(part) {
  try {
    return decodeURIComponent(part.replace(/\+/g, ' '));
  } catch {
    return null;
  }
}

// '' when the stored query string is safe, otherwise the reason it is not.
// Only in.<name>=<value> pairs are allowed: no scripts, no other parameters.
export function checkExerciseParams(params) {
  if (typeof params !== 'string') return 'must be a string';
  if (params.length > MAX_PARAMS_CHARS) return `must be at most ${MAX_PARAMS_CHARS} characters`;
  if (!params) return '';
  if (/[\s<>"`\\#?]/.test(params)) return 'must be a query string without spaces, quotes, # or ?';
  const seen = new Set();
  for (const pair of params.split('&')) {
    const eq = pair.indexOf('=');
    if (eq < 1) return 'must be name=value pairs joined with &';
    const key = decode(pair.slice(0, eq));
    const value = decode(pair.slice(eq + 1));
    if (key === null || value === null) return 'has a broken %-escape';
    if (!INPUT_KEY.test(key)) return `has an unknown parameter "${key.slice(0, 40)}" (only in.<name>)`;
    if (seen.has(key)) return `repeats "${key}"`;
    seen.add(key);
    if (value.length > MAX_INPUT_CHARS) return `value of "${key}" is too long`;
    if (hasControlChars(value)) return `value of "${key}" has control characters`;
    if (/javascript:|vbscript:/i.test(value)) return `value of "${key}" is not allowed`;
  }
  if (/javascript:|vbscript:/i.test(decode(params) ?? params)) return 'is not allowed';
  return '';
}

// Turns a pasted /lab link (or a bare query string) into { sim, params }, keeping only the
// simulator id and its in.* inputs. error is set when nothing usable was found.
export function parseExerciseLink(text) {
  const raw = String(text ?? '').trim();
  if (!raw) return { sim: '', params: '', error: '' };
  let search = raw;
  const q = raw.indexOf('?');
  if (q >= 0) search = raw.slice(q + 1);
  search = search.split('#')[0];
  let sim = '';
  const kept = [];
  for (const pair of search.split('&')) {
    if (!pair) continue;
    const eq = pair.indexOf('=');
    const key = decode(eq >= 0 ? pair.slice(0, eq) : pair);
    const value = eq >= 0 ? decode(pair.slice(eq + 1)) : '';
    if (key === 'sim') sim = value || '';
    else if (key && key.startsWith(INPUT_PREFIX) && value !== null) {
      kept.push(`${encodeURIComponent(key)}=${encodeURIComponent(value)}`);
    }
  }
  const params = kept.join('&');
  if (sim && !LAB_SIM_IDS.includes(sim)) return { sim: '', params, error: `Unknown simulator "${sim.slice(0, 40)}".` };
  const problem = checkExerciseParams(params);
  if (problem) return { sim, params: '', error: `Link inputs ${problem}.` };
  return { sim, params, error: '' };
}

// The /lab address that opens an exercise. Unknown simulators and unsafe params give ''.
export function exerciseHref(exercise) {
  const sim = exercise?.sim;
  const params = typeof exercise?.params === 'string' ? exercise.params : '';
  if (!LAB_SIM_IDS.includes(sim) || checkExerciseParams(params)) return '';
  return `/lab?tab=sims&sim=${encodeURIComponent(sim)}${params ? `&${params}` : ''}`;
}

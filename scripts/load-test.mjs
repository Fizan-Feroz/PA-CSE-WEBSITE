import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_CONCURRENCY = 4;
const DEFAULT_TIMEOUT_MS = 65000;

export const SAMPLE_QUESTIONS = [
  {
    query: 'Explain demand paging and page fault handling for 8 marks.',
    course: 'BCS303',
    marks: 8,
    context: 'Module 4: Virtual memory, demand paging, page replacement algorithms (FIFO, LRU, Optimal).',
    semester: 3,
    scheme: '2022',
    usn: ''
  },
  {
    query: 'Compare merge sort and quick sort with time and space complexity.',
    course: 'BCS401',
    marks: 8,
    context: 'Module 2: Divide and conquer algorithms, recurrence relations.',
    semester: 4,
    scheme: '2022',
    usn: ''
  },
  {
    query: 'Explain BCNF and 3NF with a normalization example.',
    course: 'BCS403',
    marks: 8,
    context: 'Module 3: Functional dependencies, normal forms up to BCNF.',
    semester: 4,
    scheme: '2022',
    usn: ''
  },
  {
    query: 'How does TCP three-way handshake and congestion control work?',
    course: 'BCS502',
    marks: 8,
    context: 'Module 4: Transport layer, TCP connection setup, AIMD, slow start.',
    semester: 5,
    scheme: '2022',
    usn: ''
  },
  {
    query: 'Write a short note on AVL tree rotations for 5 marks.',
    course: 'BCS304',
    marks: 5,
    context: 'Module 3: Balanced binary search trees, LL, RR, LR, RL rotations.',
    semester: 3,
    scheme: '2022',
    usn: ''
  },
  {
    query: 'State and explain the Pumping Lemma for regular languages.',
    course: 'BCS503',
    marks: 8,
    context: 'Module 2: Regular expressions, properties of regular languages.',
    semester: 5,
    scheme: '2022',
    usn: ''
  },
  {
    query: 'Compare bias-variance tradeoff in supervised machine learning.',
    course: 'BCS602',
    marks: 5,
    context: 'Module 1: Model evaluation, underfitting vs overfitting.',
    semester: 6,
    scheme: '2022',
    usn: ''
  },
  {
    query: 'Explain RSA key generation and encryption steps for 8 marks.',
    course: 'BCS703',
    marks: 8,
    context: 'Module 3: Public-key cryptography, modular arithmetic, Euler totient.',
    semester: 7,
    scheme: '2022',
    usn: ''
  }
];

function loadLocalEnv() {
  const envPath = path.join(ROOT_DIR, '.env');
  if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
    try {
      process.loadEnvFile(envPath);
    } catch {
      // Ignore malformed .env during CLI usage; explicit env vars still work.
    }
  }
}

export function resolveEndpointUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch (err) {
    throw new Error(`Invalid --url "${rawUrl}": ${err.message}`, { cause: err });
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Unsupported URL protocol "${parsed.protocol}"; expected http: or https:.`);
  }
  const trimmedPath = parsed.pathname.replace(/\/+$/, '');
  if (!trimmedPath.endsWith('/api/student-chat')) {
    parsed.pathname = `${trimmedPath}/api/student-chat`;
  }
  return parsed.toString();
}

export function percentile(sortedValues, ratio) {
  if (!sortedValues.length) return 0;
  const idx = Math.min(
    sortedValues.length - 1,
    Math.max(0, Math.ceil(ratio * sortedValues.length) - 1)
  );
  return sortedValues[idx];
}

export function summarizeResults(records, totalWallMs) {
  const providers = {};
  const errorsByStatus = {};
  const latencies = [];
  const successLatencies = [];
  let succeeded = 0;
  let failed = 0;

  for (const rec of records) {
    latencies.push(rec.durationMs);
    if (rec.ok) {
      succeeded += 1;
      successLatencies.push(rec.durationMs);
      const key = rec.provider || 'unknown';
      providers[key] = (providers[key] || 0) + 1;
    } else {
      failed += 1;
      const key = String(rec.errorKey || 'unknown');
      errorsByStatus[key] = (errorsByStatus[key] || 0) + 1;
    }
  }

  latencies.sort((a, b) => a - b);
  successLatencies.sort((a, b) => a - b);

  return {
    total: records.length,
    succeeded,
    failed,
    wallMs: Math.round(totalWallMs),
    providers,
    errorsByStatus,
    latencyMs: {
      min: latencies.length ? Math.round(latencies[0]) : 0,
      median: Math.round(percentile(latencies, 0.5)),
      p95: Math.round(percentile(latencies, 0.95)),
      max: latencies.length ? Math.round(latencies[latencies.length - 1]) : 0
    },
    successLatencyMs: {
      median: Math.round(percentile(successLatencies, 0.5)),
      p95: Math.round(percentile(successLatencies, 0.95))
    }
  };
}

function classifyFetchError(err) {
  if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
    return 'timeout';
  }
  return 'network';
}

export async function runLoadTest({
  url,
  concurrency = DEFAULT_CONCURRENCY,
  requests = Math.max(concurrency * 2, 6),
  secret = '',
  timeoutMs = DEFAULT_TIMEOUT_MS,
  usn = '',
  fetchImpl = fetch,
  questions = SAMPLE_QUESTIONS
} = {}) {
  const endpoint = resolveEndpointUrl(url);
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new Error('--concurrency must be a positive integer.');
  }
  if (!Number.isInteger(requests) || requests < 1) {
    throw new Error('--requests must be a positive integer.');
  }
  if (!Number.isInteger(timeoutMs) || timeoutMs < 100) {
    throw new Error('--timeout-ms must be at least 100.');
  }

  const headers = { 'Content-Type': 'application/json' };
  if (secret) {
    headers['x-pc-secret'] = secret;
  }

  const records = new Array(requests);
  let nextIndex = 0;
  const startedAll = performance.now();

  async function worker() {
    while (true) {
      const idx = nextIndex;
      nextIndex += 1;
      if (idx >= requests) return;

      const sample = questions[idx % questions.length];
      const payload = {
        query: sample.query,
        course: sample.course,
        marks: sample.marks,
        context: sample.context,
        semester: sample.semester,
        scheme: sample.scheme,
        usn: usn || sample.usn || ''
      };

      const started = performance.now();
      try {
        const res = await fetchImpl(endpoint, {
          method: 'POST',
          headers,
          signal: AbortSignal.timeout(timeoutMs),
          body: JSON.stringify(payload)
        });
        const data = await res.json().catch(() => null);
        const durationMs = performance.now() - started;

        if (res.ok && data && typeof data.reply === 'string' && data.reply.trim()) {
          records[idx] = {
            ok: true,
            status: res.status,
            provider: typeof data.provider === 'string' && data.provider ? data.provider : 'unknown',
            model: typeof data.model === 'string' ? data.model : '',
            durationMs
          };
        } else if (res.ok) {
          records[idx] = {
            ok: false,
            status: res.status,
            errorKey: 'invalid_json',
            durationMs
          };
        } else {
          records[idx] = {
            ok: false,
            status: res.status,
            errorKey: String(res.status),
            durationMs
          };
        }
      } catch (err) {
        records[idx] = {
          ok: false,
          status: 0,
          errorKey: classifyFetchError(err),
          durationMs: performance.now() - started
        };
      }
    }
  }

  const workerCount = Math.min(concurrency, requests);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  const totalWallMs = performance.now() - startedAll;

  return {
    endpoint,
    concurrency: workerCount,
    ...summarizeResults(records, totalWallMs)
  };
}

function parsePositiveInt(raw, flagName) {
  if (!raw || !/^\d+$/.test(raw)) {
    throw new Error(`Invalid ${flagName} value "${String(raw || '')}": expected a positive integer.`);
  }
  const n = Number.parseInt(raw, 10);
  if (!Number.isInteger(n) || n < 1) {
    throw new Error(`Invalid ${flagName} value "${raw}": must be at least 1.`);
  }
  return n;
}

export function parseArgs(argv) {
  const args = {
    url: '',
    concurrency: DEFAULT_CONCURRENCY,
    requests: 0,
    secretEnv: '',
    timeoutMs: DEFAULT_TIMEOUT_MS,
    usn: '',
    help: false
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '-h' || token === '--help') {
      args.help = true;
    } else if (token === '--url') {
      const next = argv[++i];
      if (!next) throw new Error('Missing value for --url');
      args.url = next;
    } else if (token === '--concurrency' || token === '-c') {
      args.concurrency = parsePositiveInt(argv[++i], '--concurrency');
    } else if (token === '--requests' || token === '-n') {
      args.requests = parsePositiveInt(argv[++i], '--requests');
    } else if (token === '--secret-env') {
      const next = argv[++i];
      if (!next) throw new Error('Missing value for --secret-env');
      args.secretEnv = next;
    } else if (token === '--timeout-ms') {
      args.timeoutMs = parsePositiveInt(argv[++i], '--timeout-ms');
    } else if (token === '--usn') {
      const next = argv[++i];
      if (!next) throw new Error('Missing value for --usn');
      args.usn = next;
    } else {
      throw new Error(`Unknown option: ${token}`);
    }
  }

  return args;
}

function printUsage() {
  console.log(`Usage:
  node scripts/load-test.mjs --url <origin-or-endpoint> --concurrency <N> [--secret-env <NAME>] [options]

Options:
  --url <url>           Server origin (e.g. http://127.0.0.1:8787) or full /api/student-chat URL
  --concurrency, -c <N> Concurrent in-flight requests (default: ${DEFAULT_CONCURRENCY})
  --requests, -n <M>    Total requests to send (default: max(concurrency * 2, 6))
  --secret-env <NAME>   Env var name holding PC_SHARED_SECRET for x-pc-secret header
  --timeout-ms <ms>     Per-request timeout in ms (default: ${DEFAULT_TIMEOUT_MS})
  --usn <usn>           Optional USN string to attach to sample requests
  -h, --help            Show this help message`);
}

function formatMap(counts) {
  const entries = Object.entries(counts).sort(([a], [b]) => a.localeCompare(b));
  if (!entries.length) return '  (none)';
  return entries.map(([key, count]) => `  ${key}: ${count}`).join('\n');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printUsage();
    return;
  }
  if (!args.url) {
    printUsage();
    throw new Error('--url is required.');
  }

  let secret = '';
  if (args.secretEnv) {
    if (!process.env[args.secretEnv]) {
      loadLocalEnv();
    }
    secret = String(process.env[args.secretEnv] || '').trim();
    if (!secret) {
      throw new Error(`Environment variable "${args.secretEnv}" is not set or is empty.`);
    }
  }

  const requests = args.requests || Math.max(args.concurrency * 2, 6);
  const summary = await runLoadTest({
    url: args.url,
    concurrency: args.concurrency,
    requests,
    secret,
    timeoutMs: args.timeoutMs,
    usn: args.usn
  });

  console.log(`[load-test] Target: ${summary.endpoint}`);
  console.log(
    `[load-test] Completed ${summary.total} requests (concurrency=${summary.concurrency}, wall=${summary.wallMs}ms): ${summary.succeeded} ok, ${summary.failed} failed`
  );
  console.log('Count by provider:');
  console.log(formatMap(summary.providers));
  console.log(
    `Latency (all requests, ms): min=${summary.latencyMs.min}, median=${summary.latencyMs.median}, p95=${summary.latencyMs.p95}, max=${summary.latencyMs.max}`
  );
  if (summary.succeeded > 0) {
    console.log(
      `Latency (200 ok only, ms): median=${summary.successLatencyMs.median}, p95=${summary.successLatencyMs.p95}`
    );
  }
  console.log('Errors by status:');
  console.log(formatMap(summary.errorsByStatus));

  const networkOnlyFailure =
    summary.succeeded === 0 &&
    Object.keys(summary.errorsByStatus).every((k) => k === 'network' || k === 'timeout');
  if (networkOnlyFailure) {
    process.exitCode = 1;
  }
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  main().catch((err) => {
    console.error(`[load-test] ${err.message}`);
    process.exit(1);
  });
}

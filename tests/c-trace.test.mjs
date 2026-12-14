import { before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { MAX_OUTPUT, MAX_STEPS, instrument, runC } from '../src/lab/runners/cWorker.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const CTRIAL_MODULES = path.join(REPO_ROOT, '.orch/tmp/ctrial/node_modules');
const CACHE_DIR = path.join(REPO_ROOT, '.orch/tmp/1214g-c');

const WTS_BASE = 'https://cdn.jsdelivr.net/npm/web-tree-sitter@0.27.3/';
const TSC_WASM_URL = 'https://cdn.jsdelivr.net/npm/tree-sitter-c@0.24.1/tree-sitter-c.wasm';

let runClang;
let wasiShim;
let parser;

async function ensureFile(filePath, url) {
  if (fs.existsSync(filePath)) return;
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`Failed to fetch ${url}: ${resp.status}`);
  fs.writeFileSync(filePath, new Uint8Array(await resp.arrayBuffer()));
}

// The compiler packages live outside the project, so skip where they are absent.
const missing = !fs.existsSync(CTRIAL_MODULES);

before(async () => {
  if (missing) return;
  const clangMod = await import(pathToFileURL(path.join(CTRIAL_MODULES, '@yowasp/clang/gen/bundle.js')).href);
  runClang = clangMod.runClang;
  await runClang(null, {}, { fetchProgress: () => {} });

  wasiShim = await import(pathToFileURL(path.join(CTRIAL_MODULES, '@bjorn3/browser_wasi_shim/dist/index.js')).href);

  const wtsJs = path.join(CACHE_DIR, 'web-tree-sitter.mjs');
  const wtsWasm = path.join(CACHE_DIR, 'web-tree-sitter.wasm');
  const tscWasm = path.join(CACHE_DIR, 'tree-sitter-c.wasm');
  await Promise.all([
    ensureFile(wtsJs, `${WTS_BASE}web-tree-sitter.js`),
    ensureFile(wtsWasm, `${WTS_BASE}web-tree-sitter.wasm`),
    ensureFile(tscWasm, TSC_WASM_URL)
  ]);

  const { Parser, Language } = await import(pathToFileURL(wtsJs).href);
  await Parser.init({ wasmBinary: fs.readFileSync(wtsWasm) });
  const cLang = await Language.load(fs.readFileSync(tscWasm));
  parser = new Parser();
  parser.setLanguage(cLang);
});

describe('cWorker instrumentation', { skip: missing }, () => {
  test('preserves #line 1 mapping and skips invalid syntax without throwing', () => {
    const valid = 'int main(void) {\n  int x = 1;\n  return x;\n}\n';
    const out = instrument(valid, parser);
    assert.ok(out.includes('#line 1 "main.c"\n'));
    assert.ok(out.includes('__tw_enter("main")'));
    assert.ok(out.includes('__tw_var("x"'));
    assert.ok(out.includes('__tw_leave()'));

    const broken = 'int main(void) {\n  int x = ;\n}\n';
    assert.equal(instrument(broken, parser), broken);
  });

  test('instruments scalar, array, pointer, and struct-field hooks', () => {
    const code = `
typedef struct {
  int x;
  int y;
} Point;

int sum(int arr[], int n) {
  int s = 0;
  for (int i = 0; i < n; i++) s += arr[i];
  return s;
}

int main(void) {
  int nums[3] = {1, 2, 3};
  int *p = nums;
  Point pt = {4, 5};
  Point *pp = &pt;
  return sum(p, 3);
}
`;
    const inst = instrument(code, parser);
    assert.ok(inst.includes('__tw_arr("nums"'));
    assert.ok(inst.includes('__tw_ptr("p"'));
    assert.ok(inst.includes('__tw_st("pt"'));
    assert.ok(inst.includes('__tw_st("pp"'));
    assert.ok(inst.includes('__tw_ptr("arr"'));
  });
});

describe('cWorker execution and step trace', { skip: missing }, () => {
  test('recursion: factorial call stack, locals, and out offsets', async () => {
    const code = `#include <stdio.h>

int fact(int n) {
    if (n <= 1) return 1;
    return n * fact(n - 1);
}

int main(void) {
    int res = fact(5);
    printf("5! = %d\\n", res);
    return 0;
}`;
    const res = await runC({ source: code, stdin: '', tracing: true, runClang, wasiShim, parser });
    assert.equal(res.exitCode, 0);
    assert.equal(res.error, '');
    assert.equal(res.truncated, false);
    assert.equal(res.stdout, '5! = 120\n');

    const deepest = res.trace.find((s) => s.stack.length === 6);
    assert.ok(deepest, 'expected main + 5 fact frames on stack');
    assert.deepEqual(
      deepest.stack.map((f) => f.fn),
      ['main', 'fact', 'fact', 'fact', 'fact', 'fact']
    );
    assert.deepEqual(
      deepest.stack.slice(1).map((f) => f.locals.n),
      ['5', '4', '3', '2', '1']
    );

    const finalStep = res.trace.at(-1);
    assert.equal(finalStep.stack.length, 1);
    assert.equal(finalStep.stack[0].fn, 'main');
    assert.equal(finalStep.stack[0].locals.res, '120');
    assert.equal(res.stdout.slice(0, finalStep.out), '5! = 120\n');
  });

  test('binary search: iterative and recursive array/pointer inspection', async () => {
    const iterCode = `#include <stdio.h>

int binarySearch(int arr[], int n, int key) {
    int low = 0, high = n - 1;
    while (low <= high) {
        int mid = low + (high - low) / 2;
        if (arr[mid] == key) return mid;
        if (arr[mid] < key) low = mid + 1;
        else high = mid - 1;
    }
    return -1;
}

int main(void) {
    int arr[] = {10, 22, 35, 48, 61, 79, 90};
    int n = sizeof(arr) / sizeof(arr[0]), key = 48;
    int idx = binarySearch(arr, n, key);
    if (idx != -1) printf("Found %d at index %d\\n", key, idx);
    else printf("Element not found\\n");
    return 0;
}`;
    const iterRes = await runC({ source: iterCode, tracing: true, runClang, wasiShim, parser });
    assert.equal(iterRes.exitCode, 0);
    assert.equal(iterRes.error, '');
    assert.equal(iterRes.stdout, 'Found 48 at index 3\n');

    const inSearch = iterRes.trace.find((s) => s.stack.at(-1)?.fn === 'binarySearch' && s.stack.at(-1)?.locals.mid === '3');
    assert.ok(inSearch, 'expected binarySearch frame with mid = 3');
    assert.equal(inSearch.stack[0].locals.arr, '[10, 22, 35, 48, 61, 79, 90]');
    assert.match(inSearch.stack[1].locals.arr, /^0x[0-9a-f]+ -> 10$/);
    assert.equal(iterRes.trace.at(-1).stack[0].locals.idx, '3');

    const recCode = `#include <stdio.h>

int bsearch_rec(int arr[], int lo, int hi, int key) {
    if (lo > hi) return -1;
    int mid = lo + (hi - lo) / 2;
    if (arr[mid] == key) return mid;
    if (arr[mid] < key) return bsearch_rec(arr, mid + 1, hi, key);
    return bsearch_rec(arr, lo, mid - 1, key);
}

int main(void) {
    int a[] = {2, 5, 8, 12, 16, 23, 38};
    int idx = bsearch_rec(a, 0, 6, 23);
    printf("idx=%d\\n", idx);
    return 0;
}`;
    const recRes = await runC({ source: recCode, tracing: true, runClang, wasiShim, parser });
    assert.equal(recRes.exitCode, 0);
    assert.equal(recRes.stdout, 'idx=5\n');
    assert.ok(recRes.trace.some((s) => s.stack.length >= 3 && s.stack.at(-1).fn === 'bsearch_rec'));
    assert.equal(recRes.trace.at(-1).stack[0].locals.idx, '5');
  });

  test('struct + malloc linked list: pointer addresses, NULLs, and struct fields', async () => {
    const code = `#include <stdio.h>
#include <stdlib.h>

struct Node {
    int data;
    struct Node *next;
};

int main(void) {
    struct Node *head = NULL, *tail = NULL;
    for (int i = 1; i <= 3; i++) {
        struct Node *n = (struct Node *)malloc(sizeof(struct Node));
        n->data = i * 10;
        n->next = NULL;
        if (!head) head = tail = n;
        else { tail->next = n; tail = n; }
    }
    struct Node *cur = head;
    while (cur) {
        printf("%d ", cur->data);
        struct Node *tmp = cur;
        cur = cur->next;
        free(tmp);
    }
    printf("\\n");
    return 0;
}`;
    const res = await runC({ source: code, tracing: true, runClang, wasiShim, parser });
    assert.equal(res.exitCode, 0);
    assert.equal(res.error, '');
    assert.equal(res.stdout, '10 20 30 \n');

    const initStep = res.trace.find((s) => s.stack[0].locals.head === 'NULL');
    assert.ok(initStep, 'expected head to start as NULL');

    const linkedStep = res.trace.find(
      (s) =>
        s.line === 18 &&
        /\{data: 10, next: 0x[0-9a-f]+\}/.test(s.stack[0].locals.head || '') &&
        /\{data: 30, next: NULL\}/.test(s.stack[0].locals.tail || '')
    );
    assert.ok(linkedStep, 'expected head and tail to show struct fields and next pointers');

    const printSteps = res.trace.filter((s) => s.line === 21);
    assert.equal(printSteps.length, 3);
    assert.match(printSteps[0].stack[0].locals.cur, /\{data: 10, next: 0x[0-9a-f]+\}/);
    assert.match(printSteps[1].stack[0].locals.cur, /\{data: 20, next: 0x[0-9a-f]+\}/);
    assert.match(printSteps[2].stack[0].locals.cur, /\{data: 30, next: NULL\}/);
    assert.equal(res.trace.at(-1).stack[0].locals.cur, 'NULL');
  });

  test('typedef structs, struct values, struct arrays, strings, scalars, and 2D VLAs', async () => {
    const code = `#include <stdio.h>
#include <stdbool.h>

typedef struct {
    int x, y;
} Point;

int main(void) {
    bool ok = true;
    char ch = 'Z';
    double pi = 3.14;
    long long big = 9000000000LL;
    char name[16] = "PACE";
    const char *msg = "CSE";
    Point p = {3, 4};
    Point pts[2] = {{1, 2}, {5, 6}};
    int rows = 2, cols = 3;
    int grid[rows][cols];
    for (int r = 0; r < rows; r++)
        for (int c = 0; c < cols; c++)
            grid[r][c] = r * 10 + c;
    printf("%s %s %d\\n", name, msg, grid[1][2]);
    return ok && ch && pi > 0 && big > 0 && p.x && pts[0].y ? 0 : 1;
}`;
    const res = await runC({ source: code, tracing: true, runClang, wasiShim, parser });
    assert.equal(res.exitCode, 0);
    assert.equal(res.error, '');
    assert.equal(res.stdout, 'PACE CSE 12\n');

    const retStep = res.trace.at(-1).stack[0].locals;
    assert.equal(retStep.ok, 'true');
    assert.equal(retStep.ch, "'Z' (90)");
    assert.equal(retStep.pi, '3.14');
    assert.equal(retStep.big, '9000000000');
    assert.equal(retStep.name, '"PACE"');
    assert.match(retStep.msg, /^0x[0-9a-f]+ -> "CSE"$/);
    assert.equal(retStep.p, '{x: 3, y: 4}');
    assert.equal(retStep.pts, '[{x: 1, y: 2}, {x: 5, y: 6}]');
    assert.equal(retStep.grid, '[[0, 1, 2], [10, 11, 12]]');
  });

  test('switch/case, do-while, globals, scanf, and tracing=false', async () => {
    const code = `#include <stdio.h>
int g_total = 0;
int main(void) {
    int a = 0, b = 0, step = 0;
    scanf("%d %d", &a, &b);
    switch (a) {
        case 1:
        case 2:
            g_total = a + b;
            break;
        default:
            g_total = -1;
    }
    do {
        step++;
    } while (step < 2);
    printf("total=%d step=%d\\n", g_total, step);
    return 0;
}`;
    const traced = await runC({ source: code, stdin: '2 40\n', tracing: true, runClang, wasiShim, parser });
    assert.equal(traced.exitCode, 0);
    assert.equal(traced.stdout, 'total=42 step=2\n');
    assert.equal(traced.trace.at(-1).stack[0].locals.g_total, '42');
    assert.equal(traced.trace.at(-1).stack[0].locals.step, '2');

    const untraced = await runC({ source: code, stdin: '2 40\n', tracing: false, runClang, wasiShim, parser });
    assert.equal(untraced.exitCode, 0);
    assert.equal(untraced.stdout, 'total=42 step=2\n');
    assert.deepEqual(untraced.trace, []);
  });

  test('compile errors report exact student line numbers', async () => {
    const syntaxErr = `#include <stdio.h>
int main(void) {
    int x = 5;
    int y = ;
    return x;
}`;
    for (const tracing of [false, true]) {
      const res = await runC({ source: syntaxErr, tracing, runClang, wasiShim, parser });
      assert.equal(res.exitCode, 1);
      assert.deepEqual(res.trace, []);
      assert.match(res.error, /main\.c:4:/);
      assert.ok(!res.error.includes('__t_'), 'should not leak internal instrumentation symbols');
    }

    const semanticErr = `#include <stdio.h>
int main(void) {
    int x = 1;
    unknown_var = x + 2;
    return 0;
}`;
    for (const tracing of [false, true]) {
      const res = await runC({ source: semanticErr, tracing, runClang, wasiShim, parser });
      assert.equal(res.exitCode, 1);
      assert.deepEqual(res.trace, []);
      assert.match(res.error, /main\.c:4:/);
      assert.ok(!res.error.includes('__t_'), 'should not leak internal instrumentation symbols');
    }
  });

  test('enforces step limit (1000) and output limit (200000)', async () => {
    const loopCode = `int main(void) {
    int x = 0;
    while (1) {
        x++;
    }
    return 0;
}`;
    const loopRes = await runC({ source: loopCode, tracing: true, runClang, wasiShim, parser });
    assert.equal(loopRes.exitCode, 0);
    assert.equal(loopRes.error, '');
    assert.equal(loopRes.truncated, true);
    assert.equal(loopRes.trace.length, MAX_STEPS);

    const floodCode = `#include <stdio.h>
int main(void) {
    for (int i = 0; i < 10000; i++) {
        printf("012345678901234567890123456789\\n");
    }
    return 0;
}`;
    const floodRes = await runC({ source: floodCode, tracing: false, runClang, wasiShim, parser });
    assert.equal(floodRes.exitCode, 1);
    assert.equal(floodRes.truncated, true);
    assert.equal(floodRes.error, 'Stopped: too much output.');
    assert.ok(floodRes.stdout.length <= MAX_OUTPUT);
  });

  test('reports runtime traps and non-zero exits cleanly', async () => {
    const trapCode = `#include <stdlib.h>
int main(void) {
    int x = 1;
    abort();
    return x;
}`;
    const trapRes = await runC({ source: trapCode, tracing: true, runClang, wasiShim, parser });
    assert.notEqual(trapRes.exitCode, 0);
    assert.ok(trapRes.error.length > 0);
    assert.ok(trapRes.trace.length >= 2);
  });

  test('all courses.json C programs compile and trace cleanly', async () => {
    const courses = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'src/data/content/courses.json'), 'utf8'));
    const snippets = [];
    const walk = (node) => {
      if (Array.isArray(node)) node.forEach(walk);
      else if (node && typeof node === 'object') {
        for (const [k, v] of Object.entries(node)) {
          if (k === 'content' && typeof v === 'string') {
            for (const m of v.matchAll(/```c\b([\s\S]*?)```/g)) snippets.push(m[1].trim());
          } else walk(v);
        }
      }
    };
    walk(courses);
    assert.equal(snippets.length, 7);

    for (const [idx, code] of snippets.entries()) {
      const res = await runC({ source: code, tracing: true, runClang, wasiShim, parser });
      assert.equal(res.exitCode, 0, `course snippet ${idx} failed: ${res.error}`);
      assert.equal(res.error, '', `course snippet ${idx} unexpected error`);
      assert.ok(res.trace.length > 0, `course snippet ${idx} produced empty trace`);
      assert.ok(res.stdout.length > 0, `course snippet ${idx} produced empty stdout`);
    }
  });
});

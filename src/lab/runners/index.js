import { createRunner } from './sandbox.js';
import { createJavaRunner } from './javaRunner.js';
import cSource from './cWorker.js?raw';
import jsSource from './jsWorker.js?raw';
import pySource from './pyWorker.js?raw';

const PY_SAMPLE = `def binary_search(items, key):
    low, high = 0, len(items) - 1
    while low <= high:
        mid = (low + high) // 2
        if items[mid] == key:
            return mid
        if items[mid] < key:
            low = mid + 1
        else:
            high = mid - 1
    return -1

values = [10, 22, 35, 48, 61, 79, 90]
print("Found at index", binary_search(values, 48))
`;

const JS_SAMPLE = `function factorial(n) {
  if (n <= 1) {
    return 1;
  }
  return n * factorial(n - 1);
}

const n = Number(prompt()) || 5;
console.log(n + "! =", factorial(n));
`;

const C_SAMPLE = `#include <stdio.h>

int factorial(int n) {
    if (n <= 1) {
        return 1;
    }
    return n * factorial(n - 1);
}

int main(void) {
    int n;
    if (scanf("%d", &n) != 1) n = 5;
    printf("%d! = %d\\n", n, factorial(n));
    return 0;
}
`;

const JAVA_SAMPLE = `import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner in = new Scanner(System.in);
        int n = in.hasNextInt() ? in.nextInt() : 5;
        long result = 1;
        for (int i = 2; i <= n; i++) result *= i;
        System.out.println(n + "! = " + result);
    }
}
`;

// Each language makes runners with run({source, stdin, tracing}) and stop().
export const LANGUAGES = [
  {
    id: 'c',
    label: 'C',
    fence: ['c'],
    sample: C_SAMPLE,
    // The compiler (about 26 MB) is downloaded while loading; the limit covers compile and run.
    createRunner: () => createRunner(cSource, { keepAlive: true, runTimeoutMs: 15000 })
  },
  {
    id: 'python',
    label: 'Python',
    fence: ['python', 'py'],
    sample: PY_SAMPLE,
    createRunner: () => createRunner(pySource, { keepAlive: true })
  },
  {
    id: 'javascript',
    label: 'JavaScript',
    fence: ['javascript', 'js'],
    sample: JS_SAMPLE,
    createRunner: () => createRunner(jsSource)
  },
  {
    id: 'java',
    label: 'Java',
    fence: ['java'],
    sample: JAVA_SAMPLE,
    // CheerpJ has no step debugger, so there is no Visualize for Java.
    runOnly: true,
    createRunner: createJavaRunner
  }
];

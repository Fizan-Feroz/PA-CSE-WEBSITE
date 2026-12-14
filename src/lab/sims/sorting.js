function makeState(array, overrides = {}) {
  return {
    array: [...array],
    comparing: [],
    swapped: [],
    sorted: [],
    range: null,
    pivot: null,
    comparisons: 0,
    swaps: 0,
    note: '',
    done: false,
    ...overrides
  };
}

function handleTrivial(arr) {
  if (arr.length === 0) {
    return [makeState([], { note: 'Empty array — nothing to sort', done: true })];
  }
  if (arr.length === 1) {
    return [
      makeState(arr, {
        sorted: [0],
        range: [0, 0],
        note: `Single element ${arr[0]} is already sorted`,
        done: true
      })
    ];
  }
  return null;
}

export function bubble(input) {
  const a = [...input];
  const trivial = handleTrivial(a);
  if (trivial) return trivial;

  const n = a.length;
  const states = [];
  const sortedSet = new Set();
  let comparisons = 0;
  let swaps = 0;

  states.push(
    makeState(a, {
      range: [0, n - 1],
      note: `Start Bubble Sort on ${n} elements`
    })
  );

  for (let i = 0; i < n - 1; i += 1) {
    let swappedInPass = false;
    const limit = n - 1 - i;

    for (let j = 0; j < limit; j += 1) {
      comparisons += 1;
      states.push(
        makeState(a, {
          comparing: [j, j + 1],
          sorted: [...sortedSet].sort((x, y) => x - y),
          range: [0, limit],
          comparisons,
          swaps,
          note: `Compare a[${j}]=${a[j]} and a[${j + 1}]=${a[j + 1]}`
        })
      );

      if (a[j] > a[j + 1]) {
        [a[j], a[j + 1]] = [a[j + 1], a[j]];
        swaps += 1;
        swappedInPass = true;
        states.push(
          makeState(a, {
            swapped: [j, j + 1],
            sorted: [...sortedSet].sort((x, y) => x - y),
            range: [0, limit],
            comparisons,
            swaps,
            note: `Swap a[${j}] and a[${j + 1}] -> ${a[j]}, ${a[j + 1]}`
          })
        );
      }
    }

    sortedSet.add(limit);
    if (!swappedInPass) {
      for (let k = 0; k < n; k += 1) sortedSet.add(k);
      states.push(
        makeState(a, {
          sorted: [...sortedSet].sort((x, y) => x - y),
          comparisons,
          swaps,
          note: 'No swaps in pass — array is sorted',
          done: true
        })
      );
      return states;
    }
  }

  for (let k = 0; k < n; k += 1) sortedSet.add(k);
  states.push(
    makeState(a, {
      sorted: [...sortedSet].sort((x, y) => x - y),
      comparisons,
      swaps,
      note: 'Bubble Sort complete',
      done: true
    })
  );
  return states;
}

export function insertion(input) {
  const a = [...input];
  const trivial = handleTrivial(a);
  if (trivial) return trivial;

  const n = a.length;
  const states = [];
  let comparisons = 0;
  let swaps = 0;

  const prefix = (end) => Array.from({ length: end }, (_, idx) => idx);

  states.push(
    makeState(a, {
      sorted: [0],
      range: [0, 0],
      note: `Start Insertion Sort: a[0]=${a[0]} forms initial sorted prefix`
    })
  );

  for (let i = 1; i < n; i += 1) {
    const key = a[i];
    states.push(
      makeState(a, {
        comparing: [i],
        sorted: prefix(i),
        range: [0, i],
        pivot: i,
        comparisons,
        swaps,
        note: `Pick key a[${i}]=${key} to insert into [0..${i - 1}]`
      })
    );

    let j = i - 1;
    while (j >= 0) {
      comparisons += 1;
      states.push(
        makeState(a, {
          comparing: [j, j + 1],
          sorted: prefix(i),
          range: [0, i],
          pivot: j + 1,
          comparisons,
          swaps,
          note: `Compare a[${j}]=${a[j]} with key ${key}`
        })
      );

      if (a[j] > key) {
        [a[j], a[j + 1]] = [a[j + 1], a[j]];
        swaps += 1;
        states.push(
          makeState(a, {
            swapped: [j, j + 1],
            sorted: prefix(i),
            range: [0, i],
            pivot: j,
            comparisons,
            swaps,
            note: `Shift ${a[j + 1]} right; move key ${key} to index ${j}`
          })
        );
        j -= 1;
      } else {
        break;
      }
    }

    states.push(
      makeState(a, {
        sorted: prefix(i + 1),
        range: [0, i],
        comparisons,
        swaps,
        note: `Prefix [0..${i}] is now sorted`
      })
    );
  }

  states.push(
    makeState(a, {
      sorted: prefix(n),
      comparisons,
      swaps,
      note: 'Insertion Sort complete',
      done: true
    })
  );
  return states;
}

export function merge(input) {
  const a = [...input];
  const trivial = handleTrivial(a);
  if (trivial) return trivial;

  const n = a.length;
  const states = [];
  let comparisons = 0;
  let swaps = 0;

  states.push(
    makeState(a, {
      range: [0, n - 1],
      note: `Start Merge Sort on [0..${n - 1}]`
    })
  );

  function sortRange(lo, hi) {
    if (lo >= hi) return;
    const mid = Math.floor((lo + hi) / 2);

    states.push(
      makeState(a, {
        range: [lo, hi],
        pivot: mid,
        comparisons,
        swaps,
        note: `Divide [${lo}..${hi}] into [${lo}..${mid}] and [${mid + 1}..${hi}]`
      })
    );

    sortRange(lo, mid);
    sortRange(mid + 1, hi);

    let lPtr = lo;
    let lEnd = mid;
    let rPtr = mid + 1;

    while (lPtr <= lEnd && rPtr <= hi) {
      comparisons += 1;
      states.push(
        makeState(a, {
          comparing: [lPtr, rPtr],
          range: [lo, hi],
          pivot: mid,
          comparisons,
          swaps,
          note: `Merge [${lo}..${hi}]: compare a[${lPtr}]=${a[lPtr]} and a[${rPtr}]=${a[rPtr]}`
        })
      );

      if (a[lPtr] <= a[rPtr]) {
        lPtr += 1;
      } else {
        const val = a[rPtr];
        for (let k = rPtr; k > lPtr; k -= 1) {
          a[k] = a[k - 1];
        }
        a[lPtr] = val;
        swaps += 1;

        states.push(
          makeState(a, {
            swapped: [lPtr],
            range: [lo, hi],
            pivot: mid,
            comparisons,
            swaps,
            note: `Place ${val} at index ${lPtr} during merge of [${lo}..${hi}]`
          })
        );

        lPtr += 1;
        lEnd += 1;
        rPtr += 1;
      }
    }
  }

  sortRange(0, n - 1);

  states.push(
    makeState(a, {
      sorted: Array.from({ length: n }, (_, idx) => idx),
      comparisons,
      swaps,
      note: 'Merge Sort complete',
      done: true
    })
  );
  return states;
}

export function quick(input) {
  const a = [...input];
  const trivial = handleTrivial(a);
  if (trivial) return trivial;

  const n = a.length;
  const states = [];
  const sortedSet = new Set();
  let comparisons = 0;
  let swaps = 0;

  const sortedList = () => [...sortedSet].sort((x, y) => x - y);

  states.push(
    makeState(a, {
      range: [0, n - 1],
      note: `Start Quick Sort (Lomuto partition) on [0..${n - 1}]`
    })
  );

  function sortRange(lo, hi) {
    if (lo > hi) return;
    if (lo === hi) {
      sortedSet.add(lo);
      states.push(
        makeState(a, {
          sorted: sortedList(),
          range: [lo, hi],
          comparisons,
          swaps,
          note: `Single element a[${lo}]=${a[lo]} is in final position`
        })
      );
      return;
    }

    const pivotVal = a[hi];
    let i = lo - 1;

    states.push(
      makeState(a, {
        sorted: sortedList(),
        range: [lo, hi],
        pivot: hi,
        comparisons,
        swaps,
        note: `Partition [${lo}..${hi}] around pivot a[${hi}]=${pivotVal}`
      })
    );

    for (let j = lo; j < hi; j += 1) {
      comparisons += 1;
      states.push(
        makeState(a, {
          comparing: [j, hi],
          sorted: sortedList(),
          range: [lo, hi],
          pivot: hi,
          comparisons,
          swaps,
          note: `Compare a[${j}]=${a[j]} with pivot ${pivotVal}`
        })
      );

      if (a[j] <= pivotVal) {
        i += 1;
        if (i !== j) {
          [a[i], a[j]] = [a[j], a[i]];
          swaps += 1;
          states.push(
            makeState(a, {
              swapped: [i, j],
              sorted: sortedList(),
              range: [lo, hi],
              pivot: hi,
              comparisons,
              swaps,
              note: `Swap a[${i}] and a[${j}] (${a[i]} <= pivot ${pivotVal})`
            })
          );
        }
      }
    }

    const p = i + 1;
    const swappedIndices = [];
    if (p !== hi) {
      [a[p], a[hi]] = [a[hi], a[p]];
      swaps += 1;
      swappedIndices.push(p, hi);
    }
    sortedSet.add(p);

    states.push(
      makeState(a, {
        swapped: swappedIndices,
        sorted: sortedList(),
        range: [lo, hi],
        pivot: p,
        comparisons,
        swaps,
        note: `Pivot ${pivotVal} settled at index ${p}`
      })
    );

    sortRange(lo, p - 1);
    sortRange(p + 1, hi);
  }

  sortRange(0, n - 1);

  for (let k = 0; k < n; k += 1) sortedSet.add(k);
  states.push(
    makeState(a, {
      sorted: sortedList(),
      comparisons,
      swaps,
      note: 'Quick Sort complete',
      done: true
    })
  );
  return states;
}

export function heap(input) {
  const a = [...input];
  const trivial = handleTrivial(a);
  if (trivial) return trivial;

  const n = a.length;
  const states = [];
  const sortedSet = new Set();
  let comparisons = 0;
  let swaps = 0;

  const sortedList = () => [...sortedSet].sort((x, y) => x - y);

  states.push(
    makeState(a, {
      range: [0, n - 1],
      note: `Start Heap Sort: build max-heap on ${n} elements`
    })
  );

  function siftDown(size, rootStart, phaseLabel) {
    let root = rootStart;
    while (true) {
      let largest = root;
      const left = 2 * root + 1;
      const right = 2 * root + 2;

      if (left < size) {
        comparisons += 1;
        states.push(
          makeState(a, {
            comparing: [largest, left],
            sorted: sortedList(),
            range: [0, size - 1],
            pivot: root,
            comparisons,
            swaps,
            note: `${phaseLabel}: compare node ${a[largest]} with left child ${a[left]}`
          })
        );
        if (a[left] > a[largest]) largest = left;
      }

      if (right < size) {
        comparisons += 1;
        states.push(
          makeState(a, {
            comparing: [largest, right],
            sorted: sortedList(),
            range: [0, size - 1],
            pivot: root,
            comparisons,
            swaps,
            note: `${phaseLabel}: compare ${a[largest]} with right child ${a[right]}`
          })
        );
        if (a[right] > a[largest]) largest = right;
      }

      if (largest === root) break;

      [a[root], a[largest]] = [a[largest], a[root]];
      swaps += 1;
      states.push(
        makeState(a, {
          swapped: [root, largest],
          sorted: sortedList(),
          range: [0, size - 1],
          pivot: largest,
          comparisons,
          swaps,
          note: `${phaseLabel}: swap a[${root}] and a[${largest}]`
        })
      );
      root = largest;
    }
  }

  for (let i = Math.floor(n / 2) - 1; i >= 0; i -= 1) {
    siftDown(n, i, 'Build heap');
  }

  states.push(
    makeState(a, {
      range: [0, n - 1],
      pivot: 0,
      comparisons,
      swaps,
      note: `Max-heap built with root ${a[0]}`
    })
  );

  for (let end = n - 1; end > 0; end -= 1) {
    [a[0], a[end]] = [a[end], a[0]];
    swaps += 1;
    sortedSet.add(end);

    states.push(
      makeState(a, {
        swapped: [0, end],
        sorted: sortedList(),
        range: [0, end - 1],
        comparisons,
        swaps,
        note: `Extract max ${a[end]} to sorted index ${end}`
      })
    );

    siftDown(end, 0, 'Heapify');
  }

  sortedSet.add(0);
  states.push(
    makeState(a, {
      sorted: sortedList(),
      comparisons,
      swaps,
      note: 'Heap Sort complete',
      done: true
    })
  );
  return states;
}

export function binarySearch(input, target) {
  const a = [...input];
  const n = a.length;
  const states = [];
  let comparisons = 0;

  const makeSearchState = (overrides = {}) =>
    makeState(a, {
      low: 0,
      high: n - 1,
      mid: null,
      target,
      foundIndex: -1,
      comparisons,
      swaps: 0,
      ...overrides
    });

  if (n === 0) {
    return [
      makeSearchState({
        low: 0,
        high: -1,
        range: null,
        note: `Empty array — target ${target} not found`,
        done: true
      })
    ];
  }

  const alreadySorted = a.every((v, idx) => idx === 0 || a[idx - 1] <= v);
  if (!alreadySorted) {
    a.sort((x, y) => x - y);
    states.push(
      makeSearchState({
        range: [0, n - 1],
        note: `Sorted input ascending before Binary Search for ${target}`
      })
    );
  } else {
    states.push(
      makeSearchState({
        range: [0, n - 1],
        note: `Search [${0}..${n - 1}] for target ${target}`
      })
    );
  }

  let low = 0;
  let high = n - 1;

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    comparisons += 1;

    states.push(
      makeSearchState({
        low,
        high,
        mid,
        comparing: [mid],
        range: [low, high],
        pivot: mid,
        note: `Check mid=${mid} (a[${mid}]=${a[mid]}) vs target ${target}`
      })
    );

    if (a[mid] === target) {
      states.push(
        makeSearchState({
          low,
          high,
          mid,
          foundIndex: mid,
          sorted: [mid],
          range: [mid, mid],
          pivot: mid,
          note: `Found target ${target} at index ${mid}`,
          done: true
        })
      );
      return states;
    }

    if (a[mid] < target) {
      low = mid + 1;
      if (low <= high) {
        states.push(
          makeSearchState({
            low,
            high,
            mid,
            range: [low, high],
            note: `${a[mid]} < ${target} -> narrow to right half [${low}..${high}]`
          })
        );
      }
    } else {
      high = mid - 1;
      if (low <= high) {
        states.push(
          makeSearchState({
            low,
            high,
            mid,
            range: [low, high],
            note: `${a[mid]} > ${target} -> narrow to left half [${low}..${high}]`
          })
        );
      }
    }
  }

  states.push(
    makeSearchState({
      low,
      high,
      mid: null,
      foundIndex: -1,
      range: null,
      note: `Search window empty — target ${target} not found`,
      done: true
    })
  );
  return states;
}

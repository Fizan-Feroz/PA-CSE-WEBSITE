// Pure simulation engines for Digital Design & Computer Organization (VTU BCS302):
// 1. Truth Table -> Gray-Code K-Map -> Quine-McCluskey + Petrick Minimal SOP & POS -> AND/OR/NOT Netlist
// 2. Clocked Flip-Flops (SR, JK, D, T)
// 3. 3-Bit Synchronous Counter (Up, Down, Mod-6, Gray)

const DEFAULT_VARS = ['A', 'B', 'C', 'D'];

const GRAY_1 = [0, 1];
const GRAY_2 = [0, 1, 3, 2];

export function grayCode(bits) {
  if (bits === 1) return [...GRAY_1];
  if (bits === 2) return [...GRAY_2];
  throw new Error(`Unsupported Gray-code bit width: ${bits}`);
}

function popcount(n) {
  let x = n;
  let count = 0;
  while (x > 0) {
    count += x & 1;
    x >>= 1;
  }
  return count;
}

function popcountBig(n) {
  let x = n;
  let count = 0;
  while (x > 0n) {
    if (x & 1n) count += 1;
    x >>= 1n;
  }
  return count;
}

function toBinary(value, width) {
  return value.toString(2).padStart(width, '0');
}

function toPattern(bits, mask, numVars) {
  let out = '';
  for (let i = numVars - 1; i >= 0; i -= 1) {
    const bitFlag = 1 << i;
    if (mask & bitFlag) out += '-';
    else out += (bits & bitFlag) ? '1' : '0';
  }
  return out;
}

function normalizeOutputs(numVars, outputs) {
  if (!Number.isInteger(numVars) || numVars < 2 || numVars > 4) {
    throw new Error('Number of variables must be an integer between 2 and 4.');
  }
  const expectedLen = 1 << numVars;
  if (!Array.isArray(outputs) || outputs.length !== expectedLen) {
    throw new Error(`Outputs must be an array of length ${expectedLen} for ${numVars} variables.`);
  }
  return outputs.map((raw, idx) => {
    if (raw === 0 || raw === '0') return 0;
    if (raw === 1 || raw === '1') return 1;
    if (typeof raw === 'string') {
      const upper = raw.trim().toUpperCase();
      if (upper === 'X' || upper === 'D') return 'X';
    }
    throw new Error(`Invalid truth table output "${raw}" at row ${idx}. Use 0, 1, or X.`);
  });
}

function normalizeVarNames(numVars, varNames) {
  if (varNames === undefined) {
    return DEFAULT_VARS.slice(0, numVars);
  }
  if (!Array.isArray(varNames) || varNames.length !== numVars) {
    throw new Error(`Variable names must be an array of length ${numVars}.`);
  }
  const seen = new Set();
  return varNames.map((name, idx) => {
    const clean = String(name ?? '').trim();
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(clean)) {
      throw new Error(`Invalid variable name "${name}" at index ${idx}.`);
    }
    if (seen.has(clean)) {
      throw new Error(`Duplicate variable name "${clean}".`);
    }
    seen.add(clean);
    return clean;
  });
}

export function outputsFromMinterms(numVars, minterms, dontCares = []) {
  if (!Number.isInteger(numVars) || numVars < 2 || numVars > 4) {
    throw new Error('Number of variables must be an integer between 2 and 4.');
  }
  if (!Array.isArray(minterms) || !Array.isArray(dontCares)) {
    throw new Error('Minterms and don\'t-cares must be arrays.');
  }
  const size = 1 << numVars;
  const out = Array(size).fill(0);
  const dcSet = new Set();

  for (const d of dontCares) {
    if (!Number.isInteger(d) || d < 0 || d >= size) {
      throw new Error(`Don't-care index ${d} is out of range [0..${size - 1}].`);
    }
    dcSet.add(d);
    out[d] = 'X';
  }
  for (const m of minterms) {
    if (!Number.isInteger(m) || m < 0 || m >= size) {
      throw new Error(`Minterm index ${m} is out of range [0..${size - 1}].`);
    }
    if (dcSet.has(m)) {
      throw new Error(`Index ${m} cannot be both a minterm (1) and a don't-care (X).`);
    }
    out[m] = 1;
  }
  return out;
}

export function buildKmapGrid(numVars, outputs) {
  const norm = normalizeOutputs(numVars, outputs);
  const rowBits = Math.floor(numVars / 2);
  const colBits = Math.ceil(numVars / 2);
  const rowOrder = grayCode(rowBits);
  const colOrder = grayCode(colBits);
  const rowLabels = rowOrder.map((v) => toBinary(v, rowBits));
  const colLabels = colOrder.map((v) => toBinary(v, colBits));

  const grid = rowOrder.map((rVal, rIdx) =>
    colOrder.map((cVal, cIdx) => {
      const minterm = (rVal << colBits) | cVal;
      return {
        row: rIdx,
        col: cIdx,
        minterm,
        bits: toBinary(minterm, numVars),
        value: norm[minterm]
      };
    })
  );

  return {
    rowBits,
    colBits,
    rowOrder,
    colOrder,
    rowLabels,
    colLabels,
    grid
  };
}

function matchPatternSlice(val, patSlice, bitCount) {
  for (let i = 0; i < bitCount; i += 1) {
    const ch = patSlice[i];
    if (ch === '-') continue;
    const bit = (val >> (bitCount - 1 - i)) & 1;
    if (String(bit) !== ch) return false;
  }
  return true;
}

function contiguousRuns(indices, totalLen) {
  if (indices.length === 0) return [];
  if (indices.length === totalLen) {
    return [{ start: 0, span: totalLen, wrapStart: false, wrapEnd: false }];
  }
  if (totalLen === 4 && indices.length === 2 && indices[0] === 0 && indices[1] === 3) {
    return [
      { start: 0, span: 1, wrapStart: true, wrapEnd: false },
      { start: 3, span: 1, wrapStart: false, wrapEnd: true }
    ];
  }
  const runs = [];
  let start = indices[0];
  let span = 1;
  for (let i = 1; i < indices.length; i += 1) {
    if (indices[i] === indices[i - 1] + 1) {
      span += 1;
    } else {
      runs.push({ start, span, wrapStart: false, wrapEnd: false });
      start = indices[i];
      span = 1;
    }
  }
  runs.push({ start, span, wrapStart: false, wrapEnd: false });
  return runs;
}

function computeGroupLayout(pattern, numVars, kmap) {
  const { rowBits, colBits, rowOrder, colOrder, grid } = kmap;
  const rPat = pattern.slice(0, rowBits);
  const cPat = pattern.slice(rowBits, numVars);

  const matchingRows = [];
  for (let r = 0; r < rowOrder.length; r += 1) {
    if (matchPatternSlice(rowOrder[r], rPat, rowBits)) matchingRows.push(r);
  }
  const matchingCols = [];
  for (let c = 0; c < colOrder.length; c += 1) {
    if (matchPatternSlice(colOrder[c], cPat, colBits)) matchingCols.push(c);
  }

  const cells = [];
  for (const r of matchingRows) {
    for (const c of matchingCols) {
      const cell = grid[r][c];
      cells.push({ row: r, col: c, minterm: cell.minterm, value: cell.value });
    }
  }

  const rRuns = contiguousRuns(matchingRows, rowOrder.length);
  const cRuns = contiguousRuns(matchingCols, colOrder.length);
  const segments = [];
  for (const rr of rRuns) {
    for (const cc of cRuns) {
      segments.push({
        rStart: rr.start,
        rSpan: rr.span,
        cStart: cc.start,
        cSpan: cc.span,
        openTop: rr.wrapStart,
        openBottom: rr.wrapEnd,
        openLeft: cc.wrapStart,
        openRight: cc.wrapEnd
      });
    }
  }

  return { cells, segments };
}

function formatTermFromPattern(pattern, varNames, form) {
  const multiChar = varNames.some((v) => v.length > 1);
  const literals = [];

  for (let i = 0; i < pattern.length; i += 1) {
    const ch = pattern[i];
    if (ch === '-') continue;
    const name = varNames[i];
    const complemented = form === 'sop' ? ch === '0' : ch === '1';
    literals.push({
      varName: name,
      complemented,
      node: complemented ? `${name}'` : name,
      text: complemented ? `${name}'` : name
    });
  }

  if (literals.length === 0) {
    return {
      literals: [],
      text: form === 'sop' ? '1' : '0'
    };
  }

  if (form === 'sop') {
    const text = literals.map((l) => l.text).join(multiChar ? '·' : '');
    return { literals, text };
  }

  return {
    literals,
    text: literals.map((l) => l.text).join(' + ')
  };
}

function formatExpression(groups, form) {
  if (groups.length === 0) {
    return form === 'sop' ? '0' : '1';
  }
  if (form === 'sop') {
    return groups.map((g) => g.term).join(' + ');
  }
  if (groups.length === 1) {
    return groups[0].term;
  }
  return groups.map((g) => `(${g.term})`).join('');
}

function cloneBuckets(buckets) {
  return buckets.map((bucket) =>
    bucket.map((item) => ({
      bits: item.bits,
      mask: item.mask,
      pattern: item.pattern,
      minterms: [...item.minterms],
      used: item.used
    }))
  );
}

function solveQuineMcCluskey({ numVars, targetMinterms, dontCares, varNames, form, kmap }) {
  const allIndices = [...new Set([...targetMinterms, ...dontCares])].sort((a, b) => a - b);

  if (targetMinterms.length === 0) {
    const expression = form === 'sop' ? '0' : '1';
    return {
      form,
      expression,
      qmPasses: [],
      primeImplicants: [],
      essentialIndices: [],
      groups: [],
      chart: { rows: [], cols: [] }
    };
  }

  if (allIndices.length === (1 << numVars)) {
    const pattern = '-'.repeat(numVars);
    const { cells, segments } = computeGroupLayout(pattern, numVars, kmap);
    const termObj = formatTermFromPattern(pattern, varNames, form);
    const group = {
      pattern,
      term: termObj.text,
      literals: termObj.literals,
      literalCount: 0,
      minterms: [...allIndices],
      coveredTargets: [...targetMinterms],
      essential: true,
      cells,
      segments
    };
    return {
      form,
      expression: termObj.text,
      qmPasses: [
        {
          round: 0,
          buckets: [],
          mergedCount: 0,
          primesSoFar: [pattern]
        }
      ],
      primeImplicants: [group],
      essentialIndices: [0],
      groups: [group],
      chart: {
        cols: [...targetMinterms],
        rows: [{ pattern, term: termObj.text, covers: [...targetMinterms], essential: true }]
      }
    };
  }

  let buckets = Array.from({ length: numVars + 1 }, () => []);
  for (const m of allIndices) {
    const ones = popcount(m);
    buckets[ones].push({
      bits: m,
      mask: 0,
      pattern: toPattern(m, 0, numVars),
      minterms: [m],
      used: false
    });
  }

  const qmPasses = [];
  const primeMap = new Map();
  let round = 1;

  while (buckets.some((b) => b.length > 0)) {
    const nextBuckets = Array.from({ length: numVars + 1 }, () => []);
    const seenNext = new Set();
    let mergedCount = 0;

    for (let g = 0; g < numVars; g += 1) {
      const curr = buckets[g];
      const next = buckets[g + 1];
      if (curr.length === 0 || next.length === 0) continue;

      for (const a of curr) {
        for (const b of next) {
          if (a.mask !== b.mask) continue;
          const diff = a.bits ^ b.bits;
          if (diff === 0 || (diff & (diff - 1)) !== 0) continue;

          a.used = true;
          b.used = true;
          mergedCount += 1;

          const newMask = a.mask | diff;
          const newBits = a.bits & ~newMask;
          const key = `${newBits}:${newMask}`;
          if (!seenNext.has(key)) {
            seenNext.add(key);
            const mergedMinterms = [...new Set([...a.minterms, ...b.minterms])].sort((x, y) => x - y);
            nextBuckets[popcount(newBits)].push({
              bits: newBits,
              mask: newMask,
              pattern: toPattern(newBits, newMask, numVars),
              minterms: mergedMinterms,
              used: false
            });
          }
        }
      }
    }

    for (const bucket of buckets) {
      for (const item of bucket) {
        if (!item.used && !primeMap.has(item.pattern)) {
          primeMap.set(item.pattern, item);
        }
      }
    }

    qmPasses.push({
      round,
      buckets: cloneBuckets(buckets),
      mergedCount,
      primesSoFar: [...primeMap.keys()]
    });

    if (mergedCount === 0) break;
    buckets = nextBuckets;
    round += 1;
  }

  const targetSet = new Set(targetMinterms);
  const primeImplicants = [...primeMap.values()]
    .map((pi) => {
      const coveredTargets = pi.minterms.filter((m) => targetSet.has(m));
      const termObj = formatTermFromPattern(pi.pattern, varNames, form);
      const { cells, segments } = computeGroupLayout(pi.pattern, numVars, kmap);
      return {
        pattern: pi.pattern,
        term: termObj.text,
        literals: termObj.literals,
        literalCount: termObj.literals.length,
        minterms: [...pi.minterms],
        coveredTargets,
        essential: false,
        cells,
        segments
      };
    })
    .filter((pi) => pi.coveredTargets.length > 0)
    .sort((a, b) => (b.minterms.length - a.minterms.length) || a.pattern.localeCompare(b.pattern));

  const essentialSet = new Set();
  for (const m of targetMinterms) {
    const covering = [];
    for (let i = 0; i < primeImplicants.length; i += 1) {
      if (primeImplicants[i].coveredTargets.includes(m)) covering.push(i);
    }
    if (covering.length === 1) {
      essentialSet.add(covering[0]);
    }
  }

  for (const idx of essentialSet) {
    primeImplicants[idx].essential = true;
  }

  const essentialIndices = [...essentialSet].sort((a, b) => a - b);
  const coveredByEssential = new Set();
  for (const idx of essentialIndices) {
    for (const m of primeImplicants[idx].coveredTargets) {
      coveredByEssential.add(m);
    }
  }

  const remainingTargets = targetMinterms.filter((m) => !coveredByEssential.has(m));
  let chosenExtra = [];

  if (remainingTargets.length > 0) {
    const remainingPIs = [];
    for (let i = 0; i < primeImplicants.length; i += 1) {
      if (!essentialSet.has(i)) remainingPIs.push(i);
    }

    let products = [0n];
    for (const m of remainingTargets) {
      const coveringChoices = remainingPIs.filter((piIdx) =>
        primeImplicants[piIdx].coveredTargets.includes(m)
      );
      const nextMasks = new Set();
      for (const mask of products) {
        for (const piIdx of coveringChoices) {
          nextMasks.add(mask | (1n << BigInt(piIdx)));
        }
      }

      const sortedMasks = [...nextMasks].sort((a, b) => popcountBig(a) - popcountBig(b));
      const absorbed = [];
      for (const cand of sortedMasks) {
        let subsumed = false;
        for (const kept of absorbed) {
          if ((kept & cand) === kept) {
            subsumed = true;
            break;
          }
        }
        if (!subsumed) absorbed.push(cand);
      }
      products = absorbed;
    }

    let bestScore = null;
    let bestList = [];
    for (const mask of products) {
      const list = [];
      let totalLiterals = 0;
      for (let i = 0; i < primeImplicants.length; i += 1) {
        if (mask & (1n << BigInt(i))) {
          list.push(i);
          totalLiterals += primeImplicants[i].literalCount;
        }
      }
      const key = list.map((i) => primeImplicants[i].pattern).join(',');
      if (
        !bestScore ||
        list.length < bestScore.terms ||
        (list.length === bestScore.terms && totalLiterals < bestScore.literals) ||
        (list.length === bestScore.terms && totalLiterals === bestScore.literals && key < bestScore.key)
      ) {
        bestScore = { terms: list.length, literals: totalLiterals, key };
        bestList = list;
      }
    }
    chosenExtra = bestList;
  }

  const selectedIndices = [...new Set([...essentialIndices, ...chosenExtra])].sort((a, b) => a - b);
  const groups = selectedIndices.map((idx) => ({
    ...primeImplicants[idx],
    literals: primeImplicants[idx].literals.map((l) => ({ ...l })),
    minterms: [...primeImplicants[idx].minterms],
    coveredTargets: [...primeImplicants[idx].coveredTargets],
    cells: primeImplicants[idx].cells.map((c) => ({ ...c })),
    segments: primeImplicants[idx].segments.map((s) => ({ ...s }))
  }));

  return {
    form,
    expression: formatExpression(groups, form),
    qmPasses,
    primeImplicants,
    essentialIndices,
    groups,
    chart: {
      cols: [...targetMinterms],
      rows: primeImplicants.map((pi) => ({
        pattern: pi.pattern,
        term: pi.term,
        covers: [...pi.coveredTargets],
        essential: pi.essential
      }))
    }
  };
}

export function buildGateCircuit({ varNames, form, groups, expression }) {
  const inputs = [...varNames];

  if (expression === '0' || expression === '1') {
    const constVal = expression === '1' ? 1 : 0;
    return {
      form,
      inputs,
      expression,
      constValue: constVal,
      inverters: [],
      level1Gates: [],
      level2Gate: null,
      directTerms: [],
      outputSource: `CONST_${constVal}`
    };
  }

  const neededComplements = new Set();
  for (const g of groups) {
    for (const lit of g.literals) {
      if (lit.complemented) neededComplements.add(lit.varName);
    }
  }

  const inverters = inputs
    .filter((v) => neededComplements.has(v))
    .map((v) => ({
      id: `NOT_${v}`,
      type: 'NOT',
      varName: v,
      inNode: v,
      outNode: `${v}'`
    }));

  const level1Type = form === 'sop' ? 'AND' : 'OR';
  const level2Type = form === 'sop' ? 'OR' : 'AND';

  const level1Gates = [];
  const level2Inputs = [];
  const directTerms = [];

  groups.forEach((g, idx) => {
    if (g.literals.length === 1) {
      const litNode = g.literals[0].node;
      level2Inputs.push(litNode);
      directTerms.push({ groupIndex: idx, node: litNode, term: g.term });
    } else if (g.literals.length > 1) {
      const outNode = `T${idx}`;
      level1Gates.push({
        id: `G1_${idx}`,
        type: level1Type,
        inputs: g.literals.map((l) => l.node),
        outNode,
        term: g.term,
        groupIndex: idx
      });
      level2Inputs.push(outNode);
    }
  });

  let level2Gate = null;
  let outputSource;

  if (level2Inputs.length === 1) {
    outputSource = level2Inputs[0];
  } else {
    level2Gate = {
      id: 'G2_OUT',
      type: level2Type,
      inputs: level2Inputs,
      outNode: 'F'
    };
    outputSource = 'F';
  }

  return {
    form,
    inputs,
    expression,
    constValue: null,
    inverters,
    level1Gates,
    level2Gate,
    directTerms,
    outputSource
  };
}

export function evaluateCircuit(circuit, assignment) {
  if (!circuit || !Array.isArray(circuit.inputs)) {
    throw new Error('Invalid gate circuit object.');
  }

  const signals = {};
  if (Array.isArray(assignment)) {
    if (assignment.length !== circuit.inputs.length) {
      throw new Error(`Assignment array must have length ${circuit.inputs.length}.`);
    }
    circuit.inputs.forEach((name, idx) => {
      const val = assignment[idx];
      if (val !== 0 && val !== 1) {
        throw new Error(`Signal for ${name} must be 0 or 1.`);
      }
      signals[name] = val;
    });
  } else if (assignment && typeof assignment === 'object') {
    for (const name of circuit.inputs) {
      const val = assignment[name];
      if (val !== 0 && val !== 1) {
        throw new Error(`Signal for ${name} must be 0 or 1.`);
      }
      signals[name] = val;
    }
  } else {
    throw new Error('Assignment must be an object or array of binary values.');
  }

  if (circuit.constValue !== null && circuit.constValue !== undefined) {
    signals[circuit.outputSource] = circuit.constValue;
    signals.F = circuit.constValue;
    return { signals, output: circuit.constValue };
  }

  for (const inv of circuit.inverters) {
    signals[inv.outNode] = signals[inv.inNode] === 1 ? 0 : 1;
  }

  for (const gate of circuit.level1Gates) {
    const vals = gate.inputs.map((n) => signals[n]);
    signals[gate.outNode] =
      gate.type === 'AND' ? (vals.every((v) => v === 1) ? 1 : 0) : (vals.some((v) => v === 1) ? 1 : 0);
  }

  if (circuit.level2Gate) {
    const vals = circuit.level2Gate.inputs.map((n) => signals[n]);
    signals[circuit.level2Gate.outNode] =
      circuit.level2Gate.type === 'AND'
        ? vals.every((v) => v === 1)
          ? 1
          : 0
        : vals.some((v) => v === 1)
          ? 1
          : 0;
  }

  const output = signals[circuit.outputSource];
  signals.F = output;
  return { signals, output };
}

export function solveKmap({ numVars, outputs, varNames, form = 'sop' }) {
  if (form !== 'sop' && form !== 'pos') {
    throw new Error(`Unsupported K-map form "${form}". Use "sop" or "pos".`);
  }

  const normOutputs = normalizeOutputs(numVars, outputs);
  const cleanVars = normalizeVarNames(numVars, varNames);
  const kmap = buildKmapGrid(numVars, normOutputs);

  const onMinterms = [];
  const offMinterms = [];
  const dcMinterms = [];
  for (let m = 0; m < normOutputs.length; m += 1) {
    if (normOutputs[m] === 1) onMinterms.push(m);
    else if (normOutputs[m] === 0) offMinterms.push(m);
    else dcMinterms.push(m);
  }

  const sopCore = solveQuineMcCluskey({
    numVars,
    targetMinterms: onMinterms,
    dontCares: dcMinterms,
    varNames: cleanVars,
    form: 'sop',
    kmap
  });
  const posCore = solveQuineMcCluskey({
    numVars,
    targetMinterms: offMinterms,
    dontCares: dcMinterms,
    varNames: cleanVars,
    form: 'pos',
    kmap
  });

  const sop = {
    ...sopCore,
    circuit: buildGateCircuit({
      varNames: cleanVars,
      form: 'sop',
      groups: sopCore.groups,
      expression: sopCore.expression
    })
  };
  const pos = {
    ...posCore,
    circuit: buildGateCircuit({
      varNames: cleanVars,
      form: 'pos',
      groups: posCore.groups,
      expression: posCore.expression
    })
  };

  const active = form === 'sop' ? sop : pos;
  const targetLabel = form === 'sop' ? '1-cells (minterms)' : '0-cells (maxterms)';
  const steps = [];

  const makeStep = (overrides) => ({
    phase: 'map',
    form,
    numVars,
    varNames: [...cleanVars],
    outputs: [...normOutputs],
    minterms: [...onMinterms],
    maxterms: [...offMinterms],
    dontCares: [...dcMinterms],
    kmap,
    qmPass: null,
    primeImplicants: active.primeImplicants,
    essentialIndices: [...active.essentialIndices],
    activeGroupIndex: null,
    groups: [],
    expression: '',
    sop,
    pos,
    circuit: active.circuit,
    done: false,
    note: '',
    ...overrides
  });

  steps.push(
    makeStep({
      phase: 'map',
      note: `Populated ${numVars}-variable Gray-code K-map (${onMinterms.length} ones, ${offMinterms.length} zeros, ${dcMinterms.length} don't-cares). Solving minimal ${form.toUpperCase()} by grouping ${targetLabel}.`
    })
  );

  for (const pass of active.qmPasses) {
    const noun = pass.mergedCount === 1 ? 'pair' : 'pairs';
    steps.push(
      makeStep({
        phase: 'qm-combine',
        qmPass: pass,
        note: `QM Pass ${pass.round}: grouped ${targetLabel} + don't-cares by 1-bit count, merged ${pass.mergedCount} adjacent ${noun}; prime implicants so far: ${pass.primesSoFar.length}.`
      })
    );
  }

  if (active.primeImplicants.length > 0) {
    const epiNames = active.essentialIndices.map((idx) => active.primeImplicants[idx].term);
    const epiGroups = active.essentialIndices.map((idx) => active.primeImplicants[idx]);
    steps.push(
      makeStep({
        phase: 'epi',
        groups: epiGroups,
        expression: formatExpression(epiGroups, form),
        note:
          epiNames.length > 0
            ? `Prime implicant chart identified ${epiNames.length} essential prime implicant(s): ${epiNames.join(', ')}.`
            : 'No essential prime implicants found (cyclic core) — applying Petrick\'s method for minimum cover.'
      })
    );
  }

  for (let i = 0; i < active.groups.length; i += 1) {
    const soFar = active.groups.slice(0, i + 1);
    const g = active.groups[i];
    steps.push(
      makeStep({
        phase: 'group',
        activeGroupIndex: i,
        groups: soFar,
        expression: formatExpression(soFar, form),
        note: `Group ${i + 1}/${active.groups.length}: loop ${g.pattern} covers {${g.minterms.join(', ')}} -> ${g.essential ? 'essential' : 'Petrick'} term "${g.term}".`
      })
    );
  }

  steps.push(
    makeStep({
      phase: 'circuit',
      groups: active.groups,
      expression: active.expression,
      done: true,
      note: `Minimal ${form.toUpperCase()}: F = ${active.expression}. Gate schematic wired with ${active.circuit.inverters.length} NOT, ${active.circuit.level1Gates.length} ${form === 'sop' ? 'AND' : 'OR'}, and ${active.circuit.level2Gate ? 1 : 0} ${form === 'sop' ? 'OR' : 'AND'} gate(s).`
    })
  );

  return steps;
}

function assertBinary(val, label) {
  if (val !== 0 && val !== 1) {
    throw new Error(`${label} must be binary 0 or 1 (received ${val}).`);
  }
  return val;
}

export function simulateFlipFlop(rawType, sequence, options = {}) {
  const type = String(rawType ?? '').trim().toUpperCase();
  if (!['SR', 'JK', 'D', 'T'].includes(type)) {
    throw new Error(`Unsupported flip-flop type "${rawType}". Use SR, JK, D, or T.`);
  }
  if (!Array.isArray(sequence) || sequence.length === 0) {
    throw new Error('Clock sequence must contain at least one input cycle.');
  }

  const initialQ = options.initialQ === undefined ? 0 : assertBinary(options.initialQ, 'Initial Q');

  const normalizedInputs = sequence.map((item, idx) => {
    if (!item || typeof item !== 'object') {
      throw new Error(`Cycle ${idx + 1} input must be an object.`);
    }
    if (type === 'SR') {
      return {
        S: assertBinary(item.S ?? item.s, `Cycle ${idx + 1} S`),
        R: assertBinary(item.R ?? item.r, `Cycle ${idx + 1} R`)
      };
    }
    if (type === 'JK') {
      return {
        J: assertBinary(item.J ?? item.j, `Cycle ${idx + 1} J`),
        K: assertBinary(item.K ?? item.k, `Cycle ${idx + 1} K`)
      };
    }
    if (type === 'D') {
      return { D: assertBinary(item.D ?? item.d, `Cycle ${idx + 1} D`) };
    }
    return { T: assertBinary(item.T ?? item.t, `Cycle ${idx + 1} T`) };
  });

  const history = [
    {
      cycle: 0,
      inputs: null,
      qPrev: initialQ,
      q: initialQ,
      qBar: initialQ === 1 ? 0 : 1,
      action: 'Initial',
      invalid: false
    }
  ];

  const steps = [
    {
      type,
      cycle: 0,
      inputs: null,
      qPrev: initialQ,
      q: initialQ,
      qBar: initialQ === 1 ? 0 : 1,
      action: 'Initial',
      invalid: false,
      history: history.map((h) => ({ ...h })),
      done: false,
      note: `Initial ${type} flip-flop state before rising edge 1: Q = ${initialQ}, Q' = ${initialQ === 1 ? 0 : 1}.`
    }
  ];

  let qCurr = initialQ;

  for (let i = 0; i < normalizedInputs.length; i += 1) {
    const cycle = i + 1;
    const inp = normalizedInputs[i];
    const qPrev = qCurr;
    let qNext;
    let action;
    let invalid = false;

    if (type === 'SR') {
      if (inp.S === 0 && inp.R === 0) {
        qNext = qPrev;
        action = qPrev === 'X' ? 'Hold (Indeterminate)' : 'Hold';
        invalid = qPrev === 'X';
      } else if (inp.S === 0 && inp.R === 1) {
        qNext = 0;
        action = 'Reset';
      } else if (inp.S === 1 && inp.R === 0) {
        qNext = 1;
        action = 'Set';
      } else {
        qNext = 'X';
        action = 'Invalid';
        invalid = true;
      }
    } else if (type === 'JK') {
      if (inp.J === 0 && inp.K === 0) {
        qNext = qPrev;
        action = 'Hold';
      } else if (inp.J === 0 && inp.K === 1) {
        qNext = 0;
        action = 'Reset';
      } else if (inp.J === 1 && inp.K === 0) {
        qNext = 1;
        action = 'Set';
      } else {
        qNext = qPrev === 1 ? 0 : 1;
        action = 'Toggle';
      }
    } else if (type === 'D') {
      qNext = inp.D;
      action = inp.D === 1 ? 'Set' : 'Reset';
    } else {
      if (inp.T === 0) {
        qNext = qPrev;
        action = 'Hold';
      } else {
        qNext = qPrev === 1 ? 0 : 1;
        action = 'Toggle';
      }
    }

    const qBarNext = qNext === 'X' ? 'X' : qNext === 1 ? 0 : 1;
    qCurr = qNext;

    const entry = {
      cycle,
      inputs: { ...inp },
      qPrev,
      q: qNext,
      qBar: qBarNext,
      action,
      invalid
    };
    history.push(entry);

    const inputDesc = Object.entries(inp)
      .map(([k, v]) => `${k}=${v}`)
      .join(', ');
    const note = invalid && action === 'Invalid'
      ? `Cycle ${cycle} (↑CLK): ${inputDesc} is forbidden in an SR flip-flop -> Q(t+1) = X (indeterminate).`
      : `Cycle ${cycle} (↑CLK): ${inputDesc} -> ${action}, Q changes ${qPrev} -> ${qNext}.`;

    steps.push({
      type,
      cycle,
      inputs: { ...inp },
      qPrev,
      q: qNext,
      qBar: qBarNext,
      action,
      invalid,
      history: history.map((h) => ({ ...h, inputs: h.inputs ? { ...h.inputs } : null })),
      done: i === normalizedInputs.length - 1,
      note
    });
  }

  return steps;
}

const COUNTER_MODES = {
  up: {
    label: '3-Bit Synchronous Up Counter',
    equations: { J2: 'Q1·Q0', K2: 'Q1·Q0', J1: 'Q0', K1: 'Q0', J0: '1', K0: '1' },
    excite: (q2, q1, q0) => ({
      j2: q1 & q0,
      k2: q1 & q0,
      j1: q0,
      k1: q0,
      j0: 1,
      k0: 1
    })
  },
  down: {
    label: '3-Bit Synchronous Down Counter',
    equations: { J2: "Q1'·Q0'", K2: "Q1'·Q0'", J1: "Q0'", K1: "Q0'", J0: '1', K0: '1' },
    excite: (q2, q1, q0) => ({
      j2: (q1 ^ 1) & (q0 ^ 1),
      k2: (q1 ^ 1) & (q0 ^ 1),
      j1: q0 ^ 1,
      k1: q0 ^ 1,
      j0: 1,
      k0: 1
    })
  },
  mod6: {
    label: 'Mod-6 Synchronous Counter (0–5)',
    equations: { J2: 'Q1·Q0', K2: 'Q0', J1: "Q2'·Q0", K1: 'Q0', J0: '1', K0: '1' },
    excite: (q2, q1, q0) => ({
      j2: q1 & q0,
      k2: q0,
      j1: (q2 ^ 1) & q0,
      k1: q0,
      j0: 1,
      k0: 1
    })
  },
  gray: {
    label: '3-Bit Synchronous Gray Counter',
    equations: { J2: "Q1·Q0'", K2: "Q1'·Q0'", J1: "Q2'·Q0", K1: 'Q2·Q0', J0: "(Q2⊕Q1)'", K0: 'Q2⊕Q1' },
    excite: (q2, q1, q0) => ({
      j2: q1 & (q0 ^ 1),
      k2: (q1 ^ 1) & (q0 ^ 1),
      j1: (q2 ^ 1) & q0,
      k1: q2 & q0,
      j0: (q2 ^ q1) ^ 1,
      k0: q2 ^ q1
    })
  }
};

function jkNext(q, j, k) {
  if (j === 0 && k === 0) return q;
  if (j === 0 && k === 1) return 0;
  if (j === 1 && k === 0) return 1;
  return q === 1 ? 0 : 1;
}

function jkAction(j, k) {
  if (j === 0 && k === 0) return 'Hold';
  if (j === 0 && k === 1) return 'Reset';
  if (j === 1 && k === 0) return 'Set';
  return 'Toggle';
}

export function simulateCounter({ mode = 'up', initial = 0, cycles = 8 } = {}) {
  const spec = COUNTER_MODES[mode];
  if (!spec) {
    throw new Error(`Unsupported counter mode "${mode}". Use up, down, mod6, or gray.`);
  }
  if (!Number.isInteger(initial) || initial < 0 || initial > 7) {
    throw new Error('Initial counter state must be an integer between 0 and 7.');
  }
  if (!Number.isInteger(cycles) || cycles < 1 || cycles > 32) {
    throw new Error('Counter clock cycles must be an integer between 1 and 32.');
  }

  let q2 = (initial >> 2) & 1;
  let q1 = (initial >> 1) & 1;
  let q0 = initial & 1;

  const makeEntry = (cycle, prevBits, excApplied, currQ2, currQ1, currQ0) => {
    const decimal = (currQ2 << 2) | (currQ1 << 1) | currQ0;
    const bits = `${currQ2}${currQ1}${currQ0}`;
    const nextExc = spec.excite(currQ2, currQ1, currQ0);
    const nq2 = jkNext(currQ2, nextExc.j2, nextExc.k2);
    const nq1 = jkNext(currQ1, nextExc.j1, nextExc.k1);
    const nq0 = jkNext(currQ0, nextExc.j0, nextExc.k0);
    const nextDecimal = (nq2 << 2) | (nq1 << 1) | nq0;
    return {
      cycle,
      q2: currQ2,
      q1: currQ1,
      q0: currQ0,
      bits,
      decimal,
      prevBits,
      appliedExcitation: excApplied,
      excitation: nextExc,
      nextBits: `${nq2}${nq1}${nq0}`,
      nextDecimal
    };
  };

  const firstEntry = makeEntry(0, null, null, q2, q1, q0);
  const history = [firstEntry];
  const steps = [
    {
      mode,
      modeLabel: spec.label,
      equations: { ...spec.equations },
      ...firstEntry,
      history: history.map((h) => ({
        ...h,
        excitation: { ...h.excitation },
        appliedExcitation: null
      })),
      done: false,
      note: `Cycle 0 (Initial): Q2Q1Q0 = ${firstEntry.bits} (${firstEntry.decimal}). Ready on CLK↑ with J2K2=${firstEntry.excitation.j2}${firstEntry.excitation.k2}, J1K1=${firstEntry.excitation.j1}${firstEntry.excitation.k1}, J0K0=${firstEntry.excitation.j0}${firstEntry.excitation.k0}.`
    }
  ];

  for (let c = 1; c <= cycles; c += 1) {
    const prevBits = `${q2}${q1}${q0}`;
    const prevDec = (q2 << 2) | (q1 << 1) | q0;
    const exc = spec.excite(q2, q1, q0);

    q2 = jkNext(q2, exc.j2, exc.k2);
    q1 = jkNext(q1, exc.j1, exc.k1);
    q0 = jkNext(q0, exc.j0, exc.k0);

    const entry = makeEntry(c, prevBits, exc, q2, q1, q0);
    history.push(entry);

    const note = `Cycle ${c} (↑CLK): ${prevBits} (${prevDec}) -> ${entry.bits} (${entry.decimal}) [FF2 ${jkAction(exc.j2, exc.k2)}, FF1 ${jkAction(exc.j1, exc.k1)}, FF0 ${jkAction(exc.j0, exc.k0)}].`;

    steps.push({
      mode,
      modeLabel: spec.label,
      equations: { ...spec.equations },
      ...entry,
      history: history.map((h) => ({
        ...h,
        excitation: { ...h.excitation },
        appliedExcitation: h.appliedExcitation ? { ...h.appliedExcitation } : null
      })),
      done: c === cycles,
      note
    });
  }

  return steps;
}

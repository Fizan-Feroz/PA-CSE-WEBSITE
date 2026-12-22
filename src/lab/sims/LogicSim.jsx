import React, { useState } from 'react';
import { firstRun, useLinkRun, useSimInput } from './simInputs.js';
import { Activity, AlertTriangle, Binary, Cpu, Play, RotateCcw } from 'lucide-react';
import StepPlayer from '../StepPlayer.jsx';
import {
  evaluateCircuit,
  outputsFromMinterms,
  simulateCounter,
  simulateFlipFlop,
  solveKmap
} from './logic.js';

const CARD = 'rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] shadow-print p-4';
const WELL = 'rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] p-3';
const BTN = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] border-2 border-[#111111] shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-40 disabled:cursor-default';
const INPUT = 'w-full rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] px-2.5 py-1.5 font-mono text-xs outline-none focus:bg-white';
const LABEL = 'block font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69] mb-1';

const GROUP_COLORS = [
  '#102D69',
  '#991B1B',
  '#165B33',
  '#B45309',
  '#4C1D95',
  '#0F766E'
];

const KMAP_PRESETS = [
  {
    id: 'mano-3-8',
    label: 'Mano Ex 3.8 (4-Var)',
    numVars: 4,
    minterms: '0, 1, 2, 5, 8, 9, 10',
    dontCares: ''
  },
  {
    id: 'mano-3-9',
    label: "Don't-Cares (Ex 3.9)",
    numVars: 4,
    minterms: '1, 3, 7, 11, 15',
    dontCares: '0, 2, 5'
  },
  {
    id: 'corner-wrap',
    label: '4-Corner Wrap',
    numVars: 4,
    minterms: '0, 2, 8, 10',
    dontCares: ''
  },
  {
    id: 'full-adder-cout',
    label: 'Full Adder Cout',
    numVars: 3,
    minterms: '3, 5, 6, 7',
    dontCares: ''
  },
  {
    id: 'cyclic-3var',
    label: 'Cyclic (No EPI)',
    numVars: 3,
    minterms: '0, 1, 2, 5, 6, 7',
    dontCares: ''
  },
  {
    id: 'xor-2var',
    label: '2-Var XOR',
    numVars: 2,
    minterms: '1, 2',
    dontCares: ''
  }
];

const FF_TYPES = [
  { id: 'SR', label: 'SR Flip-Flop', eq: "Q(t+1) = S + R'Q (SR = 0)" },
  { id: 'JK', label: 'JK Flip-Flop', eq: "Q(t+1) = JQ' + K'Q" },
  { id: 'D', label: 'D Flip-Flop', eq: 'Q(t+1) = D' },
  { id: 'T', label: 'T Flip-Flop', eq: 'Q(t+1) = T ⊕ Q' }
];

const FF_PRESETS = {
  SR: {
    initialQ: 0,
    a: '1, 0, 0, 1, 0, 1',
    b: '0, 0, 1, 1, 0, 0',
    hint: 'Set -> Hold -> Reset -> Invalid(1,1) -> Hold -> Set'
  },
  JK: {
    initialQ: 1,
    a: '0, 1, 1, 1, 0, 1',
    b: '0, 1, 0, 1, 1, 1',
    hint: 'Hold -> Toggle -> Set -> Toggle -> Reset -> Toggle'
  },
  D: {
    initialQ: 0,
    a: '1, 1, 0, 1, 0, 0',
    b: '',
    hint: 'Follows D input on every rising clock edge'
  },
  T: {
    initialQ: 0,
    a: '1, 0, 1, 1, 0, 1',
    b: '',
    hint: 'Toggles output whenever T = 1'
  }
};

const FF_CHAR_TABLES = {
  SR: [
    ['0', '0', 'Q(t)', 'Hold (No change)'],
    ['0', '1', '0', 'Reset'],
    ['1', '0', '1', 'Set'],
    ['1', '1', 'X', 'Invalid / Forbidden']
  ],
  JK: [
    ['0', '0', 'Q(t)', 'Hold (No change)'],
    ['0', '1', '0', 'Reset'],
    ['1', '0', '1', 'Set'],
    ['1', '1', "Q'(t)", 'Toggle']
  ],
  D: [
    ['0', '—', '0', 'Reset'],
    ['1', '—', '1', 'Set']
  ],
  T: [
    ['0', '—', 'Q(t)', 'Hold'],
    ['1', '—', "Q'(t)", 'Toggle']
  ]
};

const COUNTER_MODES = [
  { id: 'up', label: 'Sync Up (0→7)', hint: 'Mod-8 Binary Up Counter' },
  { id: 'down', label: 'Sync Down (7→0)', hint: 'Mod-8 Binary Down Counter' },
  { id: 'mod6', label: 'Mod-6 (0→5)', hint: 'Self-correcting BCD/Mod-6 Counter' },
  { id: 'gray', label: 'Gray Code', hint: 'Single-bit-change Synchronous Sequence' }
];

function parseStrictInt(raw) {
  const s = String(raw ?? '').trim();
  if (!/^-?\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) ? n : null;
}

function parseIndexList(raw, maxVal, fieldLabel) {
  const tokens = String(raw ?? '')
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean);
  const nums = [];
  const seen = new Set();

  for (const tok of tokens) {
    const val = parseStrictInt(tok);
    if (val === null || val < 0 || val > maxVal) {
      return {
        error: `${fieldLabel}: "${tok}" must be an integer between 0 and ${maxVal}.`
      };
    }
    if (!seen.has(val)) {
      seen.add(val);
      nums.push(val);
    }
  }
  nums.sort((a, b) => a - b);
  return { values: nums };
}

function outputsToLists(outputs) {
  const ones = [];
  const dcs = [];
  outputs.forEach((val, idx) => {
    if (val === 1) ones.push(idx);
    else if (val === 'X') dcs.push(idx);
  });
  return {
    mintermsText: ones.join(', '),
    dontCaresText: dcs.join(', ')
  };
}

function cycleOutputValue(val) {
  if (val === 0) return 1;
  if (val === 1) return 'X';
  return 0;
}

function parseBitStream(raw, label) {
  const tokens = String(raw ?? '')
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean);
  if (tokens.length === 0) {
    return { error: `${label}: enter at least 1 binary value (0 or 1).` };
  }
  if (tokens.length > 16) {
    return { error: `${label}: sequence is capped at 16 clock cycles for readable waveforms.` };
  }
  const bits = [];
  for (let i = 0; i < tokens.length; i += 1) {
    if (tokens[i] !== '0' && tokens[i] !== '1') {
      return { error: `${label}: token "${tokens[i]}" at cycle ${i + 1} must be 0 or 1.` };
    }
    bits.push(Number(tokens[i]));
  }
  return { bits };
}

function KmapGridSvg({ step, probeMinterm, onCellClick }) {
  const { kmap, numVars, varNames, groups } = step;
  const { rowLabels, colLabels, grid } = kmap;
  const rows = rowLabels.length;
  const cols = colLabels.length;

  const rowHeader = numVars === 4 ? `${varNames[0]}${varNames[1]}` : varNames[0];
  const colHeader = numVars === 2 ? varNames[1] : varNames.slice(numVars === 3 ? 1 : 2).join('');

  const x0 = 76;
  const y0 = 56;
  const cellW = 74;
  const cellH = 58;
  const width = x0 + cols * cellW + 24;
  const height = y0 + rows * cellH + 22;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full max-w-[440px] mx-auto block"
      role="img"
      aria-label="Gray-code Karnaugh Map"
    >
      {/* Diagonal variable header */}
      <line x1={18} y1={16} x2={x0} y2={y0} stroke="#111111" strokeWidth="2" />
      <text x={x0 - 8} y={28} textAnchor="end" className="font-mono text-[11px] font-bold fill-[#102D69]">
        {colHeader}
      </text>
      <text x={22} y={y0 - 8} textAnchor="start" className="font-mono text-[11px] font-bold fill-[#102D69]">
        {rowHeader}
      </text>

      {/* Column Gray-code headers */}
      {colLabels.map((lbl, c) => (
        <text
          key={`col-${lbl}`}
          x={x0 + c * cellW + cellW / 2}
          y={y0 - 12}
          textAnchor="middle"
          className="font-mono text-xs font-bold fill-[#111111]"
        >
          {lbl}
        </text>
      ))}

      {/* Row Gray-code headers */}
      {rowLabels.map((lbl, r) => (
        <text
          key={`row-${lbl}`}
          x={x0 - 12}
          y={y0 + r * cellH + cellH / 2 + 4}
          textAnchor="end"
          className="font-mono text-xs font-bold fill-[#111111]"
        >
          {lbl}
        </text>
      ))}

      {/* Cells */}
      {grid.map((rowArr) =>
        rowArr.map((cell) => {
          const cx = x0 + cell.col * cellW;
          const cy = y0 + cell.row * cellH;
          const isProbed = cell.minterm === probeMinterm;
          let fill = '#F6F2EB';
          if (isProbed) fill = '#F5B700';
          else if (cell.value === 1) fill = '#E6DED4';
          else if (cell.value === 'X') fill = '#FEF3C7';

          return (
            <g
              key={cell.minterm}
              onClick={() => onCellClick(cell.minterm)}
              className="cursor-pointer"
            >
              <rect
                x={cx}
                y={cy}
                width={cellW}
                height={cellH}
                fill={fill}
                stroke="#111111"
                strokeWidth="2"
              />
              <text
                x={cx + 5}
                y={cy + 13}
                className="font-mono text-[10px] fill-[#111111]/65"
              >
                m{cell.minterm}
              </text>
              <text
                x={cx + cellW / 2}
                y={cy + cellH / 2 + 7}
                textAnchor="middle"
                className={`font-mono text-xl font-bold ${
                  cell.value === 1
                    ? 'fill-[#102D69]'
                    : cell.value === 'X'
                      ? 'fill-[#B45309]'
                      : 'fill-[#111111]/70'
                }`}
              >
                {cell.value}
              </text>
            </g>
          );
        })
      )}

      {/* K-map group loop overlays */}
      {groups.map((grp, gIdx) => {
        const color = GROUP_COLORS[gIdx % GROUP_COLORS.length];
        const pad = 5 + (gIdx % 4) * 3.5;
        const isFocused = step.activeGroupIndex === gIdx;

        return grp.segments.map((seg, sIdx) => {
          const left = x0 + seg.cStart * cellW + (seg.openLeft ? 0 : pad);
          const right = x0 + (seg.cStart + seg.cSpan) * cellW - (seg.openRight ? 0 : pad);
          const top = y0 + seg.rStart * cellH + (seg.openTop ? 0 : pad);
          const bottom = y0 + (seg.rStart + seg.rSpan) * cellH - (seg.openBottom ? 0 : pad);
          const strokeWidth = isFocused ? 3.5 : 2.5;

          return (
            <g key={`${grp.pattern}-${gIdx}-${sIdx}`} pointerEvents="none">
              <rect
                x={left}
                y={top}
                width={Math.max(4, right - left)}
                height={Math.max(4, bottom - top)}
                fill={color}
                fillOpacity={isFocused ? 0.14 : 0.06}
              />
              {!seg.openTop && (
                <line x1={left} y1={top} x2={right} y2={top} stroke={color} strokeWidth={strokeWidth} />
              )}
              {!seg.openBottom && (
                <line x1={left} y1={bottom} x2={right} y2={bottom} stroke={color} strokeWidth={strokeWidth} />
              )}
              {!seg.openLeft && (
                <line x1={left} y1={top} x2={left} y2={bottom} stroke={color} strokeWidth={strokeWidth} />
              )}
              {!seg.openRight && (
                <line x1={right} y1={top} x2={right} y2={bottom} stroke={color} strokeWidth={strokeWidth} />
              )}
            </g>
          );
        });
      })}
    </svg>
  );
}

function GateShape({ type, x, y, w, h, active, label }) {
  const fill = active === 1 ? '#F5B700' : '#F6F2EB';
  const stroke = active === 1 ? '#102D69' : '#111111';

  if (type === 'AND') {
    const r = h / 2;
    const bodyEnd = x + w - r;
    const d = `M ${x} ${y} L ${bodyEnd} ${y} A ${r} ${r} 0 0 1 ${bodyEnd} ${y + h} L ${x} ${y + h} Z`;
    return (
      <g>
        <path d={d} fill={fill} stroke={stroke} strokeWidth="2.5" />
        <text x={x + w * 0.42} y={y + h / 2 + 4} textAnchor="middle" className="font-tech text-[11px] font-bold fill-[#111111]">
          {label}
        </text>
      </g>
    );
  }

  // IEEE OR gate
  const d = `M ${x} ${y} Q ${x + 12} ${y + h / 2} ${x} ${y + h} L ${x + w * 0.48} ${y + h} Q ${x + w * 0.85} ${y + h} ${x + w} ${y + h / 2} Q ${x + w * 0.85} ${y} ${x + w * 0.48} ${y} Z`;
  return (
    <g>
      <path d={d} fill={fill} stroke={stroke} strokeWidth="2.5" />
      <text x={x + w * 0.52} y={y + h / 2 + 4} textAnchor="middle" className="font-tech text-[11px] font-bold fill-[#111111]">
        {label}
      </text>
    </g>
  );
}

function GateCircuitSvg({ circuit, assignment }) {
  const evalRes = evaluateCircuit(circuit, assignment);
  const { signals, output } = evalRes;
  const { inputs, inverters, level1Gates, level2Gate, directTerms, constValue, outputSource } = circuit;

  const wireStroke = (sig) => (sig === 1 ? '#102D69' : '#111111');
  const wireOpacity = (sig) => (sig === 1 ? 1 : 0.45);
  const wireWidth = (sig) => (sig === 1 ? 3 : 1.8);

  if (constValue !== null && constValue !== undefined) {
    return (
      <svg viewBox="0 0 460 110" className="w-full max-w-lg mx-auto block" role="img" aria-label="Constant gate circuit">
        <rect
          x={90}
          y={32}
          width={96}
          height={44}
          rx={2}
          fill={constValue === 1 ? '#F5B700' : '#F6F2EB'}
          stroke="#111111"
          strokeWidth="2.5"
        />
        <text x={138} y={59} textAnchor="middle" className="font-mono text-sm font-bold fill-[#111111]">
          CONST {constValue}
        </text>
        <line
          x1={186}
          y1={54}
          x2={345}
          y2={54}
          stroke={wireStroke(constValue)}
          strokeWidth={wireWidth(constValue)}
          strokeOpacity={wireOpacity(constValue)}
        />
        <rect
          x={345}
          y={36}
          width={68}
          height={36}
          rx={2}
          fill={output === 1 ? '#102D69' : '#F6F2EB'}
          stroke="#111111"
          strokeWidth="2.5"
        />
        <text
          x={379}
          y={58}
          textAnchor="middle"
          className={`font-mono text-sm font-bold ${output === 1 ? 'fill-[#F6F2EB]' : 'fill-[#111111]'}`}
        >
          F = {output}
        </text>
      </svg>
    );
  }

  const railXs = {};
  let cursorX = 76;
  const invSet = new Set(inverters.map((i) => i.varName));
  for (const v of inputs) {
    railXs[v] = cursorX;
    cursorX += 22;
    if (invSet.has(v)) {
      railXs[`${v}'`] = cursorX;
      cursorX += 24;
    }
  }

  const busRight = Math.max(cursorX + 18, 220);
  const topBusY = 26 + inputs.length * 28 + 14;

  // Ordered items feeding level 2 (or directly to F)
  const rowItems = [];
  for (const g of level1Gates) {
    rowItems.push({ kind: 'gate', gate: g, node: g.outNode, order: g.groupIndex });
  }
  for (const d of directTerms) {
    rowItems.push({ kind: 'direct', node: d.node, order: d.groupIndex });
  }
  rowItems.sort((a, b) => a.order - b.order);

  const rowSpacing = 62;
  const rowsStartY = topBusY + 18;
  const rowsTotalH = Math.max(1, rowItems.length) * rowSpacing;
  const svgHeight = Math.max(200, rowsStartY + rowsTotalH + 26);
  const busBottomY = rowsStartY + (rowItems.length - 1) * rowSpacing + 30;

  const l1GateX = busRight + 26;
  const l1GateW = 54;
  const l1GateH = 40;
  const l2GateX = l1GateX + l1GateW + 96;
  const l2GateW = 62;
  const l2GateH = Math.max(48, Math.min(110, rowItems.length * 22 + 18));
  const l2GateY = rowsStartY + ((rowItems.length - 1) * rowSpacing + l1GateH) / 2 - l2GateH / 2;
  const outX = level2Gate ? l2GateX + l2GateW + 44 : l1GateX + l1GateW + 58;
  const svgWidth = outX + 86;

  return (
    <svg
      viewBox={`0 0 ${svgWidth} ${svgHeight}`}
      className="w-full h-auto block"
      role="img"
      aria-label="Live Boolean gate wiring schematic"
    >
      {/* Input pins and vertical rails */}
      {inputs.map((v, idx) => {
        const py = 26 + idx * 28;
        const val = signals[v];
        const rx = railXs[v];
        const hasInv = invSet.has(v);
        const invX = railXs[`${v}'`];
        const invVal = signals[`${v}'`];

        return (
          <g key={v}>
            <rect
              x={10}
              y={py - 10}
              width={40}
              height={20}
              rx={2}
              fill={val === 1 ? '#F5B700' : '#F6F2EB'}
              stroke="#111111"
              strokeWidth="2"
            />
            <text x={30} y={py + 4} textAnchor="middle" className="font-mono text-[11px] font-bold fill-[#111111]">
              {v}={val}
            </text>
            <line
              x1={50}
              y1={py}
              x2={rx}
              y2={py}
              stroke={wireStroke(val)}
              strokeWidth={wireWidth(val)}
              strokeOpacity={wireOpacity(val)}
            />
            <circle cx={rx} cy={py} r={3} fill={wireStroke(val)} />
            <line
              x1={rx}
              y1={py}
              x2={rx}
              y2={busBottomY}
              stroke={wireStroke(val)}
              strokeWidth={wireWidth(val)}
              strokeOpacity={wireOpacity(val)}
            />

            {hasInv && (
              <g>
                {/* Small vertical-drop NOT inverter off the variable line */}
                <line
                  x1={rx}
                  y1={py}
                  x2={invX}
                  y2={py}
                  stroke={wireStroke(val)}
                  strokeWidth={wireWidth(val)}
                  strokeOpacity={wireOpacity(val)}
                />
                <polygon
                  points={`${invX - 7},${py + 5} ${invX + 7},${py + 5} ${invX},${py + 17}`}
                  fill={invVal === 1 ? '#F5B700' : '#F6F2EB'}
                  stroke="#111111"
                  strokeWidth="1.8"
                />
                <circle
                  cx={invX}
                  cy={py + 20}
                  r={3}
                  fill={invVal === 1 ? '#F5B700' : '#F6F2EB'}
                  stroke="#111111"
                  strokeWidth="1.8"
                />
                <line
                  x1={invX}
                  y1={py + 23}
                  x2={invX}
                  y2={busBottomY}
                  stroke={wireStroke(invVal)}
                  strokeWidth={wireWidth(invVal)}
                  strokeOpacity={wireOpacity(invVal)}
                />
              </g>
            )}
          </g>
        );
      })}

      {/* Level-1 Gates and Direct Literal Wires */}
      {rowItems.map((item, rIdx) => {
        const gy = rowsStartY + rIdx * rowSpacing;
        const midY = gy + l1GateH / 2;
        const outSig = signals[item.node];

        const targetJoinX = level2Gate ? l2GateX : outX;
        const l2PinCount = level2Gate ? level2Gate.inputs.length : 1;
        const l2PinY = level2Gate
          ? l2GateY + ((rIdx + 1) * l2GateH) / (l2PinCount + 1)
          : midY;
        const l2AttachOffset =
          level2Gate && level2Gate.type === 'OR'
            ? (() => {
                const t = (l2PinY - l2GateY) / l2GateH;
                return 2 * t * (1 - t) * 12;
              })()
            : 0;
        const routeX = l1GateX + l1GateW + 24 + rIdx * 10;

        if (item.kind === 'direct') {
          const rx = railXs[item.node];
          return (
            <g key={`direct-${item.node}-${rIdx}`}>
              <circle cx={rx} cy={midY} r={3.5} fill={wireStroke(outSig)} />
              <path
                d={`M ${rx} ${midY} L ${routeX} ${midY} L ${routeX} ${l2PinY} L ${targetJoinX + l2AttachOffset} ${l2PinY}`}
                fill="none"
                stroke={wireStroke(outSig)}
                strokeWidth={wireWidth(outSig)}
                strokeOpacity={wireOpacity(outSig)}
              />
            </g>
          );
        }

        const { gate } = item;
        const gSig = signals[gate.outNode];
        const pinCount = gate.inputs.length;

        return (
          <g key={gate.id}>
            {gate.inputs.map((inpNode, pIdx) => {
              const rx = railXs[inpNode];
              const pSig = signals[inpNode];
              const pinY = gy + ((pIdx + 1) * l1GateH) / (pinCount + 1);
              const attachOffset =
                gate.type === 'OR'
                  ? (() => {
                      const t = (pinY - gy) / l1GateH;
                      return 2 * t * (1 - t) * 12;
                    })()
                  : 0;
              return (
                <g key={`${gate.id}-${inpNode}-${pIdx}`}>
                  <circle cx={rx} cy={pinY} r={3.2} fill={wireStroke(pSig)} />
                  <line
                    x1={rx}
                    y1={pinY}
                    x2={l1GateX + attachOffset}
                    y2={pinY}
                    stroke={wireStroke(pSig)}
                    strokeWidth={wireWidth(pSig)}
                    strokeOpacity={wireOpacity(pSig)}
                  />
                </g>
              );
            })}

            <GateShape
              type={gate.type}
              x={l1GateX}
              y={gy}
              w={l1GateW}
              h={l1GateH}
              active={gSig}
              label={gate.type}
            />

            <path
              d={`M ${l1GateX + l1GateW} ${midY} L ${routeX} ${midY} L ${routeX} ${l2PinY} L ${targetJoinX + l2AttachOffset} ${l2PinY}`}
              fill="none"
              stroke={wireStroke(gSig)}
              strokeWidth={wireWidth(gSig)}
              strokeOpacity={wireOpacity(gSig)}
            />
          </g>
        );
      })}

      {/* Level-2 Gate & Output Terminal */}
      {level2Gate && (
        <g>
          <GateShape
            type={level2Gate.type}
            x={l2GateX}
            y={l2GateY}
            w={l2GateW}
            h={l2GateH}
            active={output}
            label={level2Gate.type}
          />
          <line
            x1={l2GateX + l2GateW}
            y1={l2GateY + l2GateH / 2}
            x2={outX}
            y2={l2GateY + l2GateH / 2}
            stroke={wireStroke(output)}
            strokeWidth={wireWidth(output)}
            strokeOpacity={wireOpacity(output)}
          />
        </g>
      )}

      {(() => {
        const outY = level2Gate
          ? l2GateY + l2GateH / 2
          : rowsStartY + l1GateH / 2;
        const val = signals[outputSource];
        return (
          <g>
            <rect
              x={outX}
              y={outY - 18}
              width={74}
              height={36}
              rx={2}
              fill={val === 1 ? '#102D69' : '#F6F2EB'}
              stroke="#111111"
              strokeWidth="2.5"
            />
            <text
              x={outX + 37}
              y={outY + 5}
              textAnchor="middle"
              className={`font-mono text-sm font-bold ${val === 1 ? 'fill-[#F6F2EB]' : 'fill-[#111111]'}`}
            >
              F = {val}
            </text>
          </g>
        );
      })()}
    </svg>
  );
}

function KmapAndGatesPanel() {
  const initPreset = KMAP_PRESETS[0];
  const initOutputs = outputsFromMinterms(4, [0, 1, 2, 5, 8, 9, 10]);

  const [numVars, setNumVars] = useSimInput('kmap_vars', initPreset.numVars, [2, 3, 4]);
  const [form, setForm] = useSimInput('kmap_form', 'sop', ['sop', 'pos']);
  const [mintermsText, setMintermsText] = useSimInput('kmap_minterms', initPreset.minterms);
  const [dontCaresText, setDontCaresText] = useSimInput('kmap_dontcares', initPreset.dontCares);
  // A shared link may set the variable count and lists, so the first table is built from them.
  const [outputs, setOutputs] = useState(() =>
    firstRun(
      () => {
        const maxVal = (1 << numVars) - 1;
        const m = parseIndexList(mintermsText, maxVal, 'Minterms');
        const d = parseIndexList(dontCaresText, maxVal, "Don't-cares");
        if (m.error || d.error) throw new Error('bad lists');
        return outputsFromMinterms(numVars, m.values, d.values);
      },
      () => (numVars === 4 ? initOutputs : Array(1 << numVars).fill(0))
    )
  );
  const [probe, setProbe] = useState([0, 0, 0, 0]);
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => ({
    steps: firstRun(
      () => solveKmap({ numVars, outputs, form }),
      () => solveKmap({ numVars: 4, outputs: initOutputs, form: 'sop' })
    ),
    runId: 1
  }));

  function runKmap(nextVars, nextOutputs, nextForm) {
    const steps = solveKmap({ numVars: nextVars, outputs: nextOutputs, form: nextForm });
    setError('');
    setSim((prev) => ({ steps, runId: prev.runId + 1 }));
  }

  function switchNumVars(nextVars) {
    const nextOutputs = Array(1 << nextVars).fill(0);
    // Default pattern so students immediately see a meaningful grouping
    if (nextVars === 2) {
      nextOutputs[1] = 1;
      nextOutputs[2] = 1;
    } else if (nextVars === 3) {
      [3, 5, 6, 7].forEach((m) => {
        nextOutputs[m] = 1;
      });
    } else {
      [0, 1, 2, 5, 8, 9, 10].forEach((m) => {
        nextOutputs[m] = 1;
      });
    }
    const { mintermsText: mt, dontCaresText: dt } = outputsToLists(nextOutputs);
    setNumVars(nextVars);
    setOutputs(nextOutputs);
    setMintermsText(mt);
    setDontCaresText(dt);
    runKmap(nextVars, nextOutputs, form);
  }

  function applyPreset(preset) {
    const maxVal = (1 << preset.numVars) - 1;
    const mRes = parseIndexList(preset.minterms, maxVal, 'Minterms');
    const dRes = parseIndexList(preset.dontCares, maxVal, "Don't-cares");
    const nextOut = outputsFromMinterms(preset.numVars, mRes.values, dRes.values);
    setNumVars(preset.numVars);
    setOutputs(nextOut);
    setMintermsText(preset.minterms);
    setDontCaresText(preset.dontCares);
    runKmap(preset.numVars, nextOut, form);
  }

  function toggleCell(minterm) {
    const nextOutputs = [...outputs];
    nextOutputs[minterm] = cycleOutputValue(nextOutputs[minterm]);
    const { mintermsText: mt, dontCaresText: dt } = outputsToLists(nextOutputs);
    setOutputs(nextOutputs);
    setMintermsText(mt);
    setDontCaresText(dt);
    runKmap(numVars, nextOutputs, form);
  }

  function applyTextLists(e) {
    if (e) e.preventDefault();
    const maxVal = (1 << numVars) - 1;
    const mParsed = parseIndexList(mintermsText, maxVal, 'Minterms');
    if (mParsed.error) {
      setError(mParsed.error);
      return;
    }
    const dParsed = parseIndexList(dontCaresText, maxVal, "Don't-cares");
    if (dParsed.error) {
      setError(dParsed.error);
      return;
    }
    const overlap = mParsed.values.filter((m) => dParsed.values.includes(m));
    if (overlap.length > 0) {
      setError(`Index ${overlap.join(', ')} cannot appear in both Σm (1) and d (X).`);
      return;
    }
    const nextOut = outputsFromMinterms(numVars, mParsed.values, dParsed.values);
    setOutputs(nextOut);
    runKmap(numVars, nextOut, form);
  }

  useLinkRun('kmap', () => applyTextLists());
  function switchForm(nextForm) {
    setForm(nextForm);
    runKmap(numVars, outputs, nextForm);
  }

  function clearOutputs() {
    const nextOut = Array(1 << numVars).fill(0);
    setOutputs(nextOut);
    setMintermsText('');
    setDontCaresText('');
    runKmap(numVars, nextOut, form);
  }

  function toggleProbeBit(idx) {
    setProbe((prev) => prev.map((v, i) => (i === idx ? (v === 1 ? 0 : 1) : v)));
  }

  const finalStep = sim.steps[sim.steps.length - 1];
  const activeVars = finalStep.varNames;
  const activeProbeAssignment = {};
  let probeMinterm = 0;
  for (let i = 0; i < numVars; i += 1) {
    const bit = probe[i] ?? 0;
    activeProbeAssignment[activeVars[i]] = bit;
    probeMinterm = (probeMinterm << 1) | bit;
  }

  return (
    <div className="space-y-4">
      <div className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b-2 border-[#111111]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">
              Variables:
            </span>
            {[2, 3, 4].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => switchNumVars(n)}
                className={`${BTN} ${numVars === n ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#E6DED4] hover:bg-[#F5B700]'}`}
              >
                {n} Vars
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">
              Minimize:
            </span>
            {[
              { id: 'sop', label: 'Minimal SOP' },
              { id: 'pos', label: 'Minimal POS' }
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => switchForm(item.id)}
                className={`${BTN} ${form === item.id ? 'bg-[#F5B700] text-[#111111]' : 'bg-[#E6DED4] hover:bg-[#F5B700]'}`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-3">
          <span className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">
            Presets:
          </span>
          {KMAP_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p)}
              className={`${BTN} bg-[#F6F2EB] hover:bg-[#F5B700] py-1 px-2.5`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <form onSubmit={applyTextLists} className="mt-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <label className="sm:col-span-5">
            <span className={LABEL}>Minterms Σm (0–{(1 << numVars) - 1})</span>
            <input
              type="text"
              value={mintermsText}
              onChange={(e) => setMintermsText(e.target.value)}
              placeholder="e.g. 0, 1, 2, 5, 8, 9, 10"
              aria-label="Minterms list"
              className={INPUT}
            />
          </label>
          <label className="sm:col-span-4">
            <span className={LABEL}>Don&apos;t-Cares d (optional)</span>
            <input
              type="text"
              value={dontCaresText}
              onChange={(e) => setDontCaresText(e.target.value)}
              placeholder="e.g. 3, 7"
              aria-label="Don't-care minterms list"
              className={INPUT}
            />
          </label>
          <div className="sm:col-span-3 flex flex-wrap gap-2 justify-end">
            <button
              type="button"
              onClick={clearOutputs}
              className={`${BTN} bg-[#E6DED4] hover:bg-[#F5B700]`}
            >
              <RotateCcw className="w-3.5 h-3.5" /> Clear
            </button>
            <button
              type="submit"
              className={`${BTN} bg-[#F5B700] hover:bg-[#102D69] hover:text-[#F6F2EB]`}
            >
              <Play className="w-3.5 h-3.5" /> Minimize
            </button>
          </div>
        </form>

        {error && (
          <div role="alert" className="mt-3 flex items-center gap-2 rounded-[2px] border-2 border-[#111111] bg-[#FEE2E2] px-3 py-2 font-sans text-xs font-semibold text-[#991B1B]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Editable Truth Table */}
        <div className={`${CARD} lg:col-span-4`}>
          <div className="flex items-center justify-between gap-2 mb-2">
            <h3 className="font-tech text-xs font-bold uppercase tracking-wider text-[#102D69]">
              Truth Table (Click F to cycle 0/1/X)
            </h3>
            <span className="font-mono text-[11px] text-[#111111]/70">
              {outputs.length} rows
            </span>
          </div>
          <div className="max-h-96 overflow-y-auto rounded-[2px] border-2 border-[#111111]">
            <table className="w-full border-collapse text-center font-mono text-xs">
              <thead>
                <tr className="bg-[#DCD2C6] border-b-2 border-[#111111] font-tech uppercase">
                  <th className="py-1.5 px-2 border-r border-[#111111]">m</th>
                  {activeVars.map((v) => (
                    <th key={v} className="py-1.5 px-1.5 border-r border-[#111111]">
                      {v}
                    </th>
                  ))}
                  <th className="py-1.5 px-2">F</th>
                </tr>
              </thead>
              <tbody>
                {outputs.map((val, m) => {
                  const isProbed = m === probeMinterm;
                  return (
                    <tr
                      key={m}
                      className={`border-b border-[#111111]/25 last:border-b-0 ${
                        isProbed ? 'bg-[#F5B700]/35 font-bold' : 'bg-[#F6F2EB]'
                      }`}
                    >
                      <td className="py-1 px-2 border-r border-[#111111]/25 text-[#111111]/70">
                        {m}
                      </td>
                      {activeVars.map((v, vIdx) => (
                        <td key={v} className="py-1 px-1.5 border-r border-[#111111]/25">
                          {(m >> (numVars - 1 - vIdx)) & 1}
                        </td>
                      ))}
                      <td className="py-1 px-2">
                        <button
                          type="button"
                          onClick={() => toggleCell(m)}
                          aria-label={`Toggle row ${m} output`}
                          className={`w-8 py-0.5 rounded-[2px] border-2 border-[#111111] font-mono text-xs font-bold cursor-pointer ${
                            val === 1
                              ? 'bg-[#102D69] text-[#F6F2EB]'
                              : val === 'X'
                                ? 'bg-[#F5B700] text-[#111111]'
                                : 'bg-[#E6DED4] text-[#111111]'
                          }`}
                        >
                          {val}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* StepPlayer K-Map + Quine-McCluskey + Gate Circuit */}
        <div className="lg:col-span-8 space-y-4">
          <div className={CARD}>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h3 className="font-tech text-xs font-bold uppercase tracking-wider text-[#102D69]">
                Gray-Code K-Map &amp; Quine-McCluskey Trace ({form.toUpperCase()})
              </h3>
              <span className="font-mono text-xs text-[#111111]/75">
                Probing m{probeMinterm} ({probe.slice(0, numVars).join('')})
              </span>
            </div>

            <StepPlayer
              key={sim.runId}
              steps={sim.steps}
              delay={900}
              render={(step) => (
                <div className="space-y-3">
                  <div className={`${WELL} flex flex-wrap items-center justify-between gap-2`}>
                    <span className="font-mono text-xs font-bold">{step.note}</span>
                    <span className="px-2 py-0.5 rounded-[2px] border-2 border-[#111111] bg-[#F5B700] font-tech text-[11px] font-bold uppercase">
                      {step.phase}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                    <div className={`${WELL} md:col-span-7`}>
                      <KmapGridSvg
                        step={step}
                        probeMinterm={probeMinterm}
                        onCellClick={toggleCell}
                      />
                    </div>

                    <div className={`${WELL} md:col-span-5 space-y-2`}>
                      <div className={LABEL}>
                        Selected {step.form.toUpperCase()} Groups ({step.groups.length})
                      </div>
                      {step.groups.length === 0 ? (
                        <p className="font-mono text-xs text-[#111111]/70">
                          {step.phase === 'map' || step.phase === 'qm-combine'
                            ? 'Grouping prime implicants in next steps...'
                            : `Constant ${step.expression || '0'} (no groups needed)`}
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {step.groups.map((g, gIdx) => (
                            <div
                              key={`${g.pattern}-${gIdx}`}
                              className="flex items-center justify-between gap-2 rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] px-2 py-1 font-mono text-xs"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className="w-3 h-3 rounded-[2px] border border-[#111111] shrink-0"
                                  style={{ backgroundColor: GROUP_COLORS[gIdx % GROUP_COLORS.length] }}
                                />
                                <span className="font-bold truncate">{g.term}</span>
                              </div>
                              <span className="text-[10px] text-[#111111]/75 shrink-0">
                                {'{'}{g.minterms.join(',')}{'}'}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="pt-2 border-t-2 border-[#111111]/20 space-y-1">
                        <div className={LABEL}>Boolean Result</div>
                        <div className="rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] px-2.5 py-1.5 font-mono text-xs font-bold break-all">
                          Minimal SOP: <span className="text-[#102D69]">{step.sop.expression}</span>
                        </div>
                        <div className="rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] px-2.5 py-1.5 font-mono text-xs font-bold break-all">
                          Minimal POS: <span className="text-[#991B1B]">{step.pos.expression}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {step.phase === 'qm-combine' && step.qmPass && (
                    <div className={`${WELL} overflow-x-auto`}>
                      <span className={LABEL}>
                        QM Combination Pass {step.qmPass.round} (Grouped by 1-Bit Count)
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {step.qmPass.buckets.map((bucket, bIdx) =>
                          bucket.length > 0 ? (
                            <div
                              key={bIdx}
                              className="rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] p-2 font-mono text-[11px]"
                            >
                              <div className="font-tech font-bold uppercase text-[#102D69] mb-1">
                                Group {bIdx}
                              </div>
                              {bucket.map((item) => (
                                <div key={item.pattern} className="flex items-center gap-2">
                                  <span className="font-bold">{item.pattern}</span>
                                  <span className="text-[#111111]/70">
                                    ({item.minterms.join(',')})
                                  </span>
                                  <span className={item.used ? 'text-[#165B33]' : 'text-[#991B1B] font-bold'}>
                                    {item.used ? '✓' : '★PI'}
                                  </span>
                                </div>
                              ))}
                            </div>
                          ) : null
                        )}
                      </div>
                    </div>
                  )}

                  {step.phase === 'epi' && step.primeImplicants.length > 0 && (
                    <div className={`${WELL} overflow-x-auto`}>
                      <span className={LABEL}>Prime Implicant Coverage Chart</span>
                      <table className="w-full border-collapse font-mono text-[11px]">
                        <thead>
                          <tr className="border-b-2 border-[#111111] bg-[#DCD2C6]">
                            <th className="py-1 px-2 text-left">Implicant</th>
                            {(step.form === 'sop' ? step.minterms : step.maxterms).map((m) => (
                              <th key={m} className="py-1 px-1.5 text-center">
                                {m}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {step.primeImplicants.map((pi) => (
                            <tr
                              key={pi.pattern}
                              className={`border-b border-[#111111]/20 ${pi.essential ? 'bg-[#F5B700]/30 font-bold' : 'bg-[#F6F2EB]'}`}
                            >
                              <td className="py-1 px-2">
                                {pi.term} {pi.essential ? '(EPI)' : ''}
                              </td>
                              {(step.form === 'sop' ? step.minterms : step.maxterms).map((m) => (
                                <td key={m} className="py-1 px-1.5 text-center">
                                  {pi.coveredTargets.includes(m) ? '×' : '·'}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            />
          </div>

          {/* Live Gate Wiring Card */}
          <div className={CARD}>
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b-2 border-[#111111]">
              <div>
                <h3 className="font-tech text-xs font-bold uppercase tracking-wider text-[#102D69]">
                  Live Gate Wiring ({form.toUpperCase()}): F = {finalStep.expression}
                </h3>
                <p className="font-sans text-xs text-[#111111]/75">
                  Toggle input switches below to trace live logic levels across NOT / AND / OR gates.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {activeVars.map((v, idx) => {
                  const val = probe[idx] ?? 0;
                  return (
                    <button
                      key={v}
                      type="button"
                      onClick={() => toggleProbeBit(idx)}
                      aria-label={`Toggle input ${v}`}
                      className={`${BTN} py-1 px-2.5 ${
                        val === 1 ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#E6DED4] hover:bg-[#F5B700]'
                      }`}
                    >
                      {v} = {val}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className={`${WELL} mt-3 overflow-x-auto`}>
              <GateCircuitSvg circuit={finalStep.circuit} assignment={activeProbeAssignment} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function FlipFlopWaveformSvg({ type, history, activeCycle }) {
  const totalCycles = history.length - 1;
  const labelW = 64;
  const colW = Math.max(46, Math.min(72, 480 / Math.max(1, totalCycles)));
  const width = labelW + totalCycles * colW + 24;

  const channels = [{ key: 'CLK', label: 'CLK' }];
  if (type === 'SR') {
    channels.push({ key: 'S', label: 'S' }, { key: 'R', label: 'R' });
  } else if (type === 'JK') {
    channels.push({ key: 'J', label: 'J' }, { key: 'K', label: 'K' });
  } else if (type === 'D') {
    channels.push({ key: 'D', label: 'D' });
  } else {
    channels.push({ key: 'T', label: 'T' });
  }
  channels.push({ key: 'Q', label: 'Q' }, { key: 'Qbar', label: "Q'" });

  const rowH = 44;
  const topPad = 24;
  const height = topPad + channels.length * rowH + 16;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-auto block"
      role="img"
      aria-label={`${type} flip-flop timing diagram`}
    >
      {/* Active cycle column highlight */}
      {activeCycle > 0 && (
        <rect
          x={labelW + (activeCycle - 1) * colW}
          y={topPad - 4}
          width={colW}
          height={channels.length * rowH + 6}
          fill="#F5B700"
          fillOpacity="0.25"
          stroke="#111111"
          strokeWidth="1.5"
          strokeDasharray="4 2"
        />
      )}

      {/* Cycle ticks */}
      {Array.from({ length: totalCycles + 1 }, (_, i) => {
        const x = labelW + i * colW;
        return (
          <g key={`tick-${i}`}>
            <line
              x1={x}
              y1={topPad}
              x2={x}
              y2={topPad + channels.length * rowH}
              stroke="#111111"
              strokeOpacity="0.18"
              strokeDasharray="3 3"
            />
            {i < totalCycles && (
              <text
                x={x + colW / 2}
                y={15}
                textAnchor="middle"
                className="font-mono text-[10px] font-bold fill-[#102D69]"
              >
                C{i + 1}
              </text>
            )}
          </g>
        );
      })}

      {/* Waveforms */}
      {channels.map((ch, rIdx) => {
        const baseY = topPad + rIdx * rowH;
        const yHigh = baseY + 10;
        const yLow = baseY + 34;

        if (ch.key === 'CLK') {
          let d = `M ${labelW} ${yLow}`;
          for (let c = 0; c < totalCycles; c += 1) {
            const x = labelW + c * colW;
            const half = x + colW * 0.5;
            const nextX = x + colW;
            d += ` L ${x} ${yHigh} L ${half} ${yHigh} L ${half} ${yLow} L ${nextX} ${yLow}`;
          }
          return (
            <g key={ch.key}>
              <text x={labelW - 10} y={baseY + 26} textAnchor="end" className="font-mono text-xs font-bold fill-[#111111]">
                {ch.label}
              </text>
              <path d={d} fill="none" stroke="#111111" strokeWidth="2.2" />
              {Array.from({ length: totalCycles }, (_, c) => {
                const x = labelW + c * colW;
                return (
                  <polygon
                    key={`edge-${c}`}
                    points={`${x - 3.5},${yLow - 9} ${x + 3.5},${yLow - 9} ${x},${yLow - 16}`}
                    fill="#102D69"
                  />
                );
              })}
            </g>
          );
        }

        // Input or Output trace
        const isOutput = ch.key === 'Q' || ch.key === 'Qbar';
        const stroke = ch.key === 'Q' ? '#102D69' : ch.key === 'Qbar' ? '#475569' : '#111111';

        const segments = [];
        for (let c = 0; c < totalCycles; c += 1) {
          const x = labelW + c * colW;
          const stepEntry = history[c + 1];
          let val;
          if (ch.key === 'Q') val = stepEntry.q;
          else if (ch.key === 'Qbar') val = stepEntry.qBar;
          else val = stepEntry.inputs[ch.key];

          let prevVal = val;
          if (c > 0) {
            const prevEntry = history[c];
            if (ch.key === 'Q') prevVal = prevEntry.q;
            else if (ch.key === 'Qbar') prevVal = prevEntry.qBar;
            else prevVal = prevEntry.inputs[ch.key];
          } else if (isOutput) {
            prevVal = ch.key === 'Q' ? history[0].q : history[0].qBar;
          }

          segments.push({ x, val, prevVal });
        }

        return (
          <g key={ch.key}>
            <text x={labelW - 10} y={baseY + 26} textAnchor="end" className="font-mono text-xs font-bold fill-[#102D69]">
              {ch.label}
            </text>
            {isOutput && (() => {
              const initVal = ch.key === 'Q' ? history[0].q : history[0].qBar;
              const initY = initVal === 1 ? yHigh : yLow;
              return (
                <line x1={labelW - 7} y1={initY} x2={labelW} y2={initY} stroke={stroke} strokeWidth="2.5" />
              );
            })()}
            {segments.map((seg, idx) => {
              if (isOutput && idx >= activeCycle) {
                return null;
              }
              if (seg.val === 'X') {
                return (
                  <g key={`${ch.key}-${idx}`}>
                    <rect
                      x={seg.x}
                      y={yHigh}
                      width={colW}
                      height={yLow - yHigh}
                      fill="#FEE2E2"
                      stroke="#991B1B"
                      strokeWidth="2"
                    />
                    <text
                      x={seg.x + colW / 2}
                      y={baseY + 26}
                      textAnchor="middle"
                      className="font-mono text-xs font-bold fill-[#991B1B]"
                    >
                      X
                    </text>
                  </g>
                );
              }
              const y = seg.val === 1 ? yHigh : yLow;
              const prevY = seg.prevVal === 'X' ? y : seg.prevVal === 1 ? yHigh : yLow;
              return (
                <g key={`${ch.key}-${idx}`}>
                  {(idx > 0 || isOutput) && prevY !== y && (
                    <line x1={seg.x} y1={prevY} x2={seg.x} y2={y} stroke={stroke} strokeWidth="2.5" />
                  )}
                  <line x1={seg.x} y1={y} x2={seg.x + colW} y2={y} stroke={stroke} strokeWidth="2.5" />
                </g>
              );
            })}
          </g>
        );
      })}
    </svg>
  );
}

function FlipFlopPanel() {
  const [ffType, setFfType] = useSimInput('ff_type', 'JK', FF_TYPES.map((t) => t.id));
  const [initialQ, setInitialQ] = useSimInput('ff_initialq', FF_PRESETS.JK.initialQ);
  const [seqA, setSeqA] = useSimInput('ff_a', FF_PRESETS.JK.a);
  const [seqB, setSeqB] = useSimInput('ff_b', FF_PRESETS.JK.b);
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => {
    const aBits = parseBitStream(FF_PRESETS.JK.a, 'J').bits;
    const bBits = parseBitStream(FF_PRESETS.JK.b, 'K').bits;
    const seq = aBits.map((v, idx) => ({ J: v, K: bBits[idx] }));
    return {
      steps: simulateFlipFlop('JK', seq, { initialQ: FF_PRESETS.JK.initialQ }),
      runId: 1
    };
  });

  const typeMeta = FF_TYPES.find((f) => f.id === ffType) || FF_TYPES[0];
  const needsTwoInputs = ffType === 'SR' || ffType === 'JK';
  const labelA = ffType === 'SR' ? 'S' : ffType === 'JK' ? 'J' : ffType;
  const labelB = ffType === 'SR' ? 'R' : 'K';

  function buildAndRun(nextType, nextInitQ, rawA, rawB) {
    const twoIn = nextType === 'SR' || nextType === 'JK';
    const lblA = nextType === 'SR' ? 'S' : nextType === 'JK' ? 'J' : nextType;
    const lblB = nextType === 'SR' ? 'R' : 'K';

    const parsedA = parseBitStream(rawA, lblA);
    if (parsedA.error) {
      setError(parsedA.error);
      return;
    }

    let sequence;
    if (twoIn) {
      const parsedB = parseBitStream(rawB, lblB);
      if (parsedB.error) {
        setError(parsedB.error);
        return;
      }
      if (parsedA.bits.length !== parsedB.bits.length) {
        setError(`${lblA} (${parsedA.bits.length} cycles) and ${lblB} (${parsedB.bits.length} cycles) must have equal length.`);
        return;
      }
      sequence = parsedA.bits.map((bit, i) => ({
        [lblA]: bit,
        [lblB]: parsedB.bits[i]
      }));
    } else {
      sequence = parsedA.bits.map((bit) => ({ [lblA]: bit }));
    }

    setError('');
    const steps = simulateFlipFlop(nextType, sequence, { initialQ: nextInitQ });
    setSim((prev) => ({ steps, runId: prev.runId + 1 }));
  }

  function selectType(nextType) {
    const preset = FF_PRESETS[nextType];
    setFfType(nextType);
    setInitialQ(preset.initialQ);
    setSeqA(preset.a);
    setSeqB(preset.b);
    buildAndRun(nextType, preset.initialQ, preset.a, preset.b);
  }

  useLinkRun('ff', () => buildAndRun(ffType, initialQ, seqA, seqB));
  return (
    <div className="space-y-4">
      <div className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b-2 border-[#111111]">
          <div className="flex flex-wrap gap-2">
            {FF_TYPES.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => selectType(f.id)}
                className={`${BTN} ${ffType === f.id ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#E6DED4] hover:bg-[#F5B700]'}`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-[2px] border-2 border-[#111111] bg-[#E6DED4]">
            {typeMeta.eq}
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            buildAndRun(ffType, initialQ, seqA, seqB);
          }}
          className="mt-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
        >
          <label className={needsTwoInputs ? 'sm:col-span-4' : 'sm:col-span-7'}>
            <span className={LABEL}>{labelA} Input Stream (0/1, 1–16 cycles)</span>
            <input
              type="text"
              value={seqA}
              onChange={(e) => setSeqA(e.target.value)}
              aria-label={`${labelA} input stream`}
              className={INPUT}
            />
          </label>

          {needsTwoInputs && (
            <label className="sm:col-span-4">
              <span className={LABEL}>{labelB} Input Stream (0/1, 1–16 cycles)</span>
              <input
                type="text"
                value={seqB}
                onChange={(e) => setSeqB(e.target.value)}
                aria-label={`${labelB} input stream`}
                className={INPUT}
              />
            </label>
          )}

          <div className="sm:col-span-2">
            <span className={LABEL}>Initial Q(0)</span>
            <button
              type="button"
              onClick={() => {
                const next = initialQ === 0 ? 1 : 0;
                setInitialQ(next);
                buildAndRun(ffType, next, seqA, seqB);
              }}
              className={`${BTN} w-full justify-center ${
                initialQ === 1 ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#E6DED4]'
              }`}
            >
              Q(0) = {initialQ}
            </button>
          </div>

          <div className="sm:col-span-2 flex justify-end">
            <button
              type="submit"
              className={`${BTN} w-full justify-center bg-[#F5B700] hover:bg-[#102D69] hover:text-[#F6F2EB]`}
            >
              <Play className="w-3.5 h-3.5" /> Trace
            </button>
          </div>
        </form>

        <div className="mt-2 font-sans text-xs text-[#111111]/75">
          Preset note: {FF_PRESETS[ffType].hint}
        </div>

        {error && (
          <div role="alert" className="mt-3 flex items-center gap-2 rounded-[2px] border-2 border-[#111111] bg-[#FEE2E2] px-3 py-2 font-sans text-xs font-semibold text-[#991B1B]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className={`${CARD} lg:col-span-8`}>
          <h3 className="font-tech text-xs font-bold uppercase tracking-wider text-[#102D69] mb-3">
            Clocked {ffType} Flip-Flop Timing Trace
          </h3>
          <StepPlayer
            key={sim.runId}
            steps={sim.steps}
            delay={750}
            render={(step) => (
              <div className="space-y-3">
                <div className={`${WELL} flex flex-wrap items-center justify-between gap-2`}>
                  <span className="font-mono text-xs font-bold">{step.note}</span>
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-[2px] border-2 border-[#111111] font-mono text-xs font-bold ${
                        step.invalid
                          ? 'bg-[#FEE2E2] text-[#991B1B]'
                          : step.q === 1
                            ? 'bg-[#102D69] text-[#F6F2EB]'
                            : 'bg-[#F6F2EB]'
                      }`}
                    >
                      Q = {step.q} · Q&apos; = {step.qBar}
                    </span>
                    <span className="px-2 py-0.5 rounded-[2px] border-2 border-[#111111] bg-[#F5B700] font-tech text-xs font-bold uppercase">
                      {step.action}
                    </span>
                  </div>
                </div>

                <div className={`${WELL} overflow-x-auto`}>
                  <FlipFlopWaveformSvg
                    type={step.type}
                    history={sim.steps[sim.steps.length - 1].history}
                    activeCycle={step.cycle}
                  />
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-center font-mono text-xs">
                    <thead>
                      <tr className="border-b-2 border-[#111111] bg-[#DCD2C6] font-tech uppercase text-[#102D69]">
                        <th className="py-1.5 px-2">Cycle</th>
                        <th className="py-1.5 px-2">Inputs</th>
                        <th className="py-1.5 px-2">Q(t)</th>
                        <th className="py-1.5 px-2">Q(t+1)</th>
                        <th className="py-1.5 px-2">Q&apos;(t+1)</th>
                        <th className="py-1.5 px-2">Operation</th>
                      </tr>
                    </thead>
                    <tbody>
                      {step.history.map((h) => (
                        <tr
                          key={h.cycle}
                          className={`border-b border-[#111111]/20 ${
                            h.cycle === step.cycle ? 'bg-[#F5B700]/40 font-bold' : 'bg-[#F6F2EB]'
                          }`}
                        >
                          <td className="py-1 px-2">{h.cycle}</td>
                          <td className="py-1 px-2">
                            {h.inputs
                              ? Object.entries(h.inputs)
                                  .map(([k, v]) => `${k}=${v}`)
                                  .join(', ')
                              : 'Init'}
                          </td>
                          <td className="py-1 px-2">{h.qPrev}</td>
                          <td className={`py-1 px-2 ${h.invalid ? 'text-[#991B1B] font-bold' : ''}`}>
                            {h.q}
                          </td>
                          <td className="py-1 px-2">{h.qBar}</td>
                          <td className="py-1 px-2">{h.action}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          />
        </div>

        <div className={`${CARD} lg:col-span-4 space-y-3`}>
          <h3 className="font-tech text-xs font-bold uppercase tracking-wider text-[#102D69]">
            {ffType} Characteristic Table
          </h3>
          <table className="w-full border-collapse text-center font-mono text-xs border-2 border-[#111111]">
            <thead>
              <tr className="bg-[#DCD2C6] border-b-2 border-[#111111] font-tech uppercase">
                <th className="py-1.5 px-2 border-r border-[#111111]">{labelA}</th>
                <th className="py-1.5 px-2 border-r border-[#111111]">
                  {needsTwoInputs ? labelB : '—'}
                </th>
                <th className="py-1.5 px-2 border-r border-[#111111]">Q(t+1)</th>
                <th className="py-1.5 px-2">Mode</th>
              </tr>
            </thead>
            <tbody>
              {FF_CHAR_TABLES[ffType].map((row, idx) => (
                <tr key={idx} className="border-b border-[#111111]/25 last:border-b-0 bg-[#F6F2EB]">
                  <td className="py-1.5 px-2 border-r border-[#111111]/25">{row[0]}</td>
                  <td className="py-1.5 px-2 border-r border-[#111111]/25">{row[1]}</td>
                  <td className="py-1.5 px-2 border-r border-[#111111]/25 font-bold">{row[2]}</td>
                  <td className="py-1.5 px-2 text-left">{row[3]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function CounterSvg({ step }) {
  const { q2, q1, q0, excitation, equations } = step;
  const ffs = [
    { name: 'FF2', qLabel: 'Q2', q: q2, j: excitation.j2, k: excitation.k2, jEq: equations.J2, kEq: equations.K2, x: 40 },
    { name: 'FF1', qLabel: 'Q1', q: q1, j: excitation.j1, k: excitation.k1, jEq: equations.J1, kEq: equations.K1, x: 205 },
    { name: 'FF0', qLabel: 'Q0', q: q0, j: excitation.j0, k: excitation.k0, jEq: equations.J0, kEq: equations.K0, x: 370 }
  ];

  return (
    <svg viewBox="0 0 530 190" className="w-full h-auto block" role="img" aria-label="3-bit synchronous counter diagram">
      {/* Shared synchronous clock bus */}
      <line x1={38} y1={164} x2={470} y2={164} stroke="#102D69" strokeWidth="3" />
      <text x={8} y={168} className="font-mono text-xs font-bold fill-[#102D69]">
        CLK
      </text>
      <text x={255} y={182} textAnchor="middle" className="font-tech text-[10px] font-bold uppercase tracking-wider fill-[#102D69]">
        Common Synchronous Clock Bus (All FFs Triggered Simultaneously)
      </text>

      {ffs.map((ff) => (
        <g key={ff.name}>
          {/* Clock tap */}
          <line x1={ff.x + 50} y1={164} x2={ff.x + 50} y2={132} stroke="#102D69" strokeWidth="2.5" />
          <circle cx={ff.x + 50} cy={164} r={3.5} fill="#102D69" />

          {/* Flip-flop box */}
          <rect
            x={ff.x}
            y={34}
            width={100}
            height={98}
            rx={2}
            fill={ff.q === 1 ? '#F5B700' : '#F6F2EB'}
            stroke="#111111"
            strokeWidth="2.5"
          />
          <text x={ff.x + 50} y={24} textAnchor="middle" className="font-tech text-xs font-bold uppercase fill-[#102D69]">
            {ff.name} ({ff.qLabel}={ff.q})
          </text>

          {/* Clock triangle */}
          <polygon points={`${ff.x + 43},132 ${ff.x + 57},132 ${ff.x + 50},122`} fill="none" stroke="#111111" strokeWidth="2" />

          {/* J & K labels */}
          <text x={ff.x + 10} y={60} className="font-mono text-xs font-bold fill-[#111111]">
            J={ff.j}
          </text>
          <text x={ff.x + 10} y={108} className="font-mono text-xs font-bold fill-[#111111]">
            K={ff.k}
          </text>
          <text x={ff.x + 88} y={60} textAnchor="end" className="font-mono text-xs font-bold fill-[#102D69]">
            {ff.qLabel}
          </text>
          <text x={ff.x + 88} y={108} textAnchor="end" className="font-mono text-xs font-bold fill-[#111111]/70">
            {ff.qLabel}&apos;
          </text>

          {/* Logic equation pill */}
          <text x={ff.x + 50} y={84} textAnchor="middle" className="font-mono text-[10px] font-bold fill-[#111111]/85">
            {ff.jEq === ff.kEq ? `JK=${ff.jEq}` : `J:${ff.jEq}`}
          </text>
          {ff.jEq !== ff.kEq && (
            <text x={ff.x + 50} y={96} textAnchor="middle" className="font-mono text-[10px] font-bold fill-[#111111]/85">
              K:{ff.kEq}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}

function CounterWaveformSvg({ history, activeCycle }) {
  const totalPoints = history.length;
  const labelW = 68;
  const colW = Math.max(38, Math.min(64, 520 / Math.max(1, totalPoints)));
  const width = labelW + totalPoints * colW + 20;
  const channels = [
    { key: 'CLK', label: 'CLK' },
    { key: 'q0', label: 'Q0 (LSB)' },
    { key: 'q1', label: 'Q1' },
    { key: 'q2', label: 'Q2 (MSB)' }
  ];
  const rowH = 40;
  const topPad = 24;
  const height = topPad + channels.length * rowH + 14;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto block" role="img" aria-label="3-bit counter timing diagram">
      <rect
        x={labelW + activeCycle * colW}
        y={topPad - 4}
        width={colW}
        height={channels.length * rowH + 6}
        fill="#F5B700"
        fillOpacity="0.25"
        stroke="#111111"
        strokeWidth="1.5"
        strokeDasharray="4 2"
      />

      {history.map((h, i) => (
        <g key={`cnt-col-${h.cycle}`}>
          <line
            x1={labelW + i * colW}
            y1={topPad}
            x2={labelW + i * colW}
            y2={topPad + channels.length * rowH}
            stroke="#111111"
            strokeOpacity="0.18"
            strokeDasharray="3 3"
          />
          <text
            x={labelW + i * colW + colW / 2}
            y={15}
            textAnchor="middle"
            className="font-mono text-[10px] font-bold fill-[#102D69]"
          >
            {h.decimal}
          </text>
        </g>
      ))}

      {channels.map((ch, rIdx) => {
        const baseY = topPad + rIdx * rowH;
        const yHigh = baseY + 8;
        const yLow = baseY + 32;

        if (ch.key === 'CLK') {
          let d = `M ${labelW} ${yLow}`;
          for (let i = 0; i < totalPoints; i += 1) {
            const x = labelW + i * colW;
            const half = x + colW * 0.5;
            d += ` L ${x} ${yHigh} L ${half} ${yHigh} L ${half} ${yLow} L ${x + colW} ${yLow}`;
          }
          return (
            <g key="CLK">
              <text x={labelW - 8} y={baseY + 24} textAnchor="end" className="font-mono text-[11px] font-bold fill-[#111111]">
                CLK
              </text>
              <path d={d} fill="none" stroke="#111111" strokeWidth="2" />
            </g>
          );
        }

        const stroke = ch.key === 'q0' ? '#102D69' : ch.key === 'q1' ? '#165B33' : '#991B1B';
        return (
          <g key={ch.key}>
            <text x={labelW - 8} y={baseY + 24} textAnchor="end" className="font-mono text-[11px] font-bold fill-[#102D69]">
              {ch.label}
            </text>
            {history.map((h, i) => {
              const x = labelW + i * colW;
              const y = h[ch.key] === 1 ? yHigh : yLow;
              const prevY = i > 0 ? (history[i - 1][ch.key] === 1 ? yHigh : yLow) : y;
              return (
                <g key={`${ch.key}-${i}`}>
                  {i > 0 && prevY !== y && (
                    <line x1={x} y1={prevY} x2={x} y2={y} stroke={stroke} strokeWidth="2.5" />
                  )}
                  <line x1={x} y1={y} x2={x + colW} y2={y} stroke={stroke} strokeWidth="2.5" />
                </g>
              );
            })}
          </g>
        );
      })}
    </svg>
  );
}

function CounterPanel() {
  const [mode, setMode] = useSimInput('counter_mode', 'up', COUNTER_MODES.map((m) => m.id));
  const [initialText, setInitialText] = useSimInput('counter_initial', '0');
  const [cyclesText, setCyclesText] = useSimInput('counter_cycles', '8');
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => ({
    steps: simulateCounter({ mode: 'up', initial: 0, cycles: 8 }),
    runId: 1
  }));

  function runWith(nextMode, rawInit, rawCycles) {
    const initial = parseStrictInt(rawInit);
    if (initial === null || initial < 0 || initial > 7) {
      setError('Initial counter state must be an integer between 0 and 7.');
      return;
    }
    const cycles = parseStrictInt(rawCycles);
    if (cycles === null || cycles < 1 || cycles > 16) {
      setError('Clock cycles must be an integer between 1 and 16.');
      return;
    }
    setError('');
    const steps = simulateCounter({ mode: nextMode, initial, cycles });
    setSim((prev) => ({ steps, runId: prev.runId + 1 }));
  }

  useLinkRun('counter', () => runWith(mode, initialText, cyclesText));
  const modeMeta = COUNTER_MODES.find((m) => m.id === mode) || COUNTER_MODES[0];

  return (
    <div className="space-y-4">
      <div className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b-2 border-[#111111]">
          <div className="flex flex-wrap gap-2">
            {COUNTER_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setMode(m.id);
                  runWith(m.id, initialText, cyclesText);
                }}
                className={`${BTN} ${mode === m.id ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#E6DED4] hover:bg-[#F5B700]'}`}
              >
                {m.label}
              </button>
            ))}
          </div>
          <span className="font-tech text-xs font-bold uppercase tracking-wider text-[#111111]/75">
            {modeMeta.hint}
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runWith(mode, initialText, cyclesText);
          }}
          className="mt-4 grid grid-cols-1 sm:grid-cols-6 gap-3 items-end"
        >
          <label className="sm:col-span-2">
            <span className={LABEL}>Initial State (0–7)</span>
            <input
              type="number"
              min={0}
              max={7}
              value={initialText}
              onChange={(e) => setInitialText(e.target.value)}
              aria-label="Initial counter state"
              className={INPUT}
            />
          </label>
          <label className="sm:col-span-2">
            <span className={LABEL}>Clock Cycles (1–16)</span>
            <input
              type="number"
              min={1}
              max={16}
              value={cyclesText}
              onChange={(e) => setCyclesText(e.target.value)}
              aria-label="Counter clock cycles"
              className={INPUT}
            />
          </label>
          <div className="sm:col-span-2 flex justify-end">
            <button
              type="submit"
              className={`${BTN} w-full justify-center bg-[#F5B700] hover:bg-[#102D69] hover:text-[#F6F2EB]`}
            >
              <Play className="w-3.5 h-3.5" /> Run Counter
            </button>
          </div>
        </form>

        {error && (
          <div role="alert" className="mt-3 flex items-center gap-2 rounded-[2px] border-2 border-[#111111] bg-[#FEE2E2] px-3 py-2 font-sans text-xs font-semibold text-[#991B1B]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      <div className={CARD}>
        <h3 className="font-tech text-xs font-bold uppercase tracking-wider text-[#102D69] mb-3">
          Synchronous 3-Bit Counter Trace ({modeMeta.label})
        </h3>
        <StepPlayer
          key={sim.runId}
          steps={sim.steps}
          delay={700}
          render={(step) => {
            const fullHistory = sim.steps[sim.steps.length - 1].history;
            return (
              <div className="space-y-4">
                <div className={`${WELL} flex flex-wrap items-center justify-between gap-2`}>
                  <span className="font-mono text-xs font-bold">{step.note}</span>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-[2px] border-2 border-[#111111] bg-[#102D69] text-[#F6F2EB] font-mono text-sm font-bold">
                      {step.bits} ({step.decimal})
                    </span>
                    <span className="px-2 py-0.5 rounded-[2px] border-2 border-[#111111] bg-[#F5B700] font-mono text-xs font-bold">
                      Next → {step.nextBits} ({step.nextDecimal})
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                  <div className={`${WELL} lg:col-span-6`}>
                    <span className={LABEL}>Common-Clock JK Flip-Flop Wiring</span>
                    <CounterSvg step={step} />
                  </div>
                  <div className={`${WELL} lg:col-span-6 overflow-x-auto`}>
                    <span className={LABEL}>4-Channel Timing Waveforms</span>
                    <CounterWaveformSvg history={fullHistory} activeCycle={step.cycle} />
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-center font-mono text-xs">
                    <thead>
                      <tr className="border-b-2 border-[#111111] bg-[#DCD2C6] font-tech uppercase text-[#102D69]">
                        <th className="py-1.5 px-2">Cycle</th>
                        <th className="py-1.5 px-2">Q2 Q1 Q0</th>
                        <th className="py-1.5 px-2">Decimal</th>
                        <th className="py-1.5 px-2">J2 K2</th>
                        <th className="py-1.5 px-2">J1 K1</th>
                        <th className="py-1.5 px-2">J0 K0</th>
                        <th className="py-1.5 px-2">Next</th>
                      </tr>
                    </thead>
                    <tbody>
                      {step.history.map((h) => (
                        <tr
                          key={h.cycle}
                          className={`border-b border-[#111111]/20 ${
                            h.cycle === step.cycle ? 'bg-[#F5B700]/40 font-bold' : 'bg-[#F6F2EB]'
                          }`}
                        >
                          <td className="py-1 px-2">{h.cycle}</td>
                          <td className="py-1 px-2 font-bold">{h.bits}</td>
                          <td className="py-1 px-2">{h.decimal}</td>
                          <td className="py-1 px-2">{h.excitation.j2}{h.excitation.k2}</td>
                          <td className="py-1 px-2">{h.excitation.j1}{h.excitation.k1}</td>
                          <td className="py-1 px-2">{h.excitation.j0}{h.excitation.k0}</td>
                          <td className="py-1 px-2">{h.nextBits} ({h.nextDecimal})</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          }}
        />
      </div>
    </div>
  );
}

export default function LogicSim() {
  const [section, setSection] = useSimInput('section', 'kmap', ['kmap', 'flipflop', 'counter']);

  return (
    <section className="space-y-4">
      <div className={`${CARD} flex flex-wrap items-center justify-between gap-3`}>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-heading text-2xl sm:text-3xl font-bold uppercase leading-none tracking-wide">
              Digital Logic &amp; K-Map Simulator
            </h2>
            <span className="inline-flex items-center px-2 py-0.5 rounded-[2px] border-2 border-[#111111] bg-[#F5B700] font-mono text-xs font-bold">
              BCS302
            </span>
          </div>
          <p className="font-sans text-xs text-[#111111]/80 mt-1">
            Truth table to Gray-code K-map minimization (SOP &amp; POS), live gate schematic, clocked flip-flops, and 3-bit synchronous counter.
          </p>
        </div>

        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Digital logic sub-menu">
          <button
            type="button"
            onClick={() => setSection('kmap')}
            className={`${BTN} ${section === 'kmap' ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#E6DED4] hover:bg-[#F5B700]'}`}
          >
            <Binary className="w-3.5 h-3.5" /> K-Map &amp; Gates
          </button>
          <button
            type="button"
            onClick={() => setSection('flipflop')}
            className={`${BTN} ${section === 'flipflop' ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#E6DED4] hover:bg-[#F5B700]'}`}
          >
            <Activity className="w-3.5 h-3.5" /> Flip-Flops
          </button>
          <button
            type="button"
            onClick={() => setSection('counter')}
            className={`${BTN} ${section === 'counter' ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#E6DED4] hover:bg-[#F5B700]'}`}
          >
            <Cpu className="w-3.5 h-3.5" /> 3-Bit Counter
          </button>
        </div>
      </div>

      {section === 'kmap' && <KmapAndGatesPanel />}
      {section === 'flipflop' && <FlipFlopPanel />}
      {section === 'counter' && <CounterPanel />}
    </section>
  );
}

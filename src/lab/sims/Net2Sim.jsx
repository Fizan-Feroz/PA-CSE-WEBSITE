import React, { useMemo, useState } from 'react';
import { useLinkRun, useSimInput } from './simInputs.js';
import { AlertTriangle, Calculator, Network, Play, Route, Send, TrendingUp } from 'lucide-react';
import StepPlayer from '../StepPlayer.jsx';
import { arqSimulate, linkState, splitSubnets, subnetInfo, tcpCongestion } from './net2.js';

const CARD = 'rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] shadow-print p-4';
const WELL = 'rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] p-3';
const BTN =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] border-2 border-[#111111] shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-40 disabled:cursor-default';
const INPUT =
  'w-full rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] px-2.5 py-1.5 font-mono text-xs outline-none focus:bg-white';
const LABEL = 'block font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69] mb-1';
const PRESET_BTN = `${BTN} bg-[#F6F2EB] hover:bg-[#F5B700] py-1 px-2.5`;

const FEATURES = [
  { id: 'arq', label: 'ARQ Protocols', hint: 'Stop-and-Wait · Go-Back-N · Selective Repeat', icon: Send },
  { id: 'tcp', label: 'TCP Congestion', hint: 'Slow Start · Congestion Avoidance · Tahoe / Reno', icon: TrendingUp },
  { id: 'subnet', label: 'Subnet / CIDR', hint: 'Network · Broadcast · Hosts · Split', icon: Calculator },
  { id: 'ls', label: 'Link-State Routing', hint: 'LSA Flooding · Dijkstra · Routing Table', icon: Route }
];

function parseIntStrict(raw) {
  const s = String(raw ?? '').trim();
  if (!/^-?\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) ? n : null;
}

// "1, 4, 7" -> [1,4,7]; empty -> []; bad token -> { error }
function parseIntList(raw, label) {
  const tokens = String(raw ?? '')
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean);
  const values = [];
  for (const t of tokens) {
    const n = parseIntStrict(t);
    if (n === null) return { error: `${label}: "${t}" is not a whole number.` };
    values.push(n);
  }
  return { values };
}

function ErrorBanner({ message }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="mt-3 flex items-center gap-2 rounded-[2px] border-2 border-[#111111] bg-[#FEE2E2] px-3 py-2 font-sans text-xs font-semibold text-[#991B1B]"
    >
      <AlertTriangle className="w-4 h-4 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

function NoteBanner({ step }) {
  const warn = Boolean(step.timeout) || step.event === 'timeout' || step.event === 'dupack';
  return (
    <div
      role="status"
      className={`rounded-[2px] border-2 border-[#111111] px-3 py-2 font-mono text-xs font-bold break-words ${
        warn ? 'bg-[#FEE2E2] text-[#991B1B]' : step.done ? 'bg-[#F5B700] text-[#111111]' : 'bg-[#DCD2C6] text-[#111111]'
      }`}
    >
      {step.note}
    </div>
  );
}

function PresetRow({ presets, onPick }) {
  return (
    <div className="flex flex-wrap items-center gap-2 pb-3 border-b-2 border-[#111111]">
      <span className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">Presets:</span>
      {presets.map((p) => (
        <button key={p.id} type="button" onClick={() => onPick(p)} className={PRESET_BTN}>
          {p.label}
        </button>
      ))}
    </div>
  );
}

function Stat({ k, v }) {
  return (
    <div className={`${WELL} text-center`}>
      <div className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">{k}</div>
      <div className="font-heading text-2xl font-bold leading-tight break-words">{v}</div>
    </div>
  );
}

// ============================================================================
// 1. ARQ
// ============================================================================

const ARQ_PROTOCOLS = [
  ['stop-and-wait', 'Stop-and-Wait'],
  ['go-back-n', 'Go-Back-N'],
  ['selective-repeat', 'Selective Repeat']
];

const ARQ_PRESETS = [
  { id: 'gbn', label: 'GBN: lose frame 2', protocol: 'go-back-n', frames: '8', window: '4', lf: '2', la: '' },
  { id: 'sr', label: 'SR: lose frame 2', protocol: 'selective-repeat', frames: '8', window: '4', lf: '2', la: '' },
  { id: 'sw', label: 'S&W: lose frame + ACK', protocol: 'stop-and-wait', frames: '5', window: '1', lf: '1', la: '3' },
  { id: 'ackloss', label: 'GBN: lose ACK 1', protocol: 'go-back-n', frames: '6', window: '3', lf: '', la: '1' }
];

const ARQ_STATUS_STYLE = {
  delivered: 'bg-[#102D69] text-[#F6F2EB]',
  buffered: 'bg-[#F5B700] text-[#111111]',
  lost: 'bg-[#FEE2E2] text-[#991B1B]',
  discarded: 'bg-[#FEE2E2] text-[#991B1B]',
  duplicate: 'bg-[#DCD2C6] text-[#111111]'
};

function ArqView({ step, frames }) {
  const sentMap = new Map(step.sent.map((f) => [f.seq, f]));
  return (
    <div className="space-y-3">
      <div className={`${WELL} overflow-x-auto`}>
        <span className={LABEL}>Sender window (frames 0–{frames - 1}) · base = {step.base}</span>
        <div className="flex flex-wrap gap-1.5">
          {Array.from({ length: frames }, (_, i) => {
            const f = sentMap.get(i);
            const done = i < step.base;
            const cls = f
              ? ARQ_STATUS_STYLE[f.status]
              : done
                ? 'bg-[#102D69]/25 text-[#111111]/60'
                : 'bg-[#F6F2EB] text-[#111111]/70';
            return (
              <div
                key={i}
                className={`w-12 rounded-[2px] border-2 p-1 text-center font-mono ${
                  i === step.base ? 'border-[#F5B700] ring-2 ring-[#111111]' : 'border-[#111111]'
                } ${cls}`}
              >
                <div className="text-xs font-bold">F{i}</div>
                <div className="text-[9px] leading-tight h-3">{f ? f.status : done ? 'acked' : ''}</div>
              </div>
            );
          })}
        </div>
        <div className="mt-2 flex flex-wrap gap-2 font-tech text-[10px] font-bold uppercase">
          {Object.keys(ARQ_STATUS_STYLE).map((k) => (
            <span key={k} className={`px-1.5 py-0.5 rounded-[2px] border border-[#111111] ${ARQ_STATUS_STYLE[k]}`}>
              {k}
            </span>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <Stat k="Round" v={step.round} />
        <Stat k="Base" v={step.base} />
        <Stat k="Transmissions" v={step.transmissions} />
        <Stat k="Delivered" v={step.delivered} />
      </div>

      <div className={`${WELL} overflow-x-auto`}>
        <span className={LABEL}>This round</span>
        <table className="w-full border-collapse text-left font-mono text-[11px]">
          <thead>
            <tr className="border-b-2 border-[#111111] font-tech uppercase text-[#102D69]">
              <th className="p-1.5">Frame</th>
              <th className="p-1.5">Result</th>
            </tr>
          </thead>
          <tbody>
            {step.sent.map((f) => {
              return (
                <tr key={f.seq} className="border-b border-[#111111]/20">
                  <td className="p-1.5 font-bold">
                    F{f.seq}
                    {f.retx ? ' (resend)' : ''}
                  </td>
                  <td className="p-1.5">{f.status}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="mt-2 font-mono text-[11px] font-bold">
          ACKs back: {step.acks.length ? step.acks.map((a) => (a.lost ? `ACK ${a.ack} (lost)` : `ACK ${a.ack}`)).join(', ') : 'none'}
        </div>
      </div>
      <NoteBanner step={step} />
    </div>
  );
}

function ArqPanel() {
  const [protocol, setProtocol] = useSimInput('arq_protocol', 'go-back-n', ARQ_PROTOCOLS.map(([id]) => id));
  const [framesText, setFramesText] = useSimInput('arq_frames', '8');
  const [windowText, setWindowText] = useSimInput('arq_window', '4');
  const [lfText, setLfText] = useSimInput('arq_lostframes', '2');
  const [laText, setLaText] = useSimInput('arq_lostacks', '');
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => ({
    steps: arqSimulate('go-back-n', { frames: 8, window: 4, lostFrames: [2], lostAcks: [] }),
    frames: 8,
    runId: 1
  }));

  function run(p, framesRaw, windowRaw, lfRaw, laRaw) {
    const frames = parseIntStrict(framesRaw);
    const win = p === 'stop-and-wait' ? 1 : parseIntStrict(windowRaw);
    const lf = parseIntList(lfRaw, 'Lost frames');
    const la = parseIntList(laRaw, 'Lost ACKs');
    if (frames === null) return setError('Frames must be a whole number (1–30).');
    if (win === null) return setError('Window must be a whole number (1–16).');
    if (lf.error) return setError(lf.error);
    if (la.error) return setError(la.error);
    const steps = arqSimulate(p, { frames, window: win, lostFrames: lf.values, lostAcks: la.values });
    if (steps.error) return setError(steps.error);
    setError('');
    setSim((prev) => ({ steps, frames, runId: prev.runId + 1 }));
  }
  useLinkRun('arq', () => run(protocol, framesText, windowText, lfText, laText));

  function pick(p) {
    setProtocol(p.protocol);
    setFramesText(p.frames);
    setWindowText(p.window);
    setLfText(p.lf);
    setLaText(p.la);
    run(p.protocol, p.frames, p.window, p.lf, p.la);
  }

  return (
    <div className="space-y-4">
      <div className={CARD}>
        <PresetRow presets={ARQ_PRESETS} onPick={pick} />
        <div className="mt-3 flex flex-wrap gap-2">
          {ARQ_PROTOCOLS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={protocol === id}
              onClick={() => setProtocol(id)}
              className={`${BTN} ${protocol === id ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#E6DED4] hover:bg-[#F5B700]'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-2 lg:grid-cols-12 gap-3 items-end">
          <label className="lg:col-span-2">
            <span className={LABEL}>Frames (1–30)</span>
            <input type="text" value={framesText} onChange={(e) => setFramesText(e.target.value)} aria-label="Total frames" className={INPUT} />
          </label>
          <label className="lg:col-span-2">
            <span className={LABEL}>Window (1–16)</span>
            <input
              type="text"
              value={protocol === 'stop-and-wait' ? '1' : windowText}
              disabled={protocol === 'stop-and-wait'}
              onChange={(e) => setWindowText(e.target.value)}
              aria-label="Window size"
              className={`${INPUT} disabled:opacity-50`}
            />
          </label>
          <label className="lg:col-span-3">
            <span className={LABEL}>Lost frames (first send)</span>
            <input type="text" value={lfText} onChange={(e) => setLfText(e.target.value)} placeholder="e.g. 2, 5" aria-label="Lost frames" className={INPUT} />
          </label>
          <label className="lg:col-span-3">
            <span className={LABEL}>Lost ACKs (first ACK)</span>
            <input type="text" value={laText} onChange={(e) => setLaText(e.target.value)} placeholder="e.g. 1" aria-label="Lost ACKs" className={INPUT} />
          </label>
          <div className="col-span-2 lg:col-span-2">
            <button
              type="button"
              onClick={() => run(protocol, framesText, windowText, lfText, laText)}
              className={`${BTN} bg-[#F5B700] hover:bg-[#102D69] hover:text-[#F6F2EB] w-full justify-center`}
            >
              <Play className="w-3.5 h-3.5" /> Simulate
            </button>
          </div>
        </div>
        <ErrorBanner message={error} />
      </div>
      <div className={CARD}>
        <StepPlayer key={sim.runId} steps={sim.steps} render={(step) => <ArqView step={step} frames={sim.frames} />} />
      </div>
    </div>
  );
}

// ============================================================================
// 2. TCP congestion
// ============================================================================

const TCP_PRESETS = [
  { id: 'tahoe', label: 'Tahoe: timeout @ 7', variant: 'tahoe', rounds: '14', ss: '8', cwnd: '1', losses: '7:timeout' },
  { id: 'reno', label: 'Reno: 3 dup ACK @ 7', variant: 'reno', rounds: '14', ss: '8', cwnd: '1', losses: '7:dupack' },
  { id: 'multi', label: 'Reno: dupack then timeout', variant: 'reno', rounds: '20', ss: '16', cwnd: '1', losses: '6:dupack, 12:timeout' }
];

// "7:timeout, 12:dupack" -> [{round, type}]
function parseLosses(raw) {
  const tokens = String(raw ?? '').trim().split(/[\s,]+/).filter(Boolean);
  const losses = [];
  for (const t of tokens) {
    const m = /^(\d+):(timeout|dupack)$/i.exec(t);
    if (!m) return { error: `Loss "${t}" must look like 7:timeout or 9:dupack.` };
    losses.push({ round: Number(m[1]), type: m[2].toLowerCase() });
  }
  return { losses };
}

function CwndChart({ steps, upto }) {
  const W = 640;
  const H = 260;
  const L = 44;
  const B = 32;
  const T = 14;
  const R = 12;
  const maxY = Math.max(4, ...steps.map((s) => Math.max(s.cwnd, s.ssthresh, s.nextCwnd))) + 1;
  const n = steps.length;
  const x = (round) => L + ((round - 0.5) / n) * (W - L - R);
  const y = (v) => H - B - (v / maxY) * (H - B - T);
  const shown = steps.slice(0, upto + 1);
  const cwndPath = shown.map((s, i) => `${i ? 'L' : 'M'}${x(s.round)},${y(s.cwnd)}`).join(' ');
  const ssPath = shown.map((s, i) => `${i ? 'L' : 'M'}${x(s.round)},${y(s.ssthresh)}`).join(' ');
  const tickStep = Math.max(1, Math.ceil(maxY / 6));
  const ticks = [];
  for (let v = 0; v <= maxY; v += tickStep) ticks.push(v);
  const cur = steps[upto];
  return (
    <div className="rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] p-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block" role="img" aria-label="cwnd versus RTT round chart">
        {ticks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="#111111" strokeOpacity="0.15" />
            <text x={L - 6} y={y(v) + 3} textAnchor="end" className="font-mono text-[10px] fill-[#111111]">
              {v}
            </text>
          </g>
        ))}
        <line x1={L} x2={L} y1={T} y2={H - B} stroke="#111111" strokeWidth="2" />
        <line x1={L} x2={W - R} y1={H - B} y2={H - B} stroke="#111111" strokeWidth="2" />
        {steps.map((s) => (
          <text key={s.round} x={x(s.round)} y={H - B + 14} textAnchor="middle" className="font-mono text-[9px] fill-[#111111]">
            {n > 30 && s.round % 2 === 0 ? '' : s.round}
          </text>
        ))}
        <text x={(L + W) / 2} y={H - 4} textAnchor="middle" className="font-tech text-[10px] font-bold uppercase fill-[#102D69]">
          RTT round
        </text>
        <text x={12} y={(T + H - B) / 2} textAnchor="middle" transform={`rotate(-90 12 ${(T + H - B) / 2})`} className="font-tech text-[10px] font-bold uppercase fill-[#102D69]">
          cwnd (MSS)
        </text>
        <path d={ssPath} fill="none" stroke="#F5B700" strokeWidth="3" strokeDasharray="6 4" />
        <path d={cwndPath} fill="none" stroke="#102D69" strokeWidth="3" />
        {shown.map((s) => (
          <g key={s.round}>
            <circle
              cx={x(s.round)}
              cy={y(s.cwnd)}
              r={s.round === cur.round ? 6 : 4}
              fill={s.event !== 'ack' ? '#991B1B' : s.round === cur.round ? '#F5B700' : '#102D69'}
              stroke="#111111"
              strokeWidth="2"
            />
          </g>
        ))}
      </svg>
      <div className="flex flex-wrap gap-3 px-1 pt-1 font-tech text-[10px] font-bold uppercase">
        <span className="text-[#102D69]">━ cwnd</span>
        <span className="text-[#111111]">╌ ssthresh (saffron)</span>
        <span className="text-[#991B1B]">● loss event</span>
      </div>
    </div>
  );
}

function TcpPanel() {
  const [variant, setVariant] = useSimInput('tcp_variant', 'tahoe', ['tahoe', 'reno']);
  const [roundsText, setRoundsText] = useSimInput('tcp_rounds', '14');
  const [ssText, setSsText] = useSimInput('tcp_ssthresh', '8');
  const [cwndText, setCwndText] = useSimInput('tcp_cwnd', '1');
  const [lossText, setLossText] = useSimInput('tcp_losses', '7:timeout');
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => ({
    steps: tcpCongestion('tahoe', { rounds: 14, ssthresh: 8, initialCwnd: 1, losses: [{ round: 7, type: 'timeout' }] }),
    runId: 1
  }));

  function run(v, r, ss, cw, lo) {
    const rounds = parseIntStrict(r);
    const ssthresh = parseIntStrict(ss);
    const initialCwnd = parseIntStrict(cw);
    if (rounds === null) return setError('Rounds must be a whole number (1–60).');
    if (ssthresh === null) return setError('Initial ssthresh must be a whole number (2 or more).');
    if (initialCwnd === null) return setError('Initial cwnd must be a whole number (1 or more).');
    const parsed = parseLosses(lo);
    if (parsed.error) return setError(parsed.error);
    const steps = tcpCongestion(v, { rounds, ssthresh, initialCwnd, losses: parsed.losses });
    if (steps.error) return setError(steps.error);
    setError('');
    setSim((prev) => ({ steps, runId: prev.runId + 1 }));
  }
  useLinkRun('tcp', () => run(variant, roundsText, ssText, cwndText, lossText));

  function pick(p) {
    setVariant(p.variant);
    setRoundsText(p.rounds);
    setSsText(p.ss);
    setCwndText(p.cwnd);
    setLossText(p.losses);
    run(p.variant, p.rounds, p.ss, p.cwnd, p.losses);
  }

  return (
    <div className="space-y-4">
      <div className={CARD}>
        <PresetRow presets={TCP_PRESETS} onPick={pick} />
        <div className="mt-3 flex flex-wrap gap-2">
          {[
            ['tahoe', 'TCP Tahoe'],
            ['reno', 'TCP Reno']
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={variant === id}
              onClick={() => setVariant(id)}
              className={`${BTN} ${variant === id ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#E6DED4] hover:bg-[#F5B700]'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-2 lg:grid-cols-12 gap-3 items-end">
          <label className="lg:col-span-2">
            <span className={LABEL}>Rounds (1–60)</span>
            <input type="text" value={roundsText} onChange={(e) => setRoundsText(e.target.value)} aria-label="Rounds" className={INPUT} />
          </label>
          <label className="lg:col-span-2">
            <span className={LABEL}>ssthresh (≥2)</span>
            <input type="text" value={ssText} onChange={(e) => setSsText(e.target.value)} aria-label="Initial ssthresh" className={INPUT} />
          </label>
          <label className="lg:col-span-2">
            <span className={LABEL}>Initial cwnd</span>
            <input type="text" value={cwndText} onChange={(e) => setCwndText(e.target.value)} aria-label="Initial cwnd" className={INPUT} />
          </label>
          <label className="col-span-2 lg:col-span-4">
            <span className={LABEL}>Losses (round:timeout | round:dupack)</span>
            <input type="text" value={lossText} onChange={(e) => setLossText(e.target.value)} placeholder="7:timeout, 12:dupack" aria-label="Loss events" className={INPUT} />
          </label>
          <div className="col-span-2 lg:col-span-2">
            <button
              type="button"
              onClick={() => run(variant, roundsText, ssText, cwndText, lossText)}
              className={`${BTN} bg-[#F5B700] hover:bg-[#102D69] hover:text-[#F6F2EB] w-full justify-center`}
            >
              <Play className="w-3.5 h-3.5" /> Simulate
            </button>
          </div>
        </div>
        <ErrorBanner message={error} />
      </div>
      <div className={CARD}>
        <StepPlayer
          key={sim.runId}
          steps={sim.steps}
          render={(step, idx) => (
            <div className="space-y-3">
              <CwndChart steps={sim.steps} upto={idx} />
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <Stat k="RTT" v={step.round} />
                <Stat k="cwnd" v={step.cwnd} />
                <Stat k="ssthresh" v={step.ssthresh} />
                <Stat k="Next cwnd" v={step.nextCwnd} />
              </div>
              <div className="flex flex-wrap gap-2">
                <span className="px-2 py-0.5 rounded-[2px] border-2 border-[#111111] bg-[#F5B700] font-tech text-xs font-bold uppercase">
                  Phase: {step.phase}
                </span>
                {step.event !== 'ack' && (
                  <span className="px-2 py-0.5 rounded-[2px] border-2 border-[#111111] bg-[#FEE2E2] text-[#991B1B] font-tech text-xs font-bold uppercase">
                    Loss: {step.event === 'dupack' ? '3 duplicate ACKs' : 'timeout'} → ssthresh {step.nextSsthresh}
                  </span>
                )}
              </div>
              <NoteBanner step={step} />
            </div>
          )}
        />
      </div>
    </div>
  );
}

// ============================================================================
// 3. Subnet / CIDR (static calculator, no StepPlayer)
// ============================================================================

const SUBNET_PRESETS = [
  { id: 'c26', label: '192.168.10.37/26', cidr: '192.168.10.37/26', count: '4' },
  { id: 'c24', label: '10.0.0.0/24 → 8', cidr: '10.0.0.0/24', count: '8' },
  { id: 'b16', label: '172.16.5.9/20', cidr: '172.16.5.9/20', count: '4' },
  { id: 'p2p', label: '/31 point-to-point', cidr: '203.0.113.6/31', count: '1' }
];

function toBinary(ipText, prefix) {
  const bits = ipText
    .split('.')
    .map((o) => Number(o).toString(2).padStart(8, '0'))
    .join('');
  return { net: bits.slice(0, prefix), host: bits.slice(prefix) };
}

function BitStrip({ ip, prefix, label }) {
  const { net, host } = toBinary(ip, prefix);
  const all = net + host;
  const groups = [0, 8, 16, 24].map((i) => all.slice(i, i + 8));
  return (
    <div>
      <span className={LABEL}>{label}</span>
      <div className="flex flex-wrap gap-x-2 gap-y-1 font-mono text-xs font-bold">
        {groups.map((g, gi) => (
          <span key={gi} className="whitespace-nowrap">
            {g.split('').map((bit, bi) => {
              const idx = gi * 8 + bi;
              return (
                <span key={bi} className={idx < prefix ? 'text-[#102D69]' : 'text-[#B45309]'}>
                  {bit}
                </span>
              );
            })}
          </span>
        ))}
      </div>
    </div>
  );
}

function SubnetPanel() {
  const [cidr, setCidr] = useSimInput('cidr_block', '192.168.10.37/26');
  const [countText, setCountText] = useSimInput('cidr_count', '4');
  const [applied, setApplied] = useState({ cidr: '192.168.10.37/26', count: 4 });

  const result = useMemo(() => {
    const info = subnetInfo(applied.cidr);
    if (info.error) return { error: info.error };
    const split = splitSubnets(applied.cidr, applied.count);
    return { info, split };
  }, [applied]);

  function apply(c, n) {
    const count = parseIntStrict(n);
    setApplied({ cidr: c, count: count === null ? NaN : count });
  }
  useLinkRun('cidr', () => apply(cidr, countText));

  const info = result.info;
  const rows = info
    ? [
        ['Network', info.network],
        ['Broadcast', info.broadcast],
        ['Subnet mask', info.mask],
        ['Wildcard', info.wildcard],
        ['First host', info.firstHost],
        ['Last host', info.lastHost],
        ['Usable hosts', String(info.hosts)],
        ['Block size', String(info.size)]
      ]
    : [];

  return (
    <div className="space-y-4">
      <div className={CARD}>
        <PresetRow
          presets={SUBNET_PRESETS}
          onPick={(p) => {
            setCidr(p.cidr);
            setCountText(p.count);
            apply(p.cidr, p.count);
          }}
        />
        <form
          className="mt-3 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
          onSubmit={(e) => {
            e.preventDefault();
            apply(cidr, countText);
          }}
        >
          <label className="sm:col-span-5">
            <span className={LABEL}>IP / prefix (CIDR)</span>
            <input type="text" value={cidr} onChange={(e) => setCidr(e.target.value)} placeholder="192.168.10.37/26" aria-label="CIDR address" className={INPUT} spellCheck={false} />
          </label>
          <label className="sm:col-span-3">
            <span className={LABEL}>Split into subnets</span>
            <input type="text" value={countText} onChange={(e) => setCountText(e.target.value)} aria-label="Number of subnets" className={INPUT} />
          </label>
          <div className="sm:col-span-4">
            <button type="submit" className={`${BTN} bg-[#F5B700] hover:bg-[#102D69] hover:text-[#F6F2EB] w-full justify-center`}>
              <Calculator className="w-3.5 h-3.5" /> Calculate
            </button>
          </div>
        </form>
        {result.error && <ErrorBanner message={result.error} />}
      </div>

      {info && (
        <div className={CARD}>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {rows.map(([k, v]) => (
              <div key={k} className={`${WELL} text-center`}>
                <div className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">{k}</div>
                <div className="font-mono text-sm font-bold break-all">{v}</div>
              </div>
            ))}
          </div>
          <div className={`${WELL} mt-3 space-y-2`}>
            <BitStrip ip={info.ip} prefix={info.prefix} label={`Address ${info.ip} (blue = network ${info.prefix} bits, orange = host ${32 - info.prefix} bits)`} />
            <BitStrip ip={info.mask} prefix={info.prefix} label={`Mask ${info.mask}`} />
            <BitStrip ip={info.network} prefix={info.prefix} label={`Network ${info.cidr}`} />
          </div>
        </div>
      )}

      {info && (
        <div className={CARD}>
          <span className={LABEL}>Split of {info.cidr}</span>
          {result.split.error ? (
            <ErrorBanner message={result.split.error} />
          ) : (
            <>
              <div role="status" className="mb-3 rounded-[2px] border-2 border-[#111111] bg-[#DCD2C6] px-3 py-2 font-mono text-xs font-bold break-words">
                {result.split.note}
              </div>
              <div className="overflow-x-auto rounded-[2px] border-2 border-[#111111]">
                <table className="w-full min-w-[480px] border-collapse text-left font-mono text-[11px]">
                  <thead>
                    <tr className="border-b-2 border-[#111111] bg-[#DCD2C6] font-tech uppercase text-[#102D69]">
                      <th className="p-1.5">#</th>
                      <th className="p-1.5">Subnet</th>
                      <th className="p-1.5">Host range</th>
                      <th className="p-1.5">Broadcast</th>
                      <th className="p-1.5">Hosts</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.split.subnets.slice(0, 64).map((s, i) => (
                      <tr key={s.cidr} className="border-b border-[#111111]/20">
                        <td className="p-1.5">{i + 1}</td>
                        <td className="p-1.5 font-bold">{s.cidr}</td>
                        <td className="p-1.5">
                          {s.firstHost} – {s.lastHost}
                        </td>
                        <td className="p-1.5">{s.broadcast}</td>
                        <td className="p-1.5">{s.hosts}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {result.split.subnets.length > 64 && (
                <p className="mt-2 font-mono text-[11px] text-[#111111]/70">
                  Showing the first 64 of {result.split.subnets.length} subnets.
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 4. Link-state routing
// ============================================================================

const LS_PRESETS = [
  {
    id: 'six',
    label: '6 routers (classic)',
    nodes: 'A, B, C, D, E, F',
    links: 'A-B:2, A-C:5, B-C:2, B-D:1, C-D:3, C-E:1, D-E:1, D-F:5, E-F:2',
    source: 'A'
  },
  { id: 'four', label: '4 routers', nodes: 'A, B, C, D', links: 'A-B:1, A-C:4, B-C:2, B-D:6, C-D:3', source: 'A' },
  { id: 'split', label: 'Unreachable router', nodes: 'A, B, C, D', links: 'A-B:3, B-C:1', source: 'A' }
];

function parseGraph(nodesRaw, linksRaw) {
  const nodes = String(nodesRaw ?? '').trim().split(/[\s,]+/).filter(Boolean);
  if (nodes.length === 0) return { error: 'Enter at least one router name.' };
  if (nodes.length > 8) return { error: 'Use at most 8 routers so the diagram stays readable.' };
  if (new Set(nodes).size !== nodes.length) return { error: 'Router names must be unique.' };
  const links = [];
  const tokens = String(linksRaw ?? '').trim().split(/[\s,]+/).filter(Boolean);
  for (const t of tokens) {
    const m = /^([^-:\s]+)-([^-:\s]+):(\d+(?:\.\d+)?)$/.exec(t);
    if (!m) return { error: `Link "${t}" must look like A-B:4 (two routers and a positive cost).` };
    links.push({ from: m[1], to: m[2], cost: Number(m[3]) });
  }
  return { nodes, links };
}

function graphLayout(nodes) {
  const W = 420;
  const H = 300;
  const cx = W / 2;
  const cy = H / 2;
  const r = nodes.length === 1 ? 0 : 105;
  const pos = {};
  nodes.forEach((n, i) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / nodes.length;
    pos[n] = { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) * 0.92 };
  });
  return { W, H, pos };
}

function LsGraph({ nodes, links, step, source }) {
  const { W, H, pos } = useMemo(() => graphLayout(nodes), [nodes]);
  const isDij = step.phase === 'dijkstra';
  const settled = new Set(isDij ? step.settled : []);
  const treeEdges = new Set();
  if (isDij) for (const [v, u] of Object.entries(step.prev)) treeEdges.add([u, v].sort().join('|'));
  const seen = new Set();
  const uniq = [];
  for (const l of links) {
    const key = [l.from, l.to].sort().join('|');
    const existing = uniq.find((u) => u.key === key);
    if (existing) existing.cost = Math.min(existing.cost, l.cost);
    else if (!seen.has(key)) {
      seen.add(key);
      uniq.push({ key, from: l.from, to: l.to, cost: l.cost });
    }
  }
  return (
    <div className="rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] p-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block" role="img" aria-label="Router network graph">
        {uniq.map((l) => {
          const a = pos[l.from];
          const b = pos[l.to];
          if (!a || !b) return null;
          const hot = treeEdges.has(l.key);
          return (
            <g key={l.key}>
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={hot ? '#102D69' : '#111111'} strokeWidth={hot ? 4 : 2} />
              <rect x={(a.x + b.x) / 2 - 11} y={(a.y + b.y) / 2 - 8} width={22} height={16} rx={2} fill="#F6F2EB" stroke="#111111" strokeWidth="1.5" />
              <text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 + 4} textAnchor="middle" className="font-mono text-[10px] font-bold fill-[#111111]">
                {l.cost}
              </text>
            </g>
          );
        })}
        {nodes.map((n) => {
          const p = pos[n];
          const active = isDij && step.node === n;
          let fill = '#F6F2EB';
          let text = '#111111';
          if (settled.has(n)) {
            fill = '#102D69';
            text = '#F6F2EB';
          }
          if (active) {
            fill = '#F5B700';
            text = '#111111';
          }
          return (
            <g key={n}>
              <circle cx={p.x} cy={p.y} r={21} fill={fill} stroke="#111111" strokeWidth="2.5" />
              <text x={p.x} y={p.y + 4} textAnchor="middle" fill={text} className="font-mono text-xs font-bold">
                {n}
              </text>
              {isDij && (
                <text x={p.x} y={p.y - 27} textAnchor="middle" className="font-mono text-[10px] font-bold fill-[#102D69]">
                  {step.dist[n] === Infinity || step.dist[n] === null ? '∞' : step.dist[n]}
                </text>
              )}
              {n === source && (
                <text x={p.x} y={p.y + 36} textAnchor="middle" className="font-tech text-[9px] font-bold uppercase fill-[#991B1B]">
                  source
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function LsView({ step, graph, source }) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-6">
          <LsGraph nodes={graph.nodes} links={graph.links} step={step} source={source} />
        </div>
        <div className="lg:col-span-6 space-y-3">
          <span className="inline-block px-2 py-0.5 rounded-[2px] border-2 border-[#111111] bg-[#F5B700] font-tech text-xs font-bold uppercase">
            {step.phase === 'flood' ? `LSA flooding · round ${step.round}` : `Dijkstra at ${source} · settle ${step.node}`}
          </span>
          {step.phase === 'flood' ? (
            <div className={`${WELL} overflow-x-auto`}>
              <span className={LABEL}>Link-state database (LSAs known)</span>
              <table className="w-full border-collapse text-left font-mono text-[11px]">
                <tbody>
                  {Object.entries(step.lsdb).map(([r, known]) => (
                    <tr key={r} className="border-b border-[#111111]/20">
                      <td className="p-1.5 font-bold">{r}</td>
                      <td className="p-1.5">{known.join(', ')}</td>
                      <td className="p-1.5 text-right">
                        {known.length}/{graph.nodes.length}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className={`${WELL} overflow-x-auto`}>
              <span className={LABEL}>Distances from {source}</span>
              <table className="w-full min-w-[260px] border-collapse text-left font-mono text-[11px]">
                <thead>
                  <tr className="border-b-2 border-[#111111] font-tech uppercase text-[#102D69]">
                    <th className="p-1.5">Router</th>
                    <th className="p-1.5">Dist</th>
                    <th className="p-1.5">Via</th>
                    <th className="p-1.5">State</th>
                  </tr>
                </thead>
                <tbody>
                  {graph.nodes.map((n) => (
                    <tr key={n} className={`border-b border-[#111111]/20 ${n === step.node ? 'bg-[#F5B700]/45 font-bold' : ''}`}>
                      <td className="p-1.5">{n}</td>
                      <td className="p-1.5">{step.dist[n] === Infinity || step.dist[n] === null ? '∞' : step.dist[n]}</td>
                      <td className="p-1.5">{step.prev[n] ?? '—'}</td>
                      <td className="p-1.5">{step.settled.includes(n) ? 'settled' : step.updated.includes(n) ? 'improved' : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
      {step.table && (
        <div className={`${WELL} overflow-x-auto`}>
          <span className={LABEL}>Routing table at {source}</span>
          <table className="w-full min-w-[320px] border-collapse text-left font-mono text-[11px]">
            <thead>
              <tr className="border-b-2 border-[#111111] font-tech uppercase text-[#102D69]">
                <th className="p-1.5">Destination</th>
                <th className="p-1.5">Cost</th>
                <th className="p-1.5">Next hop</th>
                <th className="p-1.5">Path</th>
              </tr>
            </thead>
            <tbody>
              {step.table.map((r) => (
                <tr key={r.dest} className="border-b border-[#111111]/20">
                  <td className="p-1.5 font-bold">{r.dest}</td>
                  <td className="p-1.5">{r.cost === null ? '∞' : r.cost}</td>
                  <td className="p-1.5">{r.nextHop ?? '—'}</td>
                  <td className="p-1.5">{r.path.length ? r.path.join(' → ') : 'unreachable'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <NoteBanner step={step} />
    </div>
  );
}

function LinkStatePanel() {
  const first = LS_PRESETS[0];
  const [nodesText, setNodesText] = useSimInput('ls_nodes', first.nodes);
  const [linksText, setLinksText] = useSimInput('ls_links', first.links);
  const [source, setSource] = useSimInput('ls_source', first.source);
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => {
    const g = parseGraph(first.nodes, first.links);
    return { steps: linkState(g.nodes, g.links, first.source), graph: g, source: first.source, runId: 1 };
  });

  function run(nodesRaw, linksRaw, src) {
    const g = parseGraph(nodesRaw, linksRaw);
    if (g.error) return setError(g.error);
    const s = src.trim();
    const steps = linkState(g.nodes, g.links, s);
    if (steps.error) return setError(steps.error);
    setError('');
    setSim((prev) => ({ steps, graph: g, source: s, runId: prev.runId + 1 }));
  }
  useLinkRun('ls', () => run(nodesText, linksText, source));

  function pick(p) {
    setNodesText(p.nodes);
    setLinksText(p.links);
    setSource(p.source);
    run(p.nodes, p.links, p.source);
  }

  return (
    <div className="space-y-4">
      <div className={CARD}>
        <PresetRow presets={LS_PRESETS} onPick={pick} />
        <div className="mt-3 grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <label className="lg:col-span-3">
            <span className={LABEL}>Routers (max 8)</span>
            <input type="text" value={nodesText} onChange={(e) => setNodesText(e.target.value)} aria-label="Router names" className={INPUT} spellCheck={false} />
          </label>
          <label className="lg:col-span-5">
            <span className={LABEL}>Links (A-B:cost, …)</span>
            <input type="text" value={linksText} onChange={(e) => setLinksText(e.target.value)} aria-label="Links with costs" className={INPUT} spellCheck={false} />
          </label>
          <label className="lg:col-span-2">
            <span className={LABEL}>Source</span>
            <input type="text" value={source} onChange={(e) => setSource(e.target.value)} aria-label="Source router" className={INPUT} spellCheck={false} />
          </label>
          <div className="lg:col-span-2">
            <button
              type="button"
              onClick={() => run(nodesText, linksText, source)}
              className={`${BTN} bg-[#F5B700] hover:bg-[#102D69] hover:text-[#F6F2EB] w-full justify-center`}
            >
              <Play className="w-3.5 h-3.5" /> Run
            </button>
          </div>
        </div>
        <ErrorBanner message={error} />
      </div>
      <div className={CARD}>
        <StepPlayer
          key={sim.runId}
          steps={sim.steps}
          render={(step) => <LsView step={step} graph={sim.graph} source={sim.source} />}
        />
      </div>
    </div>
  );
}

// ============================================================================
// Entry point
// ============================================================================

export default function Net2Sim() {
  const [section, setSection] = useSimInput('section', 'arq', FEATURES.map((f) => f.id));
  const meta = FEATURES.find((f) => f.id === section) || FEATURES[0];

  return (
    <section className="space-y-4">
      <div className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b-2 border-[#111111]">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-heading text-2xl sm:text-3xl font-bold uppercase leading-none tracking-wide">
                Computer Networks II
              </h2>
              <span className="inline-flex items-center px-2 py-0.5 rounded-[2px] border-2 border-[#111111] bg-[#F5B700] font-mono text-xs font-bold">
                BCS502
              </span>
            </div>
            <p className="font-sans text-xs text-[#111111]/80 mt-1">
              ARQ sliding windows, TCP congestion control, subnetting and link-state routing, step by step.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] font-tech text-xs font-bold uppercase tracking-wider text-[#102D69]">
            {meta.hint}
          </span>
        </div>
        <nav aria-label="Networks feature selector" className="flex flex-wrap gap-2 pt-3">
          {FEATURES.map((f) => {
            const Icon = f.icon || Network;
            const active = section === f.id;
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSection(f.id)}
                className={`${BTN} ${active ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#E6DED4] hover:bg-[#F5B700]'}`}
              >
                <Icon className="w-3.5 h-3.5" />
                {f.label}
              </button>
            );
          })}
        </nav>
      </div>

      {section === 'arq' && <ArqPanel />}
      {section === 'tcp' && <TcpPanel />}
      {section === 'subnet' && <SubnetPanel />}
      {section === 'ls' && <LinkStatePanel />}
    </section>
  );
}

import React, { useMemo, useState } from 'react';
import { Button } from '../../../ui';
import { RPMS, SECTORS, TRACKS, averageLatencyMs, readSector } from '../models/hdd.js';
import { Choice, INPUT, LABEL, MachineSteps } from './bits.jsx';
import { useStageFrame } from './useStageFrame.js';

const ms = (x) => x.toFixed(2);

// One read. `from` is where the previous read left the head and the platter.
function makeRun(id, rpm, from, track, sector) {
  return { id, rpm, track, sector, ...readSector({ rpm, head: from.head, angle: from.angle, track, sector }) };
}

// Before the first read: head parked over track 0.
const PARKED = { id: 0, head: 0, angle: 0, active: [] };
function Parked({ track, sector, onFrame }) {
  // Show the chosen sector before the first read too.
  const frame = useMemo(() => ({ ...PARKED, target: { track, sector } }), [track, sector]);
  useStageFrame(onFrame, 'hdd', frame);
  return <p className="text-sm">The head is over track 0. Choose a track and sector, then press Read it.</p>;
}

export default function HddPanel({ onFrame, still }) {
  const [rpm, setRpm] = useState(7200);
  const [track, setTrack] = useState(6);
  const [sector, setSector] = useState(4);
  const [runs, setRuns] = useState([]);
  const run = runs[0];

  function read(nextTrack, nextSector) {
    setTrack(nextTrack);
    setSector(nextSector);
    setRuns((list) => [makeRun((list[0] || PARKED).id + 1, rpm, list[0] || PARKED, nextTrack, nextSector), ...list].slice(0, 5));
  }

  return (
    <div className="space-y-4">
      <div>
        <p className={LABEL}>Speed (turns per minute)</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {RPMS.map((r) => <Choice key={r} active={r === rpm} onClick={() => setRpm(r)}>{r}</Choice>)}
        </div>
        <p className="mt-2 text-xs">At {rpm} RPM the average wait for a sector is half a turn: {ms(averageLatencyMs(rpm))} ms.</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className={LABEL}>
          Track
          <select className={INPUT} value={track} onChange={(e) => setTrack(Number(e.target.value))}>
            {Array.from({ length: TRACKS }, (_, i) => <option key={i} value={i}>{i}{i === 0 ? ' (outer edge)' : ''}</option>)}
          </select>
        </label>
        <label className={LABEL}>
          Sector
          <select className={INPUT} value={sector} onChange={(e) => setSector(Number(e.target.value))}>
            {Array.from({ length: SECTORS }, (_, i) => <option key={i} value={i}>{i}</option>)}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="accent" onClick={() => read(track, sector)}>Read it</Button>
        <Button disabled={!run} onClick={() => read(run.track, (run.sector + 1) % SECTORS)}>Next sector</Button>
        <Button onClick={() => read(Math.floor(Math.random() * TRACKS), Math.floor(Math.random() * SECTORS))}>Random</Button>
      </div>
      {run ? (
        <MachineSteps steps={run.steps} runId={run.id} machine="hdd" onFrame={onFrame} still={still} autoPlay delay={2200}>
          {(step) => <p className="font-mono text-sm font-bold">Real time so far: {ms(step.clock)} ms</p>}
        </MachineSteps>
      ) : <Parked track={track} sector={sector} onFrame={onFrame} />}
      {runs.length > 0 && <div className="overflow-x-auto">
        <table className="w-full border-2 border-ink bg-paper-50 text-right font-mono text-xs">
          <caption className="pb-1 text-left font-sans text-xs">Your last reads, in milliseconds. Compare &quot;Next sector&quot; with &quot;Random&quot;.</caption>
          <thead className="bg-paper-200">
            <tr>{['Track/sector', 'RPM', 'Seek', 'Wait', 'Read', 'Total'].map((h) => <th key={h} scope="col" className="p-1.5">{h}</th>)}</tr>
          </thead>
          <tbody>
            {runs.map((r) => (
              <tr key={r.id} className="border-t border-ink">
                <td className="p-1.5">{r.track}/{r.sector}</td><td className="p-1.5">{r.rpm}</td><td className="p-1.5">{ms(r.seek)}</td>
                <td className="p-1.5">{ms(r.latency)}</td><td className="p-1.5">{ms(r.transfer)}</td><td className="p-1.5 font-bold">{ms(r.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>}
    </div>
  );
}

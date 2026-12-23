import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import FolderTabs from '../FolderTabs.jsx';
import { SETTINGS_EVENT, motionReduced } from '../../settings/displayPrefs.js';
import { MACHINES, MACHINE_IDS } from './machines.js';
import { DETAILS } from './details.js';
import { Choice, LABEL } from './panels/bits.jsx';
import PcPanel from './panels/PcPanel.jsx';
import CpuPanel from './panels/CpuPanel.jsx';
import HddPanel from './panels/HddPanel.jsx';
import KeyboardPanel from './panels/KeyboardPanel.jsx';
import PrinterPanel from './panels/PrinterPanel.jsx';

// three.js loads with the stage, so the controls are usable first.
const MachineStage = lazy(() => import('./MachineStage.jsx'));
const PANELS = { pc: PcPanel, cpu: CpuPanel, hdd: HddPanel, keyboard: KeyboardPanel, printer: PrinterPanel };

const initialId = () => {
  const id = new URLSearchParams(window.location.search).get('machine');
  return MACHINE_IDS.includes(id) ? id : MACHINE_IDS[0];
};

function useStill() {
  const [still, setStill] = useState(() => motionReduced());
  useEffect(() => {
    const read = () => setStill(motionReduced());
    const query = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    window.addEventListener(SETTINGS_EVENT, read);
    query?.addEventListener?.('change', read);
    return () => {
      window.removeEventListener(SETTINGS_EVENT, read);
      query?.removeEventListener?.('change', read);
    };
  }, []);
  return still;
}

// Keeps the page working when 3D fails for any reason, including the 3D file not downloading.
class StageBoundary extends React.Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? <NoStage /> : this.props.children;
  }
}

const NoStage = () => (
  <p className="p-4 text-sm font-semibold">The 3D view could not start on this device. The controls, steps and explanations still work.</p>
);

export default function MachinesTab() {
  const [id, setId] = useState(initialId);
  const [frame, setFrame] = useState(null);
  const [selected, setSelected] = useState('');
  const [failed, setFailed] = useState(false);
  const pressRef = useRef(null);
  const still = useStill();
  const machine = MACHINES.find((m) => m.id === id);
  const Panel = PANELS[id];
  const names = useMemo(() => Object.fromEntries(machine.parts.map((p) => [p.id, p.name])), [machine]);
  const chosen = machine.parts.find((p) => p.id === selected);
  const detail = chosen && DETAILS[id][chosen.id];

  function choose(next) {
    setId(next);
    setSelected('');
    const url = new URL(window.location.href);
    url.searchParams.set('machine', next);
    window.history.replaceState(null, '', url);
  }

  const onPick = useCallback((part, key) => {
    if (key && pressRef.current) pressRef.current(key);
    else setSelected((s) => (s === part ? '' : part));
  }, []);
  const onFail = useCallback(() => setFailed(true), []);

  return (
    <div>
      <FolderTabs label="Choose a machine" items={MACHINES} active={id} onPick={choose} />
      <section className="lab-desk space-y-6" aria-label={machine.label}>
        <div>
          <h2 className="font-heading font-bold uppercase">{machine.label}</h2>
          <p className="mt-2 text-sm text-ink/75">{machine.task}</p>
        </div>
        {/* Phones: the model stays pinned while the controls, steps and parts scroll under it. */}
        <div className="space-y-4 lg:grid lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start lg:gap-x-10 lg:gap-y-8 lg:space-y-0">
          <div className="sticky top-0 z-10 min-w-0 rounded-[2px] border-2 border-ink bg-paper-50 lg:top-4">
            {failed ? <NoStage /> : (
              <StageBoundary>
                <Suspense fallback={<p className="flex h-60 items-center justify-center font-tech font-bold uppercase sm:h-[28rem]">Loading 3D view...</p>}>
                  <MachineStage machine={id} frame={frame} selected={selected} still={still} names={names} onPick={onPick} onFail={onFail} />
                </Suspense>
              </StageBoundary>
            )}
            <p aria-live="polite" className="px-3 pb-2 text-xs leading-snug sm:text-sm">
              {chosen ? <><strong>{chosen.name}:</strong> {chosen.text} <a href="#part-details" className="font-bold text-cobalt underline underline-offset-2">More</a></> : 'Drag to turn. Tap a part to go to it.'}
            </p>
          </div>
          <div className="min-w-0">
            <Panel key={id} onFrame={setFrame} still={still} pressRef={pressRef} />
          </div>
          <section aria-label="Parts" className="lab-rule pt-5 lg:col-span-2">
            <p className={LABEL}>Parts: tap one to go to it and read how it works</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {machine.parts.map((p) => (
                <Choice key={p.id} active={p.id === selected} onClick={() => setSelected(p.id === selected ? '' : p.id)}>{p.name}</Choice>
              ))}
            </div>
            <div id="part-details" className="scroll-mt-96 lg:scroll-mt-4">
              {detail && (
                <div className="lab-rule mt-5 pt-5">
                  <h3 className="font-heading text-2xl font-bold uppercase leading-none">{chosen.name}</h3>
                  <p className="mt-1 text-sm font-medium">{chosen.text}</p>
                  <div className="mt-4 grid gap-5 md:grid-cols-2 md:gap-10">
                    <div>
                      <p className={LABEL}>How it works</p>
                      <p className="mt-1 text-sm leading-relaxed">{detail.how}</p>
                    </div>
                    <div>
                      <p className={LABEL}>Look for</p>
                      <p className="mt-1 text-sm leading-relaxed">{detail.look}</p>
                    </div>
                  </div>
                </div>
              )}
            </div>
            <p className="mt-5 max-w-3xl text-sm text-ink/75">{machine.note}</p>
            {machine.more && (
              <a href={machine.more.href} className="mt-1 inline-flex min-h-11 items-center gap-1 font-tech text-sm font-bold text-cobalt underline underline-offset-4">
                {machine.more.label} <ArrowRight className="h-4 w-4" />
              </a>
            )}
          </section>
        </div>
      </section>
    </div>
  );
}

import { useState } from 'react';
import clsx from 'clsx';
import { SlidersHorizontal } from 'lucide-react';
import { Button, Dialog } from '../ui';
import {
  DEFAULT_SETTINGS,
  applySettings,
  loadSettings,
  saveSettings
} from './displayPrefs';

const TEXT_OPTIONS = [['normal', 'Normal'], ['large', 'Large'], ['larger', 'Larger']];
const MOTION_OPTIONS = [['system', 'Follow device'], ['reduce', 'Less motion'], ['full', 'Full motion']];
const SPACING_OPTIONS = [['normal', 'Normal'], ['compact', 'Compact']];

function Choice({ legend, name, options, value, onChange }) {
  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="font-tech text-sm font-bold uppercase tracking-wider">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(([id, label]) => (
          <label
            key={id}
            className={clsx(
              'flex min-h-11 cursor-pointer items-center rounded-[2px] border-2 border-ink px-3 font-tech text-sm font-bold uppercase tracking-wider focus-within:outline focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-cobalt',
              value === id ? 'bg-cobalt text-paper-50' : 'bg-paper-50 text-ink'
            )}
          >
            <input type="radio" name={name} value={id} checked={value === id} onChange={() => onChange(id)} className="sr-only" />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Button that opens the visitor's display settings. Choices stay in this browser. */
export default function DisplaySettings({ className }) {
  const [open, setOpen] = useState(false);
  const [settings, setSettings] = useState(loadSettings);

  function change(patch) {
    const next = { ...settings, ...patch };
    setSettings(next);
    applySettings(next);
    saveSettings(next);
  }

  function reset() {
    setSettings({ ...DEFAULT_SETTINGS });
    applySettings(DEFAULT_SETTINGS);
    saveSettings(DEFAULT_SETTINGS);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label="Display settings"
        title="Display settings"
        className={clsx('inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-2 rounded-[2px] border-2 border-ink bg-paper-50 px-2 font-tech text-sm font-bold uppercase tracking-wider text-ink hover:bg-paper-200', className)}
      >
        <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Display settings">
        <div className="space-y-5">
          <p className="text-sm">These choices are saved in this browser only.</p>
          <Choice legend="Text size" name="text-size" options={TEXT_OPTIONS} value={settings.textSize} onChange={(textSize) => change({ textSize })} />
          <label className="flex min-h-11 cursor-pointer items-center gap-3 font-tech text-sm font-bold uppercase tracking-wider">
            <input type="checkbox" checked={settings.contrast} onChange={(e) => change({ contrast: e.target.checked })} className="h-5 w-5 accent-cobalt" />
            High contrast
          </label>
          <Choice legend="Motion" name="motion" options={MOTION_OPTIONS} value={settings.motion} onChange={(motion) => change({ motion })} />
          <Choice legend="Spacing" name="spacing" options={SPACING_OPTIONS} value={settings.spacing} onChange={(spacing) => change({ spacing })} />
          <div className="flex flex-wrap gap-2">
            <Button onClick={reset}>Reset to defaults</Button>
            <Button variant="primary" onClick={() => setOpen(false)}>Done</Button>
          </div>
        </div>
      </Dialog>
    </>
  );
}

import React, { useState } from 'react';
import { CalendarClock, Check, ClipboardList, ExternalLink } from 'lucide-react';
import { useDepartmentData } from '../context/DepartmentContextCore';
import { exerciseHref, simLabel } from '../../shared/labSims.js';
import { formatEventRange } from '../../shared/events.js';

// Exercises published by faculty: each opens a simulator with preset inputs.
// "Done" ticks live in this browser only; nothing is sent anywhere.
const STORAGE_KEY = 'pace-cse-lab-exercises-done';

function loadDone() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function saveDone(ids) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Storage may be blocked; ticks then last for this visit only.
  }
}

export default function ExercisesTab() {
  const { labExercises } = useDepartmentData();
  const [done, setDone] = useState(loadDone);
  const list = (Array.isArray(labExercises) ? labExercises : [])
    .filter((ex) => ex && typeof ex.id === 'string' && exerciseHref(ex))
    .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999') || a.title.localeCompare(b.title));

  function toggle(id) {
    setDone((current) => {
      const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
      saveDone(next);
      return next;
    });
  }

  return (
    <section className="space-y-4" aria-labelledby="lab-exercises-title">
      <header className="rounded-[2px] border-2 border-ink bg-paper-50 shadow-print p-4">
        <div className="inline-flex items-center gap-1.5 font-tech text-xs font-bold uppercase tracking-widest px-2 py-0.5 bg-saffron border border-ink rounded-[2px]">
          <ClipboardList className="w-3.5 h-3.5" /> Simulator exercises
        </div>
        <h2 id="lab-exercises-title" className="font-heading text-3xl font-bold uppercase leading-none tracking-tight mt-2">
          Exercises from your teachers
        </h2>
        <p className="text-xs text-ink/75 mt-1">
          Each exercise opens a simulator with the inputs your teacher chose. The Done tick is saved on this device only.
        </p>
      </header>

      {list.length === 0 ? (
        <div className="rounded-[2px] border-2 border-dashed border-ink bg-paper-50 p-6 text-center">
          <p className="font-tech text-sm font-bold uppercase tracking-wider">No exercises published yet</p>
          <p className="text-xs text-ink/70 mt-1">When faculty publish a simulator exercise it appears here.</p>
        </div>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {list.map((ex) => {
            const isDone = done.includes(ex.id);
            return (
              <li
                key={ex.id}
                className={`rounded-[2px] border-2 border-ink shadow-print p-4 space-y-3 min-w-0 ${isDone ? 'bg-paper' : 'bg-paper-50'}`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  {ex.course && (
                    <span className="px-2 py-0.5 rounded-[2px] border-2 border-ink bg-cobalt text-paper-50 font-mono text-xs font-bold">
                      {ex.course}
                    </span>
                  )}
                  <span className="font-tech text-xs font-bold uppercase tracking-wider text-cobalt">
                    {simLabel(ex.sim)}
                  </span>
                </div>
                <h3 className={`font-semibold text-base break-words ${isDone ? 'line-through decoration-2' : ''}`}>{ex.title}</h3>
                {ex.dueDate && (
                  <p className="inline-flex items-center gap-1.5 font-tech text-xs font-bold uppercase tracking-wider">
                    <CalendarClock className="w-3.5 h-3.5" /> Due {formatEventRange(ex.dueDate) || ex.dueDate}
                  </p>
                )}
                {ex.instructions && <p className="text-sm whitespace-pre-line break-words">{ex.instructions}</p>}
                <div className="flex flex-wrap gap-2">
                  <a
                    href={exerciseHref(ex)}
                    className="btn-print inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] border-2 border-ink bg-saffron font-tech text-xs font-bold uppercase tracking-wider"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> Open
                  </a>
                  <button
                    type="button"
                    onClick={() => toggle(ex.id)}
                    aria-pressed={isDone}
                    className={`btn-print inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] border-2 border-ink font-tech text-xs font-bold uppercase tracking-wider cursor-pointer ${
                      isDone ? 'bg-success-bright text-paper-50' : 'bg-paper-50'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" /> {isDone ? 'Done' : 'Mark done'}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

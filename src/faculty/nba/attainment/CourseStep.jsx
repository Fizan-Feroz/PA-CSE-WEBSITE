import React, { useMemo } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { VTU_SCHEMES, SCHEME_IDS } from '../../../data/vtuSchemes.js';
import { FIELD, LABEL, WELL, H3, BUTTON_PLAIN } from './ui.js';

const SEMESTERS = ['3', '4', '5', '6', '7', '8'];

export default function CourseStep({ setup, onChange, onKindChange }) {
  const scheme = setup.scheme || '2022';
  const semester = setup.semester || '';
  const courses = useMemo(() => VTU_SCHEMES[scheme]?.semesters?.[semester] || [], [scheme, semester]);
  const listed = courses.some((c) => c.code === setup.courseCode);

  function pickCourse(code) {
    const course = courses.find((c) => c.code === code);
    if (course) onChange({ courseCode: course.code, courseTitle: course.title });
    else onChange({ courseCode: '', courseTitle: '' });
  }

  function setCo(index, text) {
    onChange({ cos: setup.cos.map((c, i) => (i === index ? { ...c, text } : c)) });
  }

  function addCo() {
    const used = new Set(setup.cos.map((c) => c.id));
    let n = 1;
    while (used.has(`CO${n}`)) n += 1;
    onChange({ cos: [...setup.cos, { id: `CO${n}`, text: '' }] });
  }

  function removeCo(id) {
    onChange({ cos: setup.cos.filter((c) => c.id !== id) });
  }

  return (
    <div className="space-y-4">
      <div className={`${WELL} grid gap-3 sm:grid-cols-3`}>
        <div>
          <label htmlFor="att-scheme" className={LABEL}>Scheme</label>
          <select id="att-scheme" value={scheme} onChange={(e) => onChange({ scheme: e.target.value })} className={FIELD}>
            {SCHEME_IDS.map((id) => <option key={id} value={id}>{VTU_SCHEMES[id].name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="att-sem" className={LABEL}>Semester</label>
          <select id="att-sem" value={semester} onChange={(e) => onChange({ semester: e.target.value })} className={FIELD}>
            <option value="">Choose</option>
            {SEMESTERS.map((s) => <option key={s} value={s}>Semester {s}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="att-course-pick" className={LABEL}>Course</label>
          <select
            id="att-course-pick"
            value={listed ? setup.courseCode : ''}
            onChange={(e) => pickCourse(e.target.value)}
            disabled={!courses.length}
            className={FIELD}
          >
            <option value="">{courses.length ? 'Other (type below)' : 'Choose a semester'}</option>
            {courses.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.title}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="att-code" className={LABEL}>Course code</label>
          <input id="att-code" value={setup.courseCode} onChange={(e) => onChange({ courseCode: e.target.value.toUpperCase() })} placeholder="BCS701" autoComplete="off" className={`${FIELD} font-mono`} />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="att-title" className={LABEL}>Course title</label>
          <input id="att-title" value={setup.courseTitle} onChange={(e) => onChange({ courseTitle: e.target.value })} placeholder="Internet of Things" autoComplete="off" className={FIELD} />
        </div>
        <div>
          <label htmlFor="att-section" className={LABEL}>Section</label>
          <input id="att-section" value={setup.section} onChange={(e) => onChange({ section: e.target.value.toUpperCase() })} placeholder="CS-A" autoComplete="off" className={`${FIELD} font-mono`} />
        </div>
        <div>
          <label htmlFor="att-batch" className={LABEL}>Batch (admission year)</label>
          <input id="att-batch" value={setup.batch} onChange={(e) => onChange({ batch: e.target.value })} placeholder="2023" inputMode="numeric" autoComplete="off" className={FIELD} />
        </div>
        <div>
          <label htmlFor="att-term" className={LABEL}>Term (optional)</label>
          <input id="att-term" value={setup.term} onChange={(e) => onChange({ term: e.target.value })} placeholder="2026-27 odd" autoComplete="off" className={FIELD} />
        </div>
        <fieldset className="sm:col-span-3">
          <legend className={LABEL}>Component</legend>
          <div className="inline-flex border-2 border-[#111111] rounded-[2px] overflow-hidden">
            {[['theory', 'Theory'], ['lab', 'Lab']].map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={setup.kind === value}
                onClick={() => onKindChange(value)}
                className={`px-4 py-1.5 font-tech text-xs font-bold uppercase tracking-wider cursor-pointer ${setup.kind === value ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#F6F2EB] text-[#111111]'} ${value === 'lab' ? 'border-l-2 border-[#111111]' : ''}`}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-[#111111]/70 mt-1">Theory and lab are worked out separately; each keeps its own saved setup.</p>
        </fieldset>
      </div>

      <div className={WELL}>
        <div className="flex items-center justify-between gap-2 mb-2">
          <h3 className={H3}>Course outcomes</h3>
          <button type="button" onClick={addCo} disabled={setup.cos.length >= 12} className={BUTTON_PLAIN}>
            <Plus className="w-3.5 h-3.5" />
            <span>Add CO</span>
          </button>
        </div>
        {setup.cos.length === 0 && <p className="text-xs text-[#111111]/70">Add the course outcomes from the syllabus.</p>}
        <ul className="space-y-2">
          {setup.cos.map((co, i) => (
            <li key={co.id} className="flex items-center gap-2">
              <span className="font-mono text-xs font-bold w-10 shrink-0">{co.id}</span>
              <label htmlFor={`att-co-${co.id}`} className="sr-only">{co.id} statement</label>
              <input
                id={`att-co-${co.id}`}
                value={co.text}
                onChange={(e) => setCo(i, e.target.value)}
                placeholder="Statement (optional)"
                autoComplete="off"
                className={FIELD}
              />
              <button
                type="button"
                onClick={() => removeCo(co.id)}
                aria-label={`Remove ${co.id}`}
                className="p-1.5 border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] text-[#991B1B] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

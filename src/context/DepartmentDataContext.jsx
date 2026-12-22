import React, { useEffect, useState } from 'react';
import { DepartmentDataContext } from './DepartmentContextCore';
import { applyAccent } from '../settings/appearance';
import { getStudentToken, STUDENT_SESSION_EVENT } from '../student/session';
import {
  COLLEGE_INFO,
  FACULTY_MEMBERS,
  LABORATORIES,
  COURSES_SYLLABI,
  STUDENT_PROJECTS,
  GUIDES,
  STUDENT_NOTICES,
  SECTION_TIMETABLES,
  UPCOMING_EVENTS,
  DEPARTMENT_MILESTONES,
  STUDENT_QUICK_LINKS
} from '../data/cseData';
import galleryJson from '../data/content/gallery.json' with { type: 'json' };
import achievementsJson from '../data/content/achievements.json' with { type: 'json' };
import placementsJson from '../data/content/placements.json' with { type: 'json' };
import outcomesJson from '../data/content/outcomes.json' with { type: 'json' };
import labExercisesJson from '../data/content/labExercises.json' with { type: 'json' };
import alumniJson from '../data/content/alumni.json' with { type: 'json' };
import appearanceJson from '../data/content/appearance.json' with { type: 'json' };

const DEFAULTS = {
  collegeInfo: COLLEGE_INFO,
  faculty: FACULTY_MEMBERS,
  labs: LABORATORIES,
  curriculum: COURSES_SYLLABI,
  projects: STUDENT_PROJECTS,
  guides: GUIDES,
  events: UPCOMING_EVENTS,
  milestones: DEPARTMENT_MILESTONES,
  links: STUDENT_QUICK_LINKS,
  timetables: SECTION_TIMETABLES,
  notices: STUDENT_NOTICES,
  // Bundled default is an empty list; albums arrive from /api/content.
  gallery: galleryJson,
  achievements: achievementsJson,
  placements: placementsJson,
  outcomes: outcomesJson,
  labExercises: labExercisesJson,
  alumni: alumniJson,
  appearance: appearanceJson
};

// Published list collection (API key) -> context key.
const PUBLISHED_LISTS = {
  courses: 'curriculum',
  faculty: 'faculty',
  projects: 'projects',
  guides: 'guides',
  events: 'events',
  timetables: 'timetables',
  notices: 'notices',
  labs: 'labs',
  quickLinks: 'links',
  milestones: 'milestones',
  gallery: 'gallery',
  achievements: 'achievements',
  placements: 'placements',
  labExercises: 'labExercises',
  alumni: 'alumni'
};

function overlayContent(base, collections) {
  const next = { ...base };
  Object.entries(PUBLISHED_LISTS).forEach(([apiKey, key]) => {
    if (Array.isArray(collections[apiKey])) next[key] = collections[apiKey];
  });
  const info = collections.collegeInfo;
  if (info && typeof info === 'object' && !Array.isArray(info)) {
    next.collegeInfo = { ...base.collegeInfo, ...info };
  }
  const outcomes = collections.outcomes;
  if (outcomes && typeof outcomes === 'object' && !Array.isArray(outcomes)) {
    next.outcomes = { ...base.outcomes, ...outcomes };
  }
  const appearance = collections.appearance;
  if (appearance && typeof appearance === 'object' && !Array.isArray(appearance)) {
    next.appearance = { ...base.appearance, ...appearance };
  }
  return next;
}

/**
 * Institutional data provider: bundled defaults from src/data/cseData.js,
 * overlaid with whatever faculty have published at /api/content.
 */
export function DepartmentDataProvider({ children }) {
  const [data, setData] = useState(DEFAULTS);

  // The HOD's accent colour applies to every page that uses this data (home and lab).
  useEffect(() => {
    applyAccent(data.appearance);
  }, [data.appearance]);

  useEffect(() => {
    let controller = null;

    // The server sends class notices only to students of that class, so the sign-in goes along.
    async function loadPublished() {
      controller?.abort();
      const current = new AbortController();
      controller = current;
      const token = getStudentToken();
      try {
        const res = await fetch('/api/content', {
          cache: 'no-store',
          signal: current.signal,
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        // Plain vite dev answers /api/* with index.html, so check the type too.
        if (!res.ok || !res.headers.get('content-type')?.includes('application/json')) return;
        const { collections } = await res.json();
        if (collections && !current.signal.aborted) setData(overlayContent(DEFAULTS, collections));
      } catch {
        // Offline or no API: keep the bundled defaults.
      }
    }

    loadPublished();
    window.addEventListener(STUDENT_SESSION_EVENT, loadPublished);
    return () => {
      window.removeEventListener(STUDENT_SESSION_EVENT, loadPublished);
      controller?.abort();
    };
  }, []);

  return (
    <DepartmentDataContext.Provider value={data}>
      {children}
    </DepartmentDataContext.Provider>
  );
}

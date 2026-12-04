import React, { useState } from 'react';
import { DepartmentDataContext } from './DepartmentContextCore';
import {
  COLLEGE_INFO as DEFAULT_COLLEGE_INFO,
  CSE_DOMAINS as DEFAULT_DOMAINS,
  FACULTY_MEMBERS as DEFAULT_FACULTY,
  LABORATORIES as DEFAULT_LABS,
  COURSES_SYLLABI as DEFAULT_COURSES,
  STUDENT_PROJECTS as DEFAULT_PROJECTS,
  UPCOMING_EVENTS as DEFAULT_EVENTS,
  DEPARTMENT_MILESTONES as DEFAULT_MILESTONES
} from '../data/cseData';

const STORAGE_KEY = 'PACE_CSE_DATA_V3';

/**
 * Read-only institutional data provider.
 *
 * The former "admin" passcode, CRUD actions and JSON import/export lived here
 * but were never reachable from the rendered app (AdminModal was not mounted).
 * They were removed so there is only one, honest role-preview system in rbac.js.
 * Previously saved local overrides are still honoured for backwards
 * compatibility; the canonical source of truth remains src/data/cseData.js.
 */
function loadDepartmentData() {
  const defaults = {
    collegeInfo: DEFAULT_COLLEGE_INFO,
    domains: DEFAULT_DOMAINS,
    faculty: DEFAULT_FACULTY,
    labs: DEFAULT_LABS,
    curriculum: DEFAULT_COURSES,
    projects: DEFAULT_PROJECTS,
    events: DEFAULT_EVENTS,
    milestones: DEFAULT_MILESTONES
  };

  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return defaults;
    const parsed = JSON.parse(saved);
    if (!parsed || typeof parsed !== 'object') return defaults;
    return {
      collegeInfo: parsed.collegeInfo || defaults.collegeInfo,
      domains: Array.isArray(parsed.domains) && parsed.domains.length ? parsed.domains : defaults.domains,
      faculty: Array.isArray(parsed.faculty) && parsed.faculty.length ? parsed.faculty : defaults.faculty,
      labs: Array.isArray(parsed.labs) && parsed.labs.length ? parsed.labs : defaults.labs,
      curriculum: Array.isArray(parsed.curriculum) && parsed.curriculum.length ? parsed.curriculum : defaults.curriculum,
      projects: Array.isArray(parsed.projects) && parsed.projects.length ? parsed.projects : defaults.projects,
      events: Array.isArray(parsed.events) && parsed.events.length ? parsed.events : defaults.events,
      milestones: Array.isArray(parsed.milestones) && parsed.milestones.length ? parsed.milestones : defaults.milestones
    };
  } catch (e) {
    console.warn('Failed to parse saved department data from localStorage', e);
    return defaults;
  }
}

export function DepartmentDataProvider({ children }) {
  const [data] = useState(loadDepartmentData);

  return (
    <DepartmentDataContext.Provider value={data}>
      {children}
    </DepartmentDataContext.Provider>
  );
}

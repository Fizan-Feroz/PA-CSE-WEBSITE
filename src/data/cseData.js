// Canonical Department & Academic Data for P.A. College of Engineering (PACE) Mangaluru
// Sourced from pace.edu.in · Department of Computer Science & Engineering (Established 2000)
// Faculty-editable collections live in ./content/*.json (schema: shared/contentSchema.js).

import noticesJson from './content/notices.json' with { type: 'json' };
import eventsJson from './content/events.json' with { type: 'json' };
import timetablesJson from './content/timetables.json' with { type: 'json' };
import projectsJson from './content/projects.json' with { type: 'json' };
import guidesJson from './content/guides.json' with { type: 'json' };
import facultyJson from './content/faculty.json' with { type: 'json' };
import coursesJson from './content/courses.json' with { type: 'json' };
import collegeInfoJson from './content/collegeInfo.json' with { type: 'json' };
import labsJson from './content/labs.json' with { type: 'json' };
import quickLinksJson from './content/quickLinks.json' with { type: 'json' };
import milestonesJson from './content/milestones.json' with { type: 'json' };

export const COLLEGE_INFO = collegeInfoJson;

export const FACULTY_MEMBERS = facultyJson;

export const LABORATORIES = labsJson;

export const COURSES_SYLLABI = coursesJson;

export const STUDENT_NOTICES = noticesJson;

export const STUDENT_QUICK_LINKS = quickLinksJson;

export const LOCAL_AI_PROFILES = [
  {
    id: 'lite-cpu',
    tier: 'Tier 1 · Student Laptop (8 GB RAM, CPU Only)',
    vram: 'CPU / Integrated GPU',
    recommendedModels: {
      coding: { model: 'qwen2.5-coder:3b', size: '1.9 GB', speed: 'Fast on CPU', notes: 'Best lightweight C, Python, Java & SQL helper.' },
      rag: { model: 'llama3.2:3b', size: '2.0 GB', speed: 'Fast on CPU', notes: 'Great for summarizing VTU lecture notes offline.' },
      reasoning: { model: 'deepseek-r1:1.5b', size: '1.1 GB', speed: 'Very Fast', notes: 'Step-by-step math & algorithm trace walkthroughs.' }
    }
  },
  {
    id: 'mid-gpu',
    tier: 'Tier 2 · Gaming / MacBook (16 GB RAM or 6–8 GB VRAM)',
    vram: '6–8 GB VRAM / Apple Silicon',
    recommendedModels: {
      coding: { model: 'qwen2.5-coder:7b', size: '4.7 GB', speed: '40+ tok/s', notes: 'Near-GPT4 class code generation & debugging.' },
      rag: { model: 'gemma2:9b', size: '5.4 GB', speed: '30+ tok/s', notes: 'High accuracy Q&A across textbook PDFs.' },
      reasoning: { model: 'deepseek-r1:7b', size: '4.7 GB', speed: '35+ tok/s', notes: 'Deep reasoning for discrete math & OS problems.' }
    }
  },
  {
    id: 'lab-rtx',
    tier: 'Tier 3 · LAB-101 Workstation (32+ GB RAM / RTX 4080 16GB+)',
    vram: '16–24 GB VRAM',
    recommendedModels: {
      coding: { model: 'qwen2.5-coder:14b', size: '9.0 GB', speed: '65+ tok/s', notes: 'Full-repo architecture & multi-file refactoring.' },
      rag: { model: 'llama3.1:8b-instruct-fp16', size: '16 GB', speed: '55+ tok/s', notes: 'Uncompressed precision for research RAG.' },
      reasoning: { model: 'deepseek-r1:14b', size: '9.0 GB', speed: '50+ tok/s', notes: 'Research-grade proofs, compiler & security analysis.' }
    }
  }
];

export const STUDENT_PROJECTS = projectsJson;

export const GUIDES = guidesJson;

export const UPCOMING_EVENTS = eventsJson;

export const DEPARTMENT_MILESTONES = milestonesJson;

export const SECTION_TIMETABLES = timetablesJson;

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Search, X, User, BookOpen, Cpu, Rocket, Calendar, ArrowRight,
  CornerDownLeft, Bell, Terminal, Activity, Network, Layers, Database, Box
} from 'lucide-react';
import { useDepartmentData } from '../context/DepartmentContextCore';
import { isTargetVisible } from '../settings/appearance';
import { LOCAL_AI_PROFILES } from '../data/cseData';
import { code2025For } from '../data/vtuSchemes';
import { todayIso, visibleNotices } from '../../shared/notices.js';

const LAB_SEARCH_ITEMS = [
  {
    id: 'cse-lab-code',
    code: 'CSE-LAB',
    category: 'CSE Lab',
    type: 'lab-route',
    title: 'CSE Lab: Code Runner & Step-Through',
    subtitle: 'Browser Lab · C, Python, JavaScript & Java · Visualize Execution',
    description: 'Write, run, and step through C, Python, JavaScript, and Java programs in your browser with stdin and variable traces.',
    icon: Terminal,
    badge: 'CSE LAB',
    href: '/lab?tab=code',
    keywords: ['cse lab', 'lab', 'code', 'code runner', 'compiler', 'interpreter', 'c', 'python', 'javascript', 'java', 'visualize', 'step-through', 'debugger', 'sandbox']
  },
  {
    id: 'lab-sim-os',
    category: 'CSE Lab',
    type: 'lab-route',
    title: 'CPU & Paging Simulator',
    subtitle: 'CSE Lab Simulator · OS Scheduling & Page Replacement',
    description: 'Step through FCFS, SJF, SRTF, Priority, Round Robin CPU scheduling and FIFO, LRU, Optimal page replacement.',
    icon: Cpu,
    badge: 'SIMULATOR',
    href: '/lab?tab=sims',
    keywords: ['simulator', 'simulators', 'os', 'operating systems', 'cpu', 'paging', 'scheduling', 'fcfs', 'sjf', 'srtf', 'round robin', 'priority', 'fifo', 'lru', 'optimal', 'belady', 'gantt', 'cse lab']
  },
  {
    id: 'lab-sim-sorting',
    category: 'CSE Lab',
    type: 'lab-route',
    title: 'Sorting & Search Simulator',
    subtitle: 'CSE Lab Simulator · Visual Array & Complexity Step-Through',
    description: 'Animate Bubble, Insertion, Merge, Quick, Heap Sort and Binary Search with comparisons, pivots, and active ranges.',
    icon: Activity,
    badge: 'SIMULATOR',
    href: '/lab?tab=sims',
    keywords: ['simulator', 'simulators', 'sorting', 'search', 'bubble sort', 'insertion sort', 'merge sort', 'quick sort', 'heap sort', 'binary search', 'dsa', 'algorithms', 'cse lab']
  },
  {
    id: 'lab-sim-graphs',
    category: 'CSE Lab',
    type: 'lab-route',
    title: 'Graph Algorithms Simulator',
    subtitle: 'CSE Lab Simulator · Traversals, Shortest Paths & MST',
    description: 'Step through BFS, DFS, Dijkstra shortest path, Prim and Kruskal minimum spanning tree on custom or preset graphs.',
    icon: Network,
    badge: 'SIMULATOR',
    href: '/lab?tab=sims',
    keywords: ['simulator', 'simulators', 'graphs', 'graph', 'bfs', 'dfs', 'dijkstra', 'prim', 'kruskal', 'mst', 'spanning tree', 'shortest path', 'dag', 'dsa', 'cse lab']
  },
  {
    id: 'lab-sim-automata',
    category: 'CSE Lab',
    type: 'lab-route',
    title: 'DFA / NFA Automata Simulator',
    subtitle: 'CSE Lab Simulator · Finite State Machines & Epsilon Transitions',
    description: 'Edit transition tables and trace DFA, NFA, and epsilon-NFA runs with live active state highlighting.',
    icon: Layers,
    badge: 'SIMULATOR',
    href: '/lab?tab=sims',
    keywords: ['simulator', 'simulators', 'dfa', 'nfa', 'automata', 'epsilon', 'finite automata', 'state machine', 'toc', 'theory of computation', 'cse lab']
  },
  {
    id: 'lab-sim-networks',
    category: 'CSE Lab',
    type: 'lab-route',
    title: 'Networking Simulator',
    subtitle: 'CSE Lab Simulator · CRC, Leaky Bucket & Distance Vector Routing',
    description: 'Visualize CRC polynomial division, Leaky Bucket traffic shaping, and Distance Vector routing table convergence.',
    icon: Network,
    badge: 'SIMULATOR',
    href: '/lab?tab=sims',
    keywords: ['simulator', 'simulators', 'networking', 'networks', 'computer networks', 'crc', 'leaky bucket', 'distance vector', 'routing', 'congestion control', 'cse lab']
  },
  {
    id: 'lab-machine-pc',
    category: 'CSE Lab',
    type: 'lab-route',
    title: '3D Desktop PC',
    subtitle: 'CSE Lab · 3D Machines',
    description: 'Take parts out, press power and see how far start-up gets.',
    icon: Box,
    badge: '3D MACHINE',
    href: '/lab?tab=machines&machine=pc',
    keywords: ['3d', 'machine', 'machines', 'model', 'pc', 'computer', 'motherboard', 'psu', 'power supply', 'ram', 'gpu', 'ssd', 'boot', 'bios', 'uefi', 'post', 'assembly', 'hardware']
  },
  {
    id: 'lab-machine-cpu',
    category: 'CSE Lab',
    type: 'lab-route',
    title: '3D CPU & Memory',
    subtitle: 'CSE Lab · 3D Machines',
    description: 'Step a small program through fetch, decode and execute.',
    icon: Box,
    badge: '3D MACHINE',
    href: '/lab?tab=machines&machine=cpu',
    keywords: ['3d', 'machine', 'machines', 'model', 'cpu', 'processor', 'fetch', 'decode', 'execute', 'instruction cycle', 'register', 'alu', 'accumulator', 'bus', 'von neumann', 'computer organization']
  },
  {
    id: 'lab-machine-hdd',
    category: 'CSE Lab',
    type: 'lab-route',
    title: '3D Hard Disk',
    subtitle: 'CSE Lab · 3D Machines',
    description: 'Pick a track and sector and watch seek, rotation and read times.',
    icon: Box,
    badge: '3D MACHINE',
    href: '/lab?tab=machines&machine=hdd',
    keywords: ['3d', 'machine', 'machines', 'model', 'hdd', 'hard disk', 'hard drive', 'seek', 'latency', 'platter', 'track', 'sector', 'rpm', 'storage']
  },
  {
    id: 'lab-machine-keyboard',
    category: 'CSE Lab',
    type: 'lab-route',
    title: '3D Keyboard',
    subtitle: 'CSE Lab · 3D Machines',
    description: 'Press a key and follow it through the scan matrix to the screen.',
    icon: Box,
    badge: '3D MACHINE',
    href: '/lab?tab=machines&machine=keyboard',
    keywords: ['3d', 'machine', 'machines', 'model', 'keyboard', 'key', 'matrix', 'scan', 'debounce', 'usb', 'hid', 'input device']
  },
  {
    id: 'lab-machine-printer',
    category: 'CSE Lab',
    type: 'lab-route',
    title: '3D Laser Printer',
    subtitle: 'CSE Lab · 3D Machines',
    description: 'Print a word, then break a part and see what the page looks like.',
    icon: Box,
    badge: '3D MACHINE',
    href: '/lab?tab=machines&machine=printer',
    keywords: ['3d', 'machine', 'machines', 'model', 'printer', 'laser printer', 'toner', 'drum', 'fuser', 'output device']
  },
  {
    id: 'cse-lab-sql',
    code: 'SQL',
    category: 'CSE Lab',
    type: 'lab-route',
    title: 'SQL Playground (SQLite)',
    subtitle: 'CSE Lab · In-Browser DBMS Sandbox via sql.js',
    description: 'Execute SQL queries, joins, aggregations, and DDL against the sample students, courses, and enrollments database.',
    icon: Database,
    badge: 'SQL LAB',
    href: '/lab?tab=sql',
    keywords: ['sql', 'sqlite', 'dbms', 'database', 'queries', 'select', 'join', 'sql.js', 'playground', 'cse lab']
  }
];

export default function SearchModal({
  isOpen,
  onClose,
  onSelectResult,
  student = null
}) {
  // Index the same data the rendered sections use.
  const {
    faculty, labs, projects, events, notices, timetables, curriculum: courses, guides, appearance
  } = useDepartmentData();

  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('all');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => {
        inputRef.current?.focus();
        setSelectedIndex(0);
      }, 30);
      return () => clearTimeout(timer);
    } else {
      const resetTimer = setTimeout(() => {
        setQuery('');
        setActiveCategory('all');
      }, 50);
      return () => clearTimeout(resetTimer);
    }
  }, [isOpen]);

  const allItems = useMemo(() => {
    const list = [];

    // Faculty
    faculty.forEach(f => {
      list.push({
        id: `fac-${f.id}`,
        category: 'Faculty',
        type: 'faculty',
        title: f.name,
        subtitle: `${f.designation} · ${f.office || f.cabin || 'Academic Block A'}`,
        description: f.specialization,
        icon: User,
        badge: f.department.toUpperCase(),
        targetId: 'faculty-section',
        keywords: [f.name, f.designation, f.specialization, f.department, f.office || '', ...(f.tags || [])]
      });
    });

    // Courses & materials
    courses.forEach(c => {
      const matKeywords = (c.materials || []).flatMap(m => [m.type, m.title]);
      list.push({
        id: `course-${c.code}`,
        code: c.code,
        category: 'Courses',
        type: 'course',
        courseCode: c.code,
        title: `${c.code}: ${c.title}`,
        subtitle: `${c.semester || 'Semester —'} · ${c.credits ?? '—'} Credits · ${(c.materials || []).length} Materials`,
        description: `Topics: ${(c.topics || []).join(', ')}`,
        icon: BookOpen,
        badge: String(c.semester || 'COURSE').toUpperCase(),
        targetId: 'curriculum-section',
        keywords: [c.code, code2025For(c.code), c.title, c.semester, ...(c.topics || []), ...matKeywords, 'notes', 'pyq', 'syllabus'].filter(Boolean)
      });
    });

    // Section timetables
    timetables.forEach(tt => {
      const slotWords = (tt.schedule || []).flatMap(r => r.slots || []);
      list.push({
        id: `timetable-${tt.section}`,
        category: 'Timetables',
        type: 'timetable',
        section: tt.section,
        title: `${tt.section} Class Timetable`,
        subtitle: `${tt.semester} · ${tt.room}`,
        description: `Weekly MON–FRI schedule (${slotWords.length} slots)`,
        icon: Calendar,
        badge: tt.section,
        targetId: 'timetable-panel',
        keywords: [tt.section, tt.semester, tt.room, 'timetable', 'schedule', 'classes', ...slotWords]
      });
    });

    // Student Notices — same audience, publish and expiry rules as the notice board
    visibleNotices(notices, { today: todayIso(), student }).forEach(n => {
      const pinned = n.pinned === 'yes';
      list.push({
        id: `notice-${n.id}`,
        category: 'Notices',
        type: 'notice',
        title: n.title,
        subtitle: `${n.date} · ${n.category}`,
        description: n.summary,
        icon: Bell,
        badge: pinned ? `PINNED · ${n.priority}` : n.priority,
        targetId: n.targetId || 'student-hub-section',
        keywords: [n.title, n.category, n.priority, n.summary, 'circular', 'exam', 'placement', ...(pinned ? ['pinned'] : [])]
      });
    });

    // Local AI Profiles
    LOCAL_AI_PROFILES.forEach(p => {
      const models = Object.values(p.recommendedModels).map(m => m.model);
      list.push({
        id: `ai-${p.id}`,
        category: 'Local AI',
        type: 'ai',
        title: `Local AI Setup: ${p.tier}`,
        subtitle: `Ollama Offline · ${p.vram}`,
        description: `Recommended models: ${models.join(', ')}`,
        icon: Cpu,
        badge: 'LOCAL AI',
        targetId: 'local-ai-section',
        keywords: [p.tier, p.vram, 'ollama', 'local ai', 'llm', 'vscode', 'continue', 'rag', ...models]
      });
    });

    // CSE Lab: Code runner, CS simulators, SQL playground, and starter project guides
    LAB_SEARCH_ITEMS.forEach(item => {
      list.push(item);
    });
    (guides || []).forEach(g => {
      list.push({
        id: `lab-guide-${g.id}`,
        category: 'CSE Lab',
        type: 'lab-route',
        title: g.title,
        subtitle: `Start a Project · ${g.domain} · ${g.level} · ${g.duration}`,
        description: g.summary,
        icon: BookOpen,
        badge: 'GUIDE',
        href: '/lab?tab=guides',
        keywords: [
          g.title, g.domain, g.level, g.duration, g.summary,
          'guide', 'guides', 'project', 'start a project', 'cse lab',
          ...(g.stack || []), ...(g.prerequisites || [])
        ].filter(Boolean)
      });
    });

    // Labs
    labs.forEach(l => {
      list.push({
        id: `lab-${l.id}`,
        code: l.code,
        category: 'Labs',
        type: 'lab',
        title: l.name,
        subtitle: `${l.code} · ${l.capacity} · Lead: ${l.inCharge}`,
        description: l.hardware,
        icon: Cpu,
        badge: l.code,
        targetId: 'labs-section',
        keywords: [l.name, l.code, l.hardware, l.inCharge, l.purpose]
      });
    });

    // Projects
    projects.forEach(p => {
      list.push({
        id: `proj-${p.id}`,
        category: 'Projects',
        type: 'project',
        title: p.title,
        subtitle: `${p.team} · ${p.domain}`,
        description: p.description,
        icon: Rocket,
        badge: p.status.includes('KSCST') ? 'KSCST' : (p.status.includes('SIH') ? 'SIH' : 'PROJECT'),
        targetId: 'projects-section',
        keywords: [p.title, p.team, p.domain, p.description, ...p.technologies]
      });
    });

    // Events
    events.forEach(e => {
      list.push({
        id: `event-${e.id}`,
        category: 'Events',
        type: 'event',
        title: e.title,
        subtitle: `${e.date} · ${e.venue}`,
        description: e.description,
        icon: Calendar,
        badge: e.type.toUpperCase(),
        targetId: 'events-section',
        keywords: [e.title, e.date, e.venue, e.type, e.description]
      });
    });

    // A result that would scroll to a hidden section leads nowhere, so it is left out.
    return list.filter((item) => item.href || isTargetVisible(appearance, item.targetId));
  }, [courses, timetables, notices, faculty, labs, projects, events, guides, student, appearance]);

  const filteredResults = useMemo(() => {
    let items = allItems;
    if (activeCategory !== 'all') {
      items = items.filter(item => item.category.toLowerCase() === activeCategory.toLowerCase());
    }

    const cleanQuery = query.trim().toLowerCase();
    if (!cleanQuery) return items.slice(0, activeCategory === 'all' ? 10 : 12);

    const scored = [];
    items.forEach(item => {
      let score = 0;
      const titleLower = String(item.title || '').toLowerCase();
      const subLower = String(item.subtitle || '').toLowerCase();
      const descLower = String(item.description || '').toLowerCase();

      // Documented weighted scoring protocol (AGENTS.md §4).
      if (titleLower === cleanQuery) score += 100;
      else if (titleLower.startsWith(cleanQuery)) score += 60;
      else if (titleLower.includes(cleanQuery)) score += 40;

      if (item.code) {
        const codeLower = item.code.toLowerCase();
        if (codeLower === cleanQuery) score += 80;
        else if (codeLower.includes(cleanQuery)) score += 50;
      }

      if (subLower.includes(cleanQuery)) score += 20;
      if (descLower.includes(cleanQuery)) score += 10;

      for (const kw of item.keywords) {
        if (typeof kw !== 'string') continue;
        const kwLower = kw.toLowerCase();
        if (kwLower === cleanQuery) score += 30;
        else if (kwLower.includes(cleanQuery)) score += 15;
      }

      if (score > 0) scored.push({ item, score });
    });

    scored.sort((a, b) => b.score - a.score);
    return scored.map(s => s.item).slice(0, 12);
  }, [allItems, query, activeCategory]);

  const handleSelect = useCallback((item) => {
    if (item.href) {
      onClose();
      window.location.assign(item.href);
      return;
    }
    if (onSelectResult) onSelectResult(item);
    const el = document.getElementById(item.targetId);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
    onClose();
  }, [onSelectResult, onClose]);

  useEffect(() => {
    function handleKeyDown(e) {
      if (!isOpen) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex(prev => (prev < filteredResults.length - 1 ? prev + 1 : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex(prev => (prev > 0 ? prev - 1 : filteredResults.length - 1));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (filteredResults[selectedIndex]) {
          handleSelect(filteredResults[selectedIndex]);
        }
      } else if (e.key === 'Escape') {
        onClose();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, filteredResults, selectedIndex, handleSelect, onClose]);

  useEffect(() => {
    if (listRef.current) {
      const activeEl = listRef.current.children[selectedIndex];
      if (activeEl) {
        activeEl.scrollIntoView({ block: 'nearest' });
      }
    }
  }, [selectedIndex]);

  if (!isOpen) return null;

  const categories = [
    { id: 'all', label: 'ALL ENTRIES' },
    { id: 'notices', label: 'NOTICES' },
    { id: 'timetables', label: 'TIMETABLES' },
    { id: 'courses', label: 'MATERIALS' },
    { id: 'cse lab', label: 'CSE LAB' },
    { id: 'local ai', label: 'LOCAL AI' },
    { id: 'faculty', label: 'FACULTY' },
    { id: 'labs', label: 'LABS' },
    { id: 'projects', label: 'PROJECTS' },
    { id: 'events', label: 'EVENTS' }
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-12 sm:pt-20 px-4 bg-ink/75 backdrop-blur-[2px] transition-opacity animate-in fade-in duration-150">
      <div className="absolute inset-0" onClick={onClose} />

      {/* INNOVEX-Style Brutalist Search Modal */}
      <div className="relative w-full max-w-2xl bg-paper-50 border-2 border-ink shadow-print-cobalt rounded-[2px] overflow-hidden flex flex-col z-10">
        
        {/* Top Technical Metadata Bar */}
        <div className="flex items-center justify-between px-4 py-2 border-b-2 border-ink bg-paper text-ink font-tech text-xs tracking-wider">
          <div className="flex items-center gap-2">
            <span className="font-bold text-cobalt">PACE · CSE INDEX</span>
            <span className="opacity-40">|</span>
            <span className="font-mono text-xs">12.85° N · 74.96° E MANGALURU</span>
          </div>
          <div className="flex items-center gap-2 font-mono text-xs">
            <span className="bg-ink text-paper-50 px-1.5 py-0.2 uppercase font-bold">ESC TO CLOSE</span>
          </div>
        </div>

        {/* Search Input Box */}
        <div className="flex items-center px-4 py-3.5 border-b-2 border-ink bg-paper-50 gap-3">
          <Search className="w-5 h-5 text-cobalt shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Search faculty, courses, CSE Lab, simulators, SQL, guides, events..."
            className="flex-1 bg-transparent text-ink placeholder-ink/65 text-sm sm:text-base font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
          />
          {query && (
            <button
              onClick={() => { setQuery(''); setSelectedIndex(0); }}
              className="p-1 text-ink/65 hover:text-ink border border-ink/20 hover:border-ink rounded-[2px]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Category Pill Switcher (Signature INNOVEX Team Switcher Style) */}
        <div className="flex items-center gap-1.5 px-4 py-2.5 border-b-2 border-ink bg-paper/60 overflow-x-auto text-xs">
          {categories.map((cat) => {
            const isSelected = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                onClick={() => {
                  setActiveCategory(cat.id);
                  setSelectedIndex(0);
                }}
                className={`px-3 py-1 font-tech font-bold tracking-wider rounded-[2px] transition-all shrink-0 cursor-pointer text-xs uppercase ${
                  isSelected
                    ? 'bg-cobalt text-paper-50 shadow-print-sm translate-x-[-1px] translate-y-[-1px]'
                    : 'bg-paper-50 border border-ink text-ink hover:bg-paper'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {/* Results List */}
        <div 
          ref={listRef}
          className="max-h-[380px] overflow-y-auto p-2 space-y-1.5 divide-y divide-ink/10"
        >
          {filteredResults.length === 0 ? (
            <div className="py-12 text-center text-ink/65">
              <p className="font-tech text-base font-bold uppercase tracking-wider">NO MATCHES FOUND FOR "{query}"</p>
              <p className="text-xs font-sans mt-1 text-ink/65">
                Try searching for "Hafeez", "Dijkstra", "SQL", "Deep Learning", or "BCS602"
              </p>
            </div>
          ) : (
            filteredResults.map((item, idx) => {
              const Icon = item.icon;
              const isSelected = idx === selectedIndex;
              return (
                <div
                  key={item.id}
                  onClick={() => handleSelect(item)}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  className={`group flex items-start gap-3.5 p-3 rounded-[2px] cursor-pointer transition-all border-2 ${
                    isSelected
                      ? 'bg-cobalt text-paper-50 border-ink shadow-print-sm -translate-x-px -translate-y-px'
                      : 'bg-paper-50 border-transparent hover:border-ink/40'
                  }`}
                >
                  <div className={`p-2 border-2 border-ink rounded-[2px] shrink-0 mt-0.5 transition-colors ${
                    isSelected ? 'bg-saffron text-ink' : 'bg-paper text-cobalt'
                  }`}>
                    <Icon className="w-4 h-4" />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-0.5">
                      <span className={`font-bold font-tech text-base tracking-wide truncate ${
                        isSelected ? 'text-paper-50' : 'text-ink'
                      }`}>
                        {item.title}
                      </span>
                      {item.badge && (
                        <span className={`text-xs px-1.5 py-0.2 rounded-[2px] font-tech font-bold uppercase tracking-widest border shrink-0 ${
                          isSelected 
                            ? 'bg-saffron text-ink border-ink' 
                            : 'bg-paper text-cobalt border-ink'
                        }`}>
                          {item.badge}
                        </span>
                      )}
                    </div>
                    <p className={`text-xs font-sans truncate ${isSelected ? 'text-paper-50/80' : 'text-ink/70'}`}>
                      {item.subtitle}
                    </p>
                    <p className={`text-xs font-sans line-clamp-1 mt-0.5 ${isSelected ? 'text-paper-50/65' : 'text-ink/65'}`}>
                      {item.description}
                    </p>
                  </div>

                  <div className="self-center shrink-0 pr-1">
                    {isSelected ? (
                      <CornerDownLeft className="w-4 h-4 text-saffron" />
                    ) : (
                      <ArrowRight className="w-4 h-4 text-ink/65 group-hover:text-ink" />
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Bottom Status / Mechanical Footer */}
        <div className="flex items-center justify-between px-4 py-2 bg-paper border-t-2 border-ink font-tech text-xs tracking-wider">
          <div className="flex items-center gap-3">
            <span>PRESS <strong className="font-mono bg-ink text-paper-50 px-1 py-0.2 rounded-[2px]">↑ / ↓</strong> TO NAVIGATE</span>
            <span>PRESS <strong className="font-mono bg-ink text-paper-50 px-1 py-0.2 rounded-[2px]">ENTER</strong> TO SELECT</span>
          </div>
          <span className="font-bold text-cobalt">
            {filteredResults.length} RECORD{filteredResults.length === 1 ? '' : 'S'} FOUND
          </span>
        </div>

      </div>
    </div>
  );
}

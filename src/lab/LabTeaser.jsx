import React from 'react';
import { ArrowRight, BookOpen, Cpu, Database, Terminal } from 'lucide-react';
import { useDepartmentData } from '../context/DepartmentContextCore';

export default function LabTeaser() {
  const { guides } = useDepartmentData();
  const guideCount = Array.isArray(guides) ? guides.length : 0;

  const tiles = [
    {
      href: '/lab?tab=code',
      tag: 'CODE',
      title: 'C, Python, JS & Java',
      summary: 'Run programs with your own input; step through C, Python and JavaScript line by line.',
      icon: Terminal
    },
    {
      href: '/lab?tab=sims',
      tag: '5 SIMS',
      title: 'CS Simulators',
      summary: 'OS scheduling & paging, sorting, graphs, DFA/NFA, and networking.',
      icon: Cpu
    },
    {
      href: '/lab?tab=sql',
      tag: 'SQLITE',
      title: 'SQL Playground',
      summary: 'Query the sample DBMS students, courses, and enrollments tables.',
      icon: Database
    },
    {
      href: '/lab?tab=guides',
      tag: `${guideCount} GUIDES`,
      title: 'Start a Project',
      summary: 'Step-by-step full-stack, ML, Android, and IoT project checklists.',
      icon: BookOpen
    }
  ];

  return (
    <section id="lab-section" className="py-10 sm:py-12 border-t-2 border-[#111111] bg-[#E6DED4]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

        <div className="flex flex-col md:flex-row md:items-end justify-between mb-6 gap-4">
          <div>
            <span className="font-tech text-xs font-bold tracking-widest text-[#102D69] uppercase flex items-center gap-1.5">
              <Terminal className="w-4 h-4 text-[#102D69]" />
              INTERACTIVE BROWSER WORKBENCH
            </span>
            <h2 className="font-heading text-3xl sm:text-5xl font-bold text-[#111111] tracking-wide uppercase mt-1 leading-none">
              CSE LAB — CODE, SIMULATE &amp; QUERY
            </h2>
            <p className="font-sans text-xs sm:text-sm text-[#111111]/75 max-w-2xl mt-2 font-medium">
              Compile and trace code, step through OS, DSA, automata, and networking simulators, test SQL queries, and follow starter project guides right in the browser.
            </p>
          </div>

          <a
            data-tour="lab"
            href="/lab"
            className="btn-print inline-flex items-center gap-2 px-4 py-2.5 rounded-[2px] bg-[#102D69] hover:bg-[#163A96] text-[#F6F2EB] font-tech text-xs font-bold uppercase tracking-wider shrink-0 self-start md:self-auto"
          >
            <span>OPEN CSE LAB</span>
            <ArrowRight className="w-4 h-4 text-[#F5B700]" />
          </a>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {tiles.map((tile) => {
            const Icon = tile.icon;
            return (
              <a
                key={tile.href}
                href={tile.href}
                className="group bg-[#F6F2EB] border-2 border-[#111111] shadow-print-sm hover:shadow-print hover:-translate-x-px hover:-translate-y-px active:translate-x-0.5 active:translate-y-0.5 rounded-[2px] p-4 flex flex-col justify-between gap-3 transition-all"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 pb-2 mb-2.5 border-b-2 border-[#111111]">
                    <span className="font-mono text-[11px] font-bold uppercase px-2 py-0.5 rounded-[2px] bg-[#F5B700] text-[#111111] border border-[#111111]">
                      {tile.tag}
                    </span>
                    <Icon className="w-4 h-4 text-[#102D69]" />
                  </div>
                  <h3 className="font-tech text-base font-bold uppercase text-[#111111] leading-snug">
                    {tile.title}
                  </h3>
                  <p className="font-sans text-xs text-[#111111]/80 leading-relaxed mt-1 font-medium">
                    {tile.summary}
                  </p>
                </div>

                <span className="inline-flex items-center gap-1 font-tech text-xs font-bold uppercase tracking-wider text-[#102D69] group-hover:underline underline-offset-4">
                  <span>Open Tab</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </a>
            );
          })}
        </div>

      </div>
    </section>
  );
}

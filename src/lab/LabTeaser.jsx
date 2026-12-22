import React from 'react';
import { ArrowRight, BookOpen, Box, Cpu, Database, Terminal } from 'lucide-react';
import { useDepartmentData } from '../context/DepartmentContextCore';
import { LAB_SIMS } from '../../shared/labSims.js';
import { MACHINES } from './machines/machines.js';
import { SectionHeader, Card, Badge } from '../ui';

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
      tag: `${LAB_SIMS.length} SIMS`,
      title: 'CS Simulators',
      summary: 'Operating systems, data structures and algorithms, automata, networks, computer organization, DBMS theory, cryptography, machine learning and more.',
      icon: Cpu
    },
    {
      href: '/lab?tab=machines',
      tag: `${MACHINES.length} MACHINES`,
      title: '3D Machines',
      summary: 'Open up a PC, CPU, hard disk, keyboard and laser printer, run them step by step and see what happens when a part fails.',
      icon: Box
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
    <section id="lab-section" className="py-10 sm:py-12 border-t-2 border-ink bg-paper">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

        <SectionHeader
          eyebrow="INTERACTIVE BROWSER WORKBENCH"
          title="CSE LAB — CODE, SIMULATE & QUERY"
          actions={
            <a
              data-tour="lab"
              href="/lab"
              className="btn-print inline-flex min-h-11 items-center gap-2 px-4 rounded-[2px] bg-cobalt hover:bg-cobalt-light text-paper-50 font-tech text-xs font-bold uppercase tracking-wider shrink-0"
            >
              <span>OPEN CSE LAB</span>
              <ArrowRight className="w-4 h-4 text-saffron" />
            </a>
          }
        >
          Compile and trace code, step through OS, DSA, automata, and networking simulators, operate 3D machines, test SQL queries, and follow starter project guides right in the browser.
        </SectionHeader>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {tiles.map((tile) => {
            const Icon = tile.icon;
            return (
              <Card
                as="a"
                key={tile.href}
                href={tile.href}
                className="group hover:shadow-print hover:-translate-x-px hover:-translate-y-px active:translate-x-0.5 active:translate-y-0.5 flex flex-col justify-between gap-3 transition-all"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 pb-2 mb-2.5 border-b-2 border-ink">
                    <Badge tone="saffron">{tile.tag}</Badge>
                    <Icon className="w-4 h-4 text-cobalt" />
                  </div>
                  <h3 className="font-tech text-base font-bold uppercase text-ink leading-snug">
                    {tile.title}
                  </h3>
                  <p className="font-sans text-xs text-ink/80 leading-relaxed mt-1 font-medium">
                    {tile.summary}
                  </p>
                </div>

                <span className="inline-flex items-center gap-1 font-tech text-xs font-bold uppercase tracking-wider text-cobalt group-hover:underline underline-offset-4">
                  <span>Open Tab</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </Card>
            );
          })}
        </div>

      </div>
    </section>
  );
}

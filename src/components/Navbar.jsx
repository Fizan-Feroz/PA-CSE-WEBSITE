import React from 'react';
import { Search, Bot, IdCard, UserCog } from 'lucide-react';

export default function Navbar({
  onOpenSearch,
  onOpenAssistant,
  onOpenStudent,
  studentUsn,
  showGallery = false
}) {
  return (
    <header className="sticky top-0 z-40 w-full border-b-2 border-ink bg-paper [transform:translateZ(0)]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-2 sm:gap-3">
          
          {/* Brand Seal / Logo */}
          <a href="#" className="flex items-center gap-2 sm:gap-3 group min-w-0 shrink">
            <div className="h-9 sm:h-10 px-2 sm:px-2.5 rounded-[2px] bg-cobalt border-2 border-ink shadow-print-sm flex items-center justify-center text-paper-50 font-heading text-xl sm:text-2xl font-bold tracking-wider group-hover:-translate-x-px group-hover:-translate-y-px transition-transform shrink-0">
              PACE
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <span className="font-heading text-lg sm:text-2xl font-bold uppercase tracking-wider text-ink leading-none truncate">
                  DEPT OF CSE
                </span>
                <span className="hidden sm:inline-block font-tech text-xs font-bold uppercase px-1.5 py-0.2 rounded-[2px] bg-saffron text-ink border border-ink shrink-0">
                  NBA TIER-1
                </span>
              </div>
              <p className="font-tech text-xs uppercase tracking-widest text-ink/70 font-semibold hidden md:block truncate">
                P.A. College of Engineering · Mangaluru
              </p>
            </div>
          </a>

          {/* Central search omnibar (print-brutalist input) */}
          <div className="hidden md:block flex-1 max-w-xs lg:max-w-sm min-w-0 mx-1">
            <button
              data-tour="search"
              onClick={onOpenSearch}
              className="w-full flex items-center justify-between px-3 py-1.5 rounded-[2px] bg-paper-50 border-2 border-ink shadow-print-sm hover:shadow-print hover:-translate-x-px hover:-translate-y-px text-ink transition-all cursor-pointer text-left"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Search className="w-4 h-4 text-cobalt shrink-0" />
                <span className="font-tech text-xs font-semibold tracking-wide text-ink/70 truncate uppercase">
                  Search faculty, syllabi, labs...
                </span>
              </div>
              <div className="hidden lg:flex items-center gap-1 pl-2 font-mono text-xs shrink-0">
                <kbd className="px-1.5 py-0.5 rounded-[2px] bg-paper border border-ink text-ink font-bold">
                  CTRL
                </kbd>
                <kbd className="px-1.5 py-0.5 rounded-[2px] bg-paper border border-ink text-ink font-bold">
                  K
                </kbd>
              </div>
            </button>
          </div>

          {/* Right Navigation Anchors in Rajdhani Uppercase */}
          <nav className="hidden xl:flex items-center gap-4 font-tech text-sm font-bold uppercase tracking-wider text-ink shrink-0 whitespace-nowrap">
            <a href="#student-hub-section" className="hover:text-cobalt transition-colors underline-offset-4 hover:underline">
              Student Hub
            </a>
            <a href="#curriculum-section" className="hover:text-cobalt transition-colors underline-offset-4 hover:underline">
              Materials
            </a>
            <a href="#local-ai-section" className="hover:text-cobalt transition-colors underline-offset-4 hover:underline">
              Local AI
            </a>
            <a href="/lab" className="hover:text-cobalt transition-colors underline-offset-4 hover:underline">
              CSE Lab
            </a>
            <a href="#faculty-section" className="hover:text-cobalt transition-colors underline-offset-4 hover:underline">
              Faculty
            </a>
            <a href="#labs-section" className="hover:text-cobalt transition-colors underline-offset-4 hover:underline">
              Labs
            </a>
            {showGallery && (
              <a href="#gallery-section" className="hover:text-cobalt transition-colors underline-offset-4 hover:underline">
                Gallery
              </a>
            )}
          </nav>

          {/* Action Buttons */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {onOpenAssistant && (
              <button
                data-tour="tutor"
                onClick={onOpenAssistant}
                title="Open VTU AI Study Assistant"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[2px] bg-paper hover:bg-paper-200 text-ink border-2 border-ink shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider transition-all hover:-translate-x-px hover:-translate-y-px cursor-pointer whitespace-nowrap"
              >
                <Bot className="w-3.5 h-3.5 text-cobalt" />
                <span className="hidden sm:inline">AI TUTOR</span>
              </button>
            )}

            {onOpenStudent && (
              <button
                data-tour="account"
                onClick={onOpenStudent}
                title={studentUsn ? `Signed in as ${studentUsn}` : 'Sign in with your USN to see your semester'}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[2px] border-2 border-ink shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider transition-all hover:-translate-x-px hover:-translate-y-px cursor-pointer whitespace-nowrap ${
                  studentUsn ? 'bg-saffron hover:bg-saffron-dark text-ink' : 'bg-cobalt hover:bg-cobalt-light text-paper-50'
                }`}
              >
                <IdCard className={`w-3.5 h-3.5 ${studentUsn ? 'text-cobalt' : 'text-saffron'}`} />
                <span className={studentUsn ? 'hidden sm:inline font-mono' : 'hidden sm:inline'}>{studentUsn || 'Sign in'}</span>
              </button>
            )}

            <a
              href="/faculty"
              title="Faculty Desk"
              aria-label="Faculty Desk"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[2px] bg-paper-50 hover:bg-paper-200 text-ink border-2 border-ink shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider transition-all hover:-translate-x-px hover:-translate-y-px whitespace-nowrap"
            >
              <UserCog className="w-3.5 h-3.5 text-cobalt" />
              <span className="hidden sm:inline">FACULTY DESK</span>
            </a>

            <button
              data-tour="search"
              onClick={onOpenSearch}
              title="Search Portal (Ctrl+K)"
              className="md:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[2px] bg-cobalt hover:bg-cobalt-light text-paper-50 border-2 border-ink shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider transition-all hover:-translate-x-px hover:-translate-y-px active:translate-x-0 active:translate-y-0 cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
            </button>
          </div>

        </div>
      </div>
    </header>
  );
}

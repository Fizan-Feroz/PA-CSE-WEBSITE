import React, { useEffect, useRef, useState } from 'react';
import { Search, Bot, IdCard, UserCog, Menu, X } from 'lucide-react';
import { useDepartmentData } from '../context/DepartmentContextCore';
import DisplaySettings from '../settings/DisplaySettings';
import { isTargetVisible } from '../settings/appearance';

const NAV_LINKS = [
  { href: '#student-hub-section', label: 'Student Hub' },
  { href: '#curriculum-section', label: 'Materials' },
  { href: '#local-ai-section', label: 'Local AI' },
  { href: '/lab', label: 'CSE Lab' },
  { href: '#faculty-section', label: 'Faculty' },
  { href: '#labs-section', label: 'Labs' },
];

export default function Navbar({
  onOpenSearch,
  onOpenAssistant,
  onOpenStudent,
  studentUsn,
  showGallery = false
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef(null);
  const panelRef = useRef(null);
  const { appearance } = useDepartmentData();
  const links = (showGallery ? [...NAV_LINKS, { href: '#gallery-section', label: 'Gallery' }] : NAV_LINKS)
    .filter((l) => isTargetVisible(appearance, l.href));

  function closeMenu(returnFocus = true) {
    setMenuOpen(false);
    if (returnFocus) menuButtonRef.current?.focus();
  }

  useEffect(() => {
    if (!menuOpen) return undefined;
    function onKey(e) {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    }
    function onDown(e) {
      if (panelRef.current?.contains(e.target) || menuButtonRef.current?.contains(e.target)) return;
      setMenuOpen(false);
    }
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onDown);
    };
  }, [menuOpen]);

  const menuItem = 'flex min-h-11 w-full items-center gap-2 border-b border-ink/20 px-3 text-left font-tech text-sm font-bold uppercase tracking-wider text-ink hover:bg-paper-200 cursor-pointer';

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
                <span className="hidden sm:inline-block navwide:hidden font-tech text-xs font-bold uppercase px-1.5 py-0.2 rounded-[2px] bg-saffron text-ink border border-ink shrink-0">
                  NBA TIER-1
                </span>
              </div>
              <p className="font-tech text-xs uppercase tracking-widest text-ink/70 font-semibold hidden md:block navwide:hidden truncate">
                P.A. College of Engineering · Mangaluru
              </p>
            </div>
          </a>

          {/* Central search omnibar (print-brutalist input) */}
          <div className="hidden md:block flex-1 max-w-xs lg:max-w-sm min-w-0 navwide:min-w-36 mx-1">
            <button
              data-tour="search"
              onClick={onOpenSearch}
              className="w-full flex items-center justify-between px-3 py-1.5 rounded-[2px] bg-paper-50 border-2 border-ink shadow-print-sm hover:shadow-print hover:-translate-x-px hover:-translate-y-px text-ink transition-all cursor-pointer text-left"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Search className="w-4 h-4 text-cobalt shrink-0" />
                <span className="font-tech text-xs font-semibold tracking-wide text-ink/70 truncate uppercase">
                  Search<span className="navwide:hidden"> faculty, syllabi, labs...</span>
                </span>
              </div>
              <div className="hidden lg:flex navwide:hidden items-center gap-1 pl-2 font-mono text-xs shrink-0">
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
          <nav className="hidden navwide:flex items-center gap-4 font-tech text-sm font-bold uppercase tracking-wider text-ink shrink-0 whitespace-nowrap">
            {links.map((l) => (
              <a key={l.href} href={l.href} className="hover:text-cobalt transition-colors underline-offset-4 hover:underline">
                {l.label}
              </a>
            ))}
          </nav>

          {/* Action Buttons: wide screens show all three, smaller ones use the Menu */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {onOpenAssistant && (
              <button
                data-tour="tutor"
                onClick={onOpenAssistant}
                title="Open VTU AI Study Assistant"
                className="hidden navwide:inline-flex min-h-11 items-center gap-1.5 px-2.5 rounded-[2px] bg-paper hover:bg-paper-200 text-ink border-2 border-ink shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider transition-all hover:-translate-x-px hover:-translate-y-px cursor-pointer whitespace-nowrap"
              >
                <Bot className="w-3.5 h-3.5 text-cobalt" />
                AI TUTOR
              </button>
            )}

            {onOpenStudent && (
              <button
                data-tour="account"
                onClick={onOpenStudent}
                title={studentUsn ? `Signed in as ${studentUsn}` : 'Sign in with your USN to see your semester'}
                className={`hidden navwide:inline-flex min-h-11 items-center gap-1.5 px-2.5 rounded-[2px] border-2 border-ink shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider transition-all hover:-translate-x-px hover:-translate-y-px cursor-pointer whitespace-nowrap ${
                  studentUsn ? 'bg-saffron hover:bg-saffron-dark text-ink' : 'bg-cobalt hover:bg-cobalt-light text-paper-50'
                }`}
              >
                <IdCard className={`w-3.5 h-3.5 ${studentUsn ? 'text-cobalt' : 'text-saffron'}`} />
                <span className={studentUsn ? 'font-mono' : ''}>{studentUsn || 'Sign in'}</span>
              </button>
            )}

            <a
              href="/faculty"
              title="Faculty Desk"
              className="hidden navwide:inline-flex min-h-11 items-center gap-1.5 px-2.5 rounded-[2px] bg-paper-50 hover:bg-paper-200 text-ink border-2 border-ink shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider transition-all hover:-translate-x-px hover:-translate-y-px whitespace-nowrap"
            >
              <UserCog className="w-3.5 h-3.5 text-cobalt" />
              FACULTY DESK
            </a>

            <button
              data-tour="search"
              onClick={onOpenSearch}
              title="Search Portal (Ctrl+K)"
              aria-label="Search the portal"
              className="md:hidden inline-flex min-h-11 min-w-11 items-center justify-center rounded-[2px] bg-cobalt hover:bg-cobalt-light text-paper-50 border-2 border-ink shadow-print-sm cursor-pointer"
            >
              <Search className="w-4 h-4" />
            </button>

            <div className="hidden sm:block"><DisplaySettings className="shadow-print-sm" /></div>

            <div className="relative navwide:hidden">
              <button
                ref={menuButtonRef}
                data-tour="tutor account"
                type="button"
                aria-expanded={menuOpen}
                aria-controls="site-menu"
                onClick={() => setMenuOpen((o) => !o)}
                className="inline-flex min-h-11 items-center gap-1.5 px-3 rounded-[2px] bg-paper-50 hover:bg-paper-200 text-ink border-2 border-ink shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider cursor-pointer"
              >
                {menuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
                Menu
              </button>
              {menuOpen && (
                <div
                  ref={panelRef}
                  id="site-menu"
                  className="absolute right-0 top-full z-50 mt-2 w-64 max-w-[calc(100vw-2rem)] border-2 border-ink bg-paper-50 shadow-print"
                >
                  <nav aria-label="Sections">
                    {links.map((l) => (
                      <a key={l.href} href={l.href} onClick={() => closeMenu(false)} className={menuItem}>
                        {l.label}
                      </a>
                    ))}
                  </nav>
                  <div className="border-t-2 border-ink">
                    {onOpenAssistant && (
                      <button type="button" onClick={() => { closeMenu(false); onOpenAssistant(); }} className={menuItem}>
                        <Bot className="w-4 h-4 text-cobalt" /> AI Tutor
                      </button>
                    )}
                    {onOpenStudent && (
                      <button type="button" onClick={() => { closeMenu(false); onOpenStudent(); }} className={menuItem}>
                        <IdCard className="w-4 h-4 text-cobalt" /> {studentUsn ? `Signed in: ${studentUsn}` : 'Sign in'}
                      </button>
                    )}
                    <a href="/faculty" className={menuItem}>
                      <UserCog className="w-4 h-4 text-cobalt" /> Faculty Desk
                    </a>
                  </div>
                </div>
              )}
            </div>
          </div>

        </div>
      </div>
    </header>
  );
}

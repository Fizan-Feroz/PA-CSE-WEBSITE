import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import Navbar from './components/Navbar';
import SearchModal from './components/SearchModal';
import BranchedDomainTree from './components/BranchedDomainTree';
import FacultySection from './components/FacultySection';
import LabsSection from './components/LabsSection';
import CurriculumSection from './components/CurriculumSection';
import ProjectsAndEventsSection from './components/ProjectsAndEventsSection';
import StudentHubSection from './components/StudentHubSection';
import LocalAISection from './components/LocalAISection';
import AccountModal from './components/AccountModal';
import StudentLoginModal from './components/StudentLoginModal';
import { loadStudentProfile, saveStudentProfile } from './utils/usn';
import LoadWhenNear from './components/LoadWhenNear';
import HeroLanding from './components/HeroLanding';
import { COLLEGE_INFO, SECTION_TIMETABLES, COURSES_SYLLABI } from './data/cseData';
import { loadPortalOverrides, savePortalOverrides } from './utils/portalStore';
import { loadRbacState, saveRbacState, hasPermission, isManagerRole } from './utils/rbac';
import { Phone, Mail, MapPin } from 'lucide-react';

// Heavy, interaction-dependent views are split out of the initial bundle.
const TimelineObservatory3D = lazy(() => import('./components/TimelineObservatory3D'));
const FacultySetupModal = lazy(() => import('./components/FacultySetupModal'));
const AcademicChatbotModal = lazy(() => import('./components/AcademicChatbotModal'));

const prefersReducedMotion = typeof window !== 'undefined' &&
  Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

// The role picker is a development aid, not authentication. Keep it out of
// production builds unless a staging deployment explicitly opts in.
const ROLE_PREVIEW_ENABLED = import.meta.env.DEV ||
  import.meta.env.VITE_ENABLE_ROLE_PREVIEW === 'true';

const CURRENT_YEAR = new Date().getFullYear();

export default function App() {
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isFacultySetupOpen, setIsFacultySetupOpen] = useState(false);
  const [isAccountOpen, setIsAccountOpen] = useState(false);
  const [isStudentOpen, setIsStudentOpen] = useState(false);
  const [studentProfile, setStudentProfile] = useState(() => loadStudentProfile());
  const [isAssistantOpen, setIsAssistantOpen] = useState(false);
  // { code, title } of the course the tutor was opened from; the tutor maps it
  // to an indexed subject itself so the corpus stays out of the main bundle.
  const [assistantCourse, setAssistantCourse] = useState({ code: 'ALL' });
  // Load the tutor chunk on first open instead of on page load.
  const [hasOpenedAssistant, setHasOpenedAssistant] = useState(false);
  const [activeDomainId, setActiveDomainId] = useState(null);
  const [selectedSection, setSelectedSection] = useState(null);
  const [activeCourseCode, setActiveCourseCode] = useState(null);
  const [timetables, setTimetables] = useState(() => loadPortalOverrides().timetables || SECTION_TIMETABLES);
  const [courses, setCourses] = useState(() => loadPortalOverrides().courses || COURSES_SYLLABI);
  const [rbacState, setRbacState] = useState(() => loadRbacState());
  const rbacStateRef = useRef(rbacState);

  const isLoggedIn = ROLE_PREVIEW_ENABLED && Boolean(rbacState.loggedInEmail);
  const activeRole = rbacState.roles.find(r => r.id === rbacState.activeRoleId) || rbacState.roles[rbacState.roles.length - 1];
  const canManagePortal = isLoggedIn && isManagerRole(activeRole);
  const canManageTimetables = isLoggedIn && hasPermission(activeRole, 'manage_timetables');
  const canManageCourses = isLoggedIn && hasPermission(activeRole, 'manage_courses');

  // RoleManagerPanel sends partial updates (roles/assignments/activeRoleId).
  // Merge against the latest state so loggedInEmail is never dropped, which
  // used to sign the manager out on every permissions edit.
  function handleUpdateRbac(nextState) {
    const merged = { ...rbacStateRef.current, ...nextState };
    rbacStateRef.current = merged;
    setRbacState(merged);
    saveRbacState(merged);
  }

  useEffect(() => {
    function syncFromStore() {
      const overrides = loadPortalOverrides();
      setTimetables(overrides.timetables || SECTION_TIMETABLES);
      setCourses(overrides.courses || COURSES_SYLLABI);
    }
    window.addEventListener('pace-portal-updated', syncFromStore);
    return () => {
      window.removeEventListener('pace-portal-updated', syncFromStore);
    };
  }, []);

  function handleSaveTimetables(nextTimetables) {
    setTimetables(nextTimetables);
    const current = loadPortalOverrides();
    savePortalOverrides({ ...current, timetables: nextTimetables });
  }

  function handleSaveCourses(nextCourses) {
    setCourses(nextCourses);
    const current = loadPortalOverrides();
    savePortalOverrides({ ...current, courses: nextCourses });
  }

  useEffect(() => {
    function handleKeyDown(e) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        setIsSearchOpen(prev => !prev);
      } else if (e.key === '/' && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
        e.preventDefault();
        setIsSearchOpen(true);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  function handleSelectResult(item) {
    if (item.type === 'domain') {
      const domainId = item.id.replace('domain-', '');
      setActiveDomainId(domainId);
    } else if (item.type === 'course' && item.courseCode) {
      setActiveCourseCode(item.courseCode);
    } else if (item.type === 'timetable' && item.section) {
      setSelectedSection(item.section);
    }
  }

  function handleSaveStudent(profile) {
    setStudentProfile(profile);
    saveStudentProfile(profile);
  }

  function handleOpenAssistant(courseOrCode = 'ALL') {
    if (typeof courseOrCode === 'string') {
      setAssistantCourse({ code: courseOrCode || 'ALL' });
    } else if (courseOrCode && typeof courseOrCode === 'object') {
      setAssistantCourse({ code: courseOrCode.code || 'ALL', title: courseOrCode.title });
    } else {
      setAssistantCourse({ code: 'ALL' });
    }
    setHasOpenedAssistant(true);
    setIsAssistantOpen(true);
  }

  return (
    <div className="min-h-screen bg-[#E6DED4] text-[#111111] selection:bg-[#102D69] selection:text-[#F6F2EB]">
      
      {/* Search Command Palette Modal */}
      <SearchModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        onSelectResult={handleSelectResult}
        courses={courses}
        timetables={timetables}
      />

      {/* VTU Academic Knowledge Assistant Modal */}
      {hasOpenedAssistant && (
        <Suspense fallback={null}>
          <AcademicChatbotModal
            key={assistantCourse.code}
            isOpen={isAssistantOpen}
            onClose={() => setIsAssistantOpen(false)}
            defaultCourse={assistantCourse}
            courses={courses}
          />
        </Suspense>
      )}

      {/* USN sign-in: picks the semester shown in the hero (browser only) */}
      <StudentLoginModal
        isOpen={isStudentOpen}
        onClose={() => setIsStudentOpen(false)}
        profile={studentProfile}
        onSave={handleSaveStudent}
      />

      {/* Account & role preview — development/staging only */}
      {ROLE_PREVIEW_ENABLED && (
        <AccountModal
          isOpen={isAccountOpen}
          onClose={() => setIsAccountOpen(false)}
          rbacState={rbacState}
          activeRole={activeRole}
          onUpdateRbac={handleUpdateRbac}
          onOpenManage={() => setIsFacultySetupOpen(true)}
        />
      )}

      {/* Portal manager — development/staging only */}
      {ROLE_PREVIEW_ENABLED && (
        <Suspense fallback={null}>
          <FacultySetupModal
            isOpen={isFacultySetupOpen}
            onClose={() => setIsFacultySetupOpen(false)}
            timetables={timetables}
            onSaveTimetables={handleSaveTimetables}
            courses={courses}
            onSaveCourses={handleSaveCourses}
            rbacState={rbacState}
            activeRole={activeRole}
            onUpdateRbac={handleUpdateRbac}
          />
        </Suspense>
      )}

      {/* Top Navbar */}
      <Navbar
        onOpenSearch={() => setIsSearchOpen(true)}
        onOpenAssistant={() => handleOpenAssistant('ALL')}
        onOpenAccount={ROLE_PREVIEW_ENABLED ? () => setIsAccountOpen(true) : undefined}
        onOpenManage={ROLE_PREVIEW_ENABLED ? () => setIsFacultySetupOpen(true) : undefined}
        onOpenStudent={() => setIsStudentOpen(true)}
        studentUsn={studentProfile?.usn}
        isLoggedIn={isLoggedIn}
        activeRole={activeRole}
        canManagePortal={canManagePortal}
      />

      {/* Landing hero: poster type + 3D print plate of a semester's courses */}
      <HeroLanding
        collegeInfo={COLLEGE_INFO}
        prefersReducedMotion={prefersReducedMotion}
        studentProfile={studentProfile}
        onOpenStudent={() => setIsStudentOpen(true)}
        onOpenSearch={() => setIsSearchOpen(true)}
        onOpenSubject={(course) => handleOpenAssistant(course)}
      />

      {/* Vision & Mission Callout Plaque (Direct from pace.edu.in) */}
      <section className="py-8 bg-[#F6F2EB] border-b-2 border-[#111111]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            
            {/* Vision */}
            <div className="lg:col-span-5 bg-[#E6DED4] border-2 border-[#111111] shadow-print-sm p-6 rounded-[2px] flex flex-col justify-between">
              <div>
                <span className="font-tech text-xs font-bold uppercase tracking-widest text-[#102D69] block mb-1">
                  DEPARTMENT VISION · PACE MANGALURU
                </span>
                <h3 className="font-heading text-3xl font-bold uppercase text-[#111111] mb-2 leading-none">
                  COMPETENT PROFESSIONALS FOR INDUSTRY &amp; SOCIETY
                </h3>
                <p className="font-sans text-xs sm:text-sm text-[#111111]/85 font-medium leading-relaxed italic">
                  "{COLLEGE_INFO.vision}"
                </p>
              </div>
              <div className="pt-4 mt-4 border-t border-[#111111]/20 flex items-center justify-between text-xs font-tech font-bold uppercase text-[#102D69]">
                <span>Head of Department: {COLLEGE_INFO.vicePrincipalAndHod}</span>
                <span className="font-mono text-[#111111]">hod_cs@pace.edu.in</span>
              </div>
            </div>

            {/* Mission */}
            <div className="lg:col-span-7 bg-[#E6DED4] border-2 border-[#111111] shadow-print-sm p-6 rounded-[2px]">
              <span className="font-tech text-xs font-bold uppercase tracking-widest text-[#102D69] block mb-1">
                DEPARTMENT MISSION OBJECTIVES
              </span>
              <h3 className="font-heading text-3xl font-bold uppercase text-[#111111] mb-3 leading-none">
                FOUR PILLARS OF ACADEMIC EXCELLENCE
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {COLLEGE_INFO.mission.map((m, idx) => (
                  <div key={idx} className="p-3 bg-[#F6F2EB] border border-[#111111] rounded-[2px] flex gap-2.5 items-start">
                    <span className="font-mono text-xs font-bold px-1.5 py-0.5 rounded-[2px] bg-[#102D69] text-[#F6F2EB] shrink-0">
                      M{idx + 1}
                    </span>
                    <p className="font-sans text-xs text-[#111111]/85 font-medium leading-relaxed">
                      {m}
                    </p>
                  </div>
                ))}
              </div>
            </div>

          </div>
        </div>
      </section>

      {/* One-Stop Student Hub: Notice Board, Quick Portals & Chapters */}
      <StudentHubSection
        timetables={timetables}
        selectedSection={selectedSection}
        onSelectSection={setSelectedSection}
        canManageTimetables={canManageTimetables}
        onOpenFacultySetup={ROLE_PREVIEW_ENABLED ? () => setIsFacultySetupOpen(true) : undefined}
        onOpenAssistant={handleOpenAssistant}
      />

      {/* Autonomous Curriculum & Course Materials Vault (Semesters 1–8) */}
      <CurriculumSection
        courses={courses}
        canManageCourses={canManageCourses}
        onOpenFacultySetup={ROLE_PREVIEW_ENABLED ? () => setIsFacultySetupOpen(true) : undefined}
        onOpenAssistant={handleOpenAssistant}
        activeCourseCode={activeCourseCode}
        onSelectCourseCode={setActiveCourseCode}
      />

      {/* Local AI Setup Workbench for Offline Coding & Study */}
      <LocalAISection />

      {/* Specialization Domains & VTU Autonomous Curriculum Circuit Tree */}
      <section id="domains-section" className="py-12 sm:py-16 border-t-2 border-[#111111]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <BranchedDomainTree
            activeDomainId={activeDomainId}
            onSelectDomain={(d) => setActiveDomainId(d.id)}
          />
        </div>
      </section>

      {/* 3D Astronomical Clock / Department Chronology Observatory */}
      {/* Mounted (and three.js downloaded) only when a visitor scrolls near it */}
      <LoadWhenNear
        anchorId="timeline-observatory"
        placeholder={<div className="h-96 border-t-2 border-[#111111] bg-[#E6DED4]" aria-hidden="true" />}
      >
        <Suspense fallback={<div className="h-96 border-t-2 border-[#111111] bg-[#E6DED4]" aria-hidden="true" />}>
          <TimelineObservatory3D />
        </Suspense>
      </LoadWhenNear>

      {/* Faculty Directory Section with Pill Filters */}
      <FacultySection />

      {/* Laboratories & Centers of Excellence */}
      <LabsSection />

      {/* Student Research, Prototypes & Events */}
      <ProjectsAndEventsSection />

      {/* Department Footer with Authentic Contact Details */}
      <footer className="border-t-2 border-[#111111] bg-[#111111] py-12 text-[#F6F2EB] font-tech text-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-1 text-left">
            <p className="font-heading text-2xl font-bold uppercase text-[#F6F2EB] tracking-wider leading-none">
              DEPARTMENT OF COMPUTER SCIENCE &amp; ENGINEERING
            </p>
            <p className="text-[#F6F2EB]/80 uppercase tracking-wider">
              P.A. College of Engineering (PACE), Nadupadav, Montepadav Post, Mangaluru - 574153
            </p>
            <p className="font-mono text-[#F5B700] text-[11px] uppercase">
              Affiliated to VTU Belagavi · Approved by AICTE New Delhi · Accredited by NBA Tier-1
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-2 text-[#F6F2EB]/70 font-mono text-[11px]">
              <span className="flex items-center gap-1">
                <Phone className="w-3.5 h-3.5 text-[#F5B700]" /> 0824-2284701 / 02 / 03
              </span>
              <span className="flex items-center gap-1">
                <Mail className="w-3.5 h-3.5 text-[#F5B700]" /> hod_cs@pace.edu.in
              </span>
              <span className="flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-[#F5B700]" /> 12.85° N · 74.96° E
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 font-bold uppercase tracking-wider text-[#F6F2EB]">
            <a href="#student-hub-section" className="hover:text-[#F5B700] transition-colors underline-offset-4 hover:underline">Student Hub</a>
            <a href="#curriculum-section" className="hover:text-[#F5B700] transition-colors underline-offset-4 hover:underline">Materials</a>
            <a href="#local-ai-section" className="hover:text-[#F5B700] transition-colors underline-offset-4 hover:underline">Local AI</a>
            <a href="#faculty-section" className="hover:text-[#F5B700] transition-colors underline-offset-4 hover:underline">Faculty</a>
            <a href="#labs-section" className="hover:text-[#F5B700] transition-colors underline-offset-4 hover:underline">Labs</a>
            <button 
              onClick={() => setIsSearchOpen(true)}
              className="text-[#F5B700] underline cursor-pointer"
            >
              Spotlight Search (Ctrl+K)
            </button>
            {ROLE_PREVIEW_ENABLED && (
              <button
                onClick={() => setIsAccountOpen(true)}
                className="text-[#F6F2EB]/70 hover:text-[#F5B700] underline cursor-pointer"
              >
                {isLoggedIn ? `Role Preview (${activeRole.name})` : 'Role Preview'}
              </button>
            )}
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-8 pt-6 border-t border-[#F6F2EB]/20 flex flex-col sm:flex-row items-center justify-between gap-3 text-[#F6F2EB]/60 text-[11px] uppercase tracking-widest">
          <p>© {CURRENT_YEAR} Department of CSE · P.A. College of Engineering Mangaluru (pace.edu.in).</p>
          <p className="font-mono text-[#F5B700]">Official Department Portal · Print Brutalist Architecture with 3D Astrolabe</p>
        </div>
      </footer>

    </div>
  );
}

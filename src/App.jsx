import React, { useState, useEffect, useCallback, useMemo, useSyncExternalStore, lazy, Suspense } from 'react';
import Navbar from './components/Navbar';
import SearchModal from './components/SearchModal';
import FacultySection from './components/FacultySection';
import LabsSection from './components/LabsSection';
import CurriculumSection from './components/CurriculumSection';
import ProjectsAndEventsSection from './components/ProjectsAndEventsSection';
import StudentHubSection from './components/StudentHubSection';
import LocalAISection from './components/LocalAISection';
import LabTeaser from './lab/LabTeaser';
import { describeStudent, loadStudentProfile, saveStudentProfile } from './utils/usn';
import LoadWhenNear from './components/LoadWhenNear';
import OnboardingTour from './components/OnboardingTour';
import { finishTour, isTourPending, startTourIfNew } from './utils/tour';
import HeroLanding from './components/HeroLanding';
import StudentChatbotWidget from './components/StudentChatbotWidget';
import { useDepartmentData } from './context/DepartmentContextCore';
import SiteBanner from './settings/SiteBanner';
import DisplaySettings from './settings/DisplaySettings';
import { isTargetVisible, sectionOrder } from './settings/appearance';
import { motionReduced, SETTINGS_EVENT } from './settings/displayPrefs';
import { Phone, Mail, MapPin } from 'lucide-react';

// Heavy, interaction-dependent views are split out of the initial bundle.
const TimelineObservatory3D = lazy(() => import('./components/TimelineObservatory3D'));
const GallerySection = lazy(() => import('./components/GallerySection'));
const OutcomesSection = lazy(() => import('./components/nba/OutcomesSection'));
const AchievementsSection = lazy(() => import('./components/nba/AchievementsSection'));
const PlacementsSection = lazy(() => import('./components/nba/PlacementsSection'));
const AlumniSection = lazy(() => import('./components/nba/AlumniSection'));
const AcademicChatbotModal = lazy(() => import('./components/AcademicChatbotModal'));
const StudentLoginModal = lazy(() => import('./components/StudentLoginModal'));

// Follows the device setting and the visitor's own choice in Display settings.
function subscribeMotion(onChange) {
  const query = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  query?.addEventListener('change', onChange);
  window.addEventListener(SETTINGS_EVENT, onChange);
  return () => {
    query?.removeEventListener('change', onChange);
    window.removeEventListener(SETTINGS_EVENT, onChange);
  };
}

const FOOTER_LINKS = [
  ['#student-hub-section', 'Student Hub'],
  ['#curriculum-section', 'Materials'],
  ['#local-ai-section', 'Local AI'],
  ['/lab', 'CSE Lab'],
  ['#faculty-section', 'Faculty'],
  ['#labs-section', 'Labs']
];

const CURRENT_YEAR = new Date().getFullYear();

export default function App() {
  const { collegeInfo, gallery, appearance } = useDepartmentData();
  const prefersReducedMotion = useSyncExternalStore(subscribeMotion, () => motionReduced());
  // The gallery (and its navbar link) only exists once an album is published.
  const hasGallery = Array.isArray(gallery) && gallery.length > 0;
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isStudentOpen, setIsStudentOpen] = useState(false);
  const [studentProfile, setStudentProfile] = useState(() => loadStudentProfile());
  // What the notice audience rules see: { semester, section } or null for a visitor.
  const noticeStudent = useMemo(() => {
    if (!studentProfile) return null;
    const semester = studentProfile.semester || describeStudent(studentProfile)?.semester || null;
    const section = studentProfile.section || null;
    if (!semester && !section) return null;
    return { semester, section };
  }, [studentProfile]);
  // A reload in the middle of the tour brings it back.
  const [isTourOpen, setIsTourOpen] = useState(() => isTourPending() && Boolean(loadStudentProfile()));
  const [isAssistantOpen, setIsAssistantOpen] = useState(false);
  // { code, title } of the course the tutor was opened from; the tutor maps it
  // to an indexed subject itself so the corpus stays out of the main bundle.
  const [assistantCourse, setAssistantCourse] = useState({ code: 'ALL' });
  // Load the tutor chunk on first open instead of on page load.
  const [hasOpenedAssistant, setHasOpenedAssistant] = useState(false);
  const [selectedSection, setSelectedSection] = useState(null);
  const [activeCourseCode, setActiveCourseCode] = useState(null);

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
    if (item.type === 'course' && item.courseCode) {
      setActiveCourseCode(item.courseCode);
    } else if (item.type === 'timetable' && item.section) {
      setSelectedSection(item.section);
    }
  }

  function handleSaveStudent(profile) {
    setStudentProfile(profile);
    saveStudentProfile(profile);
    setIsTourOpen(Boolean(profile) && startTourIfNew());
  }

  const handleCloseTour = useCallback(() => {
    finishTour();
    setIsTourOpen(false);
  }, []);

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

  const heavyPlaceholder = <div className="h-96 border-t-2 border-ink bg-paper" aria-hidden="true" />;
  // Outcomes, achievements, placements and alumni render nothing until faculty publish records.
  // The observatory and gallery (and three.js) download only when a visitor scrolls near them.
  const sections = {
    'outcomes-section': <OutcomesSection />,
    'student-hub-section': (
      <StudentHubSection
        selectedSection={selectedSection}
        onSelectSection={setSelectedSection}
        onOpenAssistant={handleOpenAssistant}
        student={noticeStudent}
      />
    ),
    'curriculum-section': (
      <CurriculumSection
        onOpenAssistant={handleOpenAssistant}
        activeCourseCode={activeCourseCode}
        onSelectCourseCode={setActiveCourseCode}
      />
    ),
    'local-ai-section': <LocalAISection />,
    'lab-section': <LabTeaser />,
    'timeline-observatory': (
      <LoadWhenNear anchorId="timeline-observatory" placeholder={heavyPlaceholder}>
        <Suspense fallback={heavyPlaceholder}>
          <TimelineObservatory3D />
        </Suspense>
      </LoadWhenNear>
    ),
    'faculty-section': <FacultySection />,
    'labs-section': <LabsSection />,
    'projects-section': <ProjectsAndEventsSection />,
    'achievements-section': <AchievementsSection />,
    'placements-section': <PlacementsSection />,
    'alumni-section': <AlumniSection />,
    'gallery-section': hasGallery ? (
      <LoadWhenNear anchorId="gallery-section" placeholder={heavyPlaceholder}>
        <Suspense fallback={heavyPlaceholder}>
          <GallerySection />
        </Suspense>
      </LoadWhenNear>
    ) : null
  };

  return (
    <div className="min-h-screen bg-paper text-ink selection:bg-cobalt selection:text-paper-50">
      <a href="#main-content" className="skip-link">Skip to content</a>
      
      {/* Search Command Palette Modal */}
      <SearchModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        onSelectResult={handleSelectResult}
        student={noticeStudent}
      />

      {/* VTU Academic Knowledge Assistant Modal */}
      {hasOpenedAssistant && (
        <Suspense fallback={null}>
          <AcademicChatbotModal
            key={assistantCourse.code}
            isOpen={isAssistantOpen}
            onClose={() => setIsAssistantOpen(false)}
            defaultCourse={assistantCourse}
            studentProfile={studentProfile}
          />
        </Suspense>
      )}

      {/* USN sign-in: picks the semester shown in the hero (browser only) */}
      {isStudentOpen && (
        <Suspense fallback={null}>
          <StudentLoginModal
            isOpen={isStudentOpen}
            onClose={() => setIsStudentOpen(false)}
            profile={studentProfile}
            onSave={handleSaveStudent}
          />
        </Suspense>
      )}

      {/* First sign-in walkthrough */}
      {isTourOpen && <OnboardingTour onClose={handleCloseTour} />}

      <SiteBanner />

      {/* Top Navbar */}
      <Navbar
        onOpenSearch={() => setIsSearchOpen(true)}
        onOpenAssistant={() => handleOpenAssistant('ALL')}
        onOpenStudent={() => setIsStudentOpen(true)}
        studentUsn={studentProfile?.usn}
        showGallery={hasGallery}
      />

      <div id="main-content" tabIndex={-1} className="outline-none" />

      {/* Landing hero: poster type + 3D print plate of a semester's courses */}
      <HeroLanding
        prefersReducedMotion={prefersReducedMotion}
        studentProfile={studentProfile}
        onOpenStudent={() => setIsStudentOpen(true)}
        onOpenSearch={() => setIsSearchOpen(true)}
        onOpenSubject={(course) => handleOpenAssistant(course)}
      />

      {/* Vision & Mission Callout Plaque (Direct from pace.edu.in) */}
      <section className="py-8 bg-paper-50 border-b-2 border-ink">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            
            {/* Vision */}
            <div className="lg:col-span-5 bg-paper border-2 border-ink shadow-print-sm p-6 rounded-[2px] flex flex-col justify-between">
              <div>
                <span className="font-tech text-xs font-bold uppercase tracking-widest text-cobalt block mb-1">
                  DEPARTMENT VISION · PACE MANGALURU
                </span>
                <h3 className="font-heading text-3xl font-bold uppercase text-ink mb-2 leading-none">
                  COMPETENT PROFESSIONALS FOR INDUSTRY &amp; SOCIETY
                </h3>
                <p className="font-sans text-xs sm:text-sm text-ink/85 font-medium leading-relaxed italic">
                  "{collegeInfo.vision}"
                </p>
              </div>
              <div className="pt-4 mt-4 border-t border-ink/20 flex items-center justify-between text-xs font-tech font-bold uppercase text-cobalt">
                <span>Head of Department: {collegeInfo.vicePrincipalAndHod}</span>
                <span className="font-mono text-ink">{collegeInfo.contact.hodEmail}</span>
              </div>
            </div>

            {/* Mission */}
            <div className="lg:col-span-7 bg-paper border-2 border-ink shadow-print-sm p-6 rounded-[2px]">
              <span className="font-tech text-xs font-bold uppercase tracking-widest text-cobalt block mb-1">
                DEPARTMENT MISSION OBJECTIVES
              </span>
              <h3 className="font-heading text-3xl font-bold uppercase text-ink mb-3 leading-none">
                FOUR PILLARS OF ACADEMIC EXCELLENCE
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {collegeInfo.mission.map((m, idx) => (
                  <div key={idx} className="p-3 bg-paper-50 border border-ink rounded-[2px] flex gap-2.5 items-start">
                    <span className="font-mono text-xs font-bold px-1.5 py-0.5 rounded-[2px] bg-cobalt text-paper-50 shrink-0">
                      M{idx + 1}
                    </span>
                    <p className="font-sans text-xs text-ink/85 font-medium leading-relaxed">
                      {m}
                    </p>
                  </div>
                ))}
              </div>
            </div>

          </div>
        </div>
      </section>

      {/* Every other section, in the order the HOD chose, without the ones they hid */}
      {/* One boundary each: a section still downloading must not blank the others */}
      {sectionOrder(appearance).map((id) => (
        sections[id] ? <Suspense key={id} fallback={null}>{sections[id]}</Suspense> : null
      ))}

      {/* Department Footer with Authentic Contact Details */}
      <footer className="border-t-2 border-ink bg-ink pt-12 pb-28 sm:pb-24 text-paper-50 font-tech text-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-1 text-left">
            <p className="font-heading text-2xl font-bold uppercase text-paper-50 tracking-wider leading-none">
              DEPARTMENT OF COMPUTER SCIENCE &amp; ENGINEERING
            </p>
            <p className="text-paper-50/80 uppercase tracking-wider">
              P.A. College of Engineering (PACE), Nadupadav, Montepadav Post, Mangaluru - 574153
            </p>
            <p className="font-mono text-saffron text-xs uppercase">
              Affiliated to VTU Belagavi · Approved by AICTE New Delhi · Accredited by NBA Tier-1
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-2 text-paper-50/70 font-mono text-xs">
              <span className="flex items-center gap-1">
                <Phone className="w-3.5 h-3.5 text-saffron" /> {collegeInfo.contact.phone}
              </span>
              <span className="flex items-center gap-1">
                <Mail className="w-3.5 h-3.5 text-saffron" /> {collegeInfo.contact.hodEmail}
              </span>
              <span className="flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-saffron" /> 12.85° N · 74.96° E
              </span>
            </div>
          </div>

          <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-6 gap-y-1 font-bold uppercase tracking-wider text-paper-50 [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center">
            {FOOTER_LINKS.filter(([href]) => isTargetVisible(appearance, href)).map(([href, label]) => (
              <a key={href} href={href} className="hover:text-saffron transition-colors underline-offset-4 hover:underline">{label}</a>
            ))}
            <DisplaySettings className="sm:hidden" />
            <button 
              onClick={() => setIsSearchOpen(true)}
              className="min-h-11 text-saffron underline cursor-pointer"
            >
              Spotlight Search (Ctrl+K)
            </button>
            <a href="/faculty" className="text-paper-50/70 hover:text-saffron underline">
              FACULTY DESK
            </a>
          </nav>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-8 pt-6 border-t border-paper-50/20 flex flex-col sm:flex-row items-center justify-between gap-3 text-paper-50/60 text-xs uppercase tracking-widest">
          <p>© {CURRENT_YEAR} Department of CSE · P.A. College of Engineering Mangaluru (pace.edu.in).</p>
          <p className="font-mono text-saffron">Official Department Portal · Print Brutalist Architecture with 3D Astrolabe</p>
        </div>
      </footer>

      {/* Floating Student Chatbot Widget */}
      <StudentChatbotWidget onExpandFull={handleOpenAssistant} studentProfile={studentProfile} />

    </div>
  );
}

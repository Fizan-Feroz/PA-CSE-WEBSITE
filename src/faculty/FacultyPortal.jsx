import React, { useState, useEffect, useRef, useMemo, useCallback, lazy, Suspense } from 'react';
import {
  ArrowLeft,
  LogOut,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  MessageSquare,
  User,
  Users,
  ShieldCheck,
  ScrollText,
  KeyRound,
  X,
  BookOpen,
  GraduationCap,
  Megaphone,
  CalendarDays,
  Images,
  Globe,
  LayoutDashboard,
  ClipboardCheck,
  Trophy,
  Briefcase,
  Target,
  Calculator,
  MessageSquareText,
  FlaskConical,
  Ticket,
  Contact
} from 'lucide-react';
import { PERMISSIONS, ROLE_LABELS } from '../../shared/permissions.js';
import bundledFacultyDirectory from '../data/content/faculty.json' with { type: 'json' };
import {
  getStoredToken,
  storeToken,
  clearStoredToken,
  userCan,
  login,
  fetchMe,
  fetchPublishedDirectory
} from './api';
import FacultyConsole from './FacultyConsole';
import ChangePasswordForm from './ChangePasswordForm';
import ProfilePanel from './ProfilePanel';
import PeoplePanel from './PeoplePanel';
import ActivityLogPanel from './ActivityLogPanel';
import CoursesPanel from './CoursesPanel';
import StudentsPanel from './StudentsPanel';
import AnnouncementsPanel from './AnnouncementsPanel';
import EventsPanel from './EventsPanel';
import SiteContentPanel from './SiteContentPanel';
import FacultyTour from './FacultyTour';
import VersionBadge from './VersionBadge';
import { buildTourSteps, isTourDone, markTourDone } from './tourUtils';

// Loaded on demand: the gallery brings the image resize code with it.
const GalleryPanel = lazy(() => import('./GalleryPanel'));
const RolesPanel = lazy(() => import('./roles/RolesPanel'));

// NBA records and portal extras, each loaded when opened.
const NBA_PANELS = {
  dashboard: lazy(() => import('./nba/DashboardPanel')),
  accuracy: lazy(() => import('./nba/AccuracyPanel')),
  achievements: lazy(() => import('./nba/AchievementsPanel')),
  placements: lazy(() => import('./nba/PlacementsPanel')),
  outcomes: lazy(() => import('./nba/OutcomesPanel')),
  attainment: lazy(() => import('./nba/AttainmentPanel')),
  feedback: lazy(() => import('./nba/FeedbackPanel')),
  'lab-exercises': lazy(() => import('./nba/LabExercisesPanel')),
  registrations: lazy(() => import('./nba/RegistrationsPanel')),
  alumni: lazy(() => import('./nba/AlumniPanel'))
};

export default function FacultyPortal() {
  const [token, setToken] = useState(() => getStoredToken());
  const [loginName, setLoginName] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState('');

  // unauthenticated | loading | ready | denied | error
  const [shellStatus, setShellStatus] = useState(() => (token ? 'loading' : 'unauthenticated'));
  const [shellError, setShellError] = useState('');
  const [me, setMe] = useState(null);
  const [forcePasswordChange, setForcePasswordChange] = useState(false);
  const [activeSection, setActiveSection] = useState('updates'); // updates | profile | people | logs
  const [shellBanner, setShellBanner] = useState(null); // { type: 'success'|'error', text: string }
  // Tour: opened on sign-in until closed once per username; "Show tour" reopens it for this username.
  const [tourRequestedFor, setTourRequestedFor] = useState('');
  const [tourDismissedFor, setTourDismissedFor] = useState('');
  const [directoryEntries, setDirectoryEntries] = useState(() =>
    Array.isArray(bundledFacultyDirectory) ? bundledFacultyDirectory : []
  );

  const tokenRef = useRef(token);
  const lastFetchedMeTokenRef = useRef('');

  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  useEffect(() => {
    document.title = 'Faculty Desk · PA-CSE | PACE Mangaluru';
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchPublishedDirectory().then((publishedFaculty) => {
      if (!cancelled && Array.isArray(publishedFaculty)) {
        setDirectoryEntries(publishedFaculty);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSessionExpired = useCallback((message) => {
    clearStoredToken();
    tokenRef.current = '';
    lastFetchedMeTokenRef.current = '';
    setToken('');
    setMe(null);
    setForcePasswordChange(false);
    setShellStatus('unauthenticated');
    setShellError('');
    setShellBanner(null);
    setAuthNotice(message || 'Your session expired. Please sign in again.');
  }, []);

  const handleSignOut = useCallback(() => {
    clearStoredToken();
    tokenRef.current = '';
    lastFetchedMeTokenRef.current = '';
    setToken('');
    setMe(null);
    setForcePasswordChange(false);
    setShellStatus('unauthenticated');
    setShellError('');
    setAuthNotice('');
    setShellBanner(null);
    setActiveSection('updates');
  }, []);

  const handlePasswordChangeRequired = useCallback(() => {
    setForcePasswordChange(true);
    setMe((prev) => (prev ? { ...prev, mustChangePassword: true } : prev));
  }, []);

  const handleWorkspaceDenied = useCallback((message) => {
    setShellStatus('denied');
    setShellError(message || 'Your account does not have portal access.');
  }, []);

  const loadMe = useCallback(
    (activeToken, { silent = false } = {}) => {
      if (!activeToken) return Promise.resolve(null);

      return fetchMe(activeToken).then(
        (data) => {
          if (tokenRef.current !== activeToken) return null;
          const user = data?.user || null;
          if (!user || !user.username) {
            setShellError('Invalid account payload returned by /api/me.');
            setShellStatus('error');
            return null;
          }
          setMe(user);
          setForcePasswordChange(Boolean(user.mustChangePassword));
          setShellError('');
          setShellStatus('ready');
          return user;
        },
        (err) => {
          if (tokenRef.current !== activeToken) return null;
          if (err?.status === 401) {
            handleSessionExpired(err.message || 'Session expired. Please sign in again.');
            return null;
          }
          if (err?.status === 403) {
            if (err.code === 'PASSWORD_CHANGE_REQUIRED') {
              setForcePasswordChange(true);
              setShellStatus('ready');
              return null;
            }
            setShellStatus('denied');
            setShellError(err.message || 'Your account is not permitted to access this portal.');
            return null;
          }
          const text = err?.message || 'Could not verify your faculty session.';
          if (silent) {
            setShellBanner({ type: 'error', text });
          } else {
            setShellError(text);
            setShellStatus((prev) => (prev === 'ready' ? 'ready' : 'error'));
          }
          return null;
        }
      );
    },
    [handleSessionExpired]
  );

  useEffect(() => {
    if (!token) return;
    if (lastFetchedMeTokenRef.current === token) return;
    lastFetchedMeTokenRef.current = token;
    loadMe(token);
  }, [token, loadMe]);

  async function handleLoginSubmit(e) {
    e.preventDefault();
    const username = loginName.trim();
    if (!username || !loginPassword || isLoggingIn) return;
    setIsLoggingIn(true);
    setAuthNotice('');
    try {
      const data = await login({ username, password: loginPassword });
      if (!data?.token) {
        setAuthNotice('Server did not return a session token.');
        return;
      }
      setLoginPassword('');
      storeToken(data.token);
      tokenRef.current = data.token;
      lastFetchedMeTokenRef.current = '';
      setMe(null);
      setForcePasswordChange(false);
      setShellBanner(null);
      setShellError('');
      setActiveSection('updates');
      setShellStatus('loading');
      setToken(data.token);
    } catch (err) {
      setAuthNotice(err?.message || 'Sign in failed. Check your username and password.');
    } finally {
      setIsLoggingIn(false);
    }
  }

  const handlePasswordChanged = useCallback(
    async (result) => {
      const nextToken = result?.token || tokenRef.current;
      if (!nextToken) return;

      storeToken(nextToken);
      tokenRef.current = nextToken;
      lastFetchedMeTokenRef.current = nextToken;
      setToken(nextToken);

      const user = await loadMe(nextToken, { silent: true });
      if (tokenRef.current !== nextToken) return;

      if (user && !user.mustChangePassword) {
        setForcePasswordChange(false);
        setShellBanner({
          type: 'success',
          text: 'Password updated. Your new session token is active.'
        });
      }
    },
    [loadMe]
  );

  const handleRefreshMe = useCallback(() => {
    const activeToken = tokenRef.current;
    if (!activeToken) return Promise.resolve(null);
    return loadMe(activeToken, { silent: true });
  }, [loadMe]);

  const canManageAccounts = userCan(me, PERMISSIONS.MANAGE_ACCOUNTS);

  // Coordinators only get the screens they can use: no classes or student sign-in.
  const isCoordinator = me?.role === 'coordinator';

  const navItems = useMemo(() => {
    const items = [];
    if (canManageAccounts) {
      items.push({ id: 'dashboard', label: 'Dashboard', desc: 'Department at a glance', icon: LayoutDashboard });
    }
    items.push(
      { id: 'updates', label: 'Updates', desc: 'Chat & approvals', icon: MessageSquare },
      { id: 'announcements', label: 'Announcements', desc: 'Notice board', icon: Megaphone },
      { id: 'events', label: 'Events', desc: 'Conferences & programmes', icon: CalendarDays },
      { id: 'gallery', label: 'Gallery', desc: 'Event photo albums', icon: Images },
      { id: 'registrations', label: 'Registrations', desc: 'Event sign-ups & certificates', icon: Ticket },
      { id: 'achievements', label: 'Achievements', desc: 'Papers, FDPs, awards', icon: Trophy }
    );
    if (!isCoordinator) {
      items.push(
        { id: 'placements', label: 'Placements', desc: 'Offers & higher studies', icon: Briefcase },
        { id: 'outcomes', label: 'Outcomes', desc: 'PEO, PO & PSO', icon: Target },
        { id: 'attainment', label: 'CO-PO attainment', desc: 'From ERP marks', icon: Calculator },
        { id: 'feedback', label: 'Feedback', desc: 'Course exit & stakeholders', icon: MessageSquareText },
        { id: 'lab-exercises', label: 'Lab exercises', desc: 'Simulator assignments', icon: FlaskConical },
        { id: 'accuracy', label: 'Accuracy check', desc: 'Confirm public claims', icon: ClipboardCheck }
      );
    }
    if (canManageAccounts) {
      items.push({ id: 'alumni', label: 'Alumni', desc: 'Opt-in directory', icon: Contact });
    }
    if (!isCoordinator) {
      items.push({ id: 'site-content', label: 'Site content', desc: 'College, labs & links', icon: Globe });
    }
    items.push({ id: 'profile', label: 'My profile', desc: 'Account & password', icon: User });
    if (!isCoordinator) {
      items.push({ id: 'courses', label: 'Courses', desc: 'Assignments & class teachers', icon: BookOpen });
      items.push({ id: 'students', label: 'Students', desc: 'Classes & sign-in', icon: GraduationCap });
    }
    if (canManageAccounts) {
      items.push({ id: 'people', label: 'People', desc: 'Accounts & roles', icon: Users });
      items.push({ id: 'roles', label: 'Roles', desc: 'Who can do what', icon: ShieldCheck });
    }
    items.push({ id: 'logs', label: 'Activity log', desc: 'Audit trail', icon: ScrollText });
    return items;
  }, [canManageAccounts, isCoordinator]);

  // Falls back to Updates when the saved section is not in this user's menu.
  const effectiveSection = navItems.some((item) => item.id === activeSection) ? activeSection : 'updates';

  const mustChangePassword = Boolean(me?.mustChangePassword) || forcePasswordChange;
  const roleLabel = ROLE_LABELS[me?.role] || (me?.role ? String(me.role).toUpperCase() : '');

  const username = me?.username || '';
  const isSignedInReady = shellStatus === 'ready' && !mustChangePassword && Boolean(me);
  const isTourVisible =
    isSignedInReady &&
    Boolean(username) &&
    (tourRequestedFor === username || (tourDismissedFor !== username && !isTourDone(username)));

  // Skip or Finish: remember it for this username (in storage, and for this session if storage fails).
  const handleCloseTour = useCallback(() => {
    markTourDone(username);
    setTourRequestedFor('');
    setTourDismissedFor(username);
  }, [username]);

  const tourSteps = useMemo(
    () => buildTourSteps({ canSeeSiteContent: !isCoordinator }),
    [isCoordinator]
  );

  // 1. Unauthenticated Username & Password Sign-In screen
  if (!token || shellStatus === 'unauthenticated') {
    return (
      <div className="min-h-screen bg-[#E6DED4] text-[#111111] flex flex-col overflow-x-clip">
        <header className="border-b-2 border-[#111111] bg-[#E6DED4] px-4 py-3">
          <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="px-2 py-0.5 rounded-[2px] bg-[#102D69] border-2 border-[#111111] shadow-print-sm text-[#F6F2EB] font-heading text-xl font-bold tracking-wider shrink-0">
                PACE
              </span>
              <div className="min-w-0">
                <div className="font-heading text-xl sm:text-2xl font-bold uppercase tracking-wider leading-none truncate">
                  DEPT OF CSE · FACULTY DESK
                </div>
                <div className="font-tech text-[11px] font-bold uppercase tracking-widest text-[#111111]/70 truncate">
                  P.A. College of Engineering · Mangaluru
                </div>
              </div>
            </div>
            <a
              href="/"
              className="btn-print inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] bg-[#F6F2EB] font-tech text-xs font-bold uppercase tracking-wider text-[#111111] shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>BACK TO PORTAL</span>
            </a>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center p-4">
          <section className="w-full max-w-md border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print p-5 sm:p-7 space-y-5">
            <div className="space-y-2">
              <span className="inline-block font-tech text-[11px] font-bold uppercase tracking-widest px-2 py-0.5 bg-[#F5B700] border border-[#111111] rounded-[2px]">
                AUTHORIZED FACULTY ONLY
              </span>
              <h1 className="font-heading text-3xl sm:text-4xl font-bold uppercase tracking-tight leading-none">
                SIGN IN TO UPDATE PORTAL
              </h1>
              <p className="text-sm text-[#111111]/80 leading-relaxed">
                Sign in with your faculty username and password to post notices, events, timetables,
                projects, or course material links.
              </p>
            </div>

            {authNotice && (
              <div
                role="alert"
                className="p-3 border-2 border-[#111111] rounded-[2px] bg-[#FEF2F2] text-xs text-[#991B1B] font-medium flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="break-words">{authNotice}</span>
              </div>
            )}

            <form onSubmit={handleLoginSubmit} className="space-y-3.5">
              <div className="space-y-1">
                <label
                  htmlFor="faculty-username"
                  className="block font-tech text-xs font-bold uppercase tracking-wider text-[#111111]"
                >
                  Username
                </label>
                <input
                  id="faculty-username"
                  type="text"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  autoComplete="username"
                  value={loginName}
                  onChange={(e) => setLoginName(e.target.value)}
                  placeholder="Your username"
                  className="w-full px-3 py-2 bg-[#E6DED4] border-2 border-[#111111] rounded-[2px] text-sm font-sans focus:outline-none focus:bg-[#F6F2EB]"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="faculty-password"
                  className="block font-tech text-xs font-bold uppercase tracking-wider text-[#111111]"
                >
                  Password
                </label>
                <input
                  id="faculty-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full px-3 py-2 bg-[#E6DED4] border-2 border-[#111111] rounded-[2px] text-sm font-sans focus:outline-none focus:bg-[#F6F2EB]"
                />
              </div>

              <button
                type="submit"
                disabled={isLoggingIn || !loginName.trim() || !loginPassword}
                className="btn-print w-full py-2.5 px-4 rounded-[2px] bg-[#102D69] hover:bg-[#163A96] disabled:opacity-50 text-[#F6F2EB] font-tech text-xs font-bold uppercase tracking-widest cursor-pointer disabled:cursor-not-allowed"
              >
                {isLoggingIn ? 'SIGNING IN...' : 'SIGN IN TO FACULTY DESK'}
              </button>
            </form>

            <p className="font-mono text-[11px] text-[#111111]/70 leading-relaxed">
              Your session token stays in browser session memory only and is cleared on sign out
              or tab close.
            </p>
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#E6DED4] text-[#111111] flex flex-col overflow-x-clip">
      {/* Shared Authenticated Header */}
      <header className="sticky top-0 z-30 border-b-2 border-[#111111] bg-[#E6DED4]">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <a
              href="/"
              className="btn-print inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] bg-[#F6F2EB] font-tech text-xs font-bold uppercase tracking-wider text-[#111111] shrink-0"
              title="Return to public PA-CSE portal"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">PORTAL</span>
            </a>
            <div className="flex items-center gap-2 min-w-0">
              <span className="px-2 py-0.5 rounded-[2px] bg-[#102D69] border-2 border-[#111111] shadow-print-sm text-[#F6F2EB] font-heading text-lg sm:text-xl font-bold tracking-wider shrink-0">
                PACE
              </span>
              <div className="min-w-0">
                <h1 className="font-heading text-xl sm:text-2xl font-bold uppercase tracking-wider leading-none truncate">
                  FACULTY DESK
                </h1>
                <p className="font-tech text-[10px] sm:text-[11px] font-bold uppercase tracking-widest text-[#111111]/70 hidden sm:block truncate">
                  PA-CSE Department Portal · Accounts, Logs &amp; Updates
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap justify-end">
            {me?.username && (
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] bg-[#F6F2EB] border-2 border-[#111111] max-w-[180px] sm:max-w-xs">
                <span className="text-xs font-semibold truncate">{me.name || me.username}</span>
                {roleLabel && (
                  <span
                    className={`font-tech text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 border border-[#111111] rounded-[2px] shrink-0 ${
                      me.role === 'hod'
                        ? 'bg-[#F5B700] text-[#111111]'
                        : 'bg-[#102D69] text-[#F6F2EB]'
                    }`}
                  >
                    {roleLabel}
                  </span>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={handleSignOut}
              className="btn-print inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-[2px] bg-[#F6F2EB] hover:bg-[#FEE2E2] font-tech text-xs font-bold uppercase tracking-wider text-[#111111] cursor-pointer shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>SIGN OUT</span>
            </button>
          </div>
        </div>
      </header>

      {/* 2. Loading / Denied / Connection Error states from /api/me */}
      {shellStatus === 'loading' && (
        <main className="flex-1 flex items-center justify-center p-4">
          <div className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print px-6 py-5 text-center space-y-2">
            <p className="font-tech text-sm font-bold uppercase tracking-widest text-[#102D69]">
              LOADING FACULTY PROFILE...
            </p>
            <p className="font-mono text-xs text-[#111111]/70">
              Checking account status and permissions via /api/me
            </p>
          </div>
        </main>
      )}

      {shellStatus === 'denied' && (
        <main className="flex-1 flex items-center justify-center p-4">
          <section className="w-full max-w-lg border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print p-5 sm:p-7 space-y-4">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] bg-[#991B1B] text-[#F6F2EB] border-2 border-[#111111] font-tech text-xs font-bold uppercase tracking-wider">
              <AlertTriangle className="w-4 h-4" />
              <span>ACCESS DENIED (403)</span>
            </div>
            <h2 className="font-heading text-3xl font-bold uppercase tracking-tight leading-none">
              PORTAL ACCESS UNAVAILABLE
            </h2>
            <p className="text-sm text-[#111111] break-words">{shellError}</p>
            {me?.username && (
              <p className="font-mono text-xs px-2.5 py-2 bg-[#E6DED4] border border-[#111111] rounded-[2px] break-all">
                Signed in as: {me.username}
              </p>
            )}
            <p className="text-xs text-[#111111]/75 leading-relaxed">
              Ask the CSE HOD (hod_cs@pace.edu.in) to check your portal account status, or sign
              out and use a different account.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={handleSignOut}
                className="btn-print inline-flex items-center gap-1.5 px-4 py-2 rounded-[2px] bg-[#102D69] text-[#F6F2EB] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>SIGN OUT &amp; SWITCH ACCOUNT</span>
              </button>
              <a
                href="/"
                className="btn-print inline-flex items-center gap-1.5 px-4 py-2 rounded-[2px] bg-[#F6F2EB] text-[#111111] font-tech text-xs font-bold uppercase tracking-wider"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>PORTAL</span>
              </a>
            </div>
          </section>
        </main>
      )}

      {shellStatus === 'error' && (
        <main className="flex-1 flex items-center justify-center p-4">
          <section className="w-full max-w-lg border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print p-5 sm:p-7 space-y-4">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] bg-[#F5B700] border-2 border-[#111111] font-tech text-xs font-bold uppercase tracking-wider">
              <AlertTriangle className="w-4 h-4" />
              <span>CONNECTION ERROR</span>
            </div>
            <h2 className="font-heading text-3xl font-bold uppercase tracking-tight leading-none">
              COULD NOT LOAD FACULTY PROFILE
            </h2>
            <p className="text-sm text-[#991B1B] break-words">{shellError}</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setShellStatus('loading');
                  loadMe(token);
                }}
                className="btn-print inline-flex items-center gap-1.5 px-4 py-2 rounded-[2px] bg-[#102D69] text-[#F6F2EB] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>RETRY</span>
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="btn-print inline-flex items-center gap-1.5 px-4 py-2 rounded-[2px] bg-[#F6F2EB] text-[#111111] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>SIGN OUT</span>
              </button>
            </div>
          </section>
        </main>
      )}

      {/* 3. Mandatory Change-Password Gate (mustChangePassword or 403 PASSWORD_CHANGE_REQUIRED) */}
      {shellStatus === 'ready' && mustChangePassword && (
        <main className="flex-1 flex items-center justify-center p-4">
          <section className="w-full max-w-lg border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print p-5 sm:p-7 space-y-4">
            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 font-tech text-[11px] font-bold uppercase tracking-widest px-2 py-0.5 bg-[#F5B700] border border-[#111111] rounded-[2px]">
                <KeyRound className="w-3.5 h-3.5" />
                <span>PASSWORD CHANGE REQUIRED</span>
              </span>
              <h2 className="font-heading text-3xl font-bold uppercase tracking-tight leading-none">
                SET A NEW PASSWORD TO CONTINUE
              </h2>
              <p className="text-sm text-[#111111]/80 leading-relaxed">
                {me?.name ? `${me.name}, you` : 'You'} signed in with a temporary or reset password.
                Update your password before accessing Updates, People, Profile, or Activity Log.
              </p>
            </div>

            <ChangePasswordForm
              token={token}
              forced
              idPrefix="forced-pw"
              onPasswordChanged={handlePasswordChanged}
              onSessionExpired={handleSessionExpired}
            />
          </section>
        </main>
      )}

      {/* 4. Unlocked Portal Shell (Sidebar on desktop, top tabs on phones) */}
      {shellStatus === 'ready' && !mustChangePassword && me && (
        <div className="flex-1 w-full max-w-7xl mx-auto px-3 sm:px-6 py-3 sm:py-5 flex flex-col lg:flex-row gap-4 items-stretch lg:items-start min-w-0">
          {/* Phone / Tablet Top Tabs */}
          <nav
            aria-label="Faculty portal sections"
            className={`grid grid-cols-2 ${
              navItems.length === 4 ? 'sm:grid-cols-4' : 'sm:grid-cols-3'
            } gap-2 lg:hidden`}
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const isSelected = effectiveSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={isSelected ? 'page' : undefined}
                  onClick={() => setActiveSection(item.id)}
                  className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-[2px] border-2 border-[#111111] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer min-w-0 ${
                    isSelected
                      ? 'bg-[#102D69] text-[#F6F2EB] shadow-print-sm'
                      : 'bg-[#F6F2EB] text-[#111111] hover:bg-[#F5B700]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Desktop Left Sidebar */}
          <aside className="hidden lg:flex lg:flex-col lg:w-56 xl:w-60 shrink-0 lg:sticky lg:top-[76px] gap-3">
            <nav
              aria-label="Faculty portal navigation"
              className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print p-3 space-y-2"
            >
              <div className="font-tech text-[11px] font-bold uppercase tracking-widest text-[#111111]/70 pb-2 border-b-2 border-[#111111]">
                PORTAL SECTIONS
              </div>
              <div className="space-y-1.5">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const isSelected = effectiveSection === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-current={isSelected ? 'page' : undefined}
                      onClick={() => setActiveSection(item.id)}
                      className={`w-full text-left flex items-start gap-2.5 px-3 py-2 rounded-[2px] border-2 border-[#111111] cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-[#102D69] text-[#F6F2EB] shadow-print-sm'
                          : 'bg-[#E6DED4] text-[#111111] hover:bg-[#F5B700]'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0 mt-0.5" />
                      <span className="min-w-0">
                        <span className="block font-tech text-xs font-bold uppercase tracking-wider leading-tight">
                          {item.label}
                        </span>
                        <span
                          className={`block text-[11px] leading-tight mt-0.5 ${
                            isSelected ? 'text-[#F6F2EB]/80' : 'text-[#111111]/70'
                          }`}
                        >
                          {item.desc}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </nav>
            <VersionBadge />

            <div className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print-sm p-3 space-y-1 text-xs">
              <div className="font-tech text-[10px] font-bold uppercase tracking-widest text-[#111111]/65">
                SIGNED IN AS
              </div>
              <div className="font-semibold truncate">{me.name || me.username}</div>
              <div className="font-mono text-[11px] text-[#111111]/75 break-all">
                @{me.username}
              </div>
            </div>
          </aside>

          {/* Active Screen Content */}
          <main className="flex-1 flex flex-col gap-3 min-w-0 min-h-0">
            {shellBanner && (
              <div
                role={shellBanner.type === 'error' ? 'alert' : 'status'}
                className={`border-2 border-[#111111] rounded-[2px] shadow-print-sm px-3 py-2 flex items-start justify-between gap-2 text-xs sm:text-sm ${
                  shellBanner.type === 'error'
                    ? 'bg-[#FEF2F2] text-[#991B1B]'
                    : 'bg-[#F0FDF4] text-[#166534]'
                }`}
              >
                <div className="flex items-start gap-2 min-w-0">
                  {shellBanner.type === 'error' ? (
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <span className="font-medium break-words">{shellBanner.text}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShellBanner(null)}
                  aria-label="Dismiss notification"
                  className="p-0.5 hover:bg-[#111111]/10 rounded-[2px] cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Keep Updates mounted once signed in so ongoing chat drafts/messages persist across tab switches */}
            <div className={effectiveSection === 'updates' ? 'flex-1 flex flex-col min-w-0' : 'hidden'}>
              <FacultyConsole
                key={me.username}
                token={token}
                user={me}
                onSessionExpired={handleSessionExpired}
                onPasswordChangeRequired={handlePasswordChangeRequired}
                onWorkspaceDenied={handleWorkspaceDenied}
              />
            </div>

            {effectiveSection === 'profile' && (
              <ProfilePanel
                token={token}
                me={me}
                directoryEntries={directoryEntries}
                onRefreshMe={handleRefreshMe}
                onPasswordChanged={handlePasswordChanged}
                onOpenActivityLog={() => setActiveSection('logs')}
                onShowTour={() => setTourRequestedFor(username)}
                onSessionExpired={handleSessionExpired}
                onPasswordChangeRequired={handlePasswordChangeRequired}
                onWorkspaceDenied={handleWorkspaceDenied}
              />
            )}

            {effectiveSection === 'announcements' && (
              <AnnouncementsPanel
                token={token}
                onSessionExpired={handleSessionExpired}
                onPasswordChangeRequired={handlePasswordChangeRequired}
              />
            )}
            {effectiveSection === 'events' && (
              <EventsPanel
                token={token}
                onSessionExpired={handleSessionExpired}
                onPasswordChangeRequired={handlePasswordChangeRequired}
              />
            )}

            {effectiveSection === 'gallery' && (
              <Suspense fallback={<p className="font-tech text-xs font-bold uppercase tracking-widest text-[#102D69]">Loading gallery...</p>}>
                <GalleryPanel
                  token={token}
                  me={me}
                  onSessionExpired={handleSessionExpired}
                  onPasswordChangeRequired={handlePasswordChangeRequired}
                />
              </Suspense>
            )}

            {effectiveSection === 'site-content' && !isCoordinator && (
              <SiteContentPanel
                token={token}
                onSessionExpired={handleSessionExpired}
                onPasswordChangeRequired={handlePasswordChangeRequired}
              />
            )}

            {effectiveSection === 'courses' && (
              <CoursesPanel
                token={token}
                me={me}
                onSessionExpired={handleSessionExpired}
                onPasswordChangeRequired={handlePasswordChangeRequired}
                onWorkspaceDenied={handleWorkspaceDenied}
              />
            )}
            {effectiveSection === 'students' && (
              <StudentsPanel
                token={token}
                me={me}
                onSessionExpired={handleSessionExpired}
                onPasswordChangeRequired={handlePasswordChangeRequired}
                onWorkspaceDenied={handleWorkspaceDenied}
              />
            )}
            {effectiveSection === 'people' && canManageAccounts && (
              <PeoplePanel
                token={token}
                me={me}
                directoryEntries={directoryEntries}
                onRefreshMe={handleRefreshMe}
                onSessionExpired={handleSessionExpired}
                onPasswordChangeRequired={handlePasswordChangeRequired}
                onWorkspaceDenied={handleWorkspaceDenied}
              />
            )}

            {effectiveSection === 'roles' && canManageAccounts && (
              <Suspense fallback={<div className="font-tech text-xs uppercase tracking-wider">Loading...</div>}>
                <RolesPanel
                  token={token}
                  me={me}
                  onRefreshMe={handleRefreshMe}
                  onSessionExpired={handleSessionExpired}
                  onPasswordChangeRequired={handlePasswordChangeRequired}
                />
              </Suspense>
            )}

            {isTourVisible && (
              <FacultyTour steps={tourSteps} onNavigate={setActiveSection} onClose={handleCloseTour} />
            )}

            {effectiveSection === 'logs' && (
              <ActivityLogPanel
                token={token}
                me={me}
                onSessionExpired={handleSessionExpired}
                onPasswordChangeRequired={handlePasswordChangeRequired}
                onWorkspaceDenied={handleWorkspaceDenied}
              />
            )}
            {Object.hasOwn(NBA_PANELS, effectiveSection) &&
              (() => {
                const Panel = NBA_PANELS[effectiveSection];
                return (
                  <Suspense fallback={<div className="font-tech text-xs uppercase tracking-wider">Loading...</div>}>
                    <Panel
                      token={token}
                      me={me}
                      onSessionExpired={handleSessionExpired}
                      onPasswordChangeRequired={handlePasswordChangeRequired}
                      onNavigate={setActiveSection}
                    />
                  </Suspense>
                );
              })()}
          </main>
        </div>
      )}
    </div>
  );
}

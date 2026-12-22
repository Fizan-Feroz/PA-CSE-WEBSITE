import React, { useState, useEffect, useCallback } from 'react';
import {
  LayoutDashboard,
  RefreshCw,
  Inbox,
  ClipboardCheck,
  Trophy,
  Briefcase,
  Target,
  Contact,
  MessageSquareText,
  Ticket,
  Server,
  ArrowRight
} from 'lucide-react';
import bundledAchievements from '../../data/content/achievements.json' with { type: 'json' };
import bundledPlacements from '../../data/content/placements.json' with { type: 'json' };
import bundledOutcomes from '../../data/content/outcomes.json' with { type: 'json' };
import bundledAlumni from '../../data/content/alumni.json' with { type: 'json' };
import { todayIso } from '../../../shared/notices.js';
import { fetchProposals, fetchContentCollections } from '../api';
import { routeApiError, formatDateTime } from '../portalUtils';
import { fetchContentReview, fetchFeedbackForms, fetchRegistrationSummary, fetchVersion } from './dashboardApi';
import {
  shortCommit,
  summarizeApprovals,
  summarizeEvidence,
  summarizeFeedback,
  summarizeRegistrations
} from './dashboardUtils';

const BUNDLED = {
  achievements: bundledAchievements,
  placements: bundledPlacements,
  outcomes: bundledOutcomes,
  alumni: bundledAlumni
};

const BUTTON_CLASS =
  'btn-print inline-flex items-center gap-1.5 px-3 py-2 rounded-[2px] border-2 border-[#111111] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
const CARD_CLASS = 'border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print p-3 sm:p-4 min-w-0 text-left';
const TILE_CLASS =
  'btn-print w-full text-left border-2 border-[#111111] rounded-[2px] bg-[#E6DED4] p-3 min-w-0 cursor-pointer';
const BIG = 'font-heading text-5xl font-bold leading-none';
const META = 'font-tech text-[11px] font-bold uppercase tracking-wider';

const CARDS = ['approvals', 'accuracy', 'evidence', 'feedback', 'registrations', 'version'];
const LOADING = Object.fromEntries(CARDS.map((id) => [id, { state: 'loading' }]));

// One loader per card. Each resolves to the card's value or throws.
function cardLoaders(token) {
  return {
    approvals: async () => summarizeApprovals((await fetchProposals(token))?.pending),
    accuracy: async () => {
      const { counts } = await fetchContentReview(token);
      return { unchecked: 0, confirmed: 0, flagged: 0, ...(counts || {}) };
    },
    evidence: async () => {
      const collections = await fetchContentCollections(token);
      if (!collections) throw new Error('Content is not available.');
      const pick = (key) => (Object.hasOwn(collections, key) ? collections[key] : BUNDLED[key]);
      return summarizeEvidence(
        { achievements: pick('achievements'), placements: pick('placements'), outcomes: pick('outcomes'), alumni: pick('alumni') },
        todayIso(new Date(), 'Asia/Kolkata')
      );
    },
    feedback: async () => summarizeFeedback((await fetchFeedbackForms(token))?.forms),
    registrations: async () => summarizeRegistrations((await fetchRegistrationSummary(token))?.events),
    version: async () => {
      const result = await fetchVersion(token);
      return { commit: shortCommit(result?.commit), startedAt: result?.startedAt || '' };
    }
  };
}

function NotAvailable() {
  return <span className="block text-xs text-[#111111]/70 mt-2">Not available yet.</span>;
}

function CardHeading({ icon: Icon, title, linked }) {
  return (
    <span className="flex items-center justify-between gap-2">
      <span className={`${META} inline-flex items-center gap-1.5`}>
        <Icon className="w-3.5 h-3.5" />
        <span>{title}</span>
      </span>
      {linked && <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
    </span>
  );
}

// A whole card that opens a section. Its body must not contain other buttons.
function LinkCard({ icon, title, card, onOpen, children }) {
  return (
    <button type="button" onClick={onOpen} className={`btn-print ${CARD_CLASS} cursor-pointer w-full`}>
      <CardHeading icon={icon} title={title} linked />
      {card.state === 'loading' && <span className={`block ${META} text-[#102D69] mt-2`}>Loading...</span>}
      {card.state === 'unavailable' && <NotAvailable />}
      {card.state === 'ready' && <span className="block mt-2 space-y-1">{children(card.value)}</span>}
    </button>
  );
}

export default function DashboardPanel({ token, onSessionExpired, onPasswordChangeRequired, onNavigate }) {
  const [cards, setCards] = useState(LOADING);
  const [round, setRound] = useState(0);

  const open = (section) => () => onNavigate?.(section);

  const load = useCallback(
    (isCancelled) => {
      let routed = false;
      for (const [id, loader] of Object.entries(cardLoaders(token))) {
        loader()
          .then((value) => {
            if (!isCancelled()) setCards((current) => ({ ...current, [id]: { state: 'ready', value } }));
          })
          .catch((err) => {
            if (isCancelled()) return;
            // An expired session goes to the sign-in screen once; anything else is "not available".
            if (!routed && routeApiError(err, { onSessionExpired, onPasswordChangeRequired })) {
              routed = true;
              return;
            }
            setCards((current) => ({ ...current, [id]: { state: 'unavailable' } }));
          });
      }
    },
    [token, onSessionExpired, onPasswordChangeRequired]
  );

  useEffect(() => {
    let cancelled = false;
    load(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [load, round]);

  function refresh() {
    setCards(LOADING);
    setRound((n) => n + 1);
  }

  const evidence = cards.evidence;
  const anyLoading = Object.values(cards).some((card) => card.state === 'loading');

  return (
    <section
      aria-labelledby="dashboard-title"
      className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print p-4 sm:p-5 space-y-5 min-w-0"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 font-tech text-[11px] font-bold uppercase tracking-widest px-2 py-0.5 bg-[#F5B700] border border-[#111111] rounded-[2px]">
            <LayoutDashboard className="w-3.5 h-3.5" />
            <span>DEPARTMENT AT A GLANCE</span>
          </div>
          <h2 id="dashboard-title" className="font-heading text-3xl font-bold uppercase tracking-tight leading-none mt-2">
            Dashboard
          </h2>
          <p className="text-xs text-[#111111]/75 mt-1">What waits for you, and how ready the NBA records are. Open a card to act on it.</p>
        </div>
        <button type="button" onClick={refresh} disabled={anyLoading} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      <div className="grid gap-3 sm:gap-4 md:grid-cols-2 xl:grid-cols-3 items-stretch">
        <LinkCard icon={Inbox} title="Waiting approvals" card={cards.approvals} onOpen={open('updates')}>
          {(value) => (
            <>
              <span className={`block ${BIG}`}>{value.count}</span>
              <span className={`block ${META} text-[#111111]/70`}>
                {value.count === 1 ? 'change waits for a decision' : 'changes wait for a decision'}
              </span>
              {value.latest.length > 0 && (
                <span className="block border-t-2 border-[#111111]/20 pt-1 mt-1 space-y-0.5">
                  {value.latest.map((p) => (
                    <span key={p.id || p.createdAt} className="block text-xs truncate">
                      {p.summary}
                      {p.by && <span className="text-[#111111]/60"> · {p.by}</span>}
                    </span>
                  ))}
                </span>
              )}
            </>
          )}
        </LinkCard>

        <LinkCard icon={ClipboardCheck} title="Accuracy check" card={cards.accuracy} onOpen={open('accuracy')}>
          {(value) => {
            const total = value.unchecked + value.confirmed + value.flagged;
            return (
              <>
                <span className={`block ${BIG}`}>{value.unchecked}</span>
                <span className={`block ${META} text-[#111111]/70`}>claims not checked</span>
                <span className="block text-xs">
                  <span className="font-semibold">{value.flagged}</span> flagged ·{' '}
                  <span className="font-semibold">{value.confirmed}</span> confirmed
                </span>
                {total > 0 && (
                  <span aria-hidden="true" className="flex h-2.5 border-2 border-[#111111] rounded-[2px] bg-[#DCD2C6] overflow-hidden mt-1">
                    <span className="bg-[#102D69]" style={{ width: `${(value.confirmed / total) * 100}%` }} />
                    <span className="bg-[#F5B700]" style={{ width: `${(value.flagged / total) * 100}%` }} />
                  </span>
                )}
              </>
            );
          }}
        </LinkCard>

        <LinkCard icon={MessageSquareText} title="Feedback" card={cards.feedback} onOpen={open('feedback')}>
          {(value) => (
            <>
              <span className={`block ${BIG}`}>{value.open}</span>
              <span className={`block ${META} text-[#111111]/70`}>{value.open === 1 ? 'form open now' : 'forms open now'}</span>
              <span className="block text-xs">
                <span className="font-semibold">{value.responses}</span> responses in all ·{' '}
                <span className="font-semibold">{value.upcoming}</span> upcoming ·{' '}
                <span className="font-semibold">{value.closed}</span> closed
              </span>
            </>
          )}
        </LinkCard>

        <div className={`${CARD_CLASS} md:col-span-2`}>
          <CardHeading icon={Trophy} title="NBA evidence" />
          {evidence.state === 'loading' && <p className={`${META} text-[#102D69] mt-2`}>Loading...</p>}
          {evidence.state === 'unavailable' && <NotAvailable />}
          {evidence.state === 'ready' && (
            <div className="grid gap-2 sm:grid-cols-2 mt-2">
              <button type="button" onClick={open('achievements')} className={TILE_CLASS}>
                <CardHeading icon={Trophy} title={`Achievements ${evidence.value.academicYear}`} linked />
                <span className={`block ${BIG} mt-1`}>{evidence.value.achievements.total}</span>
                <span className="block text-xs">
                  {evidence.value.achievements.faculty} faculty · {evidence.value.achievements.student} student
                </span>
              </button>
              <button type="button" onClick={open('placements')} className={TILE_CLASS}>
                <CardHeading icon={Briefcase} title="Placements" linked />
                <span className={`block ${BIG} mt-1`}>{evidence.value.placements.offers}</span>
                <span className="block text-xs">
                  placement offers · {evidence.value.placements.internships} internships ·{' '}
                  {evidence.value.placements.higherStudies} higher studies
                </span>
                <span className="block text-xs text-[#111111]/70 truncate">
                  {evidence.value.placements.years.length > 0
                    ? `Years: ${evidence.value.placements.years.join(', ')}`
                    : 'No years recorded yet'}
                </span>
              </button>
              <button type="button" onClick={open('outcomes')} className={TILE_CLASS}>
                <CardHeading icon={Target} title="Outcomes" linked />
                <span className="flex gap-4 mt-1">
                  {[
                    ['PEO', evidence.value.outcomes.peos],
                    ['PO', evidence.value.outcomes.pos],
                    ['PSO', evidence.value.outcomes.psos]
                  ].map(([label, count]) => (
                    <span key={label}>
                      <span className={`block ${BIG}`}>{count}</span>
                      <span className={`block ${META}`}>{label}s</span>
                    </span>
                  ))}
                </span>
              </button>
              <button type="button" onClick={open('alumni')} className={TILE_CLASS}>
                <CardHeading icon={Contact} title="Alumni" linked />
                <span className={`block ${BIG} mt-1`}>{evidence.value.alumni}</span>
                <span className="block text-xs">listed in the opt-in directory</span>
              </button>
            </div>
          )}
        </div>

        <LinkCard icon={Ticket} title="Registrations" card={cards.registrations} onOpen={open('registrations')}>
          {(value) => (
            <>
              <span className={`block ${BIG}`}>{value.registered}</span>
              <span className={`block ${META} text-[#111111]/70`}>registered</span>
              <span className="block text-xs">
                <span className="font-semibold">{value.attended}</span> attended across{' '}
                <span className="font-semibold">{value.events}</span> {value.events === 1 ? 'event' : 'events'}
              </span>
            </>
          )}
        </LinkCard>

        <div className={CARD_CLASS}>
          <CardHeading icon={Server} title="College PC" />
          {cards.version.state === 'loading' && <p className={`${META} text-[#102D69] mt-2`}>Loading...</p>}
          {cards.version.state === 'unavailable' && <NotAvailable />}
          {cards.version.state === 'ready' && (
            <div className="mt-2 space-y-1">
              <span className="block font-mono text-2xl font-bold">{cards.version.value.commit || 'unknown'}</span>
              <span className={`block ${META} text-[#111111]/70`}>version running</span>
              <span className="block text-xs">
                Running since {cards.version.value.startedAt ? formatDateTime(cards.version.value.startedAt) : 'unknown'}
              </span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

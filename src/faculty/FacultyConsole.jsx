import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Send,
  Paperclip,
  RefreshCw,
  RotateCcw,
  FileText,
  Image as ImageIcon,
  X,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldCheck,
  History as HistoryIcon,
  ListChecks,
  MessageSquare,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import {
  MAX_ATTACHMENT_BYTES,
  formatBytes,
  readFilesAsAttachments,
  canUserUndo,
  fetchProposals,
  sendChatMessage,
  decideProposal
} from './api';
import ProposalPreviewCard from './ProposalPreviewCard';

const STARTER_PROMPTS = [
  'Post a student notice: Internal Assessment 2 starts on Monday at 9:30 AM in Block A.',
  'Add an upcoming event: ASCII Tech Talk on Distributed Systems, Room 204, next Friday at 2:00 PM.',
  'Update 4th Sem Section A timetable: Friday 10:00 AM slot is Algorithms Lab.',
  'Add a course material link for BCS401 Module 3 Notes: https://drive.google.com/file/d/example/view'
];

function createWelcomeMessage(role) {
  return {
    id: 'welcome-msg',
    role: 'assistant',
    text:
      'Welcome to the PACE CSE Faculty Desk. Describe the website update you want to make (or attach a photo of a circular, timetable, or PDF up to 4 MB).\n\n' +
      (role === 'coordinator'
        ? '• Everything you draft waits for the HOD to approve before it is public.\n'
        : '• Notices, events, timetables, student projects, and course material links can be approved directly by you.\n' +
          '• Removals, faculty directory edits, course metadata, and college info require HOD approval.\n') +
      '• Note: Avoid sending student marks or confidential personal records.',
    proposal: null,
    attachments: [],
    createdAt: ''
  };
}

function formatDateTime(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function mergeProposalLists(pendingList, mineList) {
  const map = new Map();
  [...(pendingList || []), ...(mineList || [])].forEach((item) => {
    if (item?.id) {
      map.set(item.id, item);
    }
  });
  return map;
}

export default function FacultyConsole({
  token = '',
  user = null,
  onSessionExpired,
  onPasswordChangeRequired,
  onWorkspaceDenied
}) {
  // idle | loading | ready | denied | error
  const [workspaceStatus, setWorkspaceStatus] = useState(() => (token ? 'loading' : 'idle'));
  const [workspaceError, setWorkspaceError] = useState('');
  const [me, setMe] = useState(() => user);
  const [mine, setMine] = useState([]);
  const [pending, setPending] = useState([]);
  const [history, setHistory] = useState([]);

  const [messages, setMessages] = useState(() => [createWelcomeMessage(user?.role)]);
  const [draftText, setDraftText] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [attachError, setAttachError] = useState('');
  const [isSending, setIsSending] = useState(false);

  const [busyProposalId, setBusyProposalId] = useState('');
  const [busyAction, setBusyAction] = useState('');
  const [isUndoing, setIsUndoing] = useState(false);
  const [actionBanner, setActionBanner] = useState(null); // { type: 'success'|'error', text: string }
  const [activeTab, setActiveTab] = useState('chat'); // mobile: chat | queue | history
  const [expandedMineIds, setExpandedMineIds] = useState({});

  const fileInputRef = useRef(null);
  const chatEndRef = useRef(null);
  const tokenRef = useRef(token);
  const messageSeqRef = useRef(1);

  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  const handleSessionExpired = useCallback(
    (message) => {
      onSessionExpired?.(message || 'Your session expired. Please sign in again.');
    },
    [onSessionExpired]
  );

  // Promise chain: state is only set from callbacks, never synchronously in an effect.
  const loadWorkspace = useCallback(
    (activeToken) => {
      if (!activeToken) return Promise.resolve();

      return fetchProposals(activeToken).then(
        (data) => {
          if (tokenRef.current !== activeToken) return;
          setMe(user ? { ...(data.me || {}), ...user } : data.me || null);
          setMine(Array.isArray(data.mine) ? data.mine : []);
          setPending(Array.isArray(data.pending) ? data.pending : []);
          setHistory(Array.isArray(data.history) ? data.history : []);
          setWorkspaceError('');
          setWorkspaceStatus('ready');
        },
        (err) => {
          if (tokenRef.current !== activeToken) return;
          if (err.status === 401) {
            handleSessionExpired(err.message || 'Session expired. Please sign in again.');
            return;
          }
          if (err.status === 403) {
            if (err.code === 'PASSWORD_CHANGE_REQUIRED') {
              onPasswordChangeRequired?.();
              return;
            }
            const msg = err.message || 'Your account is not on the CSE faculty allowlist.';
            setWorkspaceStatus('denied');
            setWorkspaceError(msg);
            onWorkspaceDenied?.(msg);
            return;
          }
          const text = err.message || 'Could not load faculty workspace.';
          setWorkspaceError(text);
          // A failed refresh must not tear down a workspace that is already open.
          setWorkspaceStatus((prev) => (prev === 'ready' ? 'ready' : 'error'));
          setActionBanner({ type: 'error', text });
        }
      );
    },
    [handleSessionExpired, onPasswordChangeRequired, onWorkspaceDenied, user]
  );

  useEffect(() => {
    if (!token) return;
    loadWorkspace(token);
  }, [token, loadWorkspace]);

  useEffect(() => {
    if (workspaceStatus === 'ready' && messages.length > 1) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length, isSending, workspaceStatus]);

  const proposalsById = useMemo(
    () => mergeProposalLists(pending, mine),
    [pending, mine]
  );

  const pendingQueue = useMemo(() => {
    const combined = [];
    const seen = new Set();
    [...pending, ...mine].forEach((item) => {
      if (item?.id && item.status === 'pending' && !seen.has(item.id)) {
        seen.add(item.id);
        combined.push(item);
      }
    });
    return combined;
  }, [pending, mine]);

  const pastMine = useMemo(() => {
    return mine.filter((item) => item?.status && item.status !== 'pending');
  }, [mine]);

  const sortedHistory = useMemo(() => {
    return [...history].sort((a, b) => (Number(b?.version) || 0) - (Number(a?.version) || 0));
  }, [history]);

  const allKnownProposals = useMemo(
    () => Array.from(proposalsById.values()),
    [proposalsById]
  );

  const totalAttachmentBytes = useMemo(
    () => attachments.reduce((sum, item) => sum + (item.size || 0), 0),
    [attachments]
  );

  const effectiveMe = useMemo(
    () => (user ? { ...(me || {}), ...user } : me),
    [me, user]
  );

  const signedInUserFallback = useMemo(() => {
    return effectiveMe?.username || '';
  }, [effectiveMe]);

  async function addFiles(fileList) {
    setAttachError('');
    try {
      const { added, error } = await readFilesAsAttachments(fileList, attachments);
      if (error) {
        setAttachError(error);
        return;
      }
      if (added.length > 0) {
        setAttachments((prev) => [...prev, ...added]);
      }
    } catch (err) {
      setAttachError(err.message || 'Failed to attach file.');
    }
  }

  function handleFileInputChange(e) {
    if (e.target.files?.length) {
      addFiles(e.target.files);
    }
    e.target.value = '';
  }

  function handleRemoveAttachment(localId) {
    setAttachError('');
    setAttachments((prev) => prev.filter((item) => item.localId !== localId));
  }

  function appendChatMessage(msg) {
    messageSeqRef.current += 1;
    setMessages((prev) => [
      ...prev,
      {
        id: `msg-${Date.now()}-${messageSeqRef.current}`,
        createdAt: new Date().toISOString(),
        ...msg
      }
    ]);
  }

  async function handleSend(e) {
    if (e) e.preventDefault();
    const trimmed = draftText.trim();
    if (isSending || (!trimmed && attachments.length === 0)) return;

    const currentToken = tokenRef.current;
    if (!currentToken) {
      handleSessionExpired('Please sign in first.');
      return;
    }

    const outgoingText =
      trimmed || 'Please process the attached file(s) and propose the website update.';
    const outgoingAttachments = attachments;

    setDraftText('');
    setAttachments([]);
    setAttachError('');
    setActionBanner(null);

    appendChatMessage({
      role: 'user',
      text: trimmed || `Sent ${outgoingAttachments.length} attachment${outgoingAttachments.length === 1 ? '' : 's'}`,
      attachments: outgoingAttachments.map(({ localId, name, mimeType, size }) => ({
        localId,
        name,
        mimeType,
        size
      }))
    });

    setIsSending(true);
    try {
      const result = await sendChatMessage(currentToken, {
        text: outgoingText,
        attachments: outgoingAttachments
      });

      if (tokenRef.current !== currentToken) return;

      appendChatMessage({
        role: 'assistant',
        text: result.reply || 'Done.',
        proposal: result.proposal || null
      });

      await loadWorkspace(currentToken);
    } catch (err) {
      if (tokenRef.current !== currentToken) return;
      // Put the unsent request back so it can be retried.
      setDraftText((prev) => prev || trimmed);
      setAttachments((prev) => (prev.length ? prev : outgoingAttachments));
      if (err.status === 401) {
        handleSessionExpired(err.message || 'Session expired. Please sign in again.');
        return;
      }
      if (err.status === 403) {
        if (err.code === 'PASSWORD_CHANGE_REQUIRED') {
          onPasswordChangeRequired?.();
          return;
        }
        const msg = err.message || 'Not permitted.';
        setWorkspaceStatus('denied');
        setWorkspaceError(msg);
        onWorkspaceDenied?.(msg);
        return;
      }
      appendChatMessage({
        role: 'error',
        text: err.message || 'Failed to send message to the faculty assistant.'
      });
    } finally {
      setIsSending(false);
    }
  }

  function handleComposerKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent?.isComposing) {
      e.preventDefault();
      handleSend();
    }
  }

  function handleComposerPaste(e) {
    const pastedFiles = e.clipboardData?.files;
    if (pastedFiles && pastedFiles.length > 0) {
      e.preventDefault();
      addFiles(pastedFiles);
    }
  }

  async function handleDecide(action, proposal) {
    if (!proposal?.id || busyProposalId || isUndoing) return;
    const currentToken = tokenRef.current;
    if (!currentToken) {
      handleSessionExpired('Session expired. Please sign in again.');
      return;
    }

    setBusyProposalId(proposal.id);
    setBusyAction(action);
    setActionBanner(null);

    try {
      const result = await decideProposal(currentToken, { action, id: proposal.id });
      if (tokenRef.current !== currentToken) return;

      if (!result.ok) {
        setActionBanner({
          type: 'error',
          text: result.error || `Could not ${action} proposal.`
        });
        return;
      }

      const updatedStatus =
        result.proposal?.status || (action === 'approve' ? 'published' : 'rejected');

      setMessages((prev) =>
        prev.map((m) =>
          m.proposal?.id === proposal.id
            ? {
                ...m,
                proposal: result.proposal || { ...m.proposal, status: updatedStatus }
              }
            : m
        )
      );

      const bannerText =
        action === 'approve'
          ? `Approved and published${result.version ? ` as v${result.version}` : ''}: ${proposal.summary || proposal.id}`
          : `Rejected proposal: ${proposal.summary || proposal.id}`;

      setActionBanner({ type: 'success', text: bannerText });
      await loadWorkspace(currentToken);
    } catch (err) {
      if (tokenRef.current !== currentToken) return;
      if (err.status === 401) {
        handleSessionExpired(err.message || 'Session expired. Please sign in again.');
        return;
      }
      if (err.status === 403 && err.code === 'PASSWORD_CHANGE_REQUIRED') {
        onPasswordChangeRequired?.();
        return;
      }
      setActionBanner({
        type: 'error',
        text: err.message || `Failed to ${action} proposal.`
      });
    } finally {
      setBusyProposalId('');
      setBusyAction('');
    }
  }

  async function handleUndo() {
    if (isUndoing || busyProposalId) return;
    const currentToken = tokenRef.current;
    if (!currentToken) {
      handleSessionExpired('Session expired. Please sign in again.');
      return;
    }

    setIsUndoing(true);
    setActionBanner(null);

    try {
      const result = await decideProposal(currentToken, { action: 'undo' });
      if (tokenRef.current !== currentToken) return;

      if (!result.ok) {
        setActionBanner({
          type: 'error',
          text: result.error || 'Could not undo the latest published version.'
        });
        return;
      }

      setActionBanner({
        type: 'success',
        text: `Reverted latest update${result.version ? ` (now at v${result.version})` : ''}.`
      });
      await loadWorkspace(currentToken);
    } catch (err) {
      if (tokenRef.current !== currentToken) return;
      if (err.status === 401) {
        handleSessionExpired(err.message || 'Session expired. Please sign in again.');
        return;
      }
      if (err.status === 403 && err.code === 'PASSWORD_CHANGE_REQUIRED') {
        onPasswordChangeRequired?.();
        return;
      }
      setActionBanner({
        type: 'error',
        text: err.message || 'Undo request failed.'
      });
    } finally {
      setIsUndoing(false);
    }
  }

  function toggleMineExpanded(id) {
    setExpandedMineIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <div className="flex-1 w-full flex flex-col gap-3 min-w-0 min-h-0">
      {/* Access Denied (403) or Loading / Workspace Error states */}
      {workspaceStatus === 'loading' && (
        <div className="flex-1 flex items-center justify-center p-4">
          <div className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print px-6 py-5 text-center space-y-2">
            <p className="font-tech text-sm font-bold uppercase tracking-widest text-[#102D69]">
              LOADING UPDATES WORKSPACE...
            </p>
            <p className="font-mono text-xs text-[#111111]/70">
              Checking credentials and loading proposals
            </p>
          </div>
        </div>
      )}

      {workspaceStatus === 'denied' && (
        <div className="flex-1 flex items-center justify-center p-4">
          <section className="w-full max-w-lg border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print p-5 sm:p-7 space-y-4">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] bg-[#991B1B] text-[#F6F2EB] border-2 border-[#111111] font-tech text-xs font-bold uppercase tracking-wider">
              <AlertTriangle className="w-4 h-4" />
              <span>ACCESS DENIED (403)</span>
            </div>
            <h2 className="font-heading text-3xl font-bold uppercase tracking-tight leading-none">
              UPDATES WORKSPACE UNAVAILABLE
            </h2>
            <p className="text-sm text-[#111111] break-words">{workspaceError}</p>
            {signedInUserFallback && (
              <p className="font-mono text-xs px-2.5 py-2 bg-[#E6DED4] border border-[#111111] rounded-[2px] break-all">
                Signed in as: {signedInUserFallback}
              </p>
            )}
          </section>
        </div>
      )}

      {workspaceStatus === 'error' && (
        <div className="flex-1 flex items-center justify-center p-4">
          <section className="w-full max-w-lg border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print p-5 sm:p-7 space-y-4">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] bg-[#F5B700] border-2 border-[#111111] font-tech text-xs font-bold uppercase tracking-wider">
              <AlertTriangle className="w-4 h-4" />
              <span>CONNECTION ERROR</span>
            </div>
            <h2 className="font-heading text-3xl font-bold uppercase tracking-tight leading-none">
              COULD NOT LOAD FACULTY WORKSPACE
            </h2>
            <p className="text-sm text-[#991B1B] break-words">{workspaceError}</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setWorkspaceStatus('loading');
                  loadWorkspace(token);
                }}
                className="btn-print inline-flex items-center gap-1.5 px-4 py-2 rounded-[2px] bg-[#102D69] text-[#F6F2EB] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>RETRY</span>
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Main Authenticated Faculty Console */}
      {workspaceStatus === 'ready' && (
        <div className="flex-1 w-full flex flex-col gap-3 min-w-0 min-h-0">
          {actionBanner && (
            <div
              role="status"
              className={`border-2 border-[#111111] rounded-[2px] shadow-print-sm px-3 py-2 flex items-start justify-between gap-2 text-xs sm:text-sm ${
                actionBanner.type === 'error'
                  ? 'bg-[#FEF2F2] text-[#991B1B]'
                  : 'bg-[#F0FDF4] text-[#166534]'
              }`}
            >
              <div className="flex items-start gap-2 min-w-0">
                {actionBanner.type === 'error' ? (
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span className="font-medium break-words">{actionBanner.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setActionBanner(null)}
                aria-label="Dismiss notification"
                className="p-0.5 hover:bg-[#111111]/10 rounded-[2px] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Mobile / Tablet tab switcher */}
          <div className="grid grid-cols-3 gap-2 lg:hidden">
            <button
              type="button"
              onClick={() => setActiveTab('chat')}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-[2px] border-2 border-[#111111] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer ${
                activeTab === 'chat'
                  ? 'bg-[#102D69] text-[#F6F2EB] shadow-print-sm'
                  : 'bg-[#F6F2EB] text-[#111111]'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5 shrink-0" />
              <span>CHAT</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('queue')}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-[2px] border-2 border-[#111111] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer ${
                activeTab === 'queue'
                  ? 'bg-[#102D69] text-[#F6F2EB] shadow-print-sm'
                  : 'bg-[#F6F2EB] text-[#111111]'
              }`}
            >
              <ListChecks className="w-3.5 h-3.5 shrink-0" />
              <span>QUEUE ({pendingQueue.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-[2px] border-2 border-[#111111] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer ${
                activeTab === 'history'
                  ? 'bg-[#102D69] text-[#F6F2EB] shadow-print-sm'
                  : 'bg-[#F6F2EB] text-[#111111]'
              }`}
            >
              <HistoryIcon className="w-3.5 h-3.5 shrink-0" />
              <span>HIST ({sortedHistory.length})</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start flex-1">
            {/* LEFT: Chat Thread + Composer */}
            <section
              className={`lg:col-span-7 border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print flex-col min-w-0 ${
                activeTab === 'chat' ? 'flex' : 'hidden lg:flex'
              }`}
            >
              <div className="px-3 sm:px-4 py-2.5 bg-[#DCD2C6] border-b-2 border-[#111111] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <MessageSquare className="w-4 h-4 text-[#102D69] shrink-0" />
                  <h2 className="font-tech text-xs sm:text-sm font-bold uppercase tracking-wider truncate">
                    CONTENT UPDATE ASSISTANT
                  </h2>
                </div>
                <span className="font-mono text-[11px] text-[#111111]/75 shrink-0">
                  IMG / PDF ≤ 4 MB
                </span>
              </div>

              {/* Chat Thread */}
              <div className="p-3 sm:p-4 space-y-3.5 max-h-[58vh] lg:max-h-[60vh] overflow-y-auto min-w-0 bg-[#E6DED4]/50">
                {messages.map((msg) => {
                  const syncedProposal = msg.proposal?.id
                    ? proposalsById.get(msg.proposal.id) || msg.proposal
                    : msg.proposal;

                  if (msg.role === 'user') {
                    return (
                      <div key={msg.id} className="flex justify-end">
                        <div className="max-w-[92%] sm:max-w-[85%] border-2 border-[#111111] rounded-[2px] bg-[#102D69] text-[#F6F2EB] shadow-print-sm p-3 space-y-2 min-w-0">
                          <p className="text-sm whitespace-pre-wrap break-words">{msg.text}</p>
                          {Array.isArray(msg.attachments) && msg.attachments.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {msg.attachments.map((att) => (
                                <span
                                  key={att.localId || att.name}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[2px] bg-[#F6F2EB] text-[#111111] border border-[#111111] font-mono text-[11px] max-w-full"
                                >
                                  {att.mimeType === 'application/pdf' ? (
                                    <FileText className="w-3 h-3 text-[#991B1B] shrink-0" />
                                  ) : (
                                    <ImageIcon className="w-3 h-3 text-[#102D69] shrink-0" />
                                  )}
                                  <span className="truncate max-w-[160px]">{att.name}</span>
                                  <span className="text-[#111111]/65 shrink-0">
                                    ({formatBytes(att.size)})
                                  </span>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  }

                  if (msg.role === 'error') {
                    return (
                      <div key={msg.id} className="flex justify-start">
                        <div className="max-w-full sm:max-w-[92%] border-2 border-[#111111] rounded-[2px] bg-[#FEF2F2] text-[#991B1B] shadow-print-sm p-3 flex items-start gap-2 min-w-0">
                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                          <p className="text-sm whitespace-pre-wrap break-words">{msg.text}</p>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div key={msg.id} className="flex justify-start">
                      <div className="w-full max-w-full sm:max-w-[95%] border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print-sm p-3 sm:p-3.5 space-y-3 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-tech text-[11px] font-bold uppercase tracking-widest text-[#102D69]">
                            PA-CSE AGENT
                          </span>
                          {msg.createdAt && (
                            <span className="font-mono text-[10px] text-[#111111]/60">
                              {formatDateTime(msg.createdAt)}
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-[#111111] whitespace-pre-wrap break-words leading-relaxed">
                          {msg.text}
                        </p>
                        {syncedProposal && (
                          <ProposalPreviewCard
                            proposal={syncedProposal}
                            me={effectiveMe}
                            onDecide={handleDecide}
                            busyAction={
                              busyProposalId === syncedProposal.id ? busyAction : ''
                            }
                            compactMessage
                          />
                        )}
                      </div>
                    </div>
                  );
                })}

                {isSending && (
                  <div className="flex justify-start">
                    <div className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print-sm px-3.5 py-2.5 flex items-center gap-2">
                      <RefreshCw className="w-4 h-4 text-[#102D69] animate-spin shrink-0" />
                      <span className="font-tech text-xs font-bold uppercase tracking-wider text-[#102D69]">
                        DRAFTING PROPOSAL &amp; DIFF...
                      </span>
                    </div>
                  </div>
                )}

                <div ref={chatEndRef} />
              </div>

              {/* Starter Prompts */}
              {messages.length <= 1 && (
                <div className="px-3 sm:px-4 py-2 border-t-2 border-[#111111] bg-[#E6DED4]">
                  <p className="font-tech text-[10px] font-bold uppercase tracking-widest text-[#111111]/70 mb-1.5">
                    SAMPLE REQUESTS (CLICK TO FILL)
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {STARTER_PROMPTS.map((sample) => (
                      <button
                        key={sample}
                        type="button"
                        onClick={() => setDraftText(sample)}
                        className="text-left px-2 py-1 rounded-[2px] bg-[#F6F2EB] hover:bg-[#F5B700] border border-[#111111] text-[11px] font-medium text-[#111111] transition-colors cursor-pointer max-w-full truncate"
                      >
                        {sample}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Composer */}
              <form
                onSubmit={handleSend}
                className="p-3 sm:p-4 border-t-2 border-[#111111] bg-[#F6F2EB] space-y-2.5"
              >
                {attachError && (
                  <div className="px-2.5 py-2 border-2 border-[#111111] rounded-[2px] bg-[#FEF2F2] text-xs text-[#991B1B] font-medium flex items-start justify-between gap-2">
                    <span className="break-words">{attachError}</span>
                    <button
                      type="button"
                      onClick={() => setAttachError('')}
                      aria-label="Clear attachment error"
                      className="cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {attachments.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap gap-1.5">
                      {attachments.map((att) => (
                        <div
                          key={att.localId}
                          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-[2px] bg-[#E6DED4] border border-[#111111] text-xs font-mono max-w-full"
                        >
                          {att.mimeType === 'application/pdf' ? (
                            <FileText className="w-3.5 h-3.5 text-[#991B1B] shrink-0" />
                          ) : (
                            <ImageIcon className="w-3.5 h-3.5 text-[#102D69] shrink-0" />
                          )}
                          <span className="truncate max-w-[150px] sm:max-w-[200px]">
                            {att.name}
                          </span>
                          <span className="text-[11px] text-[#111111]/70 shrink-0">
                            {formatBytes(att.size)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveAttachment(att.localId)}
                            aria-label={`Remove ${att.name}`}
                            className="p-0.5 hover:bg-[#111111]/10 rounded-[2px] cursor-pointer shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                    <p className="font-mono text-[11px] text-[#111111]/75">
                      Attached total: {formatBytes(totalAttachmentBytes)} /{' '}
                      {formatBytes(MAX_ATTACHMENT_BYTES)}
                    </p>
                  </div>
                )}

                <label htmlFor="faculty-chat-input" className="sr-only">
                  Describe your website update
                </label>
                <textarea
                  id="faculty-chat-input"
                  rows={3}
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  onKeyDown={handleComposerKeyDown}
                  onPaste={handleComposerPaste}
                  disabled={isSending}
                  placeholder="Describe the update to post (e.g., new notice, event, timetable change, or attach a circular image/PDF)..."
                  className="w-full px-3 py-2 border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] text-sm text-[#111111] placeholder:text-[#111111]/45 focus:outline-none focus:ring-2 focus:ring-[#102D69] resize-y min-h-[76px]"
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/heic,image/heif,application/pdf,.pdf"
                      multiple
                      onChange={handleFileInputChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={isSending}
                      onClick={() => fileInputRef.current?.click()}
                      className="btn-print inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] bg-[#E6DED4] hover:bg-[#DCD2C6] disabled:opacity-60 font-tech text-xs font-bold uppercase tracking-wider text-[#111111] cursor-pointer"
                    >
                      <Paperclip className="w-3.5 h-3.5 text-[#102D69]" />
                      <span>ATTACH IMAGE / PDF</span>
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={isSending || (!draftText.trim() && attachments.length === 0)}
                    className="btn-print inline-flex items-center gap-1.5 px-4 py-1.5 rounded-[2px] bg-[#102D69] hover:bg-[#163A96] disabled:opacity-50 disabled:cursor-not-allowed font-tech text-xs font-bold uppercase tracking-wider text-[#F6F2EB] cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{isSending ? 'SENDING...' : 'PROPOSE UPDATE'}</span>
                  </button>
                </div>
              </form>
            </section>

            {/* RIGHT: Queue & History Panels */}
            <aside
              className={`lg:col-span-5 flex-col gap-3 min-w-0 ${
                activeTab === 'chat' ? 'hidden lg:flex' : 'flex'
              }`}
            >
              {/* Desktop right-rail tab bar + refresh */}
              <div className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print p-2 flex items-center justify-between gap-2">
                <div className="hidden lg:flex items-center gap-1.5 flex-1">
                  <button
                    type="button"
                    onClick={() => setActiveTab('queue')}
                    className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-[2px] border-2 border-[#111111] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer ${
                      activeTab !== 'history'
                        ? 'bg-[#102D69] text-[#F6F2EB]'
                        : 'bg-[#E6DED4] text-[#111111] hover:bg-[#DCD2C6]'
                    }`}
                  >
                    <ListChecks className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {effectiveMe?.role === 'hod' ? 'HOD QUEUE' : 'QUEUE'} ({pendingQueue.length})
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('history')}
                    className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-[2px] border-2 border-[#111111] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer ${
                      activeTab === 'history'
                        ? 'bg-[#102D69] text-[#F6F2EB]'
                        : 'bg-[#E6DED4] text-[#111111] hover:bg-[#DCD2C6]'
                    }`}
                  >
                    <HistoryIcon className="w-3.5 h-3.5 shrink-0" />
                    <span>HISTORY ({sortedHistory.length})</span>
                  </button>
                </div>

                <div className="flex lg:hidden items-center gap-2 font-tech text-xs font-bold uppercase tracking-wider px-1">
                  {activeTab === 'history' ? (
                    <span>PUBLISHED HISTORY ({sortedHistory.length})</span>
                  ) : (
                    <span>
                      {effectiveMe?.role === 'hod' ? 'HOD APPROVAL QUEUE' : 'PENDING PROPOSALS'} (
                      {pendingQueue.length})
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => loadWorkspace(token)}
                  title="Refresh proposals and history"
                  className="btn-print inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[2px] bg-[#E6DED4] hover:bg-[#DCD2C6] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">REFRESH</span>
                </button>
              </div>

              {/* QUEUE VIEW */}
              {activeTab !== 'history' && (
                <div className="space-y-3 min-w-0">
                  <div className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print p-3 sm:p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2 pb-2 border-b-2 border-[#111111]">
                      <div className="flex items-center gap-2 min-w-0">
                        <ShieldCheck className="w-4 h-4 text-[#102D69] shrink-0" />
                        <h2 className="font-tech text-xs sm:text-sm font-bold uppercase tracking-wider truncate">
                          {effectiveMe?.role === 'hod'
                            ? 'HOD PENDING APPROVAL QUEUE'
                            : 'MY PENDING PROPOSALS'}
                        </h2>
                      </div>
                      <span className="font-mono text-xs font-bold px-1.5 py-0.5 bg-[#F5B700] border border-[#111111] rounded-[2px]">
                        {pendingQueue.length}
                      </span>
                    </div>

                    {pendingQueue.length === 0 ? (
                      <div className="p-3 border border-dashed border-[#111111] rounded-[2px] bg-[#E6DED4]/60 text-xs text-[#111111]/75">
                        No pending proposals waiting right now. Send a request in chat to draft a
                        change.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {pendingQueue.map((proposal) => (
                          <ProposalPreviewCard
                            key={proposal.id}
                            proposal={proposal}
                            me={effectiveMe}
                            onDecide={handleDecide}
                            busyAction={
                              busyProposalId === proposal.id ? busyAction : ''
                            }
                          />
                        ))}
                      </div>
                    )}
                  </div>

                  {pastMine.length > 0 && (
                    <div className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print p-3 sm:p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#111111]/30">
                        <h3 className="font-tech text-xs font-bold uppercase tracking-wider text-[#111111]">
                          MY RECENT SUBMISSIONS
                        </h3>
                        <span className="font-mono text-[11px] text-[#111111]/70">
                          {pastMine.length}
                        </span>
                      </div>

                      <div className="space-y-2">
                        {pastMine.map((item) => {
                          const isExpanded = Boolean(expandedMineIds[item.id]);
                          return (
                            <div
                              key={item.id}
                              className="border border-[#111111] rounded-[2px] bg-[#E6DED4] p-2.5 space-y-2"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5 mb-1">
                                    <span
                                      className={`font-tech text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 border border-[#111111] rounded-[2px] ${
                                        item.status === 'published'
                                          ? 'bg-[#166534] text-[#F6F2EB]'
                                          : 'bg-[#991B1B] text-[#F6F2EB]'
                                      }`}
                                    >
                                      {item.status}
                                    </span>
                                    <span className="font-mono text-[10px] text-[#111111]/70">
                                      {formatDateTime(item.createdAt)}
                                    </span>
                                  </div>
                                  <p className="text-xs font-semibold text-[#111111] break-words">
                                    {item.summary || item.message}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => toggleMineExpanded(item.id)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-[2px] bg-[#F6F2EB] border border-[#111111] font-tech text-[10px] font-bold uppercase tracking-wider shrink-0 cursor-pointer"
                                >
                                  {isExpanded ? (
                                    <>
                                      <ChevronUp className="w-3 h-3" />
                                      <span>HIDE</span>
                                    </>
                                  ) : (
                                    <>
                                      <ChevronDown className="w-3 h-3" />
                                      <span>DIFF</span>
                                    </>
                                  )}
                                </button>
                              </div>

                              {isExpanded && (
                                <ProposalPreviewCard
                                  proposal={item}
                                  me={effectiveMe}
                                  onDecide={handleDecide}
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* HISTORY VIEW */}
              {activeTab === 'history' && (
                <div className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print p-3 sm:p-4 space-y-3 min-w-0">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b-2 border-[#111111]">
                    <div className="flex items-center gap-2 min-w-0">
                      <HistoryIcon className="w-4 h-4 text-[#102D69] shrink-0" />
                      <h2 className="font-tech text-xs sm:text-sm font-bold uppercase tracking-wider truncate">
                        PUBLISHED VERSION LOG
                      </h2>
                    </div>
                    <span className="font-mono text-xs font-bold px-1.5 py-0.5 bg-[#DCD2C6] border border-[#111111] rounded-[2px]">
                      {sortedHistory.length}
                    </span>
                  </div>

                  {sortedHistory.length === 0 ? (
                    <div className="p-3 border border-dashed border-[#111111] rounded-[2px] bg-[#E6DED4]/60 text-xs text-[#111111]/75">
                      No published versions yet. Approved updates will appear here with versioned
                      undo.
                    </div>
                  ) : (
                    <ol className="space-y-2.5">
                      {sortedHistory.map((entry, idx) => {
                        const isLatest = idx === 0;
                        const allowUndo =
                          isLatest && canUserUndo(effectiveMe, entry, allKnownProposals);

                        return (
                          <li
                            key={`${entry.version}-${entry.proposalId || idx}`}
                            className="border-2 border-[#111111] rounded-[2px] bg-[#E6DED4] p-3 space-y-2 min-w-0"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono text-xs font-bold px-1.5 py-0.5 bg-[#102D69] text-[#F6F2EB] border border-[#111111] rounded-[2px]">
                                  v{entry.version}
                                </span>
                                {isLatest && (
                                  <span className="font-tech text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 bg-[#F5B700] text-[#111111] border border-[#111111] rounded-[2px]">
                                    LIVE
                                  </span>
                                )}
                              </div>
                              {entry.at && (
                                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#111111]/70">
                                  <Clock className="w-3 h-3" />
                                  <span>{formatDateTime(entry.at)}</span>
                                </span>
                              )}
                            </div>

                            <p className="text-sm font-semibold text-[#111111] break-words">
                              {entry.summary || 'Published content update'}
                            </p>

                            <div className="font-mono text-[11px] text-[#111111]/75 space-y-0.5 break-all">
                              <div>
                                Proposed by: {entry.by?.name || entry.by?.username || 'Unknown'}
                              </div>
                              <div>
                                Approved by:{' '}
                                {entry.approvedBy?.name || entry.approvedBy?.username || 'Unknown'}
                              </div>
                            </div>

                            {allowUndo && (
                              <div className="pt-1.5 border-t border-[#111111]/25">
                                <button
                                  type="button"
                                  disabled={isUndoing || Boolean(busyProposalId)}
                                  onClick={handleUndo}
                                  className="btn-print inline-flex items-center gap-1.5 px-3 py-1 rounded-[2px] bg-[#F6F2EB] hover:bg-[#FEE2E2] disabled:opacity-60 text-[#991B1B] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  <span>{isUndoing ? 'UNDOING...' : 'UNDO'}</span>
                                </button>
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </div>
              )}
            </aside>
          </div>
        </div>
      )}
    </div>
  );
}

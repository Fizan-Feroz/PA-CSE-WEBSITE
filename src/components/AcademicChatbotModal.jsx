import React, { useState, useEffect, useRef } from 'react';
import { 
  X, Send, Bot, User, Sparkles, BookOpen, Code, FileText, 
  HelpCircle, Server, CheckCircle2, Copy, Check, RotateCcw,
  CornerDownLeft, Plus, Trash2, PanelLeft, MessageSquare
} from 'lucide-react';
import { CHATBOT_MODES, generateAcademicResponse, resolveTutorCourse } from '../utils/academicRagEngine';
import { code2025For } from '../data/vtuSchemes';
import { useDepartmentData } from '../context/DepartmentContextCore';
import { SUBJECT_CORPUS } from '../data/academicCorpus';
import { renderInlineMarkdown } from '../utils/inlineMarkdown';

const SAMPLE_PROMPTS = [
  { label: "Dijkstra 8M Exam Trace", query: "Explain Dijkstra's algorithm for 8 marks with an example and derive its time complexity." },
  { label: "Master Theorem Cases", query: "State Master Theorem for divide-and-conquer recurrences with examples." },
  { label: "Banker's Algorithm", query: "Explain Banker's Algorithm for deadlock avoidance with safety and resource-request algorithms." },
  { label: "POSIX Process C Lab", query: "Show the C lab code for process creation using fork(), exec(), and wait()." },
  { label: "3NF vs BCNF", query: "Compare 3NF and BCNF with examples and discuss dependency preservation." },
  { label: "Backpropagation ML Derivation", query: "Derive the backpropagation weight update rule for output units using sigmoid." }
];

const INITIAL_MESSAGES = [
  {
    id: 'welcome',
    sender: 'bot',
    text: `## 🎓 Welcome to PACE CSE Academic Knowledge Assistant
**Department of Computer Science & Engineering · P.A. College of Engineering (PACE) Mangaluru**

I search the department's indexed **VTU syllabus notes, reference material and lab exercises** and answer with source references.

### What would you like to explore today?
- **VTU Exam Prep**: Ask for any topic with marks weightage (e.g. *"Explain Dijkstra for 8 marks"*).
- **Lab Code**: Request complete runnable programs (e.g. *"Show producer-consumer semaphore code in C"*).
- **Theory & Proofs**: Inquire about Master Theorem, Normalization, or Backpropagation.`,
    intent: 'syllabus',
    citations: [
      { title: 'VTU B.E. CSE Schemes 2022 & 2025', source: 'VTU Belagavi', courseCode: 'VTU', confidence: 100 }
    ],
    timestamp: ''
  }
];

const STORAGE_KEY = 'pace_cse_ai_conversations_v1';
const MAX_SAVED_CHATS = 30;
let messageCounter = 0;

function createChatMessage(sender, text, extra = {}) {
  const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  messageCounter += 1;
  return { id: `${sender}-${Date.now()}-${messageCounter}`, sender, text, timestamp: time, ...extra };
}

function createNewConversation(course = 'ALL', mode = 'all', usn = '') {
  return {
    id: `conv-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: 'New Chat',
    course,
    mode,
    usn,
    updatedAt: Date.now(),
    messages: INITIAL_MESSAGES
  };
}

function loadSavedConversations(defaultCourseCode) {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Ignore storage errors (private mode / quota)
  }
  return [createNewConversation(defaultCourseCode)];
}

function saveConversations(list) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, MAX_SAVED_CHATS)));
  } catch {
    // Ignore storage quota errors
  }
}

function formatShortTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export default function AcademicChatbotModal({ isOpen, onClose, defaultCourse = 'ALL', studentProfile = null }) {
  const { curriculum: courses } = useDepartmentData();
  const initialCourse = resolveTutorCourse(defaultCourse);
  const activeUsn = studentProfile?.usn || '';
  const [conversations, setConversations] = useState(() => loadSavedConversations(initialCourse));
  const [activeConvId, setActiveConvId] = useState(() => {
    const initial = loadSavedConversations(initialCourse);
    return initial[0]?.id;
  });
  const [isSidebarOpen, setIsSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [selectedCourse, setSelectedCourse] = useState(initialCourse);
  const focusTimerRef = useRef(null);
  const copyTimerRef = useRef(null);

  const courseOptions = React.useMemo(() => {
    const seen = new Set();
    const list = [];
    SUBJECT_CORPUS.forEach((c) => {
      if (!seen.has(c.courseCode)) {
        seen.add(c.courseCode);
        list.push({ code: c.courseCode, label: `${c.shortTitle.match(/\((\w+)\)/)?.[1] || c.shortTitle} · ${[c.courseCode, code2025For(c.courseCode)].filter(Boolean).join(' / ')}`, title: c.title });
      }
    });
    courses.forEach((c) => {
      if (c?.code && !seen.has(c.code)) {
        seen.add(c.code);
        list.push({ code: c.code, label: c.code, title: c.title });
      }
    });
    return list;
  }, [courses]);
  const [activeMode, setActiveMode] = useState('all');
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [copiedIndex, setCopiedIndex] = useState(null);
  const [showConfig, setShowConfig] = useState(false);
  const [useLocalLLM, setUseLocalLLM] = useState(false);
  const [localLLMUrl, setLocalLLMUrl] = useState('http://localhost:11434/api/generate');
  const [localLLMModel, setLocalLLMModel] = useState('qwen2.5:14b');

  const activeConversation = conversations.find((c) => c.id === activeConvId) || conversations[0];
  const messages = activeConversation?.messages || INITIAL_MESSAGES;

  useEffect(() => {
    saveConversations(conversations);
  }, [conversations]);

  function updateActiveMessages(updater, titleCandidate = null) {
    setConversations((prev) => {
      const targetId = activeConversation?.id || prev[0]?.id;
      const updated = prev.map((conv) => {
        if (conv.id !== targetId) return conv;
        const nextMsgs = typeof updater === 'function' ? updater(conv.messages) : updater;
        const nextTitle =
          conv.title === 'New Chat' && titleCandidate
            ? titleCandidate.slice(0, 44) + (titleCandidate.length > 44 ? '…' : '')
            : conv.title;
        return {
          ...conv,
          title: nextTitle,
          course: selectedCourse,
          mode: activeMode,
          usn: activeUsn || conv.usn || '',
          updatedAt: Date.now(),
          messages: nextMsgs
        };
      });
      return [...updated].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    });
  }

  function handleNewChat() {
    const fresh = createNewConversation(selectedCourse, activeMode, activeUsn);
    setConversations((prev) => [fresh, ...prev].slice(0, MAX_SAVED_CHATS));
    setActiveConvId(fresh.id);
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setIsSidebarOpen(false);
    }
    window.setTimeout(() => inputRef.current?.focus(), 60);
  }

  function handleSelectConversation(conv) {
    setActiveConvId(conv.id);
    if (conv.course) setSelectedCourse(conv.course);
    if (conv.mode) setActiveMode(conv.mode);
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setIsSidebarOpen(false);
    }
  }

  function handleDeleteConversation(e, convId) {
    e.stopPropagation();
    setConversations((prev) => {
      const remaining = prev.filter((c) => c.id !== convId);
      if (remaining.length === 0) {
        const fresh = createNewConversation(selectedCourse, activeMode);
        setActiveConvId(fresh.id);
        return [fresh];
      }
      if (convId === activeConvId) {
        setActiveConvId(remaining[0].id);
      }
      return remaining;
    });
  }

  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      focusTimerRef.current = window.setTimeout(() => inputRef.current?.focus(), 100);
    }
    return () => {
      if (focusTimerRef.current) window.clearTimeout(focusTimerRef.current);
    };
  }, [isOpen]);

  useEffect(() => () => {
    if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  // Handle ESC key
  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  async function handleSendMessage(textToSend = inputValue) {
    const trimmed = textToSend.trim();
    if (!trimmed || isLoading) return;

    const userMessage = createChatMessage('user', trimmed, { usn: activeUsn });

    updateActiveMessages((prev) => [...prev, userMessage], trimmed);
    setInputValue('');
    setIsLoading(true);

    try {
      const result = await generateAcademicResponse({
        query: trimmed,
        activeCourse: selectedCourse,
        mode: activeMode,
        courses,
        studentProfile,
        endpointConfig: {
          useLocalLLM,
          url: localLLMUrl.trim(),
          model: localLLMModel.trim()
        }
      });

      const botMessage = createChatMessage('bot', result.text, {
        intent: result.intent,
        citations: result.citations,
        mode: result.mode,
        confidence: result.confidence
      });

      updateActiveMessages((prev) => [...prev, botMessage]);
    } catch {
      const errorMessage = createChatMessage('bot', 'An error occurred while querying the academic knowledge repository. Please check your query or verify server connection.', {
        intent: 'error',
        citations: []
      });
      updateActiveMessages((prev) => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  }

  function handleCopy(text, index) {
    // The Clipboard API is missing on non-secure origins; fail quietly there.
    if (!navigator.clipboard?.writeText) return;
    navigator.clipboard.writeText(text).then(() => {
      setCopiedIndex(index);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopiedIndex(null), 2000);
    }).catch(() => {});
  }

  function handleReset() {
    updateActiveMessages([
      {
        id: 'welcome-reset',
        sender: 'bot',
        text: `### Academic Session Reset
Ready for new queries across **${selectedCourse === 'ALL' ? 'All CSE Subjects' : selectedCourse}**. Ask about algorithms, system calls, lab code, or exam marks rubrics!`,
        citations: [],
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      }
    ]);
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-[#E6DED4] flex flex-col text-[#111111] animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-label="PACE CSE AI Tutor Workspace"
    >
      {/* Full-Page Top Header Strip */}
      <div className="bg-[#102D69] text-[#F6F2EB] px-4 py-2.5 border-b-2 border-[#111111] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setIsSidebarOpen((prev) => !prev)}
            className="p-1.5 rounded-[2px] bg-[#F6F2EB] text-[#111111] hover:bg-[#E6DED4] border border-[#111111] cursor-pointer shrink-0"
            title={isSidebarOpen ? 'Hide chat history' : 'Show chat history'}
            aria-label={isSidebarOpen ? 'Hide chat history' : 'Show chat history'}
          >
            <PanelLeft className="w-4 h-4 text-[#102D69]" />
          </button>
          <div className="h-8 px-2 rounded-[2px] bg-[#F5B700] text-[#111111] border border-[#111111] flex items-center justify-center font-heading text-lg font-bold tracking-wider shrink-0">
            PACE AI
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="font-heading text-xl sm:text-2xl font-bold tracking-wider uppercase leading-none truncate">
                SYLLABUS &amp; ACADEMIC ASSISTANT
              </h2>
              <span className="hidden sm:inline-block font-tech text-[10px] font-bold uppercase px-1.5 py-0.2 rounded-[2px] bg-[#E6DED4] text-[#111111] border border-[#111111] shrink-0">
                {activeUsn ? `USN ${activeUsn}${studentProfile?.semester ? ` · SEM ${studentProfile.semester}` : ''}` : 'VTU SCHEME'}
              </span>
            </div>
            <p className="font-tech text-xs uppercase tracking-widest text-[#F6F2EB]/80 font-semibold truncate hidden sm:block">
              Department of Computer Science &amp; Engineering · VTU 2022 &amp; 2025 Schemes
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setShowConfig(prev => !prev)}
            className="p-1.5 rounded-[2px] bg-[#F6F2EB] text-[#111111] hover:bg-[#E6DED4] border border-[#111111] font-tech text-xs font-bold uppercase tracking-wider flex items-center gap-1 cursor-pointer"
            title="Configure local model or connection"
          >
            <Server className="w-3.5 h-3.5 text-[#102D69]" />
            <span className="hidden md:inline">SERVER</span>
          </button>
          <button
            onClick={handleReset}
            className="p-1.5 rounded-[2px] bg-[#F6F2EB] text-[#111111] hover:bg-[#E6DED4] border border-[#111111] font-tech text-xs font-bold uppercase tracking-wider flex items-center gap-1 cursor-pointer"
            title="Clear current conversation"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden md:inline">CLEAR</span>
          </button>
          <button
            onClick={onClose}
            className="px-2.5 py-1.5 rounded-[2px] bg-[#F5B700] hover:bg-[#d9a200] text-[#111111] border border-[#111111] font-tech text-xs font-bold uppercase tracking-wider flex items-center gap-1 cursor-pointer"
            aria-label="Exit AI Tutor"
          >
            <X className="w-4 h-4" />
            <span className="hidden sm:inline">EXIT</span>
          </button>
        </div>
      </div>

      {/* Main Full-Page Workspace: History Sidebar + Chat Column */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* ChatGPT-style Conversation Storage Sidebar */}
        {isSidebarOpen && (
          <aside
            className="w-72 shrink-0 bg-[#F6F2EB] border-r-2 border-[#111111] flex flex-col min-h-0 z-20 absolute inset-y-0 left-0 md:static shadow-print md:shadow-none"
            aria-label="Saved conversations"
          >
            <div className="p-3 border-b-2 border-[#111111] bg-[#DCD2C6] shrink-0">
              <button
                type="button"
                onClick={handleNewChat}
                className="w-full py-2 px-3 rounded-[2px] bg-[#F5B700] hover:bg-[#e5ab00] text-[#111111] border-2 border-[#111111] shadow-print-sm font-tech text-xs font-bold uppercase tracking-widest flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                NEW CHAT
              </button>
            </div>

            <div className="px-3 py-2 border-b border-[#111111]/15 font-tech text-[10px] font-bold uppercase tracking-widest text-[#111111]/60 flex items-center justify-between shrink-0">
              <span>SAVED CHATS ({conversations.length})</span>
              <span>LOCAL STORAGE</span>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
              {conversations.map((conv) => {
                const isActive = conv.id === activeConversation?.id;
                return (
                  <div
                    key={conv.id}
                    onClick={() => handleSelectConversation(conv)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleSelectConversation(conv);
                      }
                    }}
                    className={`group flex items-start justify-between gap-2 p-2.5 rounded-[2px] border cursor-pointer transition-all ${
                      isActive
                        ? 'bg-[#102D69] text-[#F6F2EB] border-[#111111] shadow-print-sm'
                        : 'bg-[#E6DED4]/60 hover:bg-[#E6DED4] text-[#111111] border-[#111111]/30'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <MessageSquare className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-[#F5B700]' : 'text-[#102D69]'}`} />
                        <p className="font-sans text-xs font-semibold truncate">
                          {conv.title || 'New Chat'}
                        </p>
                      </div>
                      <div className={`mt-1 flex items-center gap-2 font-tech text-[10px] uppercase tracking-wider ${
                        isActive ? 'text-[#F6F2EB]/75' : 'text-[#111111]/60'
                      }`}>
                        <span>{conv.usn || conv.course || 'ALL'}</span>
                        <span>·</span>
                        <span>{formatShortTime(conv.updatedAt)}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteConversation(e, conv.id)}
                      className={`p-1 rounded-[2px] shrink-0 cursor-pointer transition-opacity ${
                        isActive
                          ? 'text-[#F6F2EB]/70 hover:text-[#F5B700]'
                          : 'text-[#111111]/40 opacity-0 group-hover:opacity-100 hover:text-red-700'
                      }`}
                      title="Delete conversation"
                      aria-label={`Delete ${conv.title}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </aside>
        )}

        {/* Right Main Chat Column */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0">

        {/* Optional self-hosted model configuration */}
        {showConfig && (
          <div className="bg-[#F6F2EB] border-b-2 border-[#111111] p-3 px-4 font-tech text-xs animate-in slide-in-from-top duration-150 shrink-0">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div>
                <span className="font-bold uppercase tracking-wider text-[#102D69] block">
                  OPTIONAL SELF-HOSTED MODEL
                </span>
                <p className="text-[#111111]/70 font-sans text-xs">
                  By default answers come from the in-site index. You can optionally connect an Ollama-compatible endpoint you run yourself.
                </p>
              </div>
              <div className="flex items-center gap-3 w-full sm:w-auto">
                <label className="flex items-center gap-2 cursor-pointer font-bold uppercase">
                  <input
                    type="checkbox"
                    checked={useLocalLLM}
                    onChange={(e) => setUseLocalLLM(e.target.checked)}
                    className="accent-[#102D69]"
                  />
                  <span>Use my endpoint</span>
                </label>
                {useLocalLLM && (
                  <>
                    <input
                      type="url"
                      value={localLLMUrl}
                      onChange={(e) => setLocalLLMUrl(e.target.value)}
                      placeholder="http://localhost:11434/api/generate"
                      aria-label="Endpoint URL"
                      className="px-2 py-1 bg-[#E6DED4] border border-[#111111] rounded-[2px] font-mono text-xs w-48"
                    />
                    <input
                      type="text"
                      value={localLLMModel}
                      onChange={(e) => setLocalLLMModel(e.target.value)}
                      placeholder="qwen2.5:14b"
                      aria-label="Model name"
                      className="px-2 py-1 bg-[#E6DED4] border border-[#111111] rounded-[2px] font-mono text-xs w-28"
                    />
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Control Toolbar: Course Selector & Intent Modes */}
        <div className="bg-[#DCD2C6] border-b-2 border-[#111111] p-2.5 px-4 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2 shrink-0">
          
          {/* Course Selector Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0 scrollbar-none">
            <span className="font-tech text-xs font-bold uppercase tracking-wider text-[#111111]/70 shrink-0 mr-1 flex items-center gap-1">
              <BookOpen className="w-3.5 h-3.5 text-[#102D69]" />
              COURSE:
            </span>
            <button
              onClick={() => setSelectedCourse('ALL')}
              className={`px-2 py-1 rounded-[2px] font-tech text-xs font-bold uppercase tracking-wider border border-[#111111] transition-all cursor-pointer shrink-0 ${
                selectedCourse === 'ALL'
                  ? 'bg-[#102D69] text-[#F6F2EB] shadow-print-sm'
                  : 'bg-[#F6F2EB] text-[#111111] hover:bg-[#E6DED4]'
              }`}
            >
              ALL COURSES
            </button>
            {courseOptions.map(c => (
              <button
                key={c.code}
                onClick={() => setSelectedCourse(c.code)}
                className={`px-2 py-1 rounded-[2px] font-tech text-xs font-bold uppercase tracking-wider border border-[#111111] transition-all cursor-pointer shrink-0 ${
                  selectedCourse === c.code
                    ? 'bg-[#102D69] text-[#F6F2EB] shadow-print-sm'
                    : 'bg-[#F6F2EB] text-[#111111] hover:bg-[#E6DED4]'
                }`}
                title={c.title}
              >
                {c.label}
              </button>
            ))}
          </div>

          {/* Mode Switcher */}
          <div className="flex items-center gap-1 shrink-0 overflow-x-auto pb-1 md:pb-0">
            {CHATBOT_MODES.map(m => (
              <button
                key={m.id}
                onClick={() => setActiveMode(m.id)}
                className={`px-2 py-1 rounded-[2px] font-tech text-xs font-bold uppercase tracking-wider border border-[#111111] transition-all cursor-pointer flex items-center gap-1 shrink-0 ${
                  activeMode === m.id
                    ? 'bg-[#F5B700] text-[#111111] shadow-print-sm'
                    : 'bg-[#F6F2EB] text-[#111111] hover:bg-[#E6DED4]'
                }`}
                title={m.desc}
              >
                {m.id === 'all' && <Sparkles className="w-3 h-3 text-[#102D69]" />}
                {m.id === 'exam' && <FileText className="w-3 h-3 text-[#102D69]" />}
                {m.id === 'code' && <Code className="w-3 h-3 text-[#102D69]" />}
                {m.id === 'viva' && <HelpCircle className="w-3 h-3 text-[#102D69]" />}
                <span>{m.label}</span>
              </button>
            ))}
          </div>

        </div>

        {/* Message Thread Scroll Area */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 bg-[#E6DED4]">
          {messages.map((msg, index) => {
            const isBot = msg.sender === 'bot';

            return (
              <div 
                key={msg.id} 
                className={`flex gap-3 max-w-4xl ${isBot ? 'mr-auto' : 'ml-auto justify-end'}`}
              >
                {isBot && (
                  <div className="w-8 h-8 rounded-[2px] bg-[#102D69] border border-[#111111] flex items-center justify-center text-[#F5B700] shrink-0 font-bold font-heading text-sm shadow-print-sm">
                    <Bot className="w-4 h-4" />
                  </div>
                )}

                <div className={`space-y-2 max-w-3xl ${isBot ? 'w-full' : 'max-w-xl'}`}>
                  
                  {/* Message Bubble Card */}
                  <div 
                    className={`p-4 rounded-[2px] border-2 border-[#111111] shadow-print ${
                      isBot ? 'bg-[#F6F2EB] text-[#111111]' : 'bg-[#102D69] text-[#F6F2EB]'
                    }`}
                  >
                    
                    {/* Header line for message */}
                    <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#111111]/15 text-[11px] font-tech font-bold uppercase tracking-wider opacity-80">
                      <span>
                        {isBot
                          ? 'PACE CSE Academic Knowledge Engine'
                          : msg.usn
                            ? `Student Query (${msg.usn})`
                            : 'Student Query (Guest Session)'}
                      </span>
                      <div className="flex items-center gap-2">
                        {isBot && msg.confidence && (
                          <span className="font-mono text-[10px] bg-[#E6DED4] text-[#102D69] px-1 rounded-[2px] border border-[#111111]/30">
                            RELEVANCE {Math.round(msg.confidence * 100)}
                          </span>
                        )}
                        <span>{msg.timestamp}</span>
                      </div>
                    </div>

                    {/* Markdown Body Text */}
                    <div className="font-sans text-xs sm:text-sm leading-relaxed text-current">
                      <MessageTextRenderer content={msg.text} isBot={isBot} />
                    </div>

                    {/* Bot Citations Plaque */}
                    {isBot && msg.citations && msg.citations.length > 0 && (
                      <div className="mt-4 pt-3 border-t border-[#111111]/15">
                        <span className="font-tech text-xs font-bold uppercase tracking-wider text-[#102D69] flex items-center gap-1 mb-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          SYLLABUS SOURCES &amp; REFERENCES
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {msg.citations.map((cite, cIdx) => (
                            <div 
                              key={cIdx}
                              className="px-2 py-1 rounded-[2px] bg-[#E6DED4] border border-[#111111] text-[11px] font-tech font-bold uppercase tracking-wide text-[#111111] flex items-center gap-1"
                            >
                              <span className="bg-[#102D69] text-[#F6F2EB] px-1 py-0.2 rounded-[2px] text-[10px] font-mono">
                                {cite.courseCode || 'VTU'}
                              </span>
                              <span className="truncate max-w-xs">{cite.title}</span>
                              {cite.source && (
                                <span className="text-[#111111]/60 font-sans italic lowercase text-[10px] truncate max-w-[120px]">
                                  ({cite.source})
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Message Actions */}
                    {isBot && (
                      <div className="mt-3 pt-2 border-t border-[#111111]/10 flex items-center justify-between text-xs font-tech font-bold">
                        <span className="text-[#111111]/60 uppercase tracking-widest text-[10px]">
                          {msg.mode === 'local-api'
                            ? 'COLLEGE AI · VTU CONTEXT'
                            : msg.mode === 'gemini-api'
                            ? 'GEMINI AI · VTU CONTEXT'
                            : msg.mode === 'self-hosted-model'
                              ? 'LOCAL OLLAMA MODEL'
                              : 'IN-SITE KEYWORD INDEX'}
                        </span>
                        <button
                          onClick={() => handleCopy(msg.text, index)}
                          className="flex items-center gap-1 px-2 py-0.5 rounded-[2px] bg-[#E6DED4] hover:bg-[#DCD2C6] border border-[#111111] text-[#111111] cursor-pointer"
                        >
                          {copiedIndex === index ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-600" />
                              <span>COPIED</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>COPY ANSWER</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}

                  </div>

                </div>

                {!isBot && (
                  <div className="w-8 h-8 rounded-[2px] bg-[#F5B700] border border-[#111111] flex items-center justify-center text-[#111111] shrink-0 font-bold font-heading text-sm shadow-print-sm">
                    <User className="w-4 h-4" />
                  </div>
                )}
              </div>
            );
          })}

          {/* Loading Indicator */}
          {isLoading && (
            <div className="flex gap-3 max-w-md">
              <div className="w-8 h-8 rounded-[2px] bg-[#102D69] border border-[#111111] flex items-center justify-center text-[#F5B700] shrink-0 font-heading text-sm shadow-print-sm">
                <Bot className="w-4 h-4" />
              </div>
              <div className="p-3 bg-[#F6F2EB] border-2 border-[#111111] rounded-[2px] shadow-print text-xs font-tech font-bold uppercase tracking-wider flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#102D69] animate-ping" />
                <span>Searching indexed syllabus material...</span>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Fast Prompt Suggestions Carousel / Strip */}
        <div className="bg-[#DCD2C6] border-t-2 border-[#111111] p-2 px-4 flex items-center gap-2 overflow-x-auto scrollbar-none shrink-0">
          <span className="font-tech text-xs font-bold uppercase tracking-wider text-[#102D69] shrink-0 flex items-center gap-1">
            <Sparkles className="w-3 h-3 text-[#F5B700]" />
            EXAM PRESETS:
          </span>
          {SAMPLE_PROMPTS.map((prompt, pIdx) => (
            <button
              key={pIdx}
              onClick={() => handleSendMessage(prompt.query)}
              className="px-2.5 py-1 rounded-[2px] bg-[#F6F2EB] hover:bg-[#102D69] hover:text-[#F6F2EB] text-[#111111] font-tech text-xs font-bold uppercase tracking-wide border border-[#111111] shadow-print-sm hover:shadow-print transition-all shrink-0 cursor-pointer text-left"
            >
              {prompt.label}
            </button>
          ))}
        </div>

        {/* Input Textarea Bar */}
        <div className="bg-[#F6F2EB] border-t-2 border-[#111111] p-3 sm:p-4 shrink-0">
          <form 
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="flex items-center gap-2"
          >
            <div className="relative flex-1">
              <input
                ref={inputRef}
                type="text"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder={
                  selectedCourse === 'ALL'
                    ? "Ask any question e.g. 'Explain Dijkstra for 8 marks' or 'POSIX fork C lab code'..."
                    : `Ask about ${selectedCourse} syllabus, algorithms, lab code, or exam questions...`
                }
                className="w-full px-3 sm:px-4 py-2.5 bg-[#E6DED4] border-2 border-[#111111] rounded-[2px] text-xs sm:text-sm font-sans focus:outline-none focus:bg-[#F6F2EB] focus:ring-1 focus:ring-[#102D69] placeholder:text-[#111111]/50 text-[#111111] font-medium"
              />
            </div>

            <button
              type="submit"
              disabled={isLoading || !inputValue.trim()}
              className="px-4 sm:px-6 py-2.5 rounded-[2px] bg-[#102D69] hover:bg-[#163A96] disabled:opacity-50 disabled:cursor-not-allowed text-[#F6F2EB] font-tech text-xs sm:text-sm font-bold uppercase tracking-wider border-2 border-[#111111] shadow-print flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Send className="w-3.5 h-3.5 text-[#F5B700]" />
              <span className="hidden sm:inline">QUERY</span>
              <CornerDownLeft className="w-3 h-3 opacity-60 hidden md:inline" />
            </button>
          </form>

          <div className="flex items-center justify-between mt-2 font-tech text-[11px] text-[#111111]/60 uppercase tracking-widest font-semibold">
            <span>PACE CSE SYLLABUS ASSISTANT · VTU 2022 &amp; 2025 SCHEMES</span>
            <span className="font-mono text-[10px]">ESC to close · ENTER to query</span>
          </div>
        </div>

        </div>
      </div>
    </div>
  );
}

// Lightweight Markdown renderer for tutor answers: headings, quotes, lists,
// tables, fenced code and inline bold/italic/code/links. All text goes through
// React, so nothing is injected as HTML.
function MessageTextRenderer({ content }) {
  if (!content) return null;

  const lines = String(content).split('\n');
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim() || 'code';
      const codeLines = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++;
      blocks.push({ type: 'code', lang, code: codeLines.join('\n') });
      continue;
    }

    if (trimmed.startsWith('|') && i + 1 < lines.length && lines[i + 1].trim().startsWith('|')) {
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        const row = lines[i].trim();
        if (!/^\|[\s:|-]+\|$/.test(row)) {
          rows.push(row.replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim()));
        }
        i++;
      }
      blocks.push({ type: 'table', rows });
      continue;
    }

    blocks.push({ type: 'line', line });
    i++;
  }

  return (
    <div className="space-y-1.5">
      {blocks.map((block, idx) => {
        if (block.type === 'code') {
          return (
            <div key={idx} className="my-2 rounded-[2px] border-2 border-[#111111] bg-[#111111] text-[#F6F2EB] overflow-hidden shadow-print-sm">
              <div className="bg-[#1A1A1A] px-3 py-1 text-[10px] font-mono uppercase tracking-wider text-[#F5B700] border-b border-[#333333]">
                {block.lang}
              </div>
              <pre className="p-3 text-xs font-mono overflow-x-auto leading-relaxed text-[#E6DED4]">
                <code>{block.code}</code>
              </pre>
            </div>
          );
        }

        if (block.type === 'table' && block.rows.length > 0) {
          const [header, ...body] = block.rows;
          return (
            <div key={idx} className="overflow-x-auto border-2 border-[#111111] rounded-[2px] my-2">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#102D69] text-[#F6F2EB] font-tech uppercase">
                  <tr>
                    {header.map((cell, cIdx) => (
                      <th key={cIdx} className="px-3 py-1.5 font-bold">{renderInlineMarkdown(cell)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {body.map((row, rIdx) => (
                    <tr key={rIdx} className={rIdx % 2 === 0 ? 'bg-[#F6F2EB]' : 'bg-[#E6DED4]'}>
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="px-3 py-1.5 border-t border-[#111111]/30">{renderInlineMarkdown(cell)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        const line = block.line;
        const trimmed = line.trim();

        if (line.startsWith('## ')) {
          return (
            <h2 key={idx} className="font-heading text-xl sm:text-2xl font-bold uppercase tracking-wide text-[#102D69] pt-2 border-b border-[#111111]/15 pb-1">
              {renderInlineMarkdown(line.slice(3))}
            </h2>
          );
        }
        if (line.startsWith('### ')) {
          return (
            <h3 key={idx} className="font-heading text-lg sm:text-xl font-bold uppercase tracking-wide text-[#111111] pt-1.5">
              {renderInlineMarkdown(line.slice(4))}
            </h3>
          );
        }
        if (line.startsWith('#### ')) {
          return (
            <h4 key={idx} className="font-tech text-xs sm:text-sm font-bold uppercase tracking-wider text-[#102D69] pt-1">
              {renderInlineMarkdown(line.slice(5))}
            </h4>
          );
        }
        if (trimmed.startsWith('>')) {
          const quote = trimmed.replace(/^>\s?/, '').replace(/^\[!\w+\]\s*/, '');
          if (!quote) return null;
          return (
            <blockquote key={idx} className="pl-3 border-l-2 border-[#102D69] text-xs font-sans text-[#111111]/80 my-1 bg-[#E6DED4]/50 py-1 pr-2">
              {renderInlineMarkdown(quote)}
            </blockquote>
          );
        }
        if (/^[-*]\s+/.test(trimmed)) {
          const indent = line.length - line.trimStart().length;
          return (
            <div key={idx} className="flex items-start gap-2 text-xs sm:text-sm" style={{ paddingLeft: `${0.5 + Math.min(indent, 6) * 0.25}rem` }}>
              <span className="text-[#102D69] font-bold">•</span>
              <span>{renderInlineMarkdown(trimmed.replace(/^[-*]\s+/, ''))}</span>
            </div>
          );
        }
        if (trimmed === '---') {
          return <hr key={idx} className="border-t border-[#111111]/20 my-2" />;
        }
        if (!trimmed) {
          return <div key={idx} className="h-1" />;
        }
        return (
          <p key={idx} className="text-xs sm:text-sm leading-relaxed whitespace-pre-wrap">
            {renderInlineMarkdown(line)}
          </p>
        );
      })}
    </div>
  );
}

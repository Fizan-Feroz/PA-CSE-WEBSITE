import React, { useState, useRef, useEffect } from 'react';
import {
  Bot, X, Send, Maximize2, RotateCcw, Copy, Check, Sparkles, MessageSquare
} from 'lucide-react';
import { useDepartmentData } from '../context/DepartmentContextCore';
import { renderInlineMarkdown } from '../utils/inlineMarkdown';

const QUICK_CHIPS = [
  '5th sem CSE subjects?',
  'Explain Dijkstra for 8 marks',
  'POSIX fork() C lab code',
  'Who is the CSE HoD?'
];

let msgSeq = 0;
function makeMsg(sender, text, extra = {}) {
  msgSeq += 1;
  return {
    id: `widget-${sender}-${Date.now()}-${msgSeq}`,
    sender,
    text,
    time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    ...extra
  };
}

const WELCOME_MSG = {
  id: 'widget-welcome',
  sender: 'bot',
  text: 'Hey! I am the **PACE CSE Assistant**. Ask me about VTU subjects, exam answers, lab programs, faculty, or department notices.',
  time: '',
  mode: 'gemini-api'
};

export default function StudentChatbotWidget({ onExpandFull, studentProfile = null }) {
  const { curriculum: courses } = useDepartmentData();
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([WELCOME_MSG]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const endRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      const t = window.setTimeout(() => inputRef.current?.focus(), 80);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [isOpen]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading, isOpen]);

  async function sendQuery(rawText) {
    const text = String(rawText ?? input).trim();
    if (!text || isLoading) return;

    setMessages((prev) => [...prev, makeMsg('user', text)]);
    setInput('');
    setIsLoading(true);

    try {
      const { generateAcademicResponse } = await import('../utils/academicRagEngine');
      const result = await generateAcademicResponse({
        query: text,
        activeCourse: 'ALL',
        mode: 'all',
        courses,
        studentProfile
      });

      setMessages((prev) => [
        ...prev,
        makeMsg('bot', result.text, {
          mode: result.mode,
          citations: (result.citations || []).slice(0, 3)
        })
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        makeMsg('bot', 'Could not reach the assistant right now. Please try again.', {
          mode: 'error'
        })
      ]);
    } finally {
      setIsLoading(false);
    }
  }

  function handleCopy(id, text) {
    if (!navigator.clipboard?.writeText) return;
    navigator.clipboard.writeText(text).then(() => {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1600);
    }).catch(() => {});
  }

  function handleReset() {
    setMessages([WELCOME_MSG]);
  }

  return (
    <div className="fixed bottom-3 right-3 sm:bottom-6 sm:right-6 z-40 flex flex-col items-end">
      {isOpen && (
        <div
          className="mb-3 w-[calc(100vw-2rem)] sm:w-[400px] h-[540px] max-h-[78vh] bg-paper border-2 border-ink shadow-print rounded-[2px] flex flex-col overflow-hidden text-ink"
          role="dialog"
          aria-label="PACE CSE Chatbot"
        >
          {/* Header */}
          <div className="bg-cobalt text-paper-50 px-3.5 py-2.5 border-b-2 border-ink flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-[2px] bg-saffron text-ink border border-ink flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-heading text-lg font-bold tracking-wider uppercase leading-none">
                    PACE CSE AI
                  </span>
                  <span className="w-2 h-2 rounded-full bg-emerald-400 border border-ink" title="Online" />
                </div>
                <p className="font-tech text-xs uppercase tracking-widest text-paper-50/75 truncate">
                  {studentProfile?.usn
                    ? `USN ${studentProfile.usn}${studentProfile.semester ? ` · Sem ${studentProfile.semester}` : ''}`
                    : 'VTU Syllabus & Student Assistant'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {onExpandFull && (
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    onExpandFull('ALL');
                  }}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[2px] hover:bg-paper-50/15 text-paper-50 cursor-pointer"
                  title="Open full study assistant"
                  aria-label="Open full study assistant"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[2px] hover:bg-paper-50/15 text-paper-50 cursor-pointer"
                title="Reset chat"
                aria-label="Reset chat"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[2px] hover:bg-paper-50/15 text-paper-50 cursor-pointer"
                title="Close chat"
                aria-label="Close chat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-paper">
            {messages.map((msg) => {
              const isUser = msg.sender === 'user';
              return (
                <div key={msg.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                  <div
                    className={`max-w-[86%] px-3 py-2 rounded-[2px] border-2 border-ink text-sm leading-relaxed ${
                      isUser
                        ? 'bg-cobalt text-paper-50 shadow-print-sm'
                        : 'bg-paper-50 text-ink shadow-print-sm'
                    }`}
                  >
                    <div className="whitespace-pre-wrap break-words font-sans text-[13px]">
                      {renderInlineMarkdown(msg.text)}
                    </div>

                    {!isUser && msg.id !== 'widget-welcome' && (
                      <div className="mt-2 pt-1.5 border-t border-ink/10 flex items-center justify-between gap-2 text-xs font-tech font-bold uppercase tracking-wider text-ink/65">
                        <span>
                          {msg.mode === 'local-api' ? 'College AI' : msg.mode === 'gemini-api' ? 'Gemini AI' : 'In-Site Index'}
                          {msg.time ? ` · ${msg.time}` : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopy(msg.id, msg.text)}
                          className="flex items-center gap-1 hover:text-ink cursor-pointer"
                          title="Copy reply"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-600" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              Copy
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {messages.length === 1 && !isLoading && (
              <div className="pt-1 flex flex-wrap gap-1.5">
                {QUICK_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => sendQuery(chip)}
                    className="px-2.5 py-1 text-xs font-tech font-bold uppercase tracking-wider bg-paper-50 hover:bg-saffron text-ink border border-ink rounded-[2px] transition-colors cursor-pointer"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            )}

            {isLoading && (
              <div className="flex items-start">
                <div className="px-3 py-2 rounded-[2px] border-2 border-ink bg-paper-50 shadow-print-sm text-xs font-tech font-bold uppercase tracking-wider text-cobalt flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 animate-pulse text-saffron" />
                  Thinking...
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendQuery();
            }}
            className="p-2.5 bg-paper-50 border-t-2 border-ink flex items-center gap-2 shrink-0"
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about subjects, labs, faculty..."
              className="flex-1 px-3 py-2 text-sm bg-paper border-2 border-ink rounded-[2px] text-ink placeholder:text-ink/65 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt focus:bg-paper-50"
              disabled={isLoading}
            />
            <button
              type="submit"
              disabled={isLoading || !input.trim()}
              className="px-3 py-2 bg-saffron hover:bg-[#e5ab00] disabled:opacity-50 text-ink border-2 border-ink rounded-[2px] font-tech font-bold text-xs uppercase tracking-wider flex items-center gap-1 shadow-print-sm cursor-pointer disabled:cursor-not-allowed"
              aria-label="Send message"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {/* Floating Launcher Button */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="flex min-h-11 items-center gap-2 px-3 sm:px-4 bg-cobalt hover:bg-cobalt-light text-paper-50 border-2 border-ink shadow-print rounded-[2px] font-tech font-bold text-xs uppercase tracking-widest cursor-pointer transition-transform active:translate-y-0.5"
        aria-expanded={isOpen}
        aria-label={isOpen ? 'Close PACE CSE AI chat' : 'Open PACE CSE AI chat'}
      >
        {isOpen ? (
          <>
            <X className="w-4 h-4 text-saffron" />
            <span>Close Chat</span>
          </>
        ) : (
          <>
            <MessageSquare className="w-4 h-4 text-saffron" />
            <span><span className="sm:hidden">Ask AI</span><span className="hidden sm:inline">Ask PACE AI</span></span>
          </>
        )}
      </button>
    </div>
  );
}

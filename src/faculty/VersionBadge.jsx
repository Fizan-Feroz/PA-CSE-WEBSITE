import React, { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import {
  GITHUB_MAIN_URL,
  isKnownCommit,
  readCachedMainSha,
  shortSha,
  versionWarnings,
  writeCachedMainSha
} from './versionUtils';

const BUILD_COMMIT = import.meta.env.VITE_BUILD_COMMIT || 'dev';

function getSessionStorage() {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function CommitRow({ label, value, title }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <span className="text-[#111111]/75">{label}</span>
      <span className="font-mono text-[11px] font-semibold text-[#111111]" title={title}>
        {value}
      </span>
    </div>
  );
}

// Shows which commit the site bundle and the college PC run, and whether the PC is behind main.
export default function VersionBadge() {
  const [pc, setPc] = useState({ status: 'loading', commit: '' });
  const [mainSha, setMainSha] = useState(() => readCachedMainSha(getSessionStorage(), Date.now()));

  useEffect(() => {
    const controller = new AbortController();

    fetch('/api/version', { cache: 'no-store', signal: controller.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data) => {
        const commit = typeof data?.commit === 'string' ? data.commit : '';
        setPc({ status: isKnownCommit(commit) ? 'ok' : 'unknown', commit });
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') setPc({ status: 'offline', commit: '' });
      });

    const storage = getSessionStorage();
    if (!readCachedMainSha(storage, Date.now())) {
      // Public repo, unauthenticated. Rate limits or no network leave the line out.
      fetch(GITHUB_MAIN_URL, {
        headers: { Accept: 'application/vnd.github+json' },
        signal: controller.signal
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          const sha = typeof data?.sha === 'string' ? data.sha : '';
          if (isKnownCommit(sha)) {
            writeCachedMainSha(storage, sha, Date.now());
            setMainSha(sha);
          }
        })
        .catch(() => {});
    }

    return () => controller.abort();
  }, []);

  const pcLabel =
    pc.status === 'ok'
      ? shortSha(pc.commit)
      : pc.status === 'loading'
        ? 'checking...'
        : pc.status === 'offline'
          ? 'unreachable'
          : 'unknown';
  const warnings = versionWarnings({
    build: BUILD_COMMIT,
    pc: pc.status === 'ok' ? pc.commit : '',
    main: mainSha
  });

  return (
    <section
      aria-label="Site version"
      className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print-sm p-3 space-y-1.5 text-xs"
    >
      <div className="font-tech text-[10px] font-bold uppercase tracking-widest text-[#111111]/65">
        VERSION
      </div>
      <CommitRow label="Site build" value={isKnownCommit(BUILD_COMMIT) ? shortSha(BUILD_COMMIT) : BUILD_COMMIT} />
      <CommitRow label="College PC" value={pcLabel} />
      {mainSha && <CommitRow label="GitHub main" value={shortSha(mainSha)} title={mainSha} />}
      {warnings.length > 0 && (
        <ul className="pt-1.5 mt-0.5 border-t-2 border-[#111111] space-y-1" role="status">
          {warnings.map((text) => (
            <li key={text} className="flex items-start gap-1.5 font-tech text-[11px] font-bold uppercase tracking-wide leading-tight text-[#111111]">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-[#111111] fill-[#F5B700]" aria-hidden="true" />
              <span>{text}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

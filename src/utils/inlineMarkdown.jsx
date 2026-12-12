import React from 'react';

// Only web links are rendered as anchors; anything else (javascript:, data:)
// stays plain text.
export function isSafeHttpUrl(url) {
  try {
    const parsed = new URL(String(url || '').trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

// Italic needs word boundaries around the stars so formulas like
// "eta * delta_j * x" or "2*3*4" are left alone.
const INLINE_PATTERN = /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\)|(?<![\w*])\*[^*\s](?:[^*]*[^*\s])?\*(?![\w*]))/g;

// Renders `code`, **bold**, *italic* and [text](url) as React elements.
// Everything else is passed through as text, so React escapes it.
export function renderInlineMarkdown(text, codeClassName = 'px-1 py-0.5 mx-0.5 rounded-[2px] bg-[#E6DED4] border border-[#111111]/30 font-mono text-[11px] sm:text-xs font-bold text-[#102D69]') {
  const parts = String(text ?? '').split(INLINE_PATTERN);
  return parts.map((part, i) => {
    if (!part) return null;
    if (part.length >= 2 && part.startsWith('`') && part.endsWith('`')) {
      return <code key={i} className={codeClassName}>{part.slice(1, -1)}</code>;
    }
    if (part.length >= 4 && part.startsWith('**') && part.endsWith('**')) {
      return <strong key={i} className="font-bold">{part.slice(2, -2)}</strong>;
    }
    const link = part.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
    if (link) {
      return isSafeHttpUrl(link[2]) ? (
        <a key={i} href={link[2]} target="_blank" rel="noopener noreferrer" className="underline font-semibold text-[#102D69] hover:text-[#111111]">
          {link[1]}
        </a>
      ) : (
        <React.Fragment key={i}>{link[1]}</React.Fragment>
      );
    }
    if (part.length >= 3 && part.startsWith('*') && part.endsWith('*')) {
      return <em key={i}>{part.slice(1, -1)}</em>;
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

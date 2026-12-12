import React, { useEffect, useRef, useState } from 'react';

// Renders a placeholder until it comes within `rootMargin` of the viewport,
// then mounts the children once. Used to defer heavy, lazily imported
// sections (and their vendor chunks) until a visitor scrolls near them.
//
// `anchorId` is put on the placeholder so links such as #timeline-observatory
// still scroll to the right place before the real section has mounted; the
// section itself carries the same id once it replaces the placeholder.
export default function LoadWhenNear({ children, placeholder = null, anchorId, rootMargin = '800px 0px' }) {
  const anchorRef = useRef(null);
  const [isNear, setIsNear] = useState(() => typeof IntersectionObserver === 'undefined');

  useEffect(() => {
    if (isNear) return undefined;
    const node = anchorRef.current;
    if (!node) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsNear(true);
          observer.disconnect();
        }
      },
      { rootMargin }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [isNear, rootMargin]);

  if (isNear) return children;
  return <div ref={anchorRef} id={anchorId}>{placeholder}</div>;
}

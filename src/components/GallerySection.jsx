import React, { useMemo } from 'react';
import { useDepartmentData } from '../context/DepartmentContextCore';
import GalleryGrid from '../gallery/GalleryGrid';

// Published albums carry an ISO `date` (see shared/contentSchema.js). Albums
// without a parseable date sink to the bottom; ties keep the published order.
function dateValue(album) {
  const raw = typeof album?.date === 'string' ? album.date.trim() : '';
  if (!raw) return -Infinity;
  const parsed = Date.parse(raw);
  return Number.isNaN(parsed) ? -Infinity : parsed;
}

function sortAlbumsNewestFirst(albums) {
  if (!Array.isArray(albums)) return [];
  return albums
    .map((album, index) => ({ album, index }))
    .filter(({ album }) => album && typeof album === 'object' && !Array.isArray(album))
    .sort((a, b) => {
      const first = dateValue(a.album);
      const second = dateValue(b.album);
      if (first !== second) return second - first;
      return a.index - b.index;
    })
    .map(({ album }) => album);
}

// Public photo gallery: nothing at all (and no navbar link) until the HOD has
// published at least one album.
export default function GallerySection() {
  const { gallery } = useDepartmentData();
  const albums = useMemo(() => sortAlbumsNewestFirst(gallery), [gallery]);

  if (albums.length === 0) return null;

  return (
    <section id="gallery-section" aria-label="Photo gallery" className="scroll-mt-16">
      <GalleryGrid albums={albums} />
    </section>
  );
}

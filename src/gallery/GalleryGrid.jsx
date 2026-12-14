import React, { useEffect, useRef, useState } from 'react';

// Print Brutalist geometry shared by the gallery pieces.
const SECTION_CLASS = 'py-12 border-t-2 border-[#111111] bg-[#E6DED4]';
const CARD_CLASS = 'rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] shadow-print';
const THUMB_BTN_CLASS =
  'block w-full p-2 rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] shadow-print-sm cursor-pointer transition-transform hover:-translate-x-px hover:-translate-y-px hover:shadow-print active:translate-x-0.5 active:translate-y-0.5 active:shadow-print-sm';
const THUMB_IMG_CLASS =
  'w-full h-40 object-cover border-2 border-[#111111] rounded-[2px] bg-[#DCD2C6]';

// Groups albums and flattens photos in display order.
function groupPhotos(albums) {
  if (!Array.isArray(albums)) return { groups: [], flat: [] };
  const groups = [];
  const flat = [];
  for (const album of albums) {
    if (!album || !Array.isArray(album.photos)) continue;
    const photos = [];
    const indices = [];
    for (const photo of album.photos) {
      if (!photo) continue;
      indices.push(flat.length);
      photos.push(photo);
      flat.push({ album, photo });
    }
    groups.push({ album, photos, indices });
  }
  return { groups, flat };
}

export default function GalleryGrid({ albums }) {
  const { groups, flat } = groupPhotos(albums);
  const [openIndex, setOpenIndex] = useState(null);
  const triggerRef = useRef(null);

  function openAt(index, trigger) {
    if (trigger) triggerRef.current = trigger;
    setOpenIndex(index);
  }

  function closeLightbox() {
    setOpenIndex(null);
    const trigger = triggerRef.current;
    if (trigger && typeof trigger.focus === 'function') {
      trigger.focus();
    }
  }

  function step(delta) {
    setOpenIndex((current) => {
      if (current === null || flat.length === 0) return current;
      return (current + delta + flat.length) % flat.length;
    });
  }

  useEffect(() => {
    if (openIndex === null) return undefined;
    function onKey(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeLightbox();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        step(-1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        step(1);
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  const active = openIndex !== null ? flat[openIndex] : null;

  return (
    <section id="gallery" className={SECTION_CLASS}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <span className="font-tech text-xs font-bold uppercase tracking-widest text-[#102D69]">
              GALLERY
            </span>
            <h2 className="font-heading text-3xl sm:text-5xl font-bold uppercase tracking-wide text-[#111111] leading-none mt-1">
              PHOTO GRID
            </h2>
          </div>
          <p className="font-sans text-xs sm:text-sm text-[#111111]/70 max-w-xl">
            Public photo wall, grouped by album. Click a thumbnail to open the lightbox.
          </p>
        </header>

        {groups.length === 0 ? (
          <div className={`${CARD_CLASS} p-6 text-center font-tech text-sm font-bold uppercase tracking-wider`}>
            NO GALLERY CONTENT
          </div>
        ) : (
          groups.map(({ album, photos, indices }) => (
            <div key={album.id} className="mt-10 space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b-2 border-[#111111] pb-2">
                <h3 className="font-heading text-xl sm:text-2xl font-bold uppercase text-[#111111] leading-none tracking-wide">
                  {album.title || 'Untitled album'}
                </h3>
                <span className="font-tech text-xs font-bold uppercase tracking-wider text-[#111111]/70">
                  {album.date || ''}
                </span>
              </div>
              {photos.length === 0 ? (
                <div className={`${CARD_CLASS} p-4 font-mono text-xs text-[#111111]/70`}>
                  NO PHOTOS IN THIS ALBUM
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {photos.map((photo, i) => {
                    const flatIndex = indices[i];
                    return (
                      <button
                        key={photo.id}
                        type="button"
                        onClick={(event) => openAt(flatIndex, event.currentTarget)}
                        className={THUMB_BTN_CLASS}
                        aria-label={`Open photo: ${photo.caption || photo.id}`}
                      >
                        <img
                          src={photo.thumbUrl || photo.url}
                          alt={photo.caption || photo.id}
                          loading="lazy"
                          decoding="async"
                          className={THUMB_IMG_CLASS}
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ))
        )}

        {active && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#111111] p-4"
            role="dialog"
            aria-modal="true"
            aria-label={active.photo.caption || active.photo.id}
            onClick={closeLightbox}
          >
            <div
              className={`${CARD_CLASS} p-4 max-w-full max-h-full overflow-auto`}
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <span className="font-tech text-xs font-bold uppercase tracking-wider text-[#102D69]">
                  {active.album.title || 'Album'} · {active.album.date || ''}
                </span>
                <button
                  type="button"
                  onClick={closeLightbox}
                  aria-label="Close lightbox"
                  className="px-2.5 py-1 rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider cursor-pointer"
                >
                  CLOSE
                </button>
              </div>
              <img
                src={active.photo.url}
                alt={active.photo.caption || active.photo.id}
                className="max-w-full max-h-[60vh] object-contain border-2 border-[#111111] rounded-[2px] bg-[#E6DED4]"
              />
              <p className="mt-3 font-sans text-sm text-[#111111]">
                {active.photo.caption || active.photo.id}
              </p>
              <div className="flex items-center justify-between gap-2 mt-3">
                <button
                  type="button"
                  onClick={() => step(-1)}
                  disabled={openIndex === 0}
                  aria-label="Previous photo"
                  className="px-2.5 py-1 rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-40 disabled:cursor-default"
                >
                  &#8249;
                </button>
                <button
                  type="button"
                  onClick={closeLightbox}
                  className="px-2.5 py-1 rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider cursor-pointer"
                >
                  CLOSE
                </button>
                <button
                  type="button"
                  onClick={() => step(1)}
                  disabled={openIndex === flat.length - 1}
                  aria-label="Next photo"
                  className="px-2.5 py-1 rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-40 disabled:cursor-default"
                >
                  &#8250;
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

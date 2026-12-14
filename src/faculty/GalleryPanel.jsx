import React, { useState, useEffect, useCallback } from 'react';
import { Images, AlertTriangle, RefreshCw, Pencil, Plus, Trash2, CheckCircle2 } from 'lucide-react';
import bundledGallery from '../data/content/gallery.json' with { type: 'json' };
import bundledEvents from '../data/content/events.json' with { type: 'json' };
import { addOp, newRecordId, removeOp, updateOp } from './contentUtils';
import {
  fetchContentCollections,
  submitContentOps,
  decideProposal
} from './api';
import { routeApiError } from './portalUtils';
import ContentReviewCard from './ContentReviewCard';
import GalleryAlbumForm from './GalleryAlbumForm';
import { albumFields, albumToForm, emptyAlbum } from './galleryUtils';

const BUTTON_CLASS =
  'btn-print inline-flex items-center gap-1.5 px-3 py-2 rounded-[2px] border-2 border-[#111111] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

export default function GalleryPanel({ token, me, onSessionExpired, onPasswordChangeRequired }) {
  const [albums, setAlbums] = useState([]);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [editor, setEditor] = useState(null); // { mode: 'add'|'edit', id, initial }
  const [review, setReview] = useState(null);

  const isHod = me?.role === 'hod';

  const handleError = useCallback(
    (err) => {
      if (routeApiError(err, { onSessionExpired, onPasswordChangeRequired })) return;
      setErrorMessage(err?.message || 'Something went wrong. Try again.');
    },
    [onSessionExpired, onPasswordChangeRequired]
  );

  const loadAll = useCallback(async () => {
    const collections = await fetchContentCollections();
    setAlbums(Array.isArray(collections?.gallery) ? collections.gallery : bundledGallery);
    setEvents(Array.isArray(collections?.events) ? collections.events : bundledEvents);
  }, []);

  // First load: state is only set after the awaited request.
  useEffect(() => {
    let cancelled = false;
    async function firstLoad() {
      await loadAll();
      if (!cancelled) setLoading(false);
    }
    firstLoad();
    return () => {
      cancelled = true;
    };
  }, [loadAll]);

  function refresh() {
    setLoading(true);
    setErrorMessage('');
    loadAll().finally(() => setLoading(false));
  }

  function startAdd() {
    setErrorMessage('');
    setNotice('');
    setReview(null);
    setEditor({ mode: 'add', id: newRecordId('alb'), initial: emptyAlbum() });
  }

  function startEdit(record) {
    setErrorMessage('');
    setNotice('');
    setReview(null);
    setEditor({ mode: 'edit', id: record.id, initial: albumToForm(record) });
  }

  function eventName(eventId) {
    if (!eventId) return '';
    return events.find((item) => item.id === eventId)?.title || '';
  }

  async function sendOps(ops, heading, rows) {
    setBusy(true);
    setErrorMessage('');
    setNotice('');
    try {
      const result = await submitContentOps(token, { ops });
      setReview({ heading, rows, proposal: result.proposal, canApprove: Boolean(result.canApprove) });
      setEditor(null);
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  function handleSave(form) {
    if (!editor) return;
    const fields = albumFields(form);
    const op = editor.mode === 'add'
      ? addOp('gallery', editor.id, fields)
      : updateOp('gallery', editor.id, fields);
    const rows = [
      ['Title', fields.title],
      ['Date', fields.date],
      ['Photos', String(fields.photos.length)],
      ['Event', eventName(fields.eventId)],
      ['Description', fields.description]
    ].filter(([, value]) => value !== '');
    sendOps(
      [op],
      editor.mode === 'add' ? 'New album submitted' : 'Album change submitted',
      rows
    );
  }

  function handleRemove(album) {
    if (!window.confirm(`Remove the album "${album.title}"? The removal waits for approval.`)) return;
    sendOps(
      [removeOp('gallery', album.id)],
      'Removal submitted',
      [['Title', album.title], ['Date', album.date], ['Photos', String((album.photos || []).length)]]
    );
  }

  async function handlePublish(current) {
    if (!current.proposal?.id) return;
    setBusy(true);
    setErrorMessage('');
    try {
      const result = await decideProposal(token, { action: 'approve', id: current.proposal.id });
      if (!result.ok) {
        setErrorMessage(result.error || 'Could not publish this change.');
        return;
      }
      setNotice('Published. The public gallery shows it after the next page load.');
      setReview(null);
      refresh();
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  function handlePhotoDeleted() {
    setNotice('Photo deleted permanently. It has been removed from every album.');
    refresh();
  }

  function renderAlbum(album) {
    const photos = Array.isArray(album.photos) ? album.photos : [];
    const cover = photos[0];
    const event = eventName(album.eventId);
    return (
      <li key={album.id} className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] p-3 min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-start gap-3 min-w-0">
          {cover ? (
            <img
              src={cover.thumbUrl}
              alt={`Cover photo of ${album.title}`}
              loading="lazy"
              className="w-full sm:w-32 h-28 object-cover border-2 border-[#111111] rounded-[2px] bg-[#DCD2C6] shrink-0"
            />
          ) : (
            <div className="w-full sm:w-32 h-28 border-2 border-dashed border-[#111111] rounded-[2px] flex items-center justify-center text-xs text-[#111111]/70 shrink-0">
              No photos
            </div>
          )}
          <div className="min-w-0 flex-1 space-y-1">
            <h3 className="font-semibold text-sm break-words">{album.title}</h3>
            <p className="text-xs text-[#111111]/75 break-words">
              {album.date}
              {' · '}
              {photos.length} photo{photos.length === 1 ? '' : 's'}
              {event ? ` · ${event}` : ''}
            </p>
            {album.description && <p className="text-xs text-[#111111]/80 break-words">{album.description}</p>}
            <div className="flex flex-wrap gap-2 pt-1">
              <button type="button" onClick={() => startEdit(album)} disabled={busy} aria-label={`Edit album ${album.title}`} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
                <Pencil className="w-3.5 h-3.5" />
                <span>Edit</span>
              </button>
              <button type="button" onClick={() => handleRemove(album)} disabled={busy} aria-label={`Remove album ${album.title}`} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#991B1B]`}>
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove album</span>
              </button>
            </div>
          </div>
        </div>
      </li>
    );
  }

  const albumList = Array.isArray(albums) ? albums.filter((album) => album && typeof album === 'object') : [];

  return (
    <section
      aria-labelledby="gallery-manage-title"
      className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print p-4 sm:p-5 space-y-5 min-w-0"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 font-tech text-[11px] font-bold uppercase tracking-widest px-2 py-0.5 bg-[#F5B700] border border-[#111111] rounded-[2px]">
            <Images className="w-3.5 h-3.5" />
            <span>EVENT PHOTOS</span>
          </div>
          <h2 id="gallery-manage-title" className="font-heading text-3xl font-bold uppercase tracking-tight leading-none mt-2">
            Gallery
          </h2>
          <p className="text-xs text-[#111111]/75 mt-1">
            Albums of event photos for the public gallery. Every change waits for HOD approval before it appears.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={refresh} disabled={loading || busy} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
          <button type="button" onClick={startAdd} disabled={busy || Boolean(editor)} className={`${BUTTON_CLASS} bg-[#102D69] text-[#F6F2EB]`}>
            <Plus className="w-3.5 h-3.5" />
            <span>New album</span>
          </button>
        </div>
      </div>

      {errorMessage && (
        <div role="alert" className="p-3 border-2 border-[#111111] rounded-[2px] bg-[#FEF2F2] text-xs text-[#991B1B] font-medium flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="break-words">{errorMessage}</span>
        </div>
      )}
      {notice && (
        <div role="status" className="p-3 border-2 border-[#111111] rounded-[2px] bg-[#F0FDF4] text-xs text-[#166534] font-medium flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="break-words">{notice}</span>
        </div>
      )}

      <ContentReviewCard
        review={review}
        busy={busy}
        onPublish={handlePublish}
        onDismiss={() => setReview(null)}
      />

      {editor && (
        <GalleryAlbumForm
          key={`${editor.mode}-${editor.id}`}
          mode={editor.mode}
          initialForm={editor.initial}
          events={events}
          token={token}
          isHod={isHod}
          busy={busy}
          onSubmit={handleSave}
          onCancel={() => setEditor(null)}
          onPhotoDeleted={handlePhotoDeleted}
          onSessionExpired={onSessionExpired}
          onPasswordChangeRequired={onPasswordChangeRequired}
        />
      )}

      {loading && <p className="font-tech text-xs font-bold uppercase tracking-widest text-[#102D69]">Loading gallery...</p>}

      {!loading && albumList.length === 0 && <p className="text-xs text-[#111111]/70">No albums yet.</p>}

      {!loading && albumList.length > 0 && (
        <div className="space-y-2 min-w-0">
          <h3 className="font-tech text-sm font-bold uppercase tracking-wider">
            Albums <span className="text-[#111111]/60">({albumList.length})</span>
          </h3>
          <ul className="space-y-3 min-w-0">{albumList.map(renderAlbum)}</ul>
        </div>
      )}
    </section>
  );
}

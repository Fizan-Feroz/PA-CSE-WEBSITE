import React, { useEffect, useId, useRef, useState } from 'react';
import { AlertTriangle, Save, Trash2, X } from 'lucide-react';
import { resizeImage } from '../gallery/resizeImage.js';
import { deleteGalleryPhoto, uploadGalleryPhoto } from './api';
import { routeApiError } from './portalUtils';
import {
  FULL_MAX_EDGE,
  MAX_FULL_BYTES,
  MAX_PHOTOS_PER_ALBUM,
  MAX_THUMB_BYTES,
  THUMB_MAX_EDGE,
  base64FromDataUrl,
  checkAlbumForm,
  decodedBytes,
  safeUploadName
} from './galleryUtils';

const FIELD_CLASS =
  'w-full px-3 py-2 bg-[#E6DED4] border-2 border-[#111111] rounded-[2px] text-sm font-sans focus:outline-none focus:bg-[#F6F2EB]';
const LABEL_CLASS = 'block font-tech text-[11px] font-bold uppercase tracking-wider';
const BUTTON_CLASS =
  'btn-print inline-flex items-center gap-1.5 px-3 py-2 rounded-[2px] border-2 border-[#111111] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
const FILE_INPUT_CLASS =
  'block w-full text-xs file:mr-3 file:px-3 file:py-2 file:border-2 file:border-[#111111] file:rounded-[2px] file:bg-[#F6F2EB] file:font-tech file:text-xs file:font-bold file:uppercase file:cursor-pointer disabled:opacity-50';

const FULL_QUALITIES = [0.82, 0.7, 0.6];
const THUMB_QUALITIES = [0.8, 0.65, 0.5];

// Re-encodes until the image fits the server limit, lowering quality step by step.
async function encodeWithinLimit(file, maxEdge, maxBytes, qualities) {
  for (const quality of qualities) {
    const { dataUrl } = await resizeImage(file, maxEdge, quality);
    const data = base64FromDataUrl(dataUrl);
    if (decodedBytes(data) <= maxBytes) return data;
  }
  throw new Error('This photo is still too large after shrinking. Try a smaller image.');
}

function messageForUpload(err) {
  if (err?.status === 507) return 'Gallery storage is full. Ask the HOD to free space.';
  if (err?.status) return err.message;
  if (err?.name === 'InvalidStateError' || err?.name === 'NotSupportedError' || err?.name === 'TypeError') {
    return 'This file is not an image this browser can read.';
  }
  return err?.message || 'Upload failed. Try this photo again.';
}

export default function GalleryAlbumForm({
  mode,
  initialForm,
  events,
  token,
  isHod,
  busy,
  onSubmit,
  onCancel,
  onPhotoDeleted,
  onSessionExpired,
  onPasswordChangeRequired
}) {
  const uid = useId();
  const [form, setForm] = useState(initialForm);
  const [consent, setConsent] = useState(false);
  const [progress, setProgress] = useState(null); // { done, total, name }
  const [photoErrors, setPhotoErrors] = useState([]);
  const [formError, setFormError] = useState('');
  const [deletingId, setDeletingId] = useState('');
  const mountedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  function updateField(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function updatePhotoCaption(photoId, caption) {
    setForm((current) => ({
      ...current,
      photos: current.photos.map((photo) => (photo.id === photoId ? { ...photo, caption } : photo))
    }));
  }

  async function uploadOne(file) {
    const data = await encodeWithinLimit(file, FULL_MAX_EDGE, MAX_FULL_BYTES, FULL_QUALITIES);
    const thumb = await encodeWithinLimit(file, THUMB_MAX_EDGE, MAX_THUMB_BYTES, THUMB_QUALITIES);
    return uploadGalleryPhoto(token, { name: safeUploadName(file.name), data, thumb });
  }

  // Uploads one file at a time so a bad file only fails itself and progress stays visible.
  async function handleFiles(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!consent) {
      setFormError('Tick the consent box before adding photos.');
      return;
    }
    if (!files.length) return;

    const room = Math.max(0, MAX_PHOTOS_PER_ALBUM - form.photos.length);
    const queue = files.slice(0, room);
    const skipped = files.length - queue.length;
    setFormError('');
    setPhotoErrors(
      skipped > 0
        ? [{ name: 'Extra files', message: `This album has room for ${room} more photo(s). ${skipped} file(s) were not added.` }]
        : []
    );
    if (!queue.length) return;

    setProgress({ done: 0, total: queue.length, name: queue[0].name });
    for (let index = 0; index < queue.length; index += 1) {
      if (!mountedRef.current) return;
      const file = queue[index];
      setProgress({ done: index, total: queue.length, name: file.name });
      try {
        const uploaded = await uploadOne(file);
        if (!mountedRef.current) return;
        setForm((current) => ({
          ...current,
          photos: [
            ...current.photos,
            { id: uploaded.id, url: uploaded.url, thumbUrl: uploaded.thumbUrl, caption: '' }
          ]
        }));
      } catch (err) {
        if (routeApiError(err, { onSessionExpired, onPasswordChangeRequired })) break;
        if (!mountedRef.current) return;
        setPhotoErrors((current) => [...current, { name: file.name, message: messageForUpload(err) }]);
      }
    }
    if (mountedRef.current) setProgress(null);
  }

  async function handleDeletePermanently(photo) {
    if (!window.confirm('Delete this photo permanently? It is removed from every album now and cannot be undone.')) {
      return;
    }
    setDeletingId(photo.id);
    setFormError('');
    try {
      await deleteGalleryPhoto(token, { id: photo.id });
      if (!mountedRef.current) return;
      setForm((current) => ({ ...current, photos: current.photos.filter((item) => item.id !== photo.id) }));
      onPhotoDeleted?.(photo.id);
    } catch (err) {
      if (!routeApiError(err, { onSessionExpired, onPasswordChangeRequired }) && mountedRef.current) {
        setFormError(err?.message || 'Could not delete this photo.');
      }
    } finally {
      if (mountedRef.current) setDeletingId('');
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (progress) return;
    const problem = checkAlbumForm(form);
    if (problem) {
      setFormError(problem);
      return;
    }
    setFormError('');
    onSubmit(form);
  }

  const uploading = progress !== null;
  const photoCount = form.photos.length;
  const ids = {
    title: `${uid}-title`,
    date: `${uid}-date`,
    event: `${uid}-event`,
    description: `${uid}-description`,
    consent: `${uid}-consent`,
    files: `${uid}-files`
  };

  return (
    <form
      onSubmit={handleSubmit}
      aria-label={mode === 'add' ? 'New album' : 'Edit album'}
      className="border-2 border-[#111111] rounded-[2px] bg-[#E6DED4] p-3 sm:p-4 space-y-4 min-w-0"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-tech text-sm font-bold uppercase tracking-wider">
          {mode === 'add' ? 'New album' : 'Edit album'}
        </h3>
        <button type="button" onClick={onCancel} aria-label="Close album form" className="p-0.5 hover:bg-[#111111]/10 rounded-[2px] cursor-pointer">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="space-y-1 md:col-span-2 min-w-0">
          <label htmlFor={ids.title} className={LABEL_CLASS}>Album title</label>
          <input id={ids.title} value={form.title} onChange={(e) => updateField('title', e.target.value)} maxLength={200} className={FIELD_CLASS} />
        </div>
        <div className="space-y-1 min-w-0">
          <label htmlFor={ids.date} className={LABEL_CLASS}>Date</label>
          <input id={ids.date} type="date" value={form.date} onChange={(e) => updateField('date', e.target.value)} className={FIELD_CLASS} />
        </div>
        <div className="space-y-1 min-w-0">
          <label htmlFor={ids.event} className={LABEL_CLASS}>Linked event (optional)</label>
          <select id={ids.event} value={form.eventId} onChange={(e) => updateField('eventId', e.target.value)} className={FIELD_CLASS}>
            <option value="">No event</option>
            {events.map((item) => (
              <option key={item.id} value={item.id}>{item.title}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1 md:col-span-2 min-w-0">
          <label htmlFor={ids.description} className={LABEL_CLASS}>Description (optional)</label>
          <textarea id={ids.description} rows={2} value={form.description} onChange={(e) => updateField('description', e.target.value)} className={FIELD_CLASS} />
        </div>
      </div>

      <fieldset className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] p-3 space-y-3 min-w-0">
        <legend className="font-tech text-xs font-bold uppercase tracking-wider px-1">Photos</legend>

        <div className="flex items-start gap-2">
          <input
            id={ids.consent}
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            className="mt-0.5 w-4 h-4 shrink-0 accent-[#102D69]"
          />
          <label htmlFor={ids.consent} className="text-xs font-semibold leading-snug">
            People in these photos agreed to them being published
          </label>
        </div>

        <div className="space-y-1 min-w-0">
          <label htmlFor={ids.files} className={LABEL_CLASS}>Add photos</label>
          <input
            id={ids.files}
            type="file"
            accept="image/*"
            multiple
            disabled={!consent || uploading || busy}
            onChange={handleFiles}
            className={FILE_INPUT_CLASS}
          />
          <p className="text-[11px] text-[#111111]/70">
            Each photo is resized in your browser (1600 px, with a 400 px thumbnail) and uploaded one at a time.
            Photos you add but do not submit are removed after 24 hours.
          </p>
        </div>

        {progress && (
          <div className="space-y-1 min-w-0">
            <p role="status" className="text-xs font-semibold break-words">
              Uploading {progress.done + 1} of {progress.total}: {progress.name}
            </p>
            <div
              role="progressbar"
              aria-label="Photo upload progress"
              aria-valuemin={0}
              aria-valuemax={progress.total}
              aria-valuenow={progress.done}
              className="h-3 border-2 border-[#111111] rounded-[2px] bg-[#E6DED4] overflow-hidden"
            >
              <div className="h-full bg-[#102D69]" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
            </div>
          </div>
        )}

        {photoErrors.length > 0 && (
          <ul role="alert" className="space-y-1 text-xs text-[#991B1B] font-medium">
            {photoErrors.map((item, index) => (
              <li key={`${item.name}-${index}`} className="flex items-start gap-2 min-w-0">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span className="break-words min-w-0">
                  <strong>{item.name}:</strong> {item.message}
                </span>
              </li>
            ))}
          </ul>
        )}

        <p className="font-tech text-xs font-bold uppercase tracking-wider">
          {photoCount} of {MAX_PHOTOS_PER_ALBUM} photos
        </p>

        {photoCount === 0 ? (
          <p className="text-xs text-[#111111]/70">No photos yet. An album needs at least one photo.</p>
        ) : (
          <ul className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 min-w-0">
            {form.photos.map((photo, index) => {
              const number = index + 1;
              const captionId = `${uid}-caption-${index}`;
              return (
                <li key={photo.id} className="border-2 border-[#111111] rounded-[2px] bg-[#E6DED4] p-2 space-y-2 min-w-0">
                  <img
                    src={photo.thumbUrl}
                    alt={photo.caption ? photo.caption : `Photo ${number}`}
                    loading="lazy"
                    className="w-full h-28 object-cover border-2 border-[#111111] rounded-[2px] bg-[#DCD2C6]"
                  />
                  <div className="space-y-1 min-w-0">
                    <label htmlFor={captionId} className="block font-tech text-[10px] font-bold uppercase tracking-wider">
                      Caption for photo {number}
                    </label>
                    <input
                      id={captionId}
                      value={photo.caption}
                      maxLength={200}
                      onChange={(e) => updatePhotoCaption(photo.id, e.target.value)}
                      className="w-full px-2 py-1 bg-[#F6F2EB] border-2 border-[#111111] rounded-[2px] text-xs font-sans"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={busy || uploading || deletingId === photo.id}
                      onClick={() => setForm((current) => ({ ...current, photos: current.photos.filter((item) => item.id !== photo.id) }))}
                      aria-label={`Remove photo ${number} from this album`}
                      className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111] text-[10px] px-2 py-1`}
                    >
                      <span>Remove</span>
                    </button>
                    {isHod && (
                      <button
                        type="button"
                        disabled={busy || uploading || deletingId === photo.id}
                        onClick={() => handleDeletePermanently(photo)}
                        aria-label={`Delete photo ${number} permanently`}
                        className={`${BUTTON_CLASS} bg-[#FEF2F2] text-[#991B1B] text-[10px] px-2 py-1`}
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>{deletingId === photo.id ? 'Deleting...' : 'Delete permanently'}</span>
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </fieldset>

      {formError && (
        <div role="alert" className="p-3 border-2 border-[#111111] rounded-[2px] bg-[#FEF2F2] text-xs text-[#991B1B] font-medium flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="break-words">{formError}</span>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy || uploading} className={`${BUTTON_CLASS} bg-[#102D69] text-[#F6F2EB]`}>
          <Save className="w-3.5 h-3.5" />
          <span>{busy ? 'Submitting...' : 'Submit for approval'}</span>
        </button>
        <button type="button" onClick={onCancel} disabled={busy} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
          <span>Cancel</span>
        </button>
      </div>
    </form>
  );
}

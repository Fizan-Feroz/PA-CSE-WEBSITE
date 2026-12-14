// Form helpers for the Gallery screen. Pure functions only, so the rules (what an album
// looks like, which fields a submit sends, size limits for photo uploads) are easy to test.
import { formatEventRange } from '../../shared/events.js';
import { todayIso } from '../../shared/notices.js';

export const MAX_PHOTOS_PER_ALBUM = 60;
export const MAX_TITLE_LENGTH = 200;
// Limits the server enforces on each upload (decoded bytes, JPEG only).
export const MAX_FULL_BYTES = 2 * 1024 * 1024;
export const MAX_THUMB_BYTES = 200 * 1024;
export const FULL_MAX_EDGE = 1600;
export const THUMB_MAX_EDGE = 400;

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function emptyAlbum() {
  return {
    title: '',
    date: todayIso(),
    description: '',
    eventId: '',
    photos: []
  };
}

// Albums store the date as display text ("Dec 15, 2026"); the form uses an ISO day.
export function isoFromAlbumDate(text) {
  const match = /^([A-Za-z]{3})[a-z]*\.? (\d{1,2}), (\d{4})$/.exec(String(text || '').trim());
  if (!match) return '';
  const month = MONTH_NAMES.findIndex((name) => name.toLowerCase() === match[1].toLowerCase());
  if (month < 0) return '';
  return `${match[3]}-${String(month + 1).padStart(2, '0')}-${String(Number(match[2])).padStart(2, '0')}`;
}

export function albumDateText(iso) {
  return formatEventRange(iso);
}

export function albumToForm(record) {
  return {
    title: record.title || '',
    date: isoFromAlbumDate(record.date) || todayIso(),
    description: record.description || '',
    eventId: record.eventId || '',
    photos: Array.isArray(record.photos)
      ? record.photos.map((photo) => ({
          id: photo.id,
          url: photo.url,
          thumbUrl: photo.thumbUrl,
          caption: photo.caption || ''
        }))
      : []
  };
}

// Returns the first problem as a sentence, or '' when the album can be submitted.
export function checkAlbumForm(form) {
  if (!String(form.title ?? '').trim()) return 'Give the album a title.';
  if (String(form.title).trim().length > MAX_TITLE_LENGTH) {
    return `The title must be ${MAX_TITLE_LENGTH} characters or fewer.`;
  }
  if (!albumDateText(form.date)) return 'Choose a valid date for the album.';
  if (!form.photos.length) return 'Add at least one photo, or remove the album instead.';
  if (form.photos.length > MAX_PHOTOS_PER_ALBUM) {
    return `An album can hold at most ${MAX_PHOTOS_PER_ALBUM} photos.`;
  }
  return '';
}

export function albumFields(form) {
  return {
    title: form.title.trim(),
    date: albumDateText(form.date),
    description: form.description.trim(),
    eventId: form.eventId || '',
    photos: form.photos.map((photo) => ({
      id: photo.id,
      url: photo.url,
      thumbUrl: photo.thumbUrl,
      caption: String(photo.caption || '').trim()
    }))
  };
}

export const ALBUM_LABELS = {
  title: 'Title',
  date: 'Date',
  description: 'Description',
  eventName: 'Event'
};

// Approximate decoded size of a base64 string, in bytes.
export function decodedBytes(base64) {
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}

// Strips the "data:image/jpeg;base64," prefix that canvas.toDataURL adds.
export function base64FromDataUrl(dataUrl) {
  const comma = String(dataUrl || '').indexOf(',');
  return comma >= 0 ? dataUrl.slice(comma + 1) : '';
}

export function safeUploadName(name) {
  const base = String(name || 'photo').replace(/\.[^.]+$/, '');
  const cleaned = base.replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return `${cleaned || 'photo'}.jpg`;
}

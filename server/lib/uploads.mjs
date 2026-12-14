// Gallery photo bookkeeping: which uploads are still used, removal, and cleanup of the rest.
import { isPlainObject } from './ops.mjs';
import { GALLERY_FILE_PATTERN, galleryFileNames } from './store.mjs';

export const UNUSED_UPLOAD_MS = 24 * 60 * 60 * 1000;

const URL_PREFIX = '/api/files/';
const fileName = (url) =>
  typeof url === 'string' && url.startsWith(URL_PREFIX) ? url.slice(URL_PREFIX.length) : '';

// An error message when an album being added or changed names a photo that is not on this server.
export async function missingPhotoError(tx, preview) {
  for (const item of preview) {
    if (item.collection !== 'gallery') continue;
    for (const photo of item.after?.photos || []) {
      for (const url of [photo.url, photo.thumbUrl]) {
        if (!(await tx.hasGalleryFile(fileName(url)))) {
          return `gallery/${item.id}: a photo has not been uploaded or was deleted.`;
        }
      }
    }
  }
  return '';
}

function collectFileNames(value, out) {
  if (typeof value === 'string') {
    const name = fileName(value);
    if (GALLERY_FILE_PATTERN.test(name)) out.add(name);
  } else if (Array.isArray(value)) {
    value.forEach((item) => collectFileNames(item, out));
  } else if (isPlainObject(value)) {
    Object.values(value).forEach((item) => collectFileNames(item, out));
  }
  return out;
}

// Deletes uploads older than 24 hours that content, pending proposals, history and snapshots
// no longer mention. Runs under the store lock; returns the deleted ids.
export function cleanupUnusedUploads({ store, baseContent, now = () => Date.now() }) {
  return store.transact(async (tx) => {
    const old = (await tx.listGalleryPhotos()).filter((p) => now() - p.createdMs >= UNUSED_UPLOAD_MS);
    if (old.length === 0) return [];
    const proposals = await tx.readProposals();
    const used = collectFileNames(
      [
        baseContent.gallery || [],
        await tx.readContent(),
        proposals.filter((p) => p?.status === 'pending'),
        await tx.readHistory(),
        await tx.readSnapshots()
      ],
      new Set()
    );
    const removed = [];
    for (const { id } of old) {
      if (galleryFileNames(id).some((name) => used.has(name))) continue;
      if (await tx.deleteGalleryPhoto(id)) removed.push(id);
    }
    return removed;
  });
}

// Drops the photo from every album in `collections`; albums left empty go too.
function scrub(collections, names) {
  if (!Array.isArray(collections?.gallery)) return 0;
  let changed = 0;
  collections.gallery = collections.gallery.flatMap((album) => {
    const photos = album.photos.filter(
      (p) => !names.has(fileName(p.url)) && !names.has(fileName(p.thumbUrl))
    );
    if (photos.length === album.photos.length) return [album];
    changed += 1;
    return photos.length > 0 ? [{ ...album, photos }] : [];
  });
  return changed;
}

// A photo removal request: files go now, and neither the live page nor an undo can bring it back.
// Returns { albums } (published albums changed), or null when there is no such photo.
export function removePhoto({ store, id }) {
  return store.transact(async (tx) => {
    const names = new Set(galleryFileNames(id));
    const content = await tx.readContent();
    const albums = scrub(content.collections, names);
    if (albums > 0) await tx.writeContent(content);

    const snapshots = await tx.readSnapshots();
    let inSnapshots = 0;
    for (const snapshot of Object.values(snapshots)) inSnapshots += scrub(snapshot?.collections, names);
    if (inSnapshots > 0) await tx.writeSnapshots(snapshots);

    const existed = await tx.deleteGalleryPhoto(id);
    return existed || albums > 0 ? { albums } : null;
  });
}

// Photos of tasks (an invoice, a receipt). Taken or picked on the device, made
// smaller, kept on the device at once (IndexedDB) and sent to the server when
// there is a connection; other devices fetch them from there.

import { clear, createStore, del, get, set } from 'idb-keyval';
import { newId } from './lib/ids';
import { readLocal, writeLocal } from './store/local';
import { store } from './store/store';
import { api, ApiError, serverState } from './server';
import { STORAGE_PREFIX } from './stage';

/** Long side in px: an A4 invoice stays readable, the file stays small. */
const MAX_SIDE = 2000;
const QUALITY = 0.82;

let idb: ReturnType<typeof createStore> | null = null;
function db() {
  if (!idb) idb = createStore(`${STORAGE_PREFIX}photos`, 'photos');
  return idb;
}

// not on the server yet, and to be taken off it (both wait for a connection)
const pending = () => readLocal<string[]>('photos-pending', []);
const setPending = (ids: string[]) => writeLocal('photos-pending', ids);
const gone = () => readLocal<string[]>('photos-gone', []);
const setGone = (ids: string[]) => writeLocal('photos-gone', ids);

export const unsentPhotos = (): number => pending().length;

/** The photos on this device go with the rest of the data (signed out, or someone else signs in). */
export async function clearPhotos(): Promise<void> {
  setPending([]);
  setGone([]);
  await clear(db()).catch(() => {});
}

/** A picked or taken picture as a smaller JPEG (turned the right way up). */
export async function shrink(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('jpeg'))), 'image/jpeg', QUALITY);
  });
}

export async function addPhoto(taskId: string, file: Blob): Promise<string> {
  const blob = await shrink(file);
  const id = newId();
  await set(id, blob, db());
  const task = store.task(taskId);
  if (task) store.updateTask(taskId, { photos: [...(task.photos ?? []), id] });
  setPending([...pending(), id]);
  void uploadPending();
  return id;
}

export async function removePhoto(taskId: string, id: string): Promise<void> {
  const task = store.task(taskId);
  if (task) store.updateTask(taskId, { photos: (task.photos ?? []).filter((p) => p !== id) });
  await forget([id]);
}

/** A task goes, and its photos with it (on the device and on the server). */
export function deleteTask(taskId: string): void {
  // out of a surprise package a moment ago: it stays
  if (store.giftLocked(taskId)) return;
  const ids = store.task(taskId)?.photos ?? [];
  store.deleteTask(taskId);
  if (ids.length) void forget(ids);
}

async function forget(ids: string[]) {
  setPending(pending().filter((p) => !ids.includes(p)));
  setGone([...gone(), ...ids]);
  for (const id of ids) await del(id, db()).catch(() => {});
  await uploadPending();
}

/** The picture itself: from the device if it is there, else from the server. */
export async function photoBlob(id: string): Promise<Blob | null> {
  const local = await get<Blob>(id, db()).catch(() => undefined);
  if (local) return local;
  if (serverState().mode !== 'signedIn') return null;
  const res = await fetch(photoAddress(id), { credentials: 'same-origin' });
  if (!res.ok) return null;
  const blob = await res.blob();
  await set(id, blob, db()).catch(() => {});
  return blob;
}

export function photoAddress(id: string): string {
  return `api.php?action=photo&id=${encodeURIComponent(id)}`;
}

let uploading = false;

/** Send what has not reached the server yet; runs after every sync, too. */
export async function uploadPending(): Promise<void> {
  if (uploading || serverState().mode !== 'signedIn') return;
  uploading = true;
  try {
    for (const id of pending()) {
      const blob = await get<Blob>(id, db()).catch(() => undefined);
      // (one the server does not take must not hold up the others)
      if (blob && !(await reached(api('photo_put', { id, data: await base64(blob) })))) continue;
      setPending(pending().filter((p) => p !== id));
    }
    for (const id of gone()) {
      if (await reached(api('photo_delete', { id }))) setGone(gone().filter((p) => p !== id));
    }
  } catch {
    /* no connection: the next sync tries again */
  } finally {
    uploading = false;
  }
}

/** Whether the server did it; without a connection (or signed out) this ends in the error. */
async function reached(call: Promise<unknown>): Promise<boolean> {
  try {
    await call;
    return true;
  } catch (err) {
    if (err instanceof ApiError && err.status !== 401 && err.code !== 'no_server') return false;
    throw err;
  }
}

function base64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

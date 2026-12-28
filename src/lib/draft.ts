/**
 * Keeps an identified photo in this browser while someone logs in, so that it
 * never has to be stored on the server unless they add it to the map.
 */
import type { IdentifyResult } from "./identify";

export type Draft = {
  photo: File;
  /** Something to show for a photo this browser can't show itself, such as HEIC. */
  shown?: Blob;
  result: IdentifyResult;
  /** The suggestion the person picked, when the AI gave several. */
  chosen?: string;
  savedAt: number;
};

const DATABASE = "zetheon";
const STORE = "draft";
const KEY = "current";
/** As long as the server honours a ticket. */
const MAX_AGE_MS = 24 * 3_600_000;

function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>) {
  const database = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE, mode);
      const request = work(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

export async function saveDraft(
  photo: File,
  result: IdentifyResult,
  chosen?: string,
  shown?: Blob,
) {
  // Copied into memory first: a file picked from a phone's gallery can become
  // unreadable once the page that picked it has gone.
  const copy = new File([await photo.arrayBuffer()], photo.name, { type: photo.type });
  const draft: Draft = { photo: copy, shown, result, chosen, savedAt: Date.now() };
  await run("readwrite", (store) => store.put(draft, KEY));
}

export async function loadDraft(): Promise<Draft | null> {
  try {
    const draft = (await run("readonly", (store) => store.get(KEY))) as Draft | undefined;
    if (!draft) return null;
    if (Date.now() - draft.savedAt < MAX_AGE_MS) return draft;
    await clearDraft();
    return null;
  } catch {
    return null;
  }
}

const added = new Set<string>();
const listeners = new Set<() => void>();

/** True once the photo behind this result is on the map. */
export const isAdded = (ticket: string) => added.has(ticket);

export function onAdded(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export async function clearDraft(addedTicket?: string) {
  if (addedTicket) {
    added.add(addedTicket);
    for (const listener of listeners) listener();
  }
  await run("readwrite", (store) => store.delete(KEY)).catch(() => {});
}

import Constants from 'expo-constants';
import { Directory, File, FileMode, Paths, type FileHandle } from 'expo-file-system';
import { useSyncExternalStore } from 'react';
import { AppBook, BookError, BookInfo } from './appBook';
import { BookManifest, bookBaseUrl, parseManifest } from './source';

/**
 * The opening book on this phone: whether it is downloaded, the download itself, and the open book.
 * The book lives in the app's documents folder (not the cache, which the system may clear). A download
 * goes to a ".part" file and replaces the book only once it has been checked, so an interrupted or
 * damaged download never replaces a working book.
 */

export type BookState =
  /** Looking for a downloaded book. */
  | { kind: 'loading' }
  /** No book on this phone. `manifest` describes the one that can be downloaded, once fetched. */
  | { kind: 'none'; available: boolean; manifest?: BookManifest; error?: string }
  | { kind: 'downloading'; written: number; total: number }
  | { kind: 'ready'; info: BookInfo; bytes: number };

const dir = () => new Directory(Paths.document, 'book');
const bookFile = () => new File(dir(), 'book.ofb');
const partFile = () => new File(dir(), 'book.ofb.part');
/** Leave this much space free on the phone after the download. */
const SPARE_BYTES = 100e6;

let state: BookState = { kind: 'loading' };
let book: AppBook | null = null;
let handle: FileHandle | null = null;
let abort: AbortController | null = null;
const listeners = new Set<() => void>();

function set(next: BookState) {
  state = next;
  listeners.forEach((l) => l());
}

const baseUrl = () =>
  bookBaseUrl(__DEV__ && process.env.EXPO_PUBLIC_BOOK_FROM_DEV_SERVER === '1', Constants.expoConfig?.hostUri);
const message = (e: unknown) => String((e as Error)?.message ?? e);

/** Opens a book file for lookups. The handle stays open while the book is in use. */
function open(file: File): { book: AppBook; handle: FileHandle } {
  const h = file.open(FileMode.ReadOnly);
  try {
    const size = h.size ?? file.size;
    const b = new AppBook({
      size,
      read(offset, length) {
        h.offset = offset;
        return h.readBytesSync(Math.min(length, Math.max(0, size - offset)));
      },
    });
    return { book: b, handle: h };
  } catch (e) {
    h.close();
    throw e;
  }
}

function close() {
  handle?.close();
  handle = null;
  book = null;
}

/** Finds out what can be downloaded. Errors are shown in the state rather than thrown. */
async function fetchManifest(): Promise<void> {
  const base = baseUrl();
  if (!base) return set({ kind: 'none', available: false });
  try {
    const res = await fetch(`${base}book.json`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`The server answered ${res.status}.`);
    set({ kind: 'none', available: true, manifest: parseManifest(await res.json()) });
  } catch (e) {
    set({ kind: 'none', available: true, error: `Could not reach the book server. ${message(e)}` });
  }
}

let started = false;
/**
 * Looks for a downloaded book. Safe to call more than once, and during render: it sets the first state
 * without notifying anyone (nobody can be listening yet), and later changes arrive asynchronously.
 */
export function initBook(): void {
  if (started) return;
  started = true;
  try {
    const f = bookFile();
    if (f.exists) {
      ({ book, handle } = open(f));
      state = { kind: 'ready', info: book.info, bytes: f.size };
      return;
    }
  } catch {
    // A damaged book: drop it, so it can be downloaded again.
    close();
    try { bookFile().delete(); } catch { /* already gone */ }
  }
  state = { kind: 'none', available: !!baseUrl() };
  void fetchManifest();
}

/** Tries again to find out what can be downloaded (after an error, for example). */
export function refreshBook(): void {
  if (state.kind === 'none' || state.kind === 'loading') void fetchManifest();
}

/** Downloads the book described by the manifest, checks it, and starts using it. */
export async function downloadBook(): Promise<void> {
  if (state.kind !== 'none' || !state.manifest) return;
  const manifest = state.manifest, base = baseUrl();
  if (!base) return;
  if (Paths.availableDiskSpace < manifest.bytes + SPARE_BYTES) {
    const need = Math.ceil((manifest.bytes + SPARE_BYTES) / 1e6);
    return set({ ...state, error: `Not enough free space. The book needs about ${need} MB free.` });
  }
  const d = dir();
  if (!d.exists) d.create({ intermediates: true });
  const part = partFile();
  if (part.exists) part.delete();
  abort = new AbortController();
  set({ kind: 'downloading', written: 0, total: manifest.bytes });
  let last = 0;
  try {
    const task = File.createDownloadTask(`${base}${manifest.file}`, part, {
      signal: abort.signal,
      // The dev server is plain http on the local network: keep that download in the app's own session.
      sessionType: base.startsWith('http:') ? 'foreground' : 'background',
      onProgress: ({ bytesWritten }) => {
        if (bytesWritten - last >= manifest.bytes / 200 || bytesWritten === manifest.bytes) {
          last = bytesWritten;
          set({ kind: 'downloading', written: bytesWritten, total: manifest.bytes });
        }
      },
    });
    const file = await task.downloadAsync();
    if (!file) throw new Error('The download was stopped.');
    const got = partFile();
    if (got.size !== manifest.bytes) throw new BookError(`The download is incomplete (${got.size} of ${manifest.bytes} bytes).`);
    // Check the file is a complete, readable book before it replaces anything.
    open(got).handle.close();
    close();
    const final = bookFile();
    if (final.exists) final.delete();
    got.moveSync(final);
    ({ book, handle } = open(bookFile()));
    set({ kind: 'ready', info: book.info, bytes: bookFile().size });
  } catch (e) {
    try { if (partFile().exists) partFile().delete(); } catch { /* nothing to clean up */ }
    const cancelled = abort?.signal.aborted;
    set({ kind: 'none', available: true, manifest, error: cancelled ? undefined : `The download failed. ${message(e)}` });
  } finally {
    abort = null;
  }
}

export function cancelDownload(): void {
  abort?.abort();
}

/** Deletes the downloaded book from this phone. */
export function deleteBook(): void {
  close();
  try { if (bookFile().exists) bookFile().delete(); } catch { /* already gone */ }
  set({ kind: 'none', available: !!baseUrl() });
  void fetchManifest();
}

/** The open book, or null if none is downloaded. */
export function getBook(): AppBook | null {
  return book;
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** The book's state, kept up to date (re-renders on progress and changes). */
export function useBookState(): BookState {
  initBook();
  return useSyncExternalStore(subscribe, () => state);
}

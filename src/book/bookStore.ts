import Constants from 'expo-constants';
import { Directory, File, FileMode, Paths, type FileHandle } from 'expo-file-system';
import { useSyncExternalStore } from 'react';
import { AppBook, BookError, BookInfo } from './appBook';
import { ServerError, downloadError } from './downloadError';
import { BookManifest, bookBaseUrl, isDifferentBook, parseManifest } from './source';

/**
 * The opening book on this phone: whether it is downloaded, the download itself, and the open book.
 * The book lives in the app's documents folder (not the cache, which the system may clear). A download
 * goes to a ".part" file and replaces the book only once it has been checked, so an interrupted or
 * damaged download never replaces a working book. When a different book is published, the one on the
 * phone keeps working while the new one downloads, and is replaced only once the new one has been checked.
 */

export type BookState =
  /** Looking for a downloaded book. */
  | { kind: 'loading' }
  /** No book on this phone. `manifest` describes the one that can be downloaded, once fetched. */
  | { kind: 'none'; available: boolean; manifest?: BookManifest; error?: string }
  | { kind: 'downloading'; written: number; total: number }
  | {
      kind: 'ready';
      info: BookInfo;
      bytes: number;
      /** A different (newer) published book, if there is one. */
      update?: BookManifest;
      /** Progress while that book downloads; the current book stays in use meanwhile. */
      updating?: { written: number; total: number };
      updateError?: string;
    };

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
/** The message to show for a failure. The details go to the log. */
function message(e: unknown): string {
  console.warn('Opening book:', e);
  return downloadError(e);
}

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
    if (!res.ok) throw new ServerError(res.status);
    set({ kind: 'none', available: true, manifest: parseManifest(await res.json()) });
  } catch (e) {
    set({ kind: 'none', available: true, error: message(e) });
  }
}

/** Asks the server whether a different book has been published, and offers it. Quiet on errors. */
async function checkForUpdate(): Promise<void> {
  const base = baseUrl();
  if (!base || state.kind !== 'ready') return;
  try {
    const res = await fetch(`${base}book.json`, { cache: 'no-store' });
    if (!res.ok) return;
    const manifest = parseManifest(await res.json());
    if (state.kind === 'ready' && !state.updating && isDifferentBook(state.info, manifest)) set({ ...state, update: manifest });
  } catch {
    // Offline, or a book this version cannot use: keep the current book without fuss.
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
      void checkForUpdate();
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

/** Tries again to find out what can be downloaded (after an error, for example), or checks for a newer book. */
export function refreshBook(): void {
  if (state.kind === 'none' || state.kind === 'loading') void fetchManifest();
  else if (state.kind === 'ready' && !state.updating) void checkForUpdate();
}

/**
 * Downloads the book a manifest describes into the ".part" file, checks it is complete and readable,
 * then puts it in place of any current book and starts using it. Throws on failure, leaving the
 * current book as it was.
 */
async function fetchBook(manifest: BookManifest, base: string, progress: (written: number) => void): Promise<void> {
  // Any current book stays until the new one is checked, so the new one needs its own room.
  if (Paths.availableDiskSpace < manifest.bytes + SPARE_BYTES) {
    const need = Math.ceil((manifest.bytes + SPARE_BYTES) / 1e6);
    throw new BookError(`Not enough free space. The book needs about ${need} MB free.`);
  }
  const d = dir();
  if (!d.exists) d.create({ intermediates: true });
  const part = partFile();
  if (part.exists) part.delete();
  abort = new AbortController();
  let last = 0;
  try {
    const task = File.createDownloadTask(`${base}${manifest.file}`, part, {
      signal: abort.signal,
      // The dev server is plain http on the local network: keep that download in the app's own session.
      sessionType: base.startsWith('http:') ? 'foreground' : 'background',
      onProgress: ({ bytesWritten }) => {
        if (bytesWritten - last >= manifest.bytes / 200 || bytesWritten === manifest.bytes) {
          last = bytesWritten;
          progress(bytesWritten);
        }
      },
    });
    const file = await task.downloadAsync();
    if (!file) throw new Error('The download was stopped.');
    const got = partFile();
    if (got.size !== manifest.bytes) throw new BookError('The download was cut short. Try again.');
    // Check the file is a complete, readable book before it replaces anything.
    open(got).handle.close();
    close();
    const final = bookFile();
    if (final.exists) final.delete();
    got.moveSync(final);
    ({ book, handle } = open(bookFile()));
  } catch (e) {
    try { if (partFile().exists) partFile().delete(); } catch { /* nothing to clean up */ }
    throw e;
  }
}

const cancelled = () => !!abort?.signal.aborted;

/** Downloads the book described by the manifest, checks it, and starts using it. */
export async function downloadBook(): Promise<void> {
  if (state.kind !== 'none' || !state.manifest) return;
  const manifest = state.manifest, base = baseUrl();
  if (!base) return;
  set({ kind: 'downloading', written: 0, total: manifest.bytes });
  try {
    await fetchBook(manifest, base, (written) => set({ kind: 'downloading', written, total: manifest.bytes }));
    set({ kind: 'ready', info: book!.info, bytes: bookFile().size });
  } catch (e) {
    const stopped = cancelled();
    set({ kind: 'none', available: true, manifest, error: stopped ? undefined : message(e) });
  } finally {
    abort = null;
  }
}

/** Downloads the newer book that was offered, keeping the current one in use until it is ready. */
export async function updateBook(): Promise<void> {
  if (state.kind !== 'ready' || !state.update || state.updating) return;
  const manifest = state.update, base = baseUrl();
  if (!base) return;
  const current = state;
  set({ ...current, updating: { written: 0, total: manifest.bytes }, updateError: undefined });
  try {
    await fetchBook(manifest, base, (written) => {
      if (state.kind === 'ready') set({ ...state, updating: { written, total: manifest.bytes } });
    });
    set({ kind: 'ready', info: book!.info, bytes: bookFile().size });
  } catch (e) {
    const stopped = cancelled();
    // If the old book was already closed, the failure came after the swap began: reopen what is there.
    if (!book) {
      try { ({ book, handle } = open(bookFile())); } catch { /* fall through to "none" below */ }
    }
    if (book) {
      set({ ...current, info: book.info, updating: undefined, updateError: stopped ? undefined : message(e) });
    } else {
      set({ kind: 'none', available: true, manifest, error: message(e) });
    }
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

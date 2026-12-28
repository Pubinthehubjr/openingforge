/**
 * Where the app downloads the opening book from. The folder holds book.json (what the book is and how
 * big) and the book file it names. Kept free of Expo imports so it can be tested on a computer.
 */
import { BookError } from './appBook';

/**
 * The published book: the "book" release of this repository on GitHub. Its book.json names the current
 * book file, so publishing a new book means uploading the file and then replacing book.json there.
 */
export const RELEASE_BASE_URL = 'https://github.com/Pubinthehubjr/openingforge/releases/download/book/';

/** Port of scripts/book/serve.mjs, which serves a book from the developer's computer. */
export const DEV_BOOK_PORT = 8090;

/**
 * The folder URL to download from, or null if there is none. Normally the published book. To try a
 * new book before publishing it, start the dev server with EXPO_PUBLIC_BOOK_FROM_DEV_SERVER=1 and run
 * scripts/book/serve.mjs: development builds then fetch it from the computer running the dev server
 * (`hostUri` is that server's address as Expo Go sees it, such as "192.168.1.20:8081").
 */
export function bookBaseUrl(fromDevServer: boolean, hostUri: string | undefined, release = RELEASE_BASE_URL): string | null {
  if (fromDevServer && hostUri) {
    const host = hostUri.split('/')[0].replace(/:\d+$/, '');
    if (/^(\d{1,3}\.){3}\d{1,3}$/.test(host) || host === 'localhost') return `http://${host}:${DEV_BOOK_PORT}/`;
  }
  return release || null;
}

export interface BookManifest {
  format: 'OFAPP1';
  version: number;
  /** File name in the same folder. */
  file: string;
  bytes: number;
  positions: number;
  minGames: number;
  sourceGames: number;
  months: number;
  /** Date the book was built, YYYY-MM-DD. */
  built: string;
}

/**
 * Whether a published book is a different one from the book on the phone: a newer build, with more
 * games or another threshold. Compares what both describe, so it works for books downloaded before the
 * app kept their descriptions.
 */
export function isDifferentBook(
  have: { positions: number; minGames: number; sourceGames: number; months: number },
  published: BookManifest,
): boolean {
  return (
    have.positions !== published.positions ||
    have.minGames !== published.minGames ||
    have.sourceGames !== published.sourceGames ||
    have.months !== published.months
  );
}

/** Checks a downloaded book.json. Throws with a readable message if it is not one this app can use. */
export function parseManifest(value: unknown): BookManifest {
  const m = value as Partial<BookManifest> | null;
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  if (!m || typeof m !== 'object' || m.format !== 'OFAPP1') throw new Error('The book description could not be read.');
  if (m.version !== 1) throw new BookError('This book needs a newer version of the app. Update it, then try again.');
  if (typeof m.file !== 'string' || !/^[\w.-]+$/.test(m.file)) throw new Error('The book description names no valid file.');
  if (![m.bytes, m.positions, m.minGames, m.sourceGames, m.months].every(num) || !m.bytes) {
    throw new Error('The book description is incomplete.');
  }
  return { ...(m as BookManifest), built: typeof m.built === 'string' ? m.built : '' };
}

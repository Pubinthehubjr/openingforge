import { BookError } from './appBook';

/** The server was reached but did not give what was asked. */
export class ServerError extends Error {
  constructor(readonly status: number) {
    super(`The server answered ${status}.`);
  }
}

const NO_SPACE = /ENOSPC|no space left|disk (is )?full|not enough (free )?space/i;
const TIMED_OUT = /timed? ?out|timeout/i;
/** How Android, iOS and React Native say that they could not connect, or lost the connection. */
const NO_CONNECTION =
  /UnknownHost|resolve host|hostname could not be found|offline|network|connection|connect to|ConnectException|SocketException|SSL|TLS|unexpected end of stream|fetch failed/i;

/** What went wrong, in words that say what to do about it. Our own messages are kept as they are. */
export function downloadError(e: unknown): string {
  const text = String((e as Error)?.message ?? e);
  if (e instanceof BookError) return text;
  if (e instanceof ServerError) return 'The book is not available right now. Try again in a few minutes.';
  if (/status(?: code)?:? ?[45]\d\d/i.test(text)) return 'The book is not available right now. Try again in a few minutes.';
  if (NO_SPACE.test(text)) return 'Your phone is out of space. Free some up, then try again.';
  if (TIMED_OUT.test(text)) return 'The connection is too slow. Try again on Wi-Fi.';
  if (NO_CONNECTION.test(text)) return 'No connection. Check your internet, then try again.';
  return 'Something went wrong with the download. Try again.';
}

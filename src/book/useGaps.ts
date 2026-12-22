import { useMemo } from 'react';
import type { Group } from '../lib/groups';
import type { Repertoire } from '../lib/repertoire';
import { getBook, useBookState } from './bookStore';
import { Gap, findGaps } from './gaps';

/** The gaps in a repertoire or group, kept up to date; null while no opening book is ready. */
export function useGaps(rep: Repertoire | undefined, group: Group | undefined): Gap[] | null {
  const state = useBookState();
  const book = state.kind === 'ready' ? getBook() : null;
  return useMemo(
    () => (book && rep ? findGaps(rep, (fen) => book.movesFromFen(fen), group) : null),
    [book, rep, group],
  );
}

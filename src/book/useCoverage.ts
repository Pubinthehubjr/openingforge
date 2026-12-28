import { useMemo } from 'react';
import type { Group } from '../lib/groups';
import type { Repertoire } from '../lib/repertoire';
import { getBook, useBookState } from './bookStore';
import { Coverage, coverage } from './coverage';

/** How much of an opening its lines cover; null while no opening book is ready. */
export function useCoverage(rep: Repertoire | undefined, group: Group): Coverage | null {
  const state = useBookState();
  const book = state.kind === 'ready' ? getBook() : null;
  return useMemo(() => (book && rep ? coverage(rep, group, (fen) => book.movesFromFen(fen)) : null), [book, rep, group]);
}

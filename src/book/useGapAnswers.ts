import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useEngine } from '../engine/EngineProvider';
import { patient } from '../engine/patient';
import { positionKey } from '../lib/lichess';
import type { Repertoire } from '../lib/repertoire';
import { getBook } from './bookStore';
import { answerFor, gapFen } from './fillGap';
import type { Gap } from './gaps';

/** Work out answers for this many gaps at a time, the most common first. */
export const AHEAD = 20;

/** Answers found since the app started, by side and position. Null: the book has none. */
const found = new Map<string, string | null>();
const keyOf = (rep: Repertoire, fen: string) => `${rep.side}:${positionKey(fen)}`;

export interface GapAnswer {
  fen: string;
  /** The suggested move, null if there is none, or undefined if it is not worked out yet. */
  uci: string | null | undefined;
}

/**
 * Suggests a move for each gap, one after another while the screen is in front: Stockfish does one thing at
 * a time.
 */
export function useGapAnswers(rep: Repertoire | undefined, gaps: Gap[] | null): { answer: (gap: Gap) => GapAnswer; working: boolean } {
  const { evaluate, stop, status } = useEngine();
  const [, setDone] = useState(0);
  const [working, setWorking] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!rep || !gaps || status !== 'ready') return;
      let live = true;
      let searching = true;
      setWorking(true);
      void (async () => {
        const ask = patient(evaluate, () => live);
        try {
          for (const gap of gaps.slice(0, AHEAD)) {
            const fen = gapFen(rep, gap);
            if (found.has(keyOf(rep, fen))) continue;
            const uci = await answerFor(rep, fen, (f) => getBook()?.movesFromFen(f), ask);
            // Another screen is using the engine now, or this one has gone.
            if (uci === null || !live) break;
            found.set(keyOf(rep, fen), uci ?? null);
            setDone((n) => n + 1);
          }
        } catch (e) {
          console.warn('Could not work out answers', e);
        }
        searching = false;
        if (live) setWorking(false);
      })();
      return () => {
        live = false;
        if (searching) stop();
      };
    }, [rep, gaps, status, evaluate, stop]),
  );

  const answer = (gap: Gap): GapAnswer => {
    const fen = gapFen(rep!, gap);
    return { fen, uci: found.get(keyOf(rep!, fen)) };
  };
  return { answer, working };
}

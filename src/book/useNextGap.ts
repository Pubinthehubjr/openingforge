import { useMemo } from 'react';
import { SIDE_IDS, playedAsBoth } from '../lib/groups';
import type { NextGap } from '../lib/plan';
import type { Repertoire } from '../lib/repertoire';
import { useRepertoires } from '../lib/store';
import { Gap, gapTitle } from './gaps';
import { useGaps } from './useGaps';

/** The most common gap across all your lines, White or Black, or null if there is none. Undefined until known. */
export function useNextGap(): (NextGap & { gap: Gap; total: number }) | null | undefined {
  const { get } = useRepertoires();
  const white = get(SIDE_IDS.w);
  const black = get(SIDE_IDS.b);
  const whiteGaps = useGaps(white, undefined);
  const blackGaps = useGaps(black, undefined);
  return useMemo(() => {
    if (!whiteGaps || !blackGaps) return undefined;
    const w = whiteGaps[0];
    const b = blackGaps[0];
    if (!w && !b) return null;
    const side = w && (!b || w.chance >= b.chance) ? 'w' : 'b';
    const gap = side === 'w' ? w : b;
    const both = playedAsBoth([white, black].filter((r): r is Repertoire => !!r));
    const title = gapTitle((side === 'w' ? white : black)!, gap, both);
    return { side, nodeId: gap.nodeId, uci: gap.uci, title, gap, total: whiteGaps.length + blackGaps.length };
  }, [white, black, whiteGaps, blackGaps]);
}

/** The editor, open at a gap. */
export const gapPath = (g: Pick<NextGap, 'side' | 'nodeId' | 'uci'>) =>
  `/rep/${SIDE_IDS[g.side]}?at=${encodeURIComponent(g.nodeId)}${g.uci ? `&play=${g.uci}` : ''}` as const;

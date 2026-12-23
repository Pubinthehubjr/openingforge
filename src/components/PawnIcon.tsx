import React from 'react';
import type { ColorValue } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { PIECE_SVGS } from './pieceSvgs';

/** The board's own pawn as a one-colour icon, since neither phone's icon set has a chess piece. */
const PAWN = PIECE_SVGS.wp
  .replace('viewBox="0 0 45 45"', 'viewBox="7 6 31 36"')
  .replace(/(fill|stroke)="#[0-9a-f]+"/g, '$1="currentColor"');

export function PawnIcon({ size, color }: { size: number; color: ColorValue }) {
  return <SvgXml xml={PAWN} width={size} height={size} color={color} />;
}

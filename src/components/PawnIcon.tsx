import React from 'react';
import type { ColorValue } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

/** A slim pawn, drawn for this app, since neither phone's icon set has a chess piece. */
export function PawnIcon({ size, color }: { size: number; color: ColorValue }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
      <Circle cx={12} cy={5.4} r={3.5} />
      <Rect x={8.3} y={9.5} width={7.4} height={1.7} rx={0.85} />
      <Path d="M10.4 11.9h3.2c0 3 .8 5 2.5 6.6H7.9c1.7-1.6 2.5-3.6 2.5-6.6z" />
      <Rect x={6.4} y={19.2} width={11.2} height={2.7} rx={1.1} />
    </Svg>
  );
}

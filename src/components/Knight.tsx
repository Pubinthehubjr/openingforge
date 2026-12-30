import React from 'react';
import { StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { colors } from '../theme';
import { PIECE_SVGS } from './pieceSvgs';

const XML = PIECE_SVGS.wn.replace(/#fff/gi, colors.cardAlt).replace(/#000/g, colors.card);

/** A large, faint knight behind a card's contents, for decoration. The card must clip what overflows. */
export function Knight({ size }: { size: number }) {
  return (
    <View style={[styles.place, { top: -size * 0.12, right: -size * 0.16 }]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <SvgXml xml={XML} width={size} height={size} />
    </View>
  );
}

const styles = StyleSheet.create({ place: { position: 'absolute', opacity: 0.55 } });

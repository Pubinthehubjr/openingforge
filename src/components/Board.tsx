import { Chess, Square } from 'chess.js';
import React, { memo, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, Line, Marker, Path, SvgXml } from 'react-native-svg';
import { MoveInput, Side } from '../lib/repertoire';
import { colors } from '../theme';
import { PIECE_SVGS } from './pieceSvgs';

const FILES = 'abcdefgh';

export interface Arrow {
  from: string;
  to: string;
  color?: string;
}

interface Props {
  fen: string;
  size: number;
  orientation?: Side;
  /** Omit to make the board read-only. */
  onMove?: (move: MoveInput) => void;
  lastMove?: { from: string; to: string } | null;
  arrows?: Arrow[];
  /** Squares to tint, for example to show a wrong answer. */
  marks?: Record<string, string>;
  /** Show the a-h and 1-8 labels. Turn off for small previews. */
  coordinates?: boolean;
}

function squareAt(row: number, col: number, orientation: Side): string {
  const file = orientation === 'w' ? col : 7 - col;
  const rank = orientation === 'w' ? 7 - row : row;
  return FILES[file] + (rank + 1);
}

function centerOf(square: string, cell: number, orientation: Side) {
  const file = FILES.indexOf(square[0]);
  const rank = parseInt(square[1], 10) - 1;
  const col = orientation === 'w' ? file : 7 - file;
  const row = orientation === 'w' ? 7 - rank : rank;
  return { x: col * cell + cell / 2, y: row * cell + cell / 2 };
}

function BoardImpl({ fen, size, orientation = 'w', onMove, lastMove, arrows, marks, coordinates = true }: Props) {
  const cell = size / 8;
  const chess = useMemo(() => new Chess(fen), [fen]);
  const [selected, setSelected] = useState<string | null>(null);
  const [promo, setPromo] = useState<{ from: string; to: string } | null>(null);
  const [prevFen, setPrevFen] = useState(fen);
  if (prevFen !== fen) {
    setPrevFen(fen);
    setSelected(null);
  }

  const targets = useMemo(() => {
    if (!selected) return new Set<string>();
    return new Set(chess.moves({ square: selected as Square, verbose: true }).map((m) => m.to as string));
  }, [chess, selected]);

  const onPress = (sq: string) => {
    if (!onMove) return;
    const piece = chess.get(sq as Square);
    if (selected && targets.has(sq)) {
      const moving = chess.get(selected as Square);
      const isPromotion = moving?.type === 'p' && (sq[1] === '8' || sq[1] === '1');
      if (isPromotion) {
        setPromo({ from: selected, to: sq });
      } else {
        onMove({ from: selected, to: sq });
      }
      setSelected(null);
      return;
    }
    if (piece && piece.color === chess.turn()) {
      setSelected(sq === selected ? null : sq);
    } else {
      setSelected(null);
    }
  };

  const squares = [];
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const sq = squareAt(row, col, orientation);
      const light = (row + col) % 2 === 0;
      const piece = chess.get(sq as Square);
      const isLast = lastMove && (lastMove.from === sq || lastMove.to === sq);
      const tint = marks?.[sq] ?? (sq === selected ? colors.selected : isLast ? colors.lastMove : undefined);
      squares.push(
        <Pressable
          key={sq}
          onPress={() => onPress(sq)}
          style={{
            position: 'absolute',
            left: col * cell,
            top: row * cell,
            width: cell,
            height: cell,
            backgroundColor: light ? colors.lightSquare : colors.darkSquare,
          }}
        >
          {tint ? <View style={[StyleSheet.absoluteFill, { backgroundColor: tint }]} /> : null}
          {piece ? (
            <View pointerEvents="none">
              <SvgXml xml={PIECE_SVGS[piece.color + piece.type]} width={cell} height={cell} />
            </View>
          ) : null}
          {targets.has(sq) ? (
            <View
              pointerEvents="none"
              style={
                piece
                  ? [StyleSheet.absoluteFill, { borderWidth: cell * 0.08, borderColor: colors.target, borderRadius: cell / 2 }]
                  : {
                      position: 'absolute',
                      left: cell * 0.36,
                      top: cell * 0.36,
                      width: cell * 0.28,
                      height: cell * 0.28,
                      borderRadius: cell,
                      backgroundColor: colors.target,
                    }
              }
            />
          ) : null}
          {coordinates && col === 0 ? (
            <Text style={[styles.coord, { top: 1, left: 2, color: light ? colors.darkSquare : colors.lightSquare }]}>
              {sq[1]}
            </Text>
          ) : null}
          {coordinates && row === 7 ? (
            <Text style={[styles.coord, { bottom: 0, right: 2, color: light ? colors.darkSquare : colors.lightSquare }]}>
              {sq[0]}
            </Text>
          ) : null}
        </Pressable>,
      );
    }
  }

  const promoColor = chess.turn();

  return (
    <View style={{ width: size, height: size }}>
      {squares}
      {arrows && arrows.length > 0 ? (
        <Svg width={size} height={size} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs>
            {arrows.map((a, i) => (
              <Marker key={i} id={`head${i}`} viewBox="0 0 10 10" refX="5" refY="5" markerWidth="3" markerHeight="3" orient="auto">
                <Path d="M0,0 L10,5 L0,10 z" fill={a.color ?? colors.arrow} />
              </Marker>
            ))}
          </Defs>
          {arrows.map((a, i) => {
            const p1 = centerOf(a.from, cell, orientation);
            const p2 = centerOf(a.to, cell, orientation);
            const dx = p2.x - p1.x;
            const dy = p2.y - p1.y;
            const len = Math.hypot(dx, dy) || 1;
            const shorten = cell * 0.3;
            return (
              <Line
                key={i}
                x1={p1.x}
                y1={p1.y}
                x2={p2.x - (dx / len) * shorten}
                y2={p2.y - (dy / len) * shorten}
                stroke={a.color ?? colors.arrow}
                strokeWidth={cell * 0.16}
                strokeLinecap="round"
                markerEnd={`url(#head${i})`}
                opacity={0.8}
              />
            );
          })}
        </Svg>
      ) : null}
      <Modal transparent visible={!!promo} animationType="fade" onRequestClose={() => setPromo(null)}>
        <Pressable style={styles.promoBackdrop} onPress={() => setPromo(null)}>
          <View style={styles.promoBox}>
            <Text style={styles.promoTitle}>Promote to</Text>
            <View style={{ flexDirection: 'row' }}>
              {['q', 'r', 'b', 'n'].map((p) => (
                <Pressable
                  key={p}
                  onPress={() => {
                    if (promo) onMove?.({ ...promo, promotion: p });
                    setPromo(null);
                  }}
                  style={styles.promoPiece}
                >
                  <SvgXml xml={PIECE_SVGS[promoColor + p]} width={56} height={56} />
                </Pressable>
              ))}
            </View>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

export const Board = memo(BoardImpl);

export function uciToMove(uci: string): { from: string; to: string } {
  return { from: uci.slice(0, 2), to: uci.slice(2, 4) };
}

const styles = StyleSheet.create({
  coord: { position: 'absolute', fontSize: 9, fontWeight: '700' },
  promoBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', alignItems: 'center', justifyContent: 'center' },
  promoBox: { backgroundColor: colors.card, borderRadius: 12, padding: 16, alignItems: 'center' },
  promoTitle: { color: colors.text, fontWeight: '600', marginBottom: 8 },
  promoPiece: { padding: 6 },
});

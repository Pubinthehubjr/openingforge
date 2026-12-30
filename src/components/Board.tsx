import { Chess, Square } from 'chess.js';
import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, GestureResponderEvent, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, Line, Marker, Path, SvgXml } from 'react-native-svg';
import { MoveInput, Side } from '../lib/repertoire';
import type { BoardTheme } from '../lib/boardThemes';
import { moveSound } from '../lib/moveSound';
import { useBoardTheme } from '../lib/preferences';
import { playSound } from '../lib/sounds';
import { colors } from '../theme';
import { squareAt, squareFromPoint } from '../lib/boardGeometry';
import { PIECE_SVGS } from './pieceSvgs';
import { useScrollLock } from './ScrollLock';

const FILES = 'abcdefgh';

export interface Arrow {
  from: string;
  to: string;
  color?: string;
  /** Thin, for when there can be many. */
  subtle?: boolean;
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
  /** Show the a-h and 1-8 labels. Turn off for small previews, which also lets touches through to what is behind. */
  coordinates?: boolean;
  /** Board colours to show instead of the chosen ones. */
  theme?: BoardTheme;
  /** Slides the piece of each new `lastMove` to its square over this many ms. A dragged piece is already there. */
  slideMs?: number;
}

function centerOf(square: string, cell: number, orientation: Side) {
  const file = FILES.indexOf(square[0]);
  const rank = parseInt(square[1], 10) - 1;
  const col = orientation === 'w' ? file : 7 - file;
  const row = orientation === 'w' ? 7 - rank : rank;
  return { x: col * cell + cell / 2, y: row * cell + cell / 2 };
}

/** The pieces a move slides: the one moved, and the rook when castling. `after` is the position after it. */
function slides(after: Chess, { from, to }: { from: string; to: string }): { from: string; to: string }[] {
  const castled = after.get(to as Square)?.type === 'k' && from[0] === 'e' && (to[0] === 'g' || to[0] === 'c');
  if (!castled) return [{ from, to }];
  const rank = to[1];
  return [{ from, to }, to[0] === 'g' ? { from: `h${rank}`, to: `f${rank}` } : { from: `a${rank}`, to: `d${rank}` }];
}

/** How far a finger moves (in squares) before a touch counts as a drag rather than a tap. */
const DRAG_START = 0.15;
/** A back this soon after the system took over a touch on the board came from that swipe. */
const SWIPE_BACK_MS = 1500;

function BoardImpl({ fen, size, orientation = 'w', onMove, lastMove, arrows, marks, coordinates = true, theme, slideMs }: Props) {
  const chosen = useBoardTheme();
  const { light: lightSquare, dark: darkSquare } = theme ?? chosen;
  const cell = size / 8;
  const chess = useMemo(() => new Chess(fen), [fen]);
  const [selected, setSelected] = useState<string | null>(null);
  const [promo, setPromo] = useState<{ from: string; to: string } | null>(null);
  // Dragging: the piece's square, and the square under the finger.
  const [drag, setDrag] = useState<{ from: string; over: string | null } | null>(null);
  const dragPos = useRef(new Animated.ValueXY()).current;
  const touch = useRef<{ x: number; y: number; sq: string | null; dragging: boolean } | null>(null);
  const lockScroll = useScrollLock();
  const [slide, setSlide] = useState<{ pieces: { from: string; to: string }[]; t: Animated.Value } | null>(null);
  const dropped = useRef<string | null>(null);
  const [prevFen, setPrevFen] = useState(fen);
  if (prevFen !== fen) {
    setPrevFen(fen);
    setSelected(null);
    setDrag(null);
    const move = slideMs && lastMove && dropped.current !== lastMove.from + lastMove.to ? lastMove : null;
    setSlide(move ? { pieces: slides(chess, move), t: new Animated.Value(0) } : null);
    dropped.current = null;
  }
  useEffect(() => {
    if (!slide) return;
    const run = Animated.timing(slide.t, { toValue: 1, duration: slideMs, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
    run.start(({ finished }) => {
      if (finished) setSlide(null);
    });
    return () => run.stop();
    // Runs once per move.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slide]);

  const heard = useRef(fen);
  useEffect(() => {
    const sound = moveSound(heard.current, fen, lastMove);
    heard.current = fen;
    if (sound) void playSound(sound);
    // Only when the position changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen]);

  const targets = useMemo(() => {
    if (!selected) return new Set<string>();
    return new Set(chess.moves({ square: selected as Square, verbose: true }).map((m) => m.to as string));
  }, [chess, selected]);

  /** Plays a move from one square to another if it is legal, asking for the piece on promotion. */
  const tryMove = (from: string, to: string): boolean => {
    const legal = chess.moves({ square: from as Square, verbose: true }).some((m) => m.to === to);
    if (!legal || !onMove) return false;
    const moving = chess.get(from as Square);
    if (moving?.type === 'p' && (to[1] === '8' || to[1] === '1')) setPromo({ from, to });
    else onMove({ from, to });
    return true;
  };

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

  // On Android the system takes a swipe from the edge of the screen as "back", and cancels the board's touch. The back
  // that follows was meant for the board. (On iPhone, screens with a board have swiping back turned off.)
  const cancelledAt = useRef(0);
  const holds = !!onMove || coordinates;
  useEffect(() => {
    if (Platform.OS !== 'android' || !holds) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      const swiped = Date.now() - cancelledAt.current < SWIPE_BACK_MS;
      cancelledAt.current = 0;
      return swiped;
    });
    return () => sub.remove();
  }, [holds]);

  // One touch area over the whole board handles taps and drags, so nothing else on the page reacts to them. It stays
  // even while no move can be made. Small previews let touches through.
  const point = (e: GestureResponderEvent) => ({ x: e.nativeEvent.locationX, y: e.nativeEvent.locationY });
  const ownPiece = (sq: string | null) => {
    const p = sq ? chess.get(sq as Square) : undefined;
    return !!p && p.color === chess.turn();
  };
  const responder = holds
    ? {
        onStartShouldSetResponder: () => true,
        onMoveShouldSetResponder: () => true,
        onResponderTerminationRequest: () => false,
        onTouchStart: () => {
          cancelledAt.current = 0;
          lockScroll(true);
        },
        onTouchEnd: () => lockScroll(false),
        onTouchCancel: () => {
          cancelledAt.current = Date.now();
          lockScroll(false);
        },
        onResponderGrant: (e: GestureResponderEvent) => {
          lockScroll(true);
          const { x, y } = point(e);
          touch.current = { x, y, sq: squareFromPoint(x, y, cell, orientation), dragging: false };
        },
        onResponderMove: (e: GestureResponderEvent) => {
          const t = touch.current;
          if (!t || !onMove) return;
          const { x, y } = point(e);
          if (!t.dragging) {
            if (Math.hypot(x - t.x, y - t.y) < cell * DRAG_START || !ownPiece(t.sq)) return;
            t.dragging = true;
            setSelected(t.sq);
          }
          dragPos.setValue({ x: x - cell * 0.6, y: y - cell * 1.1 });
          const over = squareFromPoint(x, y, cell, orientation);
          setDrag((d) => (d && d.over === over ? d : { from: t.sq!, over }));
        },
        onResponderRelease: (e: GestureResponderEvent) => {
          lockScroll(false);
          const t = touch.current;
          touch.current = null;
          if (!t) return;
          if (t.dragging) {
            const { x, y } = point(e);
            const to = squareFromPoint(x, y, cell, orientation);
            setDrag(null);
            if (to) dropped.current = t.sq! + to;
            if (to && to !== t.sq && tryMove(t.sq!, to)) setSelected(null);
            else dropped.current = null;
            // Dropped back on its square or somewhere illegal: the piece stays, still selected.
            return;
          }
          if (t.sq) onPress(t.sq);
        },
        onResponderTerminate: () => {
          lockScroll(false);
          touch.current = null;
          setDrag(null);
        },
      }
    : {};

  const squares = [];
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const sq = squareAt(row, col, orientation);
      const light = (row + col) % 2 === 0;
      const piece = chess.get(sq as Square);
      const isLast = lastMove && (lastMove.from === sq || lastMove.to === sq);
      const tint =
        marks?.[sq] ??
        (sq === selected || (drag && drag.over === sq && targets.has(sq)) ? colors.selected : isLast ? colors.lastMove : undefined);
      const lifted = drag?.from === sq;
      squares.push(
        <View
          key={sq}
          style={{
            position: 'absolute',
            left: col * cell,
            top: row * cell,
            width: cell,
            height: cell,
            backgroundColor: light ? lightSquare : darkSquare,
          }}
        >
          {tint ? <View style={[StyleSheet.absoluteFill, { backgroundColor: tint }]} /> : null}
          {piece && !slide?.pieces.some((p) => p.to === sq) ? (
            <View pointerEvents="none" style={lifted ? { opacity: 0.3 } : undefined}>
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
            <Text style={[styles.coord, { top: 1, left: 2, color: light ? darkSquare : lightSquare }]}>
              {sq[1]}
            </Text>
          ) : null}
          {coordinates && row === 7 ? (
            <Text style={[styles.coord, { bottom: 0, right: 2, color: light ? darkSquare : lightSquare }]}>
              {sq[0]}
            </Text>
          ) : null}
        </View>,
      );
    }
  }

  const promoColor = chess.turn();

  const dragged = drag ? chess.get(drag.from as Square) : undefined;

  return (
    <View style={{ width: size, height: size }} {...responder}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {squares}
      </View>
      {arrows && arrows.length > 0 ? (
        // Drawn afresh when the arrows change: arrows added to an existing drawing do not always appear.
        <Svg
          key={arrows.map((a) => a.from + a.to + (a.color ?? '') + (a.subtle ? 's' : '')).join()}
          width={size}
          height={size}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        >
          <Defs>
            {arrows.map((a, i) => (
              <Marker key={i} id={`head${i}`} viewBox="0 0 10 10" refX="5" refY="5" markerWidth={a.subtle ? 4 : 3} markerHeight={a.subtle ? 4 : 3} orient="auto">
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
                strokeWidth={cell * (a.subtle ? 0.07 : 0.16)}
                strokeLinecap="round"
                markerEnd={`url(#head${i})`}
                opacity={0.8}
              />
            );
          })}
        </Svg>
      ) : null}
      {slide?.pieces.map(({ from, to }) => {
        const piece = chess.get(to as Square);
        if (!piece) return null;
        const a = centerOf(from, cell, orientation);
        const b = centerOf(to, cell, orientation);
        const along = (x: number, y: number) => slide.t.interpolate({ inputRange: [0, 1], outputRange: [x - cell / 2, y - cell / 2] });
        return (
          <Animated.View
            key={to}
            pointerEvents="none"
            style={{ position: 'absolute', left: 0, top: 0, transform: [{ translateX: along(a.x, b.x) }, { translateY: along(a.y, b.y) }] }}
          >
            <SvgXml xml={PIECE_SVGS[piece.color + piece.type]} width={cell} height={cell} />
          </Animated.View>
        );
      })}
      {dragged ? (
        <Animated.View
          pointerEvents="none"
          style={{ position: 'absolute', left: 0, top: 0, transform: dragPos.getTranslateTransform() }}
        >
          <SvgXml xml={PIECE_SVGS[dragged.color + dragged.type]} width={cell * 1.2} height={cell * 1.2} />
        </Animated.View>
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

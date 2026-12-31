// Shared building blocks for every screen: use these rather than styling buttons and cards by hand.
import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import type { AndroidSymbol, SFSymbol } from 'expo-symbols';
import React, { useState } from 'react';
import { ActivityIndicator, ColorValue, Modal, Pressable, ScrollView, StyleProp, StyleSheet, Text, View, ViewStyle, useWindowDimensions } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { HelpPage, helpFor } from '../lib/help';
import { openTour } from '../lib/tourState';
import { colors, radius, space, type } from '../theme';

export interface IconName {
  ios: SFSymbol;
  android: AndroidSymbol;
}

/** Common icons, as an Apple SF Symbol and the matching Google Material Symbol. */
export const icons = {
  help: { ios: 'questionmark.circle', android: 'help' },
  home: { ios: 'house.fill', android: 'home' },
  train: { ios: 'bolt.fill', android: 'bolt' },
  repertoires: { ios: 'books.vertical.fill', android: 'library_books' },
  progress: { ios: 'chart.bar.fill', android: 'bar_chart' },
  settings: { ios: 'gearshape.fill', android: 'settings' },
  add: { ios: 'plus', android: 'add' },
  chevron: { ios: 'chevron.right', android: 'chevron_right' },
  back: { ios: 'chevron.left', android: 'chevron_left' },
  first: { ios: 'chevron.left.2', android: 'keyboard_double_arrow_left' },
  last: { ios: 'chevron.right.2', android: 'keyboard_double_arrow_right' },
  flip: { ios: 'arrow.up.arrow.down', android: 'swap_vert' },
  random: { ios: 'shuffle', android: 'shuffle' },
  tick: { ios: 'checkmark', android: 'check' },
  cross: { ios: 'xmark', android: 'close' },
  copy: { ios: 'doc.on.doc', android: 'content_copy' },
  minus: { ios: 'minus', android: 'remove' },
  gap: { ios: 'puzzlepiece.fill', android: 'extension' },
  check: { ios: 'checkmark.circle.fill', android: 'check_circle' },
  backup: { ios: 'externaldrive.fill', android: 'backup' },
  info: { ios: 'info.circle.fill', android: 'info' },
  play: { ios: 'play.fill', android: 'play_arrow' },
  download: { ios: 'arrow.down.circle.fill', android: 'download' },
  book: { ios: 'book.fill', android: 'menu_book' },
  bell: { ios: 'bell.fill', android: 'notifications' },
  clock: { ios: 'clock.fill', android: 'schedule' },
  games: { ios: 'magnifyingglass', android: 'search' },
  complete: { ios: 'wand.and.stars', android: 'auto_awesome' },
  up: { ios: 'chevron.up', android: 'keyboard_arrow_up' },
  down: { ios: 'chevron.down', android: 'keyboard_arrow_down' },
  variations: { ios: 'list.bullet', android: 'list' },
  race: { ios: 'timer', android: 'timer' },
  punish: { ios: 'hammer.fill', android: 'gavel' },
  analyse: { ios: 'cpu', android: 'memory' },
  tournament: { ios: 'trophy.fill', android: 'emoji_events' },
  opponent: { ios: 'person.fill', android: 'person' },
  streak: { ios: 'flame.fill', android: 'local_fire_department' },
  palette: { ios: 'paintpalette.fill', android: 'palette' },
  sound: { ios: 'speaker.wave.2.fill', android: 'volume_up' },
  feedback: { ios: 'bubble.left.fill', android: 'chat' },
  trouble: { ios: 'target', android: 'track_changes' },
  mistakes: { ios: 'exclamationmark.triangle.fill', android: 'warning' },
} satisfies Record<string, IconName>;

export function Icon({ name, size = 20, color = colors.text }: { name: IconName; size?: number; color?: ColorValue }) {
  return <SymbolView name={{ ios: name.ios, android: name.android }} size={size} tintColor={color} />;
}

type ButtonKind = 'primary' | 'secondary' | 'destructive' | 'ghost';

interface ButtonProps {
  title: string;
  onPress: () => void;
  kind?: ButtonKind;
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** The app's one button. Primary is for the single main action on a screen. */
export function Button({ title, onPress, kind = 'primary', icon, disabled, loading, style }: ButtonProps) {
  const fg = kind === 'primary' ? colors.onAccent : kind === 'destructive' ? colors.white : kind === 'ghost' ? colors.accent : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || loading}
      onPress={() => {
        if (kind === 'primary') void Haptics.selectionAsync();
        onPress();
      }}
      style={({ pressed }) => [
        styles.button,
        styles[kind],
        pressed && styles.pressed,
        (disabled || loading) && styles.disabled,
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : icon ? <Icon name={icon} size={16} color={fg} /> : null}
      <Text style={[styles.buttonText, { color: fg }]}>{title}</Text>
    </Pressable>
  );
}

export function Card({ children, style, onPress, onLongPress }: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  onLongPress?: () => void;
}) {
  if (!onPress && !onLongPress) return <View style={[styles.card, style]}>{children}</View>;
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} style={({ pressed }) => [styles.card, pressed && styles.cardPressed, style]}>
      {children}
    </Pressable>
  );
}

/** Large screen title, as on iOS, with an optional round action button on the right. */
export function ScreenTitle({ title, subtitle, action, help, extra }: {
  title: string;
  /** Something small before the buttons. */
  extra?: React.ReactNode;
  /** The page whose explainer to offer. */
  help?: HelpPage;
  subtitle?: string;
  /** `quiet` is for a button that is not what the screen is about, such as Settings. */
  action?: { icon: IconName; label: string; onPress: () => void; quiet?: boolean };
}) {
  return (
    <View style={styles.titleRow}>
      <View style={{ flex: 1 }}>
        <Text style={type.largeTitle}>{title}</Text>
        {subtitle ? <Text style={[type.callout, { marginTop: 2 }]}>{subtitle}</Text> : null}
      </View>
      {extra}
      {help ? <HelpButton page={help} style={[styles.quietButton, action && { marginRight: space.sm }]} /> : null}
      {action ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={action.label}
          onPress={action.onPress}
          hitSlop={8}
          style={({ pressed }) => [styles.roundButton, action.quiet && { backgroundColor: colors.card }, pressed && styles.pressed]}
        >
          <Icon name={action.icon} size={18} color={action.quiet ? colors.muted : colors.onAccent} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Opens a short explainer of the page it is on. Nothing if there is none. */
export function HelpButton({ page, style }: { page: string; style?: StyleProp<ViewStyle> }) {
  const [open, setOpen] = useState(false);
  const [tall, setTall] = useState(false);
  const { height } = useWindowDimensions();
  const topic = helpFor(page);
  if (!topic) return null;
  const close = () => setOpen(false);
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`Help: ${topic.title}`} onPress={() => setOpen(true)} hitSlop={10} style={style}>
        <Icon name={icons.help} size={style ? 20 : 24} color={colors.muted} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
        <View style={styles.helpBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close" />
          <View style={styles.help}>
            <Text style={type.title}>{topic.title}</Text>
            {/* Everything fits, so it stays still. Only with very large text in the phone's settings can it be scrolled. */}
            <ScrollView
              style={{ flexGrow: 0 }}
              contentContainerStyle={{ gap: space.md }}
              scrollEnabled={tall}
              onContentSizeChange={(_, h) => setTall(h > height * 0.55)}
            >
              {topic.points.map((p) => (
                <View key={p} style={styles.helpPoint}>
                  <View style={styles.helpDot} />
                  <Text style={[type.body, { flex: 1 }]}>{p}</Text>
                </View>
              ))}
            </ScrollView>
            <View style={{ gap: space.xs }}>
              <Button title="Got it" onPress={close} />
              <Button title="Tour the whole app" kind="ghost" onPress={() => (close(), openTour())} />
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

/** One choice out of a few, side by side. */
export function Segmented<T extends string>({ options, value, onChange }: {
  options: { value: T; label: string; icon?: IconName }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View style={styles.segments} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => {
              if (!on) void Haptics.selectionAsync();
              onChange(o.value);
            }}
            style={[styles.segment, on && styles.segmentOn]}
          >
            {o.icon ? <Icon name={o.icon} size={14} color={on ? colors.accent : colors.muted} /> : null}
            <Text style={[styles.segmentText, on && { color: colors.text }]} numberOfLines={1}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function SectionLabel({ children }: { children: string }) {
  return <Text style={[type.headline, styles.sectionLabel]}>{children}</Text>;
}

/** A circular progress indicator from 0 to 1, with content in the middle. */
export function ProgressRing({ value, size = 64, stroke = 7, color = colors.accent, children }: {
  value: number;
  size?: number;
  stroke?: number;
  color?: string;
  children?: React.ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.cardAlt} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${c * v} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      {children}
    </View>
  );
}

export function ProgressBar({ value, color = colors.accent }: { value: number; color?: string }) {
  return (
    <View style={styles.barTrack}>
      <View style={[styles.barFill, { width: `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`, backgroundColor: color }]} />
    </View>
  );
}

export function Badge({ label, tone = 'accent' }: { label: string; tone?: 'accent' | 'good' | 'bad' | 'muted' }) {
  const bg = tone === 'accent' ? colors.accentSoft : tone === 'good' ? colors.goodSoft : tone === 'bad' ? colors.badSoft : colors.cardAlt;
  const fg = tone === 'accent' ? colors.accent : tone === 'good' ? colors.good : tone === 'bad' ? colors.bad : colors.muted;
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text style={[styles.badgeText, { color: fg }]}>{label}</Text>
    </View>
  );
}

/** A dot showing which side a repertoire is for. */
export function SideDot({ side, size = 12 }: { side: 'w' | 'b'; size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: side === 'w' ? colors.white : colors.black,
        borderWidth: 1,
        borderColor: colors.faint,
      }}
    />
  );
}

/** A row in a grouped list, like iOS Settings. Put rows inside <ListGroup>. */
export function ListRow({ icon, title, detail, onPress, last, right }: {
  icon?: IconName;
  title: string;
  detail?: string;
  onPress?: () => void;
  last?: boolean;
  /** A control at the end of the row, such as a switch. */
  right?: React.ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.cardAlt }]}
    >
      {icon ? (
        <View style={styles.rowIcon}>
          <Icon name={icon} size={16} color={colors.accent} />
        </View>
      ) : null}
      <View style={[styles.rowBody, !last && styles.rowDivider]}>
        <Text style={[type.body, { flex: 1 }]}>{title}</Text>
        {detail ? <Text style={type.callout}>{detail}</Text> : null}
        {right}
        {onPress ? <Icon name={icons.chevron} size={13} color={colors.faint} /> : null}
      </View>
    </Pressable>
  );
}

export function ListGroup({ children }: { children: React.ReactNode }) {
  return <View style={styles.group}>{children}</View>;
}

const styles = StyleSheet.create({
  button: {
    minHeight: 52,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  primary: { backgroundColor: colors.accent },
  secondary: { backgroundColor: colors.cardAlt },
  destructive: { backgroundColor: colors.bad },
  ghost: { backgroundColor: 'transparent' },
  pressed: { opacity: 0.75, transform: [{ scale: 0.98 }] },
  disabled: { opacity: 0.4 },
  buttonText: { textAlign: 'center', flexShrink: 1, fontSize: 16, fontWeight: '700' },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: space.lg,
  },
  cardPressed: { backgroundColor: colors.cardAlt },
  titleRow: { flexDirection: 'row', alignItems: 'center', paddingTop: space.sm, paddingBottom: space.lg },
  roundButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quietButton: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  helpBackdrop: { flex: 1, justifyContent: 'center', padding: space.xl, backgroundColor: 'rgba(0,0,0,0.6)' },
  help: { backgroundColor: colors.card, borderRadius: radius.xl, padding: space.xl, gap: space.lg, maxHeight: '80%', width: '100%', maxWidth: 480, alignSelf: 'center' },
  helpPoint: { flexDirection: 'row', gap: space.md },
  helpDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent, marginTop: 8 },
  sectionLabel: { marginTop: space.xl, marginBottom: space.md, marginLeft: space.xs },
  segments: { flexDirection: 'row', backgroundColor: colors.card, borderRadius: radius.md, padding: 4 },
  segment: { flex: 1, flexDirection: 'row', gap: 6, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
  segmentOn: { backgroundColor: colors.cardAlt },
  segmentText: { color: colors.muted, fontSize: 15, fontWeight: '600' },
  barTrack: { height: 6, borderRadius: 3, backgroundColor: colors.cardAlt, overflow: 'hidden' },
  barFill: { height: 6, borderRadius: 3 },
  badge: { paddingHorizontal: space.sm, paddingVertical: 3, borderRadius: radius.pill },
  badgeText: { fontSize: 12, fontWeight: '700' },
  group: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  row: { flexDirection: 'row', alignItems: 'center', paddingLeft: space.lg },
  rowIcon: { width: 32, height: 32, borderRadius: radius.sm, backgroundColor: colors.cardAlt, alignItems: 'center', justifyContent: 'center', marginRight: space.md },
  rowBody: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 16, paddingRight: space.lg },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
});

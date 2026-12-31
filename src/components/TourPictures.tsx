import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { TourPage } from '../lib/tour';
import { START_FEN } from '../lib/repertoire';
import { colors, radius, space, type } from '../theme';
import { Board } from './Board';
import { PawnIcon } from './PawnIcon';
import { Icon, IconName, ProgressBar, ProgressRing, SideDot, icons } from './ui';

/**
 * Small pictures of each tab for the tour, drawn from the app's own parts so that they match it, with a number on each
 * thing the tour explains. They are pictures only: nothing in them can be tapped, and screen readers skip them.
 */

export const PICTURE = { width: 330, height: 432 };

const TABS: { tab: TourPage['tab']; label: string; icon?: IconName }[] = [
  { tab: 'index', label: 'Home', icon: icons.home },
  { tab: 'train', label: 'Drill', icon: icons.train },
  { tab: 'repertoires', label: 'Repertoires', icon: icons.repertoires },
  { tab: 'spar', label: 'Play' },
  { tab: 'progress', label: 'Progress', icon: icons.progress },
];

const T = (props: React.ComponentProps<typeof Text>) => <Text allowFontScaling={false} numberOfLines={1} {...props} />;

export function TourPicture({ tab }: { tab: TourPage['tab'] }) {
  const Page = PAGES[tab];
  return (
    <View style={styles.phone} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={styles.page}>
        <Page />
      </View>
      <View style={styles.tabs}>
        {TABS.map((t) => {
          const color = t.tab === tab ? colors.accent : colors.faint;
          return (
            <View key={t.tab} style={styles.tab}>
              {t.icon ? <Icon name={t.icon} size={19} color={color} /> : <PawnIcon size={21} color={color} />}
              <T style={[styles.tabText, { color }]}>{t.label}</T>
            </View>
          );
        })}
      </View>
    </View>
  );
}

/** A numbered part of the page. */
function Spot({ n, children, style, right }: { n: number; children: React.ReactNode; style?: React.ComponentProps<typeof View>['style']; right?: boolean }) {
  return (
    <View style={style}>
      {children}
      <View style={[styles.badge, right ? { right: -9 } : { left: -9 }]}>
        <T style={styles.badgeText}>{n}</T>
      </View>
    </View>
  );
}

function Title({ children, action }: { children: string; action?: React.ReactNode }) {
  return (
    <View style={styles.title}>
      <T style={[type.title, { flex: 1 }]}>{children}</T>
      <View style={styles.round}>
        <Icon name={icons.help} size={17} color={colors.muted} />
      </View>
      {action}
    </View>
  );
}

const Add = () => (
  <View style={[styles.round, { backgroundColor: colors.accent }]}>
    <Icon name={icons.add} size={15} color={colors.onAccent} />
  </View>
);

function Choices({ labels }: { labels: string[] }) {
  return (
    <View style={styles.choices}>
      {labels.map((l, i) => (
        <View key={l} style={[styles.choice, i === 0 && { backgroundColor: colors.cardAlt }]}>
          <T style={[styles.small, { color: i === 0 ? colors.text : colors.muted }]}>{l}</T>
        </View>
      ))}
    </View>
  );
}

function Tile({ icon, number, label }: { icon: IconName; number: string; label: string }) {
  return (
    <View style={[styles.card, { flex: 1, gap: 2, padding: 10 }]}>
      <View style={styles.row}>
        <T style={[type.headline, { flex: 1 }]}>{number}</T>
        <Icon name={icon} size={13} color={colors.accent} />
      </View>
      <T style={styles.caption}>{label}</T>
    </View>
  );
}

function Home() {
  return (
    <>
      <Title
        action={
          <Spot n={3} right>
            <View style={styles.round}>
              <Icon name={icons.settings} size={16} color={colors.muted} />
            </View>
          </Spot>
        }
      >
        Today
      </Title>
      <Spot n={1}>
        <View style={[styles.card, { gap: 12 }]}>
          <View style={[styles.row, { gap: 14 }]}>
            <ProgressRing value={0.35} size={62} stroke={5}>
              <T style={type.headline}>18</T>
            </ProgressRing>
            <View style={{ flex: 1, gap: 7 }}>
              <T style={type.headline}>Today's plan</T>
              <Task done label="Fill your next gap" />
              <Task label="Review 16 lines" />
            </View>
          </View>
          <View style={styles.button}>
            <Icon name={icons.play} size={13} color={colors.onAccent} />
            <T style={styles.buttonText}>Start</T>
          </View>
        </View>
      </Spot>
      <Spot n={2} style={{ gap: 8 }}>
        <View style={[styles.row, { gap: 8 }]}>
          <Tile icon={icons.trouble} number="8" label="Trouble spots" />
          <Tile icon={icons.gap} number="24" label="Gaps" />
        </View>
        <View style={[styles.row, { gap: 8 }]}>
          <Tile icon={icons.games} number="3" label="Your games" />
          <Tile icon={icons.tournament} number="19" label="Days to go" />
        </View>
      </Spot>
    </>
  );
}

function Task({ label, done }: { label: string; done?: boolean }) {
  return (
    <View style={[styles.row, { gap: 7 }]}>
      <View style={[styles.tick, done && { backgroundColor: colors.accent, borderColor: colors.accent }]}>
        {done ? <Icon name={icons.tick} size={8} color={colors.onAccent} /> : null}
      </View>
      <T style={[styles.caption, { fontSize: 13 }]}>{label}</T>
    </View>
  );
}

function Drill() {
  return (
    <>
      <Title>Drill</Title>
      <Spot n={1}>
        <View style={[styles.card, styles.row]}>
          <View style={{ flex: 1 }}>
            <T style={type.largeTitle}>12</T>
            <T style={styles.small}>lines due</T>
          </View>
          <View style={styles.play}>
            <Icon name={icons.play} size={19} color={colors.onAccent} />
          </View>
        </View>
      </Spot>
      <Spot n={2}>
        <Choices labels={['Drill', 'Punish', 'Race']} />
      </Spot>
      <Spot n={3}>
        <View style={[styles.card, { gap: 13 }]}>
          <View style={[styles.row, { gap: 10 }]}>
            <View style={styles.all}>
              <Icon name={icons.random} size={14} color={colors.accent} />
            </View>
            <T style={styles.small}>All openings, randomised</T>
          </View>
          <Opening side="w" name="Italian Game" value={0.8} />
          <Opening side="b" name="Caro-Kann Defense" value={0.45} />
        </View>
      </Spot>
    </>
  );
}

function Opening({ side, name, value }: { side: 'w' | 'b'; name: string; value: number }) {
  return (
    <View style={[styles.row, { gap: 10 }]}>
      <ProgressRing value={value} size={32} stroke={3}>
        <SideDot side={side} size={9} />
      </ProgressRing>
      <T style={[styles.small, { flex: 1 }]}>{name}</T>
      <Icon name={icons.chevron} size={11} color={colors.faint} />
    </View>
  );
}

const ITALIAN = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';
const VIENNA = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/2N5/PPPP1PPP/R1BQKBNR b KQkq - 1 2';

function Repertoires() {
  return (
    <>
      <Title
        action={
          <Spot n={2} right>
            <Add />
          </Spot>
        }
      >
        Repertoires
      </Title>
      <Spot n={1}>
        <Choices labels={['White', 'Black']} />
      </Spot>
      <View style={[styles.card, styles.row]}>
        {[
          ['6', 'Openings'],
          ['31', 'Lines'],
          ['9', 'Gaps'],
        ].map(([n, label]) => (
          <View key={label} style={{ flex: 1, alignItems: 'center' }}>
            <T style={[type.headline, label === 'Gaps' && { color: colors.accent }]}>{n}</T>
            <T style={styles.caption}>{label}</T>
          </View>
        ))}
      </View>
      <Spot n={3} style={{ gap: 8 }}>
        <Lines fen={ITALIAN} name="Italian Game" lines="17 lines" value={0.79} />
        <Lines fen={VIENNA} name="Vienna Game" lines="5 lines" value={0.4} />
      </Spot>
    </>
  );
}

function Lines({ fen, name, lines, value }: { fen: string; name: string; lines: string; value: number }) {
  return (
    <View style={[styles.card, styles.row, { gap: 12, padding: 10 }]}>
      <View style={styles.preview}>
        <Board fen={fen} size={56} coordinates={false} />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <T style={styles.small}>{name}</T>
        <T style={styles.caption}>{lines}</T>
        <ProgressBar value={value} />
      </View>
    </View>
  );
}

function Play() {
  return (
    <>
      <Title>Play</Title>
      <Spot n={1}>
        <Choices labels={['Typical player', 'Someone specific']} />
      </Spot>
      <Spot n={2}>
        <View style={[styles.card, styles.row, { gap: 12, padding: 10 }]}>
          <View style={styles.preview}>
            <Board fen={START_FEN} size={56} coordinates={false} />
          </View>
          <T style={[styles.small, { flex: 1 }]}>Any opening</T>
          <T style={[styles.small, { color: colors.accent }]}>Change</T>
        </View>
      </Spot>
      <Spot n={3}>
        <View style={[styles.card, { gap: 2, paddingVertical: 10 }]}>
          <T style={[type.largeTitle, { textAlign: 'center' }]}>1550</T>
          <T style={[styles.small, { textAlign: 'center' }]}>FIDE</T>
          <View style={styles.slider}>
            <View style={styles.sliderOn} />
            <View style={styles.thumb} />
          </View>
        </View>
      </Spot>
      <View style={styles.button}>
        <Icon name={icons.play} size={13} color={colors.onAccent} />
        <T style={styles.buttonText}>Start game</T>
      </View>
    </>
  );
}

function Progress() {
  return (
    <>
      <Title
        action={
          <Spot n={3} right>
            <Add />
          </Spot>
        }
      >
        Progress
      </Title>
      <Spot n={1}>
        <View style={[styles.card, { gap: 10 }]}>
          <View>
            <T style={styles.caption}>This week</T>
            <T style={type.title}>1 h 12 min</T>
          </View>
          <View style={[styles.row, { gap: 7, alignItems: 'flex-end' }]}>
            {[46, 30, 52, 22, 0, 0, 0].map((h, i) => (
              <View key={i} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
                <View style={{ alignSelf: 'stretch', height: Math.max(2, h), borderRadius: 4, backgroundColor: i === 3 ? colors.accent : h ? colors.muted : colors.cardAlt }} />
                <T style={[styles.caption, { fontSize: 10 }]}>{'MTWTFSS'[i]}</T>
              </View>
            ))}
          </View>
        </View>
      </Spot>
      <Spot n={2} style={{ gap: 8 }}>
        <View style={[styles.row, { gap: 8 }]}>
          <Tile icon={icons.train} number="41 min" label="Drilling" />
          <Tile icon={icons.play} number="18 min" label="Playing" />
        </View>
        <View style={[styles.row, { gap: 8 }]}>
          <Tile icon={icons.clock} number="4" label="Rapid games" />
          <Tile icon={icons.gap} number="25" label="Puzzles" />
        </View>
      </Spot>
    </>
  );
}

const PAGES: Record<TourPage['tab'], () => React.JSX.Element> = { index: Home, train: Drill, repertoires: Repertoires, spar: Play, progress: Progress };

const styles = StyleSheet.create({
  phone: { ...PICTURE, borderRadius: 34, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.bg, overflow: 'hidden' },
  page: { flex: 1, paddingHorizontal: 20, paddingTop: 18, gap: 12, overflow: 'hidden' },
  tabs: { flexDirection: 'row', paddingTop: 8, paddingBottom: 12, paddingHorizontal: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, backgroundColor: colors.bg },
  tab: { flex: 1, height: 36, alignItems: 'center', justifyContent: 'space-between' },
  tabText: { fontSize: 10, fontWeight: '600' },
  title: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  round: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center' },
  card: { backgroundColor: colors.card, borderRadius: radius.md, padding: 14 },
  small: { color: colors.text, fontSize: 14, fontWeight: '600' },
  caption: { color: colors.muted, fontSize: 12 },
  choices: { flexDirection: 'row', backgroundColor: colors.card, borderRadius: radius.sm, padding: 3 },
  choice: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 8 },
  button: { flexDirection: 'row', gap: space.sm, alignItems: 'center', justifyContent: 'center', height: 40, borderRadius: radius.sm, backgroundColor: colors.accent },
  buttonText: { color: colors.onAccent, fontSize: 15, fontWeight: '700' },
  tick: { width: 15, height: 15, borderRadius: 8, borderWidth: 1.5, borderColor: colors.faint, alignItems: 'center', justifyContent: 'center' },
  play: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  all: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  preview: { width: 56, height: 56, borderRadius: 6, overflow: 'hidden' },
  slider: { height: 24, justifyContent: 'center' },
  sliderOn: { height: 5, borderRadius: 3, backgroundColor: colors.accent, width: '45%' },
  thumb: { position: 'absolute', left: '42%', width: 20, height: 20, borderRadius: 10, backgroundColor: colors.white, borderWidth: 2.5, borderColor: colors.accent },
  badge: { position: 'absolute', top: -9, width: 24, height: 24, borderRadius: 12, borderWidth: 2.5, borderColor: colors.bg, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: colors.bg, fontSize: 12, fontWeight: '800' },
});

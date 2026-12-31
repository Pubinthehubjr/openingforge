import React, { useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FINISH, TOUR, TourPage, WELCOME } from '../lib/tour';
import { closeTour, useTourOpen } from '../lib/tourState';
import { colors, space, type } from '../theme';
import { PICTURE, TourPicture } from './TourPictures';
import { PIECE_SVGS } from './pieceSvgs';
import { Button, Icon, icons } from './ui';

const KNIGHT = PIECE_SVGS.wn.replace(/#fff/gi, colors.accent).replace(/#000/g, colors.bg);
const PAGES = TOUR.length + 2;
/** No wider than this, for iPads. */
const MAX_WIDTH = 520;
/** How far the phone's own text size can enlarge the words, so that the picture keeps some room. */
const LARGE = { maxFontSizeMultiplier: 1.35 };

/** A tour of the whole app over everything else: by itself the first time the app is used, then from any help pop-up. */
export function Tour() {
  return useTourOpen() ? <TourPages /> : null;
}

function TourPages() {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [page, setPage] = useState(0);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const shown = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(shown, { toValue: 1, duration: 220, useNativeDriver: true }).start();
  }, [shown]);

  const go = (to: number) => {
    setPage(to);
    scroll.current?.scrollTo({ x: to * width, animated: true });
  };
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (page > 0) go(page - 1);
      else closeTour();
      return true;
    });
    return () => sub.remove();
  });
  // Turning an iPad changes the width of a page.
  useEffect(() => {
    scroll.current?.scrollTo({ x: page * width, animated: false });
    // Only when the width changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width]);

  const last = page === PAGES - 1;
  return (
    <Animated.View style={[styles.screen, { opacity: shown, paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, space.lg) }]} accessibilityViewIsModal>
      <View style={styles.top}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          accessibilityElementsHidden={page === 0}
          disabled={page === 0}
          onPress={() => go(page - 1)}
          hitSlop={8}
          style={[styles.round, page === 0 && { opacity: 0 }]}
        >
          <Icon name={icons.back} size={16} color={colors.muted} />
        </Pressable>
        <View style={styles.dots} accessible accessibilityLabel={`Page ${page + 1} of ${PAGES}`}>
          {Array.from({ length: PAGES }, (_, i) => (
            <View key={i} style={[styles.dot, i === page && styles.dotOn]} />
          ))}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Close the tour" onPress={closeTour} hitSlop={12} style={({ pressed }) => [styles.round, pressed && { opacity: 0.6 }]}>
          <Icon name={icons.cross} size={15} color={colors.text} />
        </Pressable>
      </View>
      <ScrollView
        ref={scroll}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}
      >
        {Array.from({ length: PAGES }, (_, i) => (
          <View key={i} style={{ width }} accessibilityElementsHidden={i !== page} importantForAccessibility={i === page ? 'auto' : 'no-hide-descendants'}>
            {i === 0 ? <Plain {...WELCOME} steps /> : i === PAGES - 1 ? <Plain {...FINISH} /> : <Page page={TOUR[i - 1]} />}
          </View>
        ))}
      </ScrollView>
      <Button title={last ? 'Get started' : page === 0 ? 'Show me round' : 'Next'} onPress={() => (last ? closeTour() : go(page + 1))} style={styles.next} />
    </Animated.View>
  );
}

const STEPS = [
  { icon: icons.repertoires, title: 'Build', text: 'Save the lines you want to know' },
  { icon: icons.train, title: 'Drill', text: 'Each comes back just before you forget it' },
  { icon: icons.play, title: 'Play', text: 'Try them in a game' },
];

/** The first and last pages. */
function Plain({ title, text, steps }: { title: string; text: string; steps?: boolean }) {
  return (
    <ScrollView contentContainerStyle={styles.plain} alwaysBounceVertical={false}>
      {steps ? (
        <SvgXml xml={KNIGHT} width={128} height={128} />
      ) : (
        <View style={styles.helpIcon}>
          <Icon name={icons.help} size={56} color={colors.accent} />
        </View>
      )}
      <View style={{ gap: space.sm }}>
        <Text {...LARGE} style={[type.largeTitle, styles.centred]} accessibilityRole="header">
          {title}
        </Text>
        <Text {...LARGE} style={[type.body, styles.centred, { color: colors.muted }]}>{text}</Text>
      </View>
      {steps ? (
        <View style={styles.steps}>
          {STEPS.map((s) => (
            <View key={s.title} style={styles.step}>
              <View style={styles.stepIcon}>
                <Icon name={s.icon} size={18} color={colors.accent} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={type.headline}>{s.title}</Text>
                <Text style={type.callout}>{s.text}</Text>
              </View>
            </View>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}

function Page({ page }: { page: TourPage }) {
  // The picture takes whatever room the words leave.
  const [room, setRoom] = useState({ width: 0, height: 0 });
  const scale = Math.min(1.25, room.width / PICTURE.width, room.height / PICTURE.height);
  return (
    <View style={styles.page}>
      <View style={styles.picture} onLayout={(e) => setRoom(e.nativeEvent.layout)}>
        {scale > 0 ? (
          <View style={{ width: PICTURE.width * scale, height: PICTURE.height * scale, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ ...PICTURE, transform: [{ scale }] }}>
              <TourPicture tab={page.tab} />
            </View>
          </View>
        ) : null}
      </View>
      <View>
        <Text {...LARGE} style={styles.name}>{page.name}</Text>
        <Text {...LARGE} style={type.title} accessibilityRole="header">
          {page.title}
        </Text>
      </View>
      <View style={{ gap: space.md }}>
        {page.points.map((p, i) => (
          <View key={p} style={styles.point}>
            <View style={styles.number}>
              <Text style={styles.numberText} allowFontScaling={false}>
                {i + 1}
              </Text>
            </View>
            <Text {...LARGE} style={[type.body, { flex: 1 }]}>{p}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { ...StyleSheet.absoluteFill, backgroundColor: colors.bg },
  top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.page, paddingVertical: space.sm },
  round: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  dots: { flex: 1, flexDirection: 'row', justifyContent: 'center', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.border },
  dotOn: { width: 20, backgroundColor: colors.accent },
  page: { flex: 1, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', paddingHorizontal: space.xl, paddingBottom: space.xl, gap: space.lg },
  picture: { flex: 1, alignItems: 'center', justifyContent: 'center', marginTop: space.sm },
  name: { color: colors.accent, fontSize: 14, fontWeight: '700', marginBottom: 2 },
  point: { flexDirection: 'row', gap: space.md },
  number: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center' },
  numberText: { color: colors.bg, fontSize: 12, fontWeight: '800' },
  plain: { flexGrow: 1, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', padding: space.xxl, gap: space.xl },
  centred: { textAlign: 'center' },
  helpIcon: { width: 112, height: 112, borderRadius: 56, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  steps: { alignSelf: 'stretch', gap: space.lg, marginTop: space.sm },
  step: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  stepIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  next: { marginHorizontal: space.page, alignSelf: 'stretch' },
});

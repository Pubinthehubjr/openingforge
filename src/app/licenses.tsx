import Constants from 'expo-constants';
import { Stack } from 'expo-router';
import React, { useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import components from '../legal/components.json';
import notices from '../legal/notices.json';
import { Icon, icons } from '../components/ui';
import { colors } from '../theme';

// The GPL requires the app to show a copyright notice, that there is no warranty, that people may share
// it under the GPL, the licence itself, and where to get the source code. Keep the notice at the top in
// view; the rest may be collapsed. scripts/licenses.mjs checks that Settings links to this screen.

const SOURCE_URL: string = Constants.expoConfig?.extra?.sourceCodeUrl ?? '';
const VERSION = Constants.expoConfig?.version ?? '';

function Expandable({ title, subtitle, text }: { title: string; subtitle?: string; text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.item}>
      <Pressable onPress={() => setOpen((o) => !o)} style={styles.itemHeader}>
        <View style={{ flex: 1 }}>
          <Text style={styles.itemTitle}>{title}</Text>
          {subtitle ? <Text style={styles.muted}>{subtitle}</Text> : null}
        </View>
        <Text style={styles.muted}>{open ? 'Hide' : 'Show'}</Text>
      </Pressable>
      {open ? <Text style={styles.licenseText}>{text}</Text> : null}
    </View>
  );
}

/** A heading that shows its contents when tapped. Closed to begin with. */
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.section}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((o) => !o)}
        style={styles.sectionHeader}
      >
        <Text style={[styles.h2, { flex: 1 }]}>{title}</Text>
        <View style={{ transform: [{ rotate: open ? '90deg' : '0deg' }] }}>
          <Icon name={icons.chevron} size={13} color={colors.faint} />
        </View>
      </Pressable>
      {open ? <View style={styles.sectionBody}>{children}</View> : null}
    </View>
  );
}

export default function Licenses() {
  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <Stack.Screen options={{ title: 'About and licences' }} />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.h1}>OpeningForge {VERSION}</Text>
        <Text style={styles.p}>
          © 2026 the OpeningForge developers. Free software you may share and change under the GNU GPL, version 3 or later
          (see Licence below). It comes with no warranty.
        </Text>

        <Section title="Licence">
          <Text style={styles.licenseText}>{notices.gplText}</Text>
        </Section>

        <Section title="Source code">
          <Text style={styles.p}>The complete source code of every version of this app:</Text>
          <Pressable onPress={() => Linking.openURL(SOURCE_URL)}>
            <Text style={styles.link}>{SOURCE_URL}</Text>
          </Pressable>
        </Section>

        <Section title="Included software">
        {components.map((c) => (
          <View key={c.name} style={styles.item}>
            <Text style={styles.itemTitle}>{c.name}</Text>
            <Text style={styles.muted}>
              Version {c.version} · {c.license}
            </Text>
            <Text style={styles.small}>© {c.copyright}</Text>
            <Text style={styles.small}>Source: {c.source}</Text>
            <Pressable onPress={() => Linking.openURL(c.homepage)}>
              <Text style={styles.link}>{c.homepage}</Text>
            </Pressable>
          </View>
        ))}
        </Section>

        <Section title="Open-source libraries">
          {notices.packages.map((p) => (
            <Expandable key={p.name} title={p.name} subtitle={`${p.version} · ${p.license}`} text={p.licenseText} />
          ))}
        </Section>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 10, paddingBottom: 40 },
  h1: { color: colors.text, fontSize: 22, fontWeight: '700' },
  h2: { color: colors.text, fontSize: 16, fontWeight: '600' },
  section: { backgroundColor: colors.card, borderRadius: 12 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 14 },
  sectionBody: { paddingHorizontal: 14, paddingBottom: 14, gap: 10 },
  p: { color: colors.text, fontSize: 14, lineHeight: 20 },
  muted: { color: colors.muted, fontSize: 13 },
  small: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  link: { color: colors.accent, fontSize: 14 },
  item: { backgroundColor: colors.cardAlt, borderRadius: 10, padding: 12, gap: 4 },
  itemHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  itemTitle: { color: colors.text, fontSize: 15, fontWeight: '600' },
  licenseText: { color: colors.muted, fontSize: 11, lineHeight: 15, marginTop: 8, fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }) },
});

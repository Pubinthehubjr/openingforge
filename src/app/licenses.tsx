import Constants from 'expo-constants';
import { Stack } from 'expo-router';
import React, { useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import components from '../legal/components.json';
import notices from '../legal/notices.json';
import { colors } from '../theme';

// The GPL requires the app to show its licence, that there is no warranty, and where to get the
// source code. scripts/licenses.mjs checks that this screen exists and is linked from the home screen.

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

export default function Licenses() {
  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <Stack.Screen options={{ title: 'About and licences' }} />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.h1}>OpeningForge {VERSION}</Text>
        <Text style={styles.p}>
          OpeningForge is free software: you can redistribute it and/or modify it under the terms of the GNU
          General Public License as published by the Free Software Foundation, either version 3 of the License,
          or (at your option) any later version.
        </Text>
        <Text style={styles.p}>
          This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even
          the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU General Public
          License below for more details.
        </Text>

        <Text style={styles.h2}>Source code</Text>
        <Text style={styles.p}>The complete source code of this app, for this and every published version:</Text>
        <Pressable onPress={() => Linking.openURL(SOURCE_URL)}>
          <Text style={styles.link}>{SOURCE_URL}</Text>
        </Pressable>

        <Text style={styles.h2}>Included software</Text>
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

        <Text style={styles.h2}>Open-source libraries</Text>
        {notices.packages.map((p) => (
          <Expandable key={p.name} title={p.name} subtitle={`${p.version} · ${p.license}`} text={p.licenseText} />
        ))}

        <Text style={styles.h2}>Licence</Text>
        <Expandable title="GNU General Public License, version 3" text={notices.gplText} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 10, paddingBottom: 40 },
  h1: { color: colors.text, fontSize: 22, fontWeight: '700' },
  h2: { color: colors.text, fontSize: 17, fontWeight: '700', marginTop: 14 },
  p: { color: colors.text, fontSize: 14, lineHeight: 20 },
  muted: { color: colors.muted, fontSize: 13 },
  small: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  link: { color: colors.accent, fontSize: 14 },
  item: { backgroundColor: colors.card, borderRadius: 10, padding: 12, gap: 4 },
  itemHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  itemTitle: { color: colors.text, fontSize: 15, fontWeight: '600' },
  licenseText: { color: colors.muted, fontSize: 11, lineHeight: 15, marginTop: 8, fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }) },
});

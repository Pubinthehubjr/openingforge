import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { EngineProvider } from '../engine/EngineProvider';
import { noteTouch } from '../lib/trainingService';
import { GamesSync } from '../lib/gamesService';
import { PracticeSync } from '../lib/practiceService';
import { ReminderSync } from '../lib/reminderService';
import { RepertoireStoreProvider } from '../lib/store';
import { headerRight } from '../components/headerRight';
import { Tour } from '../components/Tour';
import { HelpButton } from '../components/ui';
import { colors } from '../theme';

/** Expo Router shows this when any screen breaks. */
export { ErrorScreen as ErrorBoundary } from '../components/ErrorScreen';

/** For screens with a board: swiping on it must not go back, and iPhones can't turn that off for part of a screen. */
const board = { gestureEnabled: false };

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <RepertoireStoreProvider>
        <ReminderSync />
        <PracticeSync />
        <GamesSync />
        <EngineProvider>
          <StatusBar style="light" />
          <View style={{ flex: 1 }} onTouchStart={noteTouch}>
            <Stack
              screenOptions={({ route }) => ({
                headerStyle: { backgroundColor: colors.bg },
                headerShadowVisible: false,
                headerTintColor: colors.accent,
                headerTitleStyle: { color: colors.text, fontWeight: '600' },
                headerBackButtonDisplayMode: 'minimal',
                contentStyle: { backgroundColor: colors.bg },
                ...headerRight(<HelpButton page={route.name} />),
              })}
            >
              <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Back' }} />
              <Stack.Screen name="rep/[id]" options={{ title: 'Repertoire', ...board }} />
              <Stack.Screen name="drill/[id]" options={{ title: 'Drill', ...board }} />
              <Stack.Screen name="race/[id]" options={{ title: 'Race', ...board }} />
              <Stack.Screen name="variations/[id]" options={{ title: 'Variations' }} />
              <Stack.Screen name="punish/[id]" options={{ title: 'Punish', ...board }} />
              <Stack.Screen name="opponent" options={{ title: 'Opponent' }} />
              <Stack.Screen name="analyse" options={{ title: 'Analyse', ...board }} />
              <Stack.Screen name="recommended/[id]" options={{ title: 'Recommended opening', ...board }} />
              <Stack.Screen name="gaps/[id]" options={{ title: 'Gaps' }} />
              <Stack.Screen name="mistakes" options={{ title: 'Mistake check' }} />
              <Stack.Screen name="games" options={{ title: 'Your games' }} />
              <Stack.Screen name="settings" options={{ title: 'Settings' }} />
              <Stack.Screen name="backup" options={{ title: 'Backup and restore' }} />
              <Stack.Screen name="board-colours" options={{ title: 'Board colours' }} />
              <Stack.Screen name="feedback" options={{ title: 'Send feedback' }} />
              <Stack.Screen name="book" options={{ title: 'Opening book' }} />
              <Stack.Screen name="licenses" options={{ title: 'About and licences' }} />
            </Stack>
            <Tour />
          </View>
        </EngineProvider>
      </RepertoireStoreProvider>
    </SafeAreaProvider>
  );
}

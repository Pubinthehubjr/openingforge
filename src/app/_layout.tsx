import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { EngineProvider } from '../engine/EngineProvider';
import { RepertoireStoreProvider } from '../lib/store';
import { colors } from '../theme';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <RepertoireStoreProvider>
        <EngineProvider>
          <StatusBar style="light" />
          <Stack
            screenOptions={{
              headerStyle: { backgroundColor: colors.card },
              headerTintColor: colors.text,
              contentStyle: { backgroundColor: colors.bg },
            }}
          >
            <Stack.Screen name="index" options={{ title: 'OpeningForge' }} />
            <Stack.Screen name="rep/[id]" options={{ title: 'Repertoire' }} />
            <Stack.Screen name="drill/[id]" options={{ title: 'Drill' }} />
            <Stack.Screen name="backup" options={{ title: 'Backup and restore' }} />
            <Stack.Screen name="licenses" options={{ title: 'About and licences' }} />
          </Stack>
        </EngineProvider>
      </RepertoireStoreProvider>
    </SafeAreaProvider>
  );
}

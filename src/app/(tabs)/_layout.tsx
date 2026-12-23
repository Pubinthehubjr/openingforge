import { Tabs } from 'expo-router/js-tabs';
import React from 'react';
import { StyleSheet } from 'react-native';
import { PawnIcon } from '../../components/PawnIcon';
import { Icon, icons } from '../../components/ui';
import { colors } from '../../theme';

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.faint,
        tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: 'Home', tabBarIcon: ({ color, size }) => <Icon name={icons.home} color={color} size={size - 2} /> }}
      />
      <Tabs.Screen
        name="train"
        options={{ title: 'Drill', tabBarIcon: ({ color, size }) => <Icon name={icons.train} color={color} size={size - 2} /> }}
      />
      <Tabs.Screen
        name="repertoires"
        options={{
          title: 'Repertoires',
          tabBarIcon: ({ color, size }) => <Icon name={icons.repertoires} color={color} size={size - 2} />,
        }}
      />
      <Tabs.Screen
        name="spar"
        options={{ title: 'Play', tabBarIcon: ({ color, size }) => <PawnIcon color={color} size={size} /> }}
      />
      <Tabs.Screen
        name="settings"
        options={{ title: 'Settings', tabBarIcon: ({ color, size }) => <Icon name={icons.settings} color={color} size={size - 2} /> }}
      />
    </Tabs>
  );
}

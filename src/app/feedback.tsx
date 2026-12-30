import { router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Platform, ScrollView, Share, StyleSheet, Text, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '../components/ui';
import { feedbackText } from '../lib/feedback';
import { VERSION_LABEL } from '../version';
import { colors, radius, space, type } from '../theme';

function phone(): string {
  const { Manufacturer, Model } = Platform.constants as { Manufacturer?: string; Model?: string };
  const system = `${Platform.OS === 'ios' ? 'iOS' : 'Android'} ${Platform.OS === 'ios' ? Platform.Version : ((Platform.constants as { Release?: string }).Release ?? Platform.Version)}`;
  return [[Manufacturer, Model].filter(Boolean).join(' '), system].filter(Boolean).join(', ');
}

/** Writes a message and hands it to the phone's share sheet: the app has no server, and sends nothing itself. */
export default function Feedback() {
  const [text, setText] = useState('');
  const send = async () => {
    try {
      const result = await Share.share({ message: feedbackText(text, VERSION_LABEL, phone()) });
      // iPhones say if the sheet was closed without sending; Android does not, so the text stays there.
      if (Platform.OS === 'ios' && result.action === Share.sharedAction) router.back();
    } catch {
      Alert.alert('Could not open sharing', 'Try again.');
    }
  };
  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <TextInput
          value={text}
          onChangeText={setText}
          multiline
          autoFocus
          placeholder="What went wrong, or what would you like?"
          placeholderTextColor={colors.muted}
          accessibilityLabel="Your feedback"
          style={styles.input}
        />
        <Text style={type.callout}>
          Send it to whoever gave you the app, by message or email. Your app version and phone type are added.
        </Text>
        <Button title="Send" disabled={!text.trim()} onPress={() => void send()} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.page, gap: space.lg },
  input: {
    ...type.body,
    minHeight: 160,
    textAlignVertical: 'top',
    backgroundColor: colors.card,
    borderRadius: radius.md,
    padding: space.lg,
  },
});

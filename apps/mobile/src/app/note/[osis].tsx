import type { Translation } from '@lamp/shared/schemas';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '../../components/Button';
import { Text } from '../../components/Text';
import { useBiblePassage } from '../../data/bible';
import { consumeNoteIntent } from '../../data/noteIntent';
import { useVerseNote } from '../../data/user';
import { useTheme } from '../../theme/useTheme';

export default function NoteSheet() {
  const { osis, translation, intent } = useLocalSearchParams<{
    osis: string;
    translation: Translation;
    intent: string;
  }>();
  const parsedOsis = Array.isArray(osis) ? osis[0] : osis;
  const parsedTranslation = Array.isArray(translation) ? translation[0] : translation;
  const parsedIntent = Array.isArray(intent) ? intent[0] : intent;
  const { colors, radius, space } = useTheme();
  const passage = useBiblePassage(
    parsedTranslation === 'BSB' || parsedTranslation === 'KJV' || parsedTranslation === 'WEB'
      ? parsedTranslation
      : 'BSB',
    parsedOsis ?? null,
  );
  const verse = passage?.verses.find((entry) => entry.osis === parsedOsis);
  const { note, saveNote } = useVerseNote(parsedOsis ?? '');
  const [draft, setDraft] = useState(note ?? '');
  const [authorizedIntent, setAuthorizedIntent] = useState<string | null>(null);
  const checkedIntent = useRef<string | null>(null);
  const intentKey =
    parsedIntent && parsedOsis
      ? JSON.stringify([parsedIntent, parsedOsis, parsedTranslation])
      : null;

  useEffect(() => {
    if (checkedIntent.current === intentKey) return;
    checkedIntent.current = intentKey;
    setAuthorizedIntent(
      parsedOsis && intentKey && consumeNoteIntent(parsedIntent, parsedOsis, parsedTranslation)
        ? intentKey
        : null,
    );
  }, [intentKey, parsedIntent, parsedOsis, parsedTranslation]);

  useEffect(() => {
    setDraft(note ?? '');
  }, [note]);

  if (!parsedOsis || !intentKey || authorizedIntent !== intentKey) return null;

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.safeArea, { backgroundColor: colors.surface }]}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardAvoiding}
      >
        <ScrollView
          contentContainerStyle={[styles.content, { gap: space[16], padding: space[20] }]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
        >
          {verse?.text ? (
            <Text variant="callout" numberOfLines={3} style={{ color: colors.secondary }}>
              {verse.reference} · {parsedTranslation ?? 'BSB'}: {verse.text}
            </Text>
          ) : (
            <Text variant="callout" style={{ color: colors.secondary }}>
              Verse note
            </Text>
          )}

          <TextInput
            accessibilityLabel="Verse note"
            multiline
            onChangeText={setDraft}
            placeholder="Write a private note…"
            placeholderTextColor={colors.secondary}
            style={[
              styles.input,
              {
                backgroundColor: colors.sunken,
                borderColor: colors.border,
                borderRadius: radius.md,
                color: colors.primary,
                minHeight: space[40] * 3,
                padding: space[16],
              },
            ]}
            value={draft}
          />

          <View style={[styles.buttons, { gap: space[12] }]}>
            <View style={styles.button}>
              <Button label="Cancel" onPress={() => router.back()} size="m" variant="secondary" />
            </View>
            <View style={styles.button}>
              <Button
                label="Save"
                onPress={() => {
                  saveNote(draft);
                  router.back();
                }}
                size="m"
                variant="primary"
              />
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  keyboardAvoiding: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    justifyContent: 'flex-end',
  },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    textAlignVertical: 'top',
  },
  buttons: {
    flexDirection: 'row',
  },
  button: {
    flex: 1,
  },
});

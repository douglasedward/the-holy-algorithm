import type { Translation } from '@lamp/shared/schemas';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Button } from '../../components/Button';
import { Text } from '../../components/Text';
import { useBiblePassage } from '../../data/bible';
import { useVerseNote } from '../../data/user';
import { useTheme } from '../../theme/useTheme';

export default function NoteSheet() {
  const { osis, translation } = useLocalSearchParams<{ osis: string; translation: Translation }>();
  const parsedOsis = Array.isArray(osis) ? osis[0] : osis;
  const parsedTranslation = Array.isArray(translation)
    ? (translation[0] as Translation)
    : translation;
  const { colors, radius, space } = useTheme();
  const passage = useBiblePassage(parsedTranslation ?? 'BSB', parsedOsis ?? null);
  const verse = passage?.verses.find((entry) => entry.osis === parsedOsis);
  const { note, saveNote } = useVerseNote(parsedOsis ?? '');
  const [draft, setDraft] = useState(note ?? '');

  useEffect(() => {
    setDraft(note ?? '');
  }, [note]);

  if (!parsedOsis) return null;

  return (
    <View style={styles.backdrop}>
      <PressableBackdrop onPress={() => router.back()} />
      <View
        style={[
          styles.sheet,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            borderTopLeftRadius: radius.xl,
            borderTopRightRadius: radius.xl,
            gap: space[16],
            padding: space[20],
          },
        ]}
      >
        <View
          style={[
            styles.grabber,
            {
              backgroundColor: colors.border,
              borderRadius: space[8],
              height: space[4],
              width: space[40],
            },
          ]}
        />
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
      </View>
    </View>
  );
}

function PressableBackdrop({ onPress }: { onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Close note sheet"
      onPress={onPress}
      style={[styles.backdropTouch, { backgroundColor: colors.primary, opacity: 0.28 }]}
    />
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdropTouch: {
    ...StyleSheet.absoluteFill,
    position: 'absolute',
  },
  sheet: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  grabber: {
    alignSelf: 'center',
  },
  input: {
    textAlignVertical: 'top',
  },
  buttons: {
    flexDirection: 'row',
  },
  button: {
    flex: 1,
  },
});

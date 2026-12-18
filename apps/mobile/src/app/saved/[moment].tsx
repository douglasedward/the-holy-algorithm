import { MOMENTS, type MomentId } from '@lamp/shared';
import { parseOsis } from '@lamp/shared/refs';
import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '../../components/Icon';
import { Text } from '../../components/Text';
import { getPassage } from '../../data/bible';
import { getUserDatabase, getVerseNote, useSavedVerses } from '../../data/user';
import { useTheme } from '../../theme/useTheme';

export default function SavedCollectionScreen() {
  const { colors, radius, sizes, space } = useTheme();
  const bibleDb = useSQLiteContext();
  const userDb = getUserDatabase();
  const savedVerses = useSavedVerses();
  const params = useLocalSearchParams<{ moment: string }>();
  const momentParam = Array.isArray(params.moment) ? params.moment[0] : params.moment;
  const moment =
    momentParam === 'other'
      ? null
      : MOMENTS.find((entry) => entry.id === (momentParam as MomentId));

  const items = useMemo(
    () =>
      savedVerses
        .filter((saved) =>
          momentParam === 'other'
            ? saved.momentId === null || MOMENTS.every((entry) => entry.id !== saved.momentId)
            : saved.momentId === momentParam,
        )
        .map((saved) => {
          const passage = getPassage(bibleDb, saved.translation, saved.osis);
          const text = passage.verses
            .filter((verse) => !verse.omitted)
            .map((verse) => verse.text)
            .filter((verse): verse is string => verse !== null)
            .join(' ');
          return {
            saved,
            passage,
            text,
            note: getVerseNote(userDb, saved.osis),
          };
        }),
    [bibleDb, momentParam, savedVerses, userDb],
  );

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.canvas }]}
      edges={['top', 'left', 'right']}
    >
      <View
        style={[
          styles.header,
          {
            borderBottomColor: colors.border,
            minHeight: space[56],
            paddingHorizontal: space[20],
          },
        ]}
      >
        <Pressable
          accessibilityLabel="Back"
          accessibilityRole="button"
          onPress={() => router.back()}
          style={[
            styles.backButton,
            { height: sizes.button.m, marginRight: space[4], width: sizes.button.m },
          ]}
        >
          <Icon name="chevron.left" color={colors.primary} />
        </Pressable>
        <Text variant="title" numberOfLines={1}>
          {moment?.label ?? 'Other'}
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={{
          gap: space[8],
          paddingBottom: space[24],
          paddingHorizontal: space[20],
          paddingTop: space[16],
        }}
      >
        {items.map(({ saved, passage, text, note }) => (
          <Pressable
            key={saved.osis}
            accessibilityRole="button"
            onPress={() => {
              const ref = parseOsis(saved.osis);
              router.push({
                pathname: '/bible/[book]/[chapter]',
                params: {
                  book: ref.book,
                  chapter: String(ref.start.chapter),
                  osis: `${ref.book}.${ref.start.chapter}.${ref.start.verse ?? 1}`,
                  translation: saved.translation,
                },
              });
            }}
            style={({ pressed }) => [
              styles.savedRow,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: radius.md,
                opacity: pressed ? 0.75 : 1,
                padding: space[16],
              },
            ]}
          >
            <View style={styles.savedRowHeader}>
              <Text variant="verse.ref">
                {passage.reference} · {saved.translation}
              </Text>
              {note !== null ? (
                <Icon name="square.and.pencil" size={18} color={colors.accentStrong} />
              ) : null}
            </View>
            {text ? (
              <Text variant="verse.md" style={{ marginTop: space[8] }}>
                {text}
              </Text>
            ) : null}
            {note ? (
              <Text
                variant="callout"
                numberOfLines={3}
                style={{ color: colors.secondary, marginTop: space[12] }}
              >
                {note}
              </Text>
            ) : null}
          </Pressable>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  header: {
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
  },
  backButton: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  savedRow: {
    borderWidth: StyleSheet.hairlineWidth,
  },
  savedRowHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
});

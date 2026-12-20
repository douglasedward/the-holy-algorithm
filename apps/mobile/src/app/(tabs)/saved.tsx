import { MOMENTS, type MomentId } from '@lamp/shared';
import { parseOsis } from '@lamp/shared/refs';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon } from '../../components/Icon';
import { Text } from '../../components/Text';
import { getPassage } from '../../data/bible';
import { getUserDatabase, getVerseNote, useSavedVerses } from '../../data/user';
import { ThoughtsRow } from '../../features/ritual/ThoughtsRow';
import { textStyles } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';

type SavedFilter = 'all' | 'notes';

export default function SavedScreen() {
  const { colors, radius, sizes, space } = useTheme();
  const bibleDb = useSQLiteContext();
  const savedVerses = useSavedVerses();
  const userDb = getUserDatabase();
  const [filter, setFilter] = useState<SavedFilter>('all');
  const [search, setSearch] = useState('');

  const items = useMemo(
    () =>
      savedVerses.map((saved) => {
        const passage = getPassage(bibleDb, saved.translation, saved.osis);
        return {
          ...saved,
          passage,
          text: passage.verses
            .filter((verse) => !verse.omitted)
            .map((verse) => verse.text)
            .filter((text): text is string => text !== null)
            .join(' '),
          note: getVerseNote(userDb, saved.osis),
        };
      }),
    [bibleDb, savedVerses, userDb],
  );

  const visibleItems = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase();
    return items.filter((item) => {
      if (filter === 'notes' && item.note === null) return false;
      if (!normalizedSearch) return true;

      const moment = item.momentId ? MOMENTS.find((entry) => entry.id === item.momentId) : null;
      return [
        item.osis,
        item.passage.reference,
        item.text,
        item.note ?? '',
        moment?.label ?? '',
      ].some((value) => value.toLocaleLowerCase().includes(normalizedSearch));
    });
  }, [filter, items, search]);

  const collections = useMemo(
    () =>
      MOMENTS.map((moment) => ({
        moment,
        items: visibleItems.filter((item) => item.momentId === moment.id),
      })).filter((collection) => collection.items.length > 0),
    [visibleItems],
  );

  const otherItems = useMemo(
    () =>
      visibleItems.filter(
        (item) => item.momentId === null || MOMENTS.every((moment) => moment.id !== item.momentId),
      ),
    [visibleItems],
  );

  const openCollection = (momentId: MomentId | 'other') => {
    router.push(`/saved/${encodeURIComponent(momentId)}` as never);
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.canvas }]}
      edges={['top', 'left', 'right']}
    >
      <ScrollView
        contentContainerStyle={{
          paddingBottom: space[24],
          paddingHorizontal: space[20],
          paddingTop: space[16],
        }}
      >
        <Text variant="title" style={{ marginBottom: space[16] }}>
          Saved
        </Text>

        <View
          style={[
            styles.segmented,
            {
              backgroundColor: colors.sunken,
              borderRadius: radius.sm,
              minHeight: sizes.button.m,
              padding: space[4],
            },
          ]}
        >
          {(
            [
              ['all', 'All'],
              ['notes', 'With notes'],
            ] as const
          ).map(([option, label]) => {
            const selected = filter === option;
            return (
              <Pressable
                key={option}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setFilter(option)}
                style={[
                  styles.segment,
                  {
                    backgroundColor: selected ? colors.surface : 'transparent',
                    borderRadius: radius.sm,
                  },
                ]}
              >
                <Text variant="calloutStrong">{label}</Text>
              </Pressable>
            );
          })}
        </View>

        <View
          style={[
            styles.search,
            {
              backgroundColor: colors.sunken,
              borderRadius: radius.sm,
              gap: space[8],
              marginTop: space[16],
              minHeight: sizes.button.m,
              paddingHorizontal: space[12],
            },
          ]}
        >
          <Icon name="magnifyingglass" color={colors.secondary} />
          <TextInput
            accessibilityRole="search"
            autoCapitalize="none"
            autoCorrect={false}
            onChangeText={setSearch}
            placeholder="Search saved verses"
            placeholderTextColor={colors.secondary}
            style={[
              textStyles.body,
              styles.searchInput,
              { color: colors.primary, minHeight: sizes.button.m },
            ]}
            value={search}
          />
        </View>

        {filter === 'all' && search.trim() === '' ? <ThoughtsRow /> : null}

        {collections.length > 0 || otherItems.length > 0 ? (
          <View style={{ marginTop: space[24] }}>
            {filter === 'all' && search.trim() === '' ? (
              <View style={{ gap: space[8], marginBottom: space[24] }}>
                {collections.map(({ moment, items: collectionItems }) => (
                  <CollectionCard
                    key={moment.id}
                    count={collectionItems.length}
                    excerpt={collectionItems[0]?.text ?? ''}
                    reference={collectionItems[0]?.passage.reference}
                    translation={collectionItems[0]?.translation}
                    label={moment.label}
                    onPress={() => openCollection(moment.id)}
                    colors={colors}
                    radius={radius}
                    space={space}
                  />
                ))}
                {otherItems.length > 0 ? (
                  <CollectionCard
                    count={otherItems.length}
                    excerpt={otherItems[0]?.text ?? ''}
                    reference={otherItems[0]?.passage.reference}
                    translation={otherItems[0]?.translation}
                    label="Other"
                    onPress={() => openCollection('other')}
                    colors={colors}
                    radius={radius}
                    space={space}
                  />
                ) : null}
              </View>
            ) : null}

            <View style={{ gap: space[8] }}>
              {visibleItems.map((item) => (
                <SavedVerseRow
                  key={item.osis}
                  item={item}
                  hasNote={item.note !== null}
                  colors={colors}
                  radius={radius}
                  space={space}
                  onPress={() => {
                    const ref = parseOsis(item.osis);
                    router.push({
                      pathname: '/bible/[book]/[chapter]',
                      params: {
                        book: ref.book,
                        chapter: String(ref.start.chapter),
                        osis: `${ref.book}.${ref.start.chapter}.${ref.start.verse ?? 1}`,
                        translation: item.translation,
                      },
                    });
                  }}
                />
              ))}
            </View>
          </View>
        ) : (
          <View
            style={[
              styles.empty,
              {
                borderColor: colors.border,
                borderRadius: radius.lg,
                marginTop: space[32],
                padding: space[24],
              },
            ]}
          >
            <Text variant="title">{filter === 'notes' ? 'No notes yet' : 'No saved verses'}</Text>
            <Text
              variant="callout"
              style={{ color: colors.secondary, marginTop: space[8], textAlign: 'center' }}
            >
              {filter === 'notes'
                ? 'Add a private note to a saved verse.'
                : 'Save a verse to find it here.'}
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeValues = {
  primary: string;
  secondary: string;
  surface: string;
  border: string;
  accentStrong: string;
};

type CollectionCardProps = {
  count: number;
  excerpt: string;
  reference: string | undefined;
  translation: string | undefined;
  label: string;
  onPress: () => void;
  colors: ThemeValues;
  radius: { md: number };
  space: Record<number, number>;
};

function CollectionCard({
  count,
  excerpt,
  reference,
  translation,
  label,
  onPress,
  colors,
  radius,
  space,
}: CollectionCardProps) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.collectionCard,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderRadius: radius.md,
          opacity: pressed ? 0.75 : 1,
          padding: space[16],
        },
      ]}
    >
      <View style={styles.collectionHeader}>
        <Text variant="bodyStrong">{label}</Text>
        <Text variant="caption" style={{ color: colors.secondary }}>
          {count} {count === 1 ? 'verse' : 'verses'}
        </Text>
      </View>
      {excerpt ? (
        <View style={{ marginTop: space[8] }}>
          {reference ? (
            <Text variant="verse.ref" style={{ color: colors.secondary }}>
              {reference} · {translation}
            </Text>
          ) : null}
          <Text
            variant="callout"
            numberOfLines={2}
            style={{ color: colors.secondary, marginTop: space[4] }}
          >
            {excerpt}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

type SavedItem = {
  osis: string;
  translation: string;
  passage: { reference: string };
  text: string;
  note: string | null;
};

type SavedVerseRowProps = {
  item: SavedItem;
  hasNote: boolean;
  onPress: () => void;
  colors: ThemeValues;
  radius: { md: number };
  space: Record<number, number>;
};

function SavedVerseRow({ item, hasNote, onPress, colors, radius, space }: SavedVerseRowProps) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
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
          {item.passage.reference} · {item.translation}
        </Text>
        {hasNote ? <Icon name="square.and.pencil" size={18} color={colors.accentStrong} /> : null}
      </View>
      {item.text ? (
        <Text variant="verse.md" numberOfLines={3} style={{ marginTop: space[8] }}>
          {item.text}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  segmented: {
    flexDirection: 'row',
  },
  segment: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
  },
  search: {
    alignItems: 'center',
    flexDirection: 'row',
  },
  searchInput: {
    flex: 1,
  },
  collectionCard: {
    borderWidth: StyleSheet.hairlineWidth,
  },
  collectionHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  savedRow: {
    borderWidth: StyleSheet.hairlineWidth,
  },
  savedRowHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  empty: {
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
});

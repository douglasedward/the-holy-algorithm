import { contains, parseOsis } from '@lamp/shared/refs';
import type { Translation } from '@lamp/shared/schemas';
import { router } from 'expo-router';
import { type ComponentRef, useMemo, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '../../components/Icon';
import { Text } from '../../components/Text';
import { useBibleChapters } from '../../data/bible';
import { findContextEntry, parseVerseRef } from '../../data/context';
import { usePacks } from '../../data/PacksProvider';
import { useTheme } from '../../theme/useTheme';
import { ContextChapter } from './ContextChapter';
import { ContextSection } from './ContextSection';

type ContextScreenProps = {
  osis: string;
  translation: Translation;
};

export function ContextScreen({ osis, translation }: ContextScreenProps) {
  const { colors, sizes, space } = useTheme();
  const { packs, loading } = usePacks();
  const entry = useMemo(() => findContextEntry(packs.context, osis), [packs.context, osis]);
  const chapters = useBibleChapters(translation, entry ? osis : null);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrolled = useRef(false);

  const selectedIds = useMemo(() => {
    const selection = parseVerseRef(osis);
    if (!selection) return [];
    return chapters.flatMap((chapter) =>
      chapter.verses
        .filter((verse) => contains(selection, parseOsis(verse.osis)))
        .map((verse) => verse.osis),
    );
  }, [chapters, osis]);

  // Only the first layout moves the reader: a later one (a text size change) must not.
  const scrollToSelection = (y: number) => {
    if (scrolled.current) return;
    scrolled.current = true;
    scrollRef.current?.scrollTo({ y: Math.max(0, y - space[56]), animated: false });
  };

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  };

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.safeArea, { backgroundColor: colors.canvas }]}
    >
      <View
        style={[
          styles.topBar,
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
          onPress={goBack}
          style={[styles.backButton, { height: sizes.button.m, width: sizes.button.m }]}
        >
          <Icon name="chevron.left" color={colors.primary} />
        </Pressable>
        <Text accessibilityRole="header" variant="bodyStrong" style={styles.title}>
          Context
        </Text>
        <View style={{ width: sizes.button.m }} />
      </View>

      {entry ? (
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={{
            paddingBottom: space[56],
            paddingHorizontal: space[20],
            paddingTop: space[16],
          }}
        >
          {chapters.map((chapter) => (
            <ContextChapter
              key={chapter.osis}
              chapter={chapter}
              onSelectionLayout={scrollToSelection}
              selectedIds={selectedIds}
              translation={translation}
            />
          ))}
          <ContextSection entry={entry} translation={translation} />
        </ScrollView>
      ) : loading ? null : (
        <View style={[styles.unavailable, { paddingHorizontal: space[24] }]}>
          <Text variant="title" style={styles.title}>
            Context isn't available for this verse.
          </Text>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  topBar: {
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
  },
  backButton: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    flex: 1,
    textAlign: 'center',
  },
  unavailable: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
  },
});

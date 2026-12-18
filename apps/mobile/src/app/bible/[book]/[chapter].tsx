import type { Translation } from '@lamp/shared/schemas';
import { router, useLocalSearchParams } from 'expo-router';
import type { ComponentRef } from 'react';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon } from '../../../components/Icon';
import { Text } from '../../../components/Text';
import { VerseActions } from '../../../components/VerseActions';
import { useBibleChapter } from '../../../data/bible';
import { useTheme } from '../../../theme/useTheme';

export default function ReaderScreen() {
  const { colors, radius, sizes, space } = useTheme();
  const params = useLocalSearchParams<{
    book: string;
    chapter: string;
    osis?: string;
    translation?: Translation;
  }>();
  const bookId = Array.isArray(params.book) ? params.book[0] : params.book;
  const chapterParam = Array.isArray(params.chapter) ? params.chapter[0] : params.chapter;
  const osisParam = Array.isArray(params.osis) ? params.osis[0] : params.osis;
  const translationParam = Array.isArray(params.translation)
    ? params.translation[0]
    : params.translation;
  const chapterNumber = Number(chapterParam);
  const [translation, setTranslation] = useState<Translation>(
    translationParam === 'KJV' || translationParam === 'WEB' ? translationParam : 'BSB',
  );
  const [selectedOsis, setSelectedOsis] = useState<string | null>(osisParam ?? null);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

  const chapter = useBibleChapter(translation, bookId, chapterNumber);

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
        <View style={styles.headerTitle}>
          <Text variant="title" numberOfLines={1}>
            {chapter?.reference ?? 'Chapter not found'}
          </Text>
          <Text variant="caption" style={{ color: colors.secondary }}>
            {translation}
          </Text>
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[
          {
            paddingBottom: space[24],
            paddingHorizontal: space[20],
            paddingTop: space[16],
          },
        ]}
      >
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
          {(['BSB', 'KJV', 'WEB'] as const).map((option) => {
            const selected = translation === option;
            return (
              <Pressable
                key={option}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setTranslation(option)}
                style={[
                  styles.segment,
                  {
                    backgroundColor: selected ? colors.surface : 'transparent',
                    borderRadius: radius.sm,
                  },
                ]}
              >
                <Text variant="calloutStrong">{option}</Text>
              </Pressable>
            );
          })}
        </View>

        {chapter?.superscription ? (
          <Text variant="callout" style={{ color: colors.secondary, marginTop: space[20] }}>
            {chapter.superscription}
          </Text>
        ) : null}

        <View style={{ marginTop: space[16] }}>
          {chapter?.verses.map((verse) =>
            verse.omitted ? (
              <Text
                key={verse.osis}
                accessibilityLabel={`${verse.reference} · ${translation} · omitted`}
                variant="caption"
                style={{ color: colors.secondary, marginBottom: space[12] }}
              >
                {verse.verse} — omitted
              </Text>
            ) : (
              <View
                key={verse.osis}
                onLayout={(event) => {
                  if (osisParam === verse.osis) {
                    scrollRef.current?.scrollTo({
                      y: Math.max(0, event.nativeEvent.layout.y - sizes.button.m),
                      animated: false,
                    });
                  }
                }}
                style={[styles.verseLine, { marginBottom: space[12] }]}
              >
                <Pressable
                  accessible
                  accessibilityLabel={`${verse.reference} · ${translation}: ${verse.text}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected: selectedOsis === verse.osis }}
                  onPress={() =>
                    setSelectedOsis((current) => (current === verse.osis ? null : verse.osis))
                  }
                  style={[styles.verseRow, { minHeight: sizes.button.m }]}
                >
                  <Text
                    variant="caption"
                    style={{
                      color: colors.secondary,
                      marginRight: space[8],
                      marginTop: space[4],
                      minWidth: space[20],
                    }}
                  >
                    {verse.verse}
                  </Text>
                  <Text variant="verse.md" style={styles.verseText}>
                    {verse.text}
                  </Text>
                </Pressable>
                {selectedOsis === verse.osis ? (
                  <View
                    style={[
                      styles.inlineActions,
                      {
                        borderTopColor: colors.border,
                        marginTop: space[8],
                        paddingLeft: space[24],
                        paddingTop: space[8],
                      },
                    ]}
                  >
                    <VerseActions osis={verse.osis} translation={translation} />
                  </View>
                ) : null}
              </View>
            ),
          )}
        </View>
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
  headerTitle: {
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
  verseLine: {
    flexDirection: 'column',
  },
  verseRow: {
    flexDirection: 'row',
  },
  inlineActions: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  verseText: {
    flex: 1,
  },
});

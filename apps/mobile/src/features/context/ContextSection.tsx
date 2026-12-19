import { formatOsis, parseOsis } from '@lamp/shared/refs';
import type { Translation } from '@lamp/shared/schemas';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '../../components/Text';
import { useBiblePassages } from '../../data/bible';
import type { ContextEntry } from '../../data/context';
import { useTheme } from '../../theme/useTheme';

type ContextSectionProps = {
  entry: ContextEntry;
  translation: Translation;
};

/** The reviewed notes for a passage, its related verses and the sources tag. */
export function ContextSection({ entry, translation }: ContextSectionProps) {
  const { colors, radius, sizes, space } = useTheme();
  const related = useBiblePassages(translation, entry.relatedVerses);

  const openInReader = (osis: string) => {
    const ref = parseOsis(osis);
    router.push({
      pathname: '/bible/[book]/[chapter]',
      params: {
        book: ref.book,
        chapter: String(ref.start.chapter),
        osis: formatOsis({ ...ref, end: ref.start }),
        translation,
      },
    });
  };

  const card = {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: space[16],
  };

  return (
    <View style={{ gap: space[24], marginTop: space[32] }}>
      <View style={{ gap: space[8] }}>
        <Text accessibilityRole="header" variant="title">
          About this passage
        </Text>
        <Text>{entry.about}</Text>
      </View>

      {entry.didYouKnow ? (
        <View style={[styles.card, card, { gap: space[8] }]}>
          <Text accessibilityRole="header" variant="bodyStrong">
            Did you know?
          </Text>
          <Text variant="callout">{entry.didYouKnow}</Text>
        </View>
      ) : null}

      {related.length > 0 ? (
        <View style={{ gap: space[12] }}>
          <Text accessibilityRole="header" variant="title">
            Related verses
          </Text>
          {related.map((passage) => (
            <Pressable
              key={passage.osis}
              accessibilityRole="button"
              onPress={() => openInReader(passage.osis)}
              style={({ pressed }) => [
                styles.card,
                card,
                { gap: space[8], opacity: pressed ? 0.75 : 1 },
              ]}
            >
              <Text variant="verse.ref" style={{ color: colors.secondary }}>
                {`${passage.reference} · ${translation}`}
              </Text>
              <Text variant="verse.md" numberOfLines={3}>
                {passage.verses.flatMap((verse) => verse.text ?? []).join(' ')}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <Pressable
        accessibilityHint="Shows how these notes were made"
        accessibilityRole="button"
        onPress={() => router.push('/context/sources' as never)}
        style={[styles.tag, { minHeight: sizes.button.m }]}
      >
        <Text variant="caption" style={{ color: colors.secondary }}>
          AI-assisted · Reviewed · Sources
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: StyleSheet.hairlineWidth,
  },
  tag: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

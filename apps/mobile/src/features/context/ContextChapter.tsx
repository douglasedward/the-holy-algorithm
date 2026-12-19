import type { Translation } from '@lamp/shared/schemas';
import { StyleSheet, View } from 'react-native';

import { Text } from '../../components/Text';
import type { BibleChapter } from '../../data/bible';
import { useTheme } from '../../theme/useTheme';

type ContextChapterProps = {
  chapter: BibleChapter;
  selectedIds: readonly string[];
  translation: Translation;
  /** The first selected verse's offset in the scroll content. */
  onSelectionLayout: (y: number) => void;
};

/**
 * A whole chapter with the selection highlighted. It renders a fragment, so each verse is a
 * direct child of the scroll content and its layout offset is a scroll position.
 */
export function ContextChapter({
  chapter,
  selectedIds,
  translation,
  onSelectionLayout,
}: ContextChapterProps) {
  const { colors, radius, space } = useTheme();

  return (
    <>
      <Text
        accessibilityRole="header"
        variant="verse.ref"
        style={{ color: colors.secondary, marginBottom: space[12] }}
      >
        {`${chapter.reference} · ${translation}`}
      </Text>
      {chapter.superscription ? (
        <Text variant="callout" style={{ color: colors.secondary, marginBottom: space[12] }}>
          {chapter.superscription}
        </Text>
      ) : null}
      {chapter.verses.map((verse) => {
        const selected = selectedIds.includes(verse.osis);
        return (
          <View
            key={verse.osis}
            accessible
            accessibilityState={{ selected }}
            onLayout={
              verse.osis === selectedIds[0]
                ? (event) => onSelectionLayout(event.nativeEvent.layout.y)
                : undefined
            }
            style={[
              styles.verse,
              {
                backgroundColor: selected ? colors.accentSoft : 'transparent',
                borderRadius: radius.sm,
                gap: space[8],
                padding: space[8],
              },
            ]}
            testID={`context-verse-${verse.osis}`}
          >
            <Text
              variant="caption"
              style={{ color: colors.secondary, marginTop: space[4], minWidth: space[20] }}
            >
              {verse.verse}
            </Text>
            {verse.omitted ? (
              <Text variant="callout" style={[styles.text, { color: colors.secondary }]}>
                {`Omitted in ${translation}`}
              </Text>
            ) : (
              <Text variant="verse.md" style={styles.text}>
                {verse.text}
              </Text>
            )}
          </View>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  verse: {
    flexDirection: 'row',
  },
  text: {
    flex: 1,
  },
});

import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '../../components/Icon';
import { Text } from '../../components/Text';
import { useBibleBook } from '../../data/bible';
import { useTheme } from '../../theme/useTheme';

export default function ChaptersScreen() {
  const { colors, radius, sizes, space } = useTheme();
  const params = useLocalSearchParams<{ book: string; title?: string }>();
  const bookId = Array.isArray(params.book) ? params.book[0] : params.book;
  const title = Array.isArray(params.title) ? params.title[0] : params.title;

  const book = useBibleBook(bookId);

  if (!book) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.canvas }]}>
        <Text variant="body">Book not found</Text>
      </SafeAreaView>
    );
  }

  const chapters = Array.from({ length: book.chapters }, (_, index) => index + 1);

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
          {title ?? book.name}
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={[
          {
            paddingBottom: space[24],
            paddingHorizontal: space[20],
            paddingTop: space[16],
          },
        ]}
      >
        <View style={[styles.chapterGrid, { gap: space[8] }]}>
          {chapters.map((chapter) => (
            <Pressable
              key={chapter}
              accessibilityRole="button"
              accessibilityLabel={`Chapter ${chapter}`}
              onPress={() =>
                router.push({
                  pathname: '/bible/[book]/[chapter]',
                  params: { book: book.id, chapter: String(chapter), title: book.name },
                })
              }
              style={({ pressed }) => [
                styles.chapter,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  borderRadius: radius.md,
                  height: space[56],
                  opacity: pressed ? 0.75 : 1,
                  width: space[56],
                },
              ]}
            >
              <Text variant="bodyStrong">{chapter}</Text>
            </Pressable>
          ))}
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
  chapterGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  chapter: {
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
  },
});

import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '../../components/Icon';
import { Text } from '../../components/Text';
import { type Testament, useBibleBooks } from '../../data/bible';
import { textStyles } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';

export default function BibleScreen() {
  const { colors, radius, sizes, space } = useTheme();
  const [testament, setTestament] = useState<Testament>('OT');
  const [search, setSearch] = useState('');
  const books = useBibleBooks(testament, search);

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.canvas }]}
      edges={['top', 'left', 'right']}
    >
      <ScrollView
        contentContainerStyle={[
          {
            paddingBottom: space[24],
            paddingHorizontal: space[20],
            paddingTop: space[16],
          },
        ]}
      >
        <Text variant="title" style={{ marginBottom: space[16] }}>
          Bible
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
          {(['OT', 'NT'] as const).map((option) => {
            const selected = testament === option;
            return (
              <Pressable
                key={option}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setTestament(option)}
                style={[
                  styles.segment,
                  {
                    backgroundColor: selected ? colors.surface : 'transparent',
                    borderRadius: radius.sm,
                  },
                ]}
              >
                <Text variant="calloutStrong">
                  {option === 'OT' ? 'Old Testament' : 'New Testament'}
                </Text>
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
            placeholder="Search books"
            placeholderTextColor={colors.secondary}
            style={[
              textStyles.body,
              styles.searchInput,
              { color: colors.primary, minHeight: sizes.button.m },
            ]}
            value={search}
          />
        </View>

        <View style={{ gap: space[8], marginTop: space[16] }}>
          {books.map((book) => (
            <Pressable
              key={book.id}
              accessibilityRole="button"
              onPress={() =>
                router.push({
                  pathname: '/bible/[book]',
                  params: { book: book.id, title: book.name },
                })
              }
              style={({ pressed }) => [
                styles.bookRow,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  borderRadius: radius.md,
                  minHeight: space[56],
                  opacity: pressed ? 0.75 : 1,
                  paddingHorizontal: space[16],
                },
              ]}
            >
              <Text variant="bodyStrong">{book.name}</Text>
              <Icon name="chevron.right" size={20} color={colors.secondary} />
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
  bookRow: {
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
});

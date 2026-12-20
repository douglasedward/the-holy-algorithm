import { formatReference, parseOsis } from '@lamp/shared/refs';
import { router } from 'expo-router';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '../../components/Icon';
import { Text } from '../../components/Text';
import { useRitualThoughts } from '../../data/ritual';
import { formatDay } from '../../lib/dates';
import { useTheme } from '../../theme/useTheme';

export function ThoughtsScreen() {
  const { colors, radius, sizes, space } = useTheme();
  const thoughts = useRitualThoughts();

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/saved');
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
          Your thoughts
        </Text>
        <View style={{ width: sizes.button.m }} />
      </View>

      <FlatList
        contentContainerStyle={{
          gap: space[8],
          paddingBottom: space[56],
          paddingHorizontal: space[20],
          paddingTop: space[16],
        }}
        data={thoughts}
        keyExtractor={(day) => day.date}
        ListEmptyComponent={
          <Text variant="callout" style={[styles.title, { color: colors.secondary }]}>
            No thoughts yet
          </Text>
        }
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              router.push({ pathname: '/ritual/thought/[date]', params: { date: item.date } })
            }
            style={({ pressed }) => [
              styles.entry,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: radius.md,
                gap: space[8],
                opacity: pressed ? 0.75 : 1,
                padding: space[16],
              },
            ]}
          >
            <Text variant="calloutStrong">{formatDay(item.date)}</Text>
            <Text variant="verse.ref" style={{ color: colors.secondary }}>
              {formatReference(parseOsis(item.osis))} · {item.translation}
            </Text>
            <Text numberOfLines={3}>{item.thought}</Text>
          </Pressable>
        )}
      />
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
  entry: {
    borderWidth: StyleSheet.hairlineWidth,
  },
});

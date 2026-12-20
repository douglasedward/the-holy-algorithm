import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '../../components/Icon';
import { Text } from '../../components/Text';
import { useRitualThoughts } from '../../data/ritual';
import { useTheme } from '../../theme/useTheme';

/** The way into "Your thoughts" from Saved. Nothing until there is a first thought. */
export function ThoughtsRow() {
  const { colors, radius, sizes, space } = useTheme();
  const count = useRitualThoughts().length;
  if (count === 0) return null;

  const countLabel = `${count} ${count === 1 ? 'thought' : 'thoughts'}`;

  return (
    <Pressable
      accessibilityLabel={`Your thoughts, ${countLabel}`}
      accessibilityRole="button"
      onPress={() => router.push('/ritual/thoughts')}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderRadius: radius.md,
          gap: space[8],
          marginTop: space[24],
          minHeight: sizes.button.l,
          opacity: pressed ? 0.75 : 1,
          paddingHorizontal: space[16],
          paddingVertical: space[12],
        },
      ]}
    >
      <Text variant="bodyStrong" style={styles.label}>
        Your thoughts
      </Text>
      <Text variant="caption" style={{ color: colors.secondary }}>
        {countLabel}
      </Text>
      <View accessibilityElementsHidden>
        <Icon name="chevron.right" size={space[16]} color={colors.secondary} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
  },
  label: {
    flex: 1,
  },
});

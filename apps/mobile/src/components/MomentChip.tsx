import { Pressable, StyleSheet } from 'react-native';

import { useTheme } from '../theme/useTheme';
import { Text } from './Text';

type MomentChipProps = {
  label: string;
  selected?: boolean;
  onPress?: () => void;
};

export function MomentChip({ label, selected = false, onPress }: MomentChipProps) {
  const { colors, radius, sizes, space } = useTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          minHeight: sizes.chip,
          borderRadius: radius.pill,
          paddingHorizontal: space[20],
          paddingVertical: space[8],
          backgroundColor: selected ? colors.accent : colors.surface,
          borderWidth: space[4] / 4,
          borderColor: selected ? colors.accent : colors.border,
          opacity: pressed ? 0.82 : 1,
        },
      ]}
    >
      <Text variant="calloutStrong" style={{ color: selected ? colors.accentOn : colors.primary }}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

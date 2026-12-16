import { Pressable, type PressableProps, StyleSheet } from 'react-native';

import { useTheme } from '../theme/useTheme';
import { Text } from './Text';

type ButtonProps = PressableProps & {
  label: string;
  variant?: 'primary' | 'secondary' | 'tertiary';
  size?: 'l' | 'm';
};

export function Button({
  label,
  variant = 'primary',
  size = 'l',
  disabled,
  style,
  ...props
}: ButtonProps) {
  const { colors, radius, sizes, space } = useTheme();
  const height = size === 'l' ? sizes.button.l : sizes.button.m;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      style={({ pressed }) => [
        styles.base,
        {
          height,
          borderRadius: radius.pill,
          paddingHorizontal: space[24],
          opacity: disabled ? 0.4 : pressed ? 0.82 : 1,
          backgroundColor:
            variant === 'primary'
              ? colors.accent
              : variant === 'secondary'
                ? colors.surface
                : 'transparent',
          borderWidth: variant === 'secondary' ? 1 : 0,
          borderColor: colors.border,
        },
        typeof style === 'function' ? style({ pressed }) : style,
      ]}
      {...props}
    >
      <Text
        variant={size === 'l' ? 'bodyStrong' : 'calloutStrong'}
        style={{
          color:
            variant === 'primary'
              ? colors.accentOn
              : variant === 'tertiary'
                ? colors.secondary
                : colors.primary,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

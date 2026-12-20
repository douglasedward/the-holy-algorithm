import { StyleSheet, View } from 'react-native';

import { useTheme } from '../theme/useTheme';

type ProgressDotsProps = {
  count: number;
  /** The active dot, from 1. */
  current: number;
};

export function ProgressDots({ count, current }: ProgressDotsProps) {
  const { colors, radius, space } = useTheme();
  const steps = Array.from({ length: count }, (_, index) => index + 1);

  return (
    <View
      accessible
      accessibilityLabel={`Step ${current} of ${count}`}
      style={[styles.dots, { gap: space[8] }]}
    >
      {steps.map((step) => {
        const active = step === current;
        return (
          <View
            key={step}
            style={{
              backgroundColor: active ? colors.accentStrong : colors.tertiary,
              borderRadius: radius.pill,
              height: space[8],
              opacity: active ? 1 : 0.35,
              width: active ? space[20] : space[8],
            }}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  dots: {
    alignItems: 'center',
    flexDirection: 'row',
  },
});

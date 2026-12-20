import { StyleSheet, TextInput, View } from 'react-native';

import { Text } from '../../components/Text';
import { textStyles } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';

type ThoughtInputProps = {
  value: string;
  onChangeText: (value: string) => void;
};

export function ThoughtInput({ value, onChangeText }: ThoughtInputProps) {
  const { colors, radius, space } = useTheme();

  return (
    <View style={{ gap: space[8] }}>
      <TextInput
        accessibilityLabel="Your thought"
        multiline
        onChangeText={onChangeText}
        placeholder="Write a thought, if you like…"
        placeholderTextColor={colors.secondary}
        style={[
          textStyles.body,
          styles.input,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            borderRadius: radius.lg,
            color: colors.primary,
            minHeight: space[40] * 3,
            padding: space[16],
          },
        ]}
        value={value}
      />
      <Text variant="caption" style={{ color: colors.secondary }}>
        Only on this iPhone.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    textAlignVertical: 'top',
  },
});

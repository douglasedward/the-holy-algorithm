import { Text as NativeText, type TextProps as NativeTextProps } from 'react-native';
import { type TextVariant, textStyles } from '../theme/typography';
import { useTheme } from '../theme/useTheme';

type TextProps = NativeTextProps & {
  variant?: TextVariant;
};

export function Text({ variant = 'body', style, allowFontScaling = true, ...props }: TextProps) {
  const { colors } = useTheme();

  return (
    <NativeText
      allowFontScaling={allowFontScaling}
      style={[textStyles[variant], { color: colors.primary }, style]}
      {...props}
    />
  );
}

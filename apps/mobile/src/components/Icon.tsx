import { SymbolView } from 'expo-symbols';
import type { ColorValue } from 'react-native';

import { useTheme } from '../theme/useTheme';

type IconName =
  | 'sun.horizon'
  | 'book'
  | 'bookmark'
  | 'bookmark.fill'
  | 'gearshape'
  | 'chevron.left'
  | 'chevron.right'
  | 'chevron.up'
  | 'xmark'
  | 'arrow.up'
  | 'square.and.pencil'
  | 'square.and.arrow.up'
  | 'text.book.closed'
  | 'magnifyingglass'
  | 'checkmark'
  | 'phone'
  | 'message'
  | 'wifi.slash'
  | 'info.circle'
  | 'bell';

type IconProps = {
  name: IconName;
  size?: number;
  color?: ColorValue;
};

export function Icon({ name, size, color }: IconProps) {
  const { sizes } = useTheme();
  return <SymbolView name={name} size={size ?? sizes.icon} tintColor={color} />;
}

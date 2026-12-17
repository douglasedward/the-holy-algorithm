import Svg, { Path } from 'react-native-svg';

import { useTheme } from '../theme/useTheme';

export function LampMark() {
  const { colors, sizes } = useTheme();

  return (
    <Svg width={sizes.icon} height={sizes.icon} viewBox="0 0 24 24" accessibilityElementsHidden>
      <Path
        d="M15.6 2.75c1.15 1.35 1.75 2.5 1.75 3.45a1.75 1.75 0 0 1-3.5 0c0-.95.6-2.1 1.75-3.45Z"
        fill="none"
        stroke={colors.primary}
        strokeWidth={1.5}
      />
      <Path
        d="M2.75 13.75c0-.7.55-1.25 1.25-1.25h8.75l3.4-2.25h2.6c.55 0 .8.7.35 1.05L16 13.9c-.7 2.75-3.15 4.6-6.5 4.6s-6.75-1.6-6.75-4.75Z"
        fill="none"
        stroke={colors.primary}
        strokeWidth={1.5}
        strokeLinejoin="round"
      />
      <Path d="M7.5 21.25h5" fill="none" stroke={colors.primary} strokeWidth={1.5} />
    </Svg>
  );
}

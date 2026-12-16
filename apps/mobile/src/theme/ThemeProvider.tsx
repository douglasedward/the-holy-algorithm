import { createContext, type ReactNode, useContext, useMemo } from 'react';
import { useColorScheme } from 'react-native';

import { type ColorTokens, colors, radius, sizes, space, type ThemeName } from './tokens';

type ThemeContextValue = {
  name: ThemeName;
  colors: ColorTokens;
  space: typeof space;
  radius: typeof radius;
  sizes: typeof sizes;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

type ThemeProviderProps = {
  children: ReactNode;
  themeName?: ThemeName;
};

export function ThemeProvider({ children, themeName }: ThemeProviderProps) {
  const systemTheme = useColorScheme();
  const name: ThemeName = themeName ?? (systemTheme === 'dark' ? 'dark' : 'light');

  const value = useMemo(() => ({ name, colors: colors[name], space, radius, sizes }), [name]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) {
    throw new Error('useTheme must be used within ThemeProvider');
  }
  return value;
}

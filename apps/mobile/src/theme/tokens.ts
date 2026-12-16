export type ThemeName = 'light' | 'dark' | 'kids';

export type ColorTokens = {
  canvas: string;
  surface: string;
  sunken: string;
  primary: string;
  secondary: string;
  tertiary: string;
  border: string;
  accent: string;
  accentStrong: string;
  accentSoft: string;
  accentOn: string;
  supportBg: string;
  supportText: string;
  dangerText: string;
  elevationShadow: string;
  elevationStroke: string;
};

export const colors: Record<ThemeName, ColorTokens> = {
  light: {
    canvas: '#F7F3EC',
    surface: '#FFFDF8',
    sunken: '#EFE9DF',
    primary: '#1C1A17',
    secondary: '#6B645A',
    tertiary: '#766E63',
    border: '#E6DFD3',
    accent: '#C98A1E',
    accentStrong: '#B47B1B',
    accentSoft: '#F3E3C2',
    accentOn: '#1C1A17',
    supportBg: '#EEF3F7',
    supportText: '#1F3A52',
    dangerText: '#B42318',
    elevationShadow: '#00000014',
    elevationStroke: 'transparent',
  },
  dark: {
    canvas: '#14120F',
    surface: '#1E1B17',
    sunken: '#0F0D0B',
    primary: '#F2EDE4',
    secondary: '#A39C90',
    tertiary: '#8B8275',
    border: '#2C2822',
    accent: '#E8A33D',
    accentStrong: '#E8A33D',
    accentSoft: '#3A2C14',
    accentOn: '#14120F',
    supportBg: '#1A2229',
    supportText: '#CFE0EE',
    dangerText: '#FF8A80',
    elevationShadow: 'transparent',
    elevationStroke: '#2C2822',
  },
  kids: {
    canvas: '#FFF8EC',
    surface: '#FFFFFF',
    sunken: '#FFEFD6',
    primary: '#2A2238',
    secondary: '#6A5F7A',
    tertiary: '#796E8B',
    border: '#F1E3CC',
    accent: '#FFC845',
    accentStrong: '#B78100',
    accentSoft: '#FFE9A8',
    accentOn: '#2A2238',
    supportBg: 'transparent',
    supportText: '#2A2238',
    dangerText: '#B42318',
    elevationShadow: '#2A223814',
    elevationStroke: 'transparent',
  },
};

export const space = {
  4: 4,
  8: 8,
  12: 12,
  16: 16,
  20: 20,
  24: 24,
  32: 32,
  40: 40,
  56: 56,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 20,
  xl: 28,
  pill: 999,
} as const;

export const sizes = {
  icon: 24,
  button: {
    l: 56,
    m: 45,
  },
  chip: 45,
} as const;

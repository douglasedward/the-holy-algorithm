import type { TextStyle } from 'react-native';

export type TextVariant =
  | 'verse.xl'
  | 'verse.lg'
  | 'verse.md'
  | 'verse.ref'
  | 'display'
  | 'title'
  | 'body'
  | 'bodyStrong'
  | 'callout'
  | 'calloutStrong'
  | 'caption'
  | 'kids.verse'
  | 'kids.label'
  | 'kids.body';

export const textStyles: Record<TextVariant, TextStyle> = {
  'verse.xl': { fontFamily: 'Newsreader_400Regular', fontSize: 32, lineHeight: 42 },
  'verse.lg': { fontFamily: 'Newsreader_400Regular', fontSize: 26, lineHeight: 36 },
  'verse.md': { fontFamily: 'Newsreader_400Regular', fontSize: 19, lineHeight: 30 },
  'verse.ref': {
    fontSize: 13,
    lineHeight: 16,
    fontWeight: '600',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  display: { fontFamily: 'Newsreader_500Medium', fontSize: 34, lineHeight: 40 },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '600' },
  body: { fontSize: 17, lineHeight: 24, fontWeight: '400' },
  bodyStrong: { fontSize: 17, lineHeight: 24, fontWeight: '600' },
  callout: { fontSize: 15, lineHeight: 21, fontWeight: '400' },
  calloutStrong: { fontSize: 15, lineHeight: 21, fontWeight: '600' },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '500' },
  'kids.verse': {
    fontFamily: 'ui-rounded',
    fontSize: 28,
    lineHeight: 36,
    fontWeight: '600',
  },
  'kids.label': {
    fontFamily: 'ui-rounded',
    fontSize: 20,
    lineHeight: 24,
    fontWeight: '700',
  },
  'kids.body': {
    fontFamily: 'ui-rounded',
    fontSize: 17,
    lineHeight: 24,
    fontWeight: '500',
  },
};

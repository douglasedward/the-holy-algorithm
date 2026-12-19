import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import * as Sharing from 'expo-sharing';
import { StyleSheet } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import { useBiblePassage } from '../../../data/bible';
import { getSampleBibleVerse } from '../../../testing/bibleFixture';
import { ThemeProvider } from '../../../theme/ThemeProvider';
import { colors } from '../../../theme/tokens';
import ShareVerseScreen from '../[osis]';

jest.mock('expo-router', () => ({
  router: { back: jest.fn() },
  useLocalSearchParams: () => ({
    osis: 'PSA.34.18',
    translation: 'BSB',
  }),
}));

jest.mock('../../../data/bible', () => ({
  useBiblePassage: jest.fn(),
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(),
  shareAsync: jest.fn(),
}));

jest.mock('react-native-view-shot', () => ({
  captureRef: jest.fn(),
}));

describe('ShareVerseScreen', () => {
  beforeEach(() => {
    const sampleVerse = getSampleBibleVerse('PSA.34.18');
    jest.mocked(useBiblePassage).mockReturnValue({
      osis: sampleVerse.osis,
      reference: 'Psalm 34:18',
      verses: [
        {
          osis: sampleVerse.osis,
          reference: 'Psalm 34:18',
          verse: sampleVerse.verse,
          text: sampleVerse.text,
          omitted: sampleVerse.omitted,
        },
      ],
    });
    jest.mocked(Sharing.isAvailableAsync).mockResolvedValue(true);
    jest.mocked(Sharing.shareAsync).mockResolvedValue();
    jest.mocked(captureRef).mockResolvedValue('file:///tmp/share.png');
  });

  it('renders the verse and switches preview styles', async () => {
    const sampleVerse = getSampleBibleVerse('PSA.34.18');
    const screen = await render(
      <ThemeProvider themeName="light">
        <ShareVerseScreen />
      </ThemeProvider>,
    );

    expect(screen.getByText(sampleVerse.text)).toBeTruthy();
    expect(screen.getByText('Psalm 34:18 · BSB')).toBeTruthy();

    fireEvent.press(screen.getByTestId('share-style-Night'));
    await waitFor(() => {
      expect(StyleSheet.flatten(screen.getByTestId('share-preview').props.style)).toMatchObject({
        backgroundColor: colors.dark.canvas,
      });
    });

    fireEvent.press(screen.getByTestId('share-style-Amber'));
    await waitFor(() => {
      expect(StyleSheet.flatten(screen.getByTestId('share-preview').props.style)).toMatchObject({
        backgroundColor: colors.light.accentSoft,
      });
    });
  });

  it('captures and shares the preview', async () => {
    const screen = await render(
      <ThemeProvider themeName="light">
        <ShareVerseScreen />
      </ThemeProvider>,
    );

    await act(async () => {
      fireEvent.press(screen.getByText('Share verse'));
    });

    await waitFor(() => {
      expect(Sharing.isAvailableAsync).toHaveBeenCalled();
      expect(captureRef).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ format: 'png', quality: 1 }),
      );
      expect(Sharing.shareAsync).toHaveBeenCalledWith(
        'file:///tmp/share.png',
        expect.objectContaining({ mimeType: 'image/png' }),
      );
    });
  });
});

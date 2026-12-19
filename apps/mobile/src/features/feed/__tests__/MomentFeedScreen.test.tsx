import { act, render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { useBiblePassages } from '../../../data/bible';
import { getSampleBibleVerse } from '../../../testing/bibleFixture';
import { ThemeProvider } from '../../../theme/ThemeProvider';
import { MomentFeedScreen } from '../MomentFeedScreen';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), canGoBack: () => true, replace: jest.fn() },
}));

jest.mock('expo-sqlite', () => ({
  openDatabaseSync: () => ({
    execSync: jest.fn(),
    getFirstSync: jest.fn(() => null),
    runSync: jest.fn(),
  }),
  useSQLiteContext: () => ({}),
}));

jest.mock('../../../data/bible', () => ({
  useBiblePassages: jest.fn(),
}));

jest.mock('../../../data/PacksProvider', () => ({
  usePacks: () => ({
    packs: {
      moments: {
        moments: [{ id: 'anxious', verses: ['PSA.34.18'] }],
      },
      notes: {
        notes: [{ osis: 'PSA.34.18', note: 'A reviewed note for new readers.' }],
      },
      votd: null,
      context: null,
    },
    loading: false,
    syncStatus: { status: 'unchanged', version: 1 },
    refresh: jest.fn(),
  }),
}));

describe('MomentFeedScreen', () => {
  const sampleVerse = getSampleBibleVerse('PSA.34.18');

  beforeEach(() => {
    jest.mocked(useBiblePassages).mockReturnValue([
      {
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
      },
    ]);
  });

  it('renders Bible text and its matching reviewed new-reader note', async () => {
    const screen = await render(
      <ThemeProvider themeName="light">
        <MomentFeedScreen momentId="anxious" />
      </ThemeProvider>,
    );

    expect(screen.getByText(sampleVerse.text)).toBeTruthy();
    expect(screen.getByText('For new readers')).toBeTruthy();
    expect(screen.getByText('A reviewed note for new readers.')).toBeTruthy();
    expect(screen.getByText('Psalm 34:18 · BSB')).toBeTruthy();
    expect(screen.getByText('Swipe up for more')).toBeTruthy();
  });

  it('switches to a readable continuous list when a verse page overflows', async () => {
    const screen = await render(
      <ThemeProvider themeName="light">
        <MomentFeedScreen momentId="anxious" />
      </ThemeProvider>,
    );
    const list = screen.getByTestId('moment-feed-list');

    expect(list.props.pagingEnabled).toBe(true);
    const content = screen.getByTestId(`verse-content-${sampleVerse.osis}`);
    await act(async () => {
      list.props.onLayout({ nativeEvent: { layout: { height: 400 } } });
      content.props.onLayout({ nativeEvent: { layout: { height: 500 } } });
    });

    const updatedList = screen.getByTestId('moment-feed-list');
    expect(updatedList.props.pagingEnabled).toBe(false);
    expect(updatedList.props.getItemLayout).toBeUndefined();
    expect(
      StyleSheet.flatten(screen.getByTestId(`verse-page-${sampleVerse.osis}`).props.style),
    ).toMatchObject({ height: undefined, minHeight: 400 });
    expect(screen.getByText(sampleVerse.text)).toBeTruthy();
  });
});

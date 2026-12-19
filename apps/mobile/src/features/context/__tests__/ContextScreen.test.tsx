import { act, fireEvent, render } from '@testing-library/react-native';
import { router } from 'expo-router';
import { ScrollView, StyleSheet } from 'react-native';

import { useBibleChapters, useBiblePassages } from '../../../data/bible';
import { usePacks } from '../../../data/PacksProvider';
import { getSampleBibleVerse, getSampleChapter } from '../../../testing/bibleFixture';
import { ThemeProvider } from '../../../theme/ThemeProvider';
import { colors } from '../../../theme/tokens';
import { ContextScreen } from '../ContextScreen';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), canGoBack: jest.fn(() => true), push: jest.fn(), replace: jest.fn() },
}));

jest.mock('../../../data/bible', () => ({
  useBibleChapters: jest.fn(),
  useBiblePassages: jest.fn(),
}));

jest.mock('../../../data/PacksProvider', () => ({ usePacks: jest.fn() }));

const related = getSampleBibleVerse('PHP.4.6');
const psalmEntry = {
  osis: 'PSA.34.18-PSA.34.19',
  about: 'Where this psalm sits.',
  didYouKnow: 'One factual detail.',
  relatedVerses: [related.osis],
};

function mockContext(contexts: unknown[], loading = false) {
  jest.mocked(usePacks).mockReturnValue({
    packs: { context: { contexts } },
    loading,
  } as unknown as ReturnType<typeof usePacks>);
}

const show = (osis: string) =>
  render(
    <ThemeProvider themeName="light">
      <ContextScreen osis={osis} translation="BSB" />
    </ThemeProvider>,
  );

describe('ContextScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockContext([psalmEntry]);
    jest
      .mocked(useBibleChapters)
      .mockImplementation((_translation, osis) => (osis ? [getSampleChapter('PSA.34')] : []));
    jest.mocked(useBiblePassages).mockImplementation((_translation, ids) =>
      ids.map((osis) => ({
        osis,
        reference: 'Philippians 4:6',
        verses: [{ ...related, reference: 'Philippians 4:6' }],
      })),
    );
  });

  it('shows the whole chapter and highlights only the selection', async () => {
    const screen = await show('PSA.34.18');
    const chapter = getSampleChapter('PSA.34');

    expect(screen.getByText('Psalm 34 · BSB')).toBeTruthy();
    if (chapter.superscription) expect(screen.getByText(chapter.superscription)).toBeTruthy();
    for (const verse of chapter.verses) {
      const selected = verse.osis === 'PSA.34.18';
      const row = screen.getByTestId(`context-verse-${verse.osis}`);
      expect(row.props.accessibilityState).toEqual({ selected });
      expect(StyleSheet.flatten(row.props.style).backgroundColor).toBe(
        selected ? colors.light.accentSoft : 'transparent',
      );
      expect(screen.getByText(verse.text ?? '')).toBeTruthy();
    }
  });

  it('shows the notes of the range that contains the verse', async () => {
    const screen = await show('PSA.34.18');

    expect(screen.getByText('About this passage')).toBeTruthy();
    expect(screen.getByText(psalmEntry.about)).toBeTruthy();
    expect(screen.getByText('Did you know?')).toBeTruthy();
    expect(screen.getByText(psalmEntry.didYouKnow)).toBeTruthy();
  });

  it('leaves out the sections an entry has no content for', async () => {
    mockContext([{ osis: 'PSA.34.18', about: 'Only this.', relatedVerses: [] }]);
    const screen = await show('PSA.34.18');

    expect(screen.getByText('Only this.')).toBeTruthy();
    expect(screen.queryByText('Did you know?')).toBeNull();
    expect(screen.queryByText('Related verses')).toBeNull();
  });

  it('opens a related verse in the reader', async () => {
    const screen = await show('PSA.34.18');

    expect(screen.getByText('Philippians 4:6 · BSB')).toBeTruthy();
    await fireEvent.press(screen.getByText(related.text));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/bible/[book]/[chapter]',
      params: { book: 'PHP', chapter: '4', osis: 'PHP.4.6', translation: 'BSB' },
    });
  });

  it('opens the reader at the first verse of a related range', async () => {
    mockContext([{ ...psalmEntry, relatedVerses: ['PHP.4.6-PHP.4.7'] }]);
    const screen = await show('PSA.34.18');

    await fireEvent.press(screen.getByText(related.text));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/bible/[book]/[chapter]',
      params: { book: 'PHP', chapter: '4', osis: 'PHP.4.6', translation: 'BSB' },
    });
  });

  it('opens the sources sheet from the tag', async () => {
    const screen = await show('PSA.34.18');

    await fireEvent.press(screen.getByText('AI-assisted · Reviewed · Sources'));
    expect(router.push).toHaveBeenCalledWith('/context/sources');
  });

  it('scrolls to the selection once, not again when the layout changes', async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => {});
    const screen = await show('PSA.34.18-PSA.34.19');
    const layout = (osis: string, y: number) =>
      act(async () => {
        screen
          .getByTestId(`context-verse-${osis}`)
          .props.onLayout({ nativeEvent: { layout: { y } } });
      });

    expect(screen.getByTestId('context-verse-PSA.34.19').props.onLayout).toBeUndefined();
    await layout('PSA.34.18', 900);
    await layout('PSA.34.18', 1400);
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenCalledWith({ y: 844, animated: false });
    scrollTo.mockRestore();
  });

  it.each(['nonsense', 'PSA.34', 'PSA.34.1'])('says when %s has no context', async (osis) => {
    const screen = await show(osis);

    expect(screen.getByText("Context isn't available for this verse.")).toBeTruthy();
    expect(screen.queryByText('About this passage')).toBeNull();
  });

  it("doesn't say context is missing while packs are loading", async () => {
    mockContext([], true);
    const screen = await show('PSA.34.18');

    expect(screen.queryByText("Context isn't available for this verse.")).toBeNull();
  });
});

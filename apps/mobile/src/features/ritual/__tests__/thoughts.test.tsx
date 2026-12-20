import { act, fireEvent, render } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Alert } from 'react-native';

import { useBiblePassage } from '../../../data/bible';
import { migrateUserDatabase } from '../../../data/migrations';
import { completeRitual, countRitualDays, getRitualDay } from '../../../data/ritual';
import { getUserDatabase } from '../../../data/user';
import { getSampleBibleVerse } from '../../../testing/bibleFixture';
import { createTestDatabase } from '../../../testing/sqlite';
import { ThemeProvider } from '../../../theme/ThemeProvider';
import { ThoughtScreen } from '../ThoughtScreen';
import { ThoughtsRow } from '../ThoughtsRow';
import { ThoughtsScreen } from '../ThoughtsScreen';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), canGoBack: jest.fn(() => true), push: jest.fn(), replace: jest.fn() },
}));
jest.mock('../../../data/bible', () => ({ useBiblePassage: jest.fn() }));
jest.mock('../../../data/user', () => ({ getUserDatabase: jest.fn() }));

const show = (screen: ReactNode) =>
  render(<ThemeProvider themeName="light">{screen}</ThemeProvider>);

describe('Your thoughts', () => {
  let db: ReturnType<typeof createTestDatabase>;

  const finish = (date: string, thought: string | null) =>
    completeRitual(db, { date, osis: 'PHP.4.6', translation: 'BSB', thought });

  beforeEach(() => {
    jest.clearAllMocks();
    db = createTestDatabase();
    migrateUserDatabase(db);
    jest.mocked(getUserDatabase).mockReturnValue(db);
    jest.mocked(useBiblePassage).mockImplementation((_translation, osis) => {
      if (!osis) return null;
      const { text, verse } = getSampleBibleVerse(osis);
      const reference = 'Philippians 4:6';
      return { osis, reference, verses: [{ osis, reference, verse, text, omitted: false }] };
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('hides the Saved row until there is a thought', async () => {
    finish('2025-12-18', null);
    const screen = await show(<ThoughtsRow />);
    expect(screen.queryByText('Your thoughts')).toBeNull();
  });

  it('opens the list from the Saved row, with a count', async () => {
    finish('2025-12-18', 'One.');
    finish('2025-12-19', 'Two.');
    const screen = await show(<ThoughtsRow />);

    expect(screen.getByText('2 thoughts')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Your thoughts, 2 thoughts' }));
    expect(router.push).toHaveBeenCalledWith('/ritual/thoughts');
  });

  it('lists each thought with its date, reference and translation', async () => {
    finish('2025-12-17', null);
    finish('2025-12-18', 'One.');
    finish('2025-12-19', 'Two.');
    const screen = await show(<ThoughtsScreen />);

    expect(screen.getByText('December 18, 2025')).toBeTruthy();
    expect(screen.queryByText('December 17, 2025')).toBeNull();
    expect(screen.getAllByText('Philippians 4:6 · BSB')).toHaveLength(2);

    await fireEvent.press(screen.getByText('Two.'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/ritual/thought/[date]',
      params: { date: '2025-12-19' },
    });
  });

  it('shows the verse and saves an edited thought', async () => {
    finish('2025-12-19', 'Two.');
    const screen = await show(<ThoughtScreen date="2025-12-19" />);
    expect(screen.getByText(getSampleBibleVerse('PHP.4.6').text)).toBeTruthy();
    expect(screen.getByText('Philippians 4:6 · BSB')).toBeTruthy();

    await fireEvent.changeText(screen.getByDisplayValue('Two.'), 'Changed.');
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));

    expect(getRitualDay(db, '2025-12-19')?.thought).toBe('Changed.');
    expect(router.back).toHaveBeenCalled();
  });

  it('asks before deleting a thought, and keeps the day', async () => {
    finish('2025-12-19', 'Two.');
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const screen = await show(<ThoughtScreen date="2025-12-19" />);
    await fireEvent.press(screen.getByRole('button', { name: 'Delete thought' }));
    expect(getRitualDay(db, '2025-12-19')?.thought).toBe('Two.');

    const buttons = alert.mock.calls[0]?.[2] ?? [];
    await act(async () => buttons.find((button) => button.style === 'destructive')?.onPress?.());

    expect(getRitualDay(db, '2025-12-19')?.thought).toBeNull();
    expect(countRitualDays(db, '2025-12-19')).toBe(1);
    expect(router.back).toHaveBeenCalled();
  });

  it.each(['2025-12-01', 'not-a-date', ''])('explains an unknown date (%s)', async (date) => {
    const screen = await show(<ThoughtScreen date={date} />);
    expect(screen.getByText("That thought isn't available.")).toBeTruthy();
  });
});

import { fireEvent, render } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Alert } from 'react-native';

import { useBiblePassage } from '../../../data/bible';
import { migrateUserDatabase } from '../../../data/migrations';
import { usePacks } from '../../../data/PacksProvider';
import { completeRitual, countRitualDays, getRitualDay } from '../../../data/ritual';
import { getUserDatabase } from '../../../data/user';
import { getSampleBibleVerse } from '../../../testing/bibleFixture';
import { createTestDatabase } from '../../../testing/sqlite';
import { ThemeProvider } from '../../../theme/ThemeProvider';
import { RitualScreen } from '../RitualScreen';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), canGoBack: jest.fn(() => true), replace: jest.fn() },
}));
// Reanimated can't load under Jest without its native module; only the step fade uses it.
jest.mock('react-native-reanimated', () => {
  const fade = { duration: () => fade, reduceMotion: () => fade };
  return {
    __esModule: true,
    default: { View: jest.requireActual('react-native').View },
    FadeIn: fade,
    ReduceMotion: { Never: 'never' },
  };
});
jest.mock('../../../data/bible', () => ({ useBiblePassage: jest.fn() }));
jest.mock('../../../data/PacksProvider', () => ({ usePacks: jest.fn() }));
jest.mock('../../../data/user', () => ({ getUserDatabase: jest.fn() }));

const DATE = '2026-12-19';

const givenPack = (days: { date: string; osis: string }[] | null, loading = false) =>
  jest.mocked(usePacks).mockReturnValue({
    packs: { votd: days && { days } },
    loading,
  } as unknown as ReturnType<typeof usePacks>);

const ritual = () => (
  <ThemeProvider themeName="light">
    <RitualScreen />
  </ThemeProvider>
);

function setUp() {
  const db = createTestDatabase();
  migrateUserDatabase(db);
  jest.mocked(getUserDatabase).mockReturnValue(db);
  return db;
}

describe('RitualScreen', () => {
  let db: ReturnType<typeof setUp>;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers({ now: new Date(2026, 11, 19, 23, 58), doNotFake: ['setImmediate'] });
    db = setUp();
    givenPack([
      { date: '12-19', osis: 'PHP.4.6' },
      { date: '12-20', osis: 'PHP.4.8' },
    ]);
    jest.mocked(useBiblePassage).mockImplementation((_translation, osis) => {
      if (!osis) return null;
      const { text, verse } = getSampleBibleVerse(osis);
      const reference = osis === 'PHP.4.6' ? 'Philippians 4:6' : 'Another verse';
      return { osis, reference, verses: [{ osis, reference, verse, text, omitted: false }] };
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('goes from Read to Done and records the day with its thought', async () => {
    const screen = await render(ritual());
    expect(screen.getByText(getSampleBibleVerse('PHP.4.6').text)).toBeTruthy();
    expect(screen.getByText('Philippians 4:6 · BSB')).toBeTruthy();
    expect(screen.getByLabelText('Step 1 of 3')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText('What stays with you from this verse?')).toBeTruthy();
    expect(screen.getByPlaceholderText('Write a thought, if you like…')).toBeTruthy();
    expect(screen.getByText('Only on this iPhone.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Your thought'), ' Peace. ');

    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText('Take a quiet moment to pray.')).toBeTruthy();
    expect(
      screen.getByText('Bring God whatever this verse stirred in you. Your own words are enough.'),
    ).toBeTruthy();
    expect(getRitualDay(db, DATE)).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Amen' }));
    expect(screen.getByText('You showed up today.')).toBeTruthy();
    expect(screen.getByText('1 day this month')).toBeTruthy();
    expect(getRitualDay(db, DATE)).toMatchObject({
      osis: 'PHP.4.6',
      translation: 'BSB',
      thought: 'Peace.',
    });

    await fireEvent.press(screen.getByRole('button', { name: 'Back to Today' }));
    expect(router.back).toHaveBeenCalled();
  });

  it('keeps the date and verse it opened with past midnight and a pack sync', async () => {
    const screen = await render(ritual());
    jest.setSystemTime(new Date(2026, 11, 20, 0, 3));
    givenPack([
      { date: '12-19', osis: 'PHP.4.7' },
      { date: '12-20', osis: 'PHP.4.8' },
    ]);
    await screen.rerender(ritual());
    expect(screen.getByText(getSampleBibleVerse('PHP.4.6').text)).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Amen' }));

    expect(getRitualDay(db, DATE)).toMatchObject({ osis: 'PHP.4.6', thought: null });
    expect(getRitualDay(db, '2026-12-20')).toBeNull();
  });

  it('shows the recorded verse and thought when read again, and counts the day once', async () => {
    for (let day = 8; day <= 19; day += 1) {
      completeRitual(db, {
        date: `2026-12-${String(day).padStart(2, '0')}`,
        osis: 'PHP.4.7',
        translation: 'BSB',
        thought: 'Earlier thought.',
      });
    }
    const screen = await render(ritual());
    expect(screen.getByText(getSampleBibleVerse('PHP.4.7').text)).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByDisplayValue('Earlier thought.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Amen' }));

    expect(screen.getByText('12 days this month')).toBeTruthy();
    expect(countRitualDays(db, DATE)).toBe(12);
  });

  it('closes early without recording anything', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    const screen = await render(ritual());
    await fireEvent.press(screen.getByLabelText('Close ritual'));

    expect(alert).not.toHaveBeenCalled();
    expect(router.back).toHaveBeenCalled();
    expect(getRitualDay(db, DATE)).toBeNull();
  });

  it('asks before discarding an unsaved thought', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const screen = await render(ritual());
    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
    await fireEvent.changeText(screen.getByLabelText('Your thought'), 'Not finished');
    await fireEvent.press(screen.getByLabelText('Close ritual'));

    expect(router.back).not.toHaveBeenCalled();
    const buttons = alert.mock.calls[0]?.[2] ?? [];
    buttons.find((button) => button.style === 'destructive')?.onPress?.();
    expect(router.back).toHaveBeenCalled();
    expect(getRitualDay(db, DATE)).toBeNull();
  });

  it.each([
    [false, "Today's verse isn't available on this device yet."],
    [true, "Loading today's verse…"],
  ])('explains a missing verse (loading: %s)', async (loading, message) => {
    givenPack(null, loading);
    const screen = await render(ritual());

    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
    expect(screen.getByLabelText('Close ritual')).toBeTruthy();
  });
});

import { act, fireEvent, render } from '@testing-library/react-native';
import { router } from 'expo-router';
import { AppState, type AppStateStatus } from 'react-native';

import { useBiblePassage } from '../../../data/bible';
import { migrateUserDatabase } from '../../../data/migrations';
import { completeRitual } from '../../../data/ritual';
import { getUserDatabase } from '../../../data/user';
import { getSampleBibleVerse } from '../../../testing/bibleFixture';
import { createTestDatabase } from '../../../testing/sqlite';
import { ThemeProvider } from '../../../theme/ThemeProvider';
import { TodayScreen } from '../TodayScreen';

jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
}));

jest.mock('../../../data/PacksProvider', () => ({
  usePacks: () => ({
    packs: {
      moments: null,
      notes: null,
      votd: {
        days: [
          { date: '12-17', osis: 'PHP.4.6' },
          { date: '12-18', osis: 'PHP.4.7' },
          { date: '12-19', osis: 'PHP.4.8' },
        ],
      },
    },
    loading: false,
    syncStatus: { status: 'offline' },
    refresh: jest.fn(),
  }),
}));

jest.mock('../../../data/bible', () => ({
  useBiblePassage: jest.fn(() => null),
}));

jest.mock('../../../data/user', () => ({ getUserDatabase: jest.fn() }));

const givenVerses = () =>
  jest.mocked(useBiblePassage).mockImplementation((_translation, osis) => {
    if (!osis) return null;
    const { text, verse } = getSampleBibleVerse(osis);
    return {
      osis,
      reference: osis,
      verses: [{ osis, reference: osis, verse, text, omitted: false }],
    };
  });

describe('TodayScreen', () => {
  let db: ReturnType<typeof createTestDatabase>;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(useBiblePassage).mockReturnValue(null);
    db = createTestDatabase();
    migrateUserDatabase(db);
    jest.mocked(getUserDatabase).mockReturnValue(db);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('opens the selected moment feed', async () => {
    const screen = await render(
      <ThemeProvider themeName="light">
        <TodayScreen />
      </ThemeProvider>,
    );

    fireEvent.press(screen.getByRole('button', { name: 'Anxious' }));

    expect(router.push).toHaveBeenCalledWith({
      pathname: '/moment/[id]',
      params: { id: 'anxious' },
    });
  });

  it('shows all ten moments and the free-text privacy note', async () => {
    const screen = await render(
      <ThemeProvider themeName="light">
        <TodayScreen />
      </ThemeProvider>,
    );

    for (const moment of [
      'Anxious',
      'Grateful',
      'Lonely',
      'Tired',
      'Grieving',
      'Afraid',
      'Angry',
      'Hopeful',
      'Big decision',
      'Joyful',
    ]) {
      expect(screen.getByRole('button', { name: moment })).toBeTruthy();
    }
    expect(screen.getByText("What you type is sent to find verses and isn't stored.")).toBeTruthy();
  });

  it('updates the verse of the day at midnight and when returning to the foreground', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 11, 17, 23, 59, 30));
    const appState = {} as { listener?: (state: AppStateStatus) => void };
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => {
      appState.listener = listener;
      return { remove: jest.fn() };
    });

    await render(
      <ThemeProvider themeName="light">
        <TodayScreen />
      </ThemeProvider>,
    );
    expect(useBiblePassage).toHaveBeenLastCalledWith('BSB', 'PHP.4.6');

    await act(async () => {
      jest.advanceTimersByTime(30_000);
    });
    expect(useBiblePassage).toHaveBeenLastCalledWith('BSB', 'PHP.4.7');

    jest.setSystemTime(new Date(2026, 11, 19, 1));
    await act(async () => {
      appState.listener?.('active');
    });
    expect(useBiblePassage).toHaveBeenLastCalledWith('BSB', 'PHP.4.8');
  });

  it('begins the ritual when the verse is available', async () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 19, 9) });
    givenVerses();
    const screen = await render(
      <ThemeProvider themeName="light">
        <TodayScreen />
      </ThemeProvider>,
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Begin ›' }));
    expect(router.push).toHaveBeenCalledWith('/ritual');
    expect(screen.queryByText('Done today')).toBeNull();
  });

  it('disables the ritual when there is no verse', async () => {
    const screen = await render(
      <ThemeProvider themeName="light">
        <TodayScreen />
      </ThemeProvider>,
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Begin ›' }));
    expect(router.push).not.toHaveBeenCalled();
  });

  it('shows a finished day with the verse that was read', async () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 19, 9) });
    givenVerses();
    completeRitual(db, {
      date: '2026-12-19',
      osis: 'PHP.4.6',
      translation: 'KJV',
      thought: null,
    });
    const screen = await render(
      <ThemeProvider themeName="light">
        <TodayScreen />
      </ThemeProvider>,
    );

    expect(useBiblePassage).toHaveBeenLastCalledWith('KJV', 'PHP.4.6');
    expect(screen.getByText('PHP.4.6 · KJV')).toBeTruthy();
    expect(screen.getByText('Done today')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Begin ›' })).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Read again' }));
    expect(router.push).toHaveBeenCalledWith('/ritual');
  });
});

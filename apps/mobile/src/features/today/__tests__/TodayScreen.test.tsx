import { act, fireEvent, render } from '@testing-library/react-native';
import { router } from 'expo-router';
import { AppState, type AppStateStatus } from 'react-native';

import { useBiblePassage } from '../../../data/bible';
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

describe('TodayScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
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
});

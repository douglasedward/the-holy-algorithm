import { fireEvent, render } from '@testing-library/react-native';
import { router } from 'expo-router';

import { ThemeProvider } from '../../../theme/ThemeProvider';
import { TodayScreen } from '../TodayScreen';

jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
}));

jest.mock('../../../data/PacksProvider', () => ({
  usePacks: () => ({
    packs: { moments: null, notes: null, votd: null },
    loading: false,
    syncStatus: { status: 'offline' },
    refresh: jest.fn(),
  }),
}));

jest.mock('../../../data/bible', () => ({
  useBiblePassage: () => null,
}));

describe('TodayScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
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
});

import { fireEvent, render } from '@testing-library/react-native';
import { router } from 'expo-router';

import { usePacks } from '../../data/PacksProvider';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { VerseActions } from '../VerseActions';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('../../data/PacksProvider', () => ({ usePacks: jest.fn() }));
jest.mock('../../data/user', () => ({
  useSavedVerse: () => ({ saved: false, toggleSaved: jest.fn() }),
  useVerseNote: () => ({ note: null, saveNote: jest.fn() }),
}));

const show = (context: unknown) => {
  jest
    .mocked(usePacks)
    .mockReturnValue({ packs: { context } } as unknown as ReturnType<typeof usePacks>);
  return render(
    <ThemeProvider themeName="light">
      <VerseActions osis="PHP.4.6" translation="KJV" />
    </ThemeProvider>,
  );
};

const entry = (osis: string) => ({ osis, about: 'About.', relatedVerses: [] });

describe('VerseActions context', () => {
  it('opens context for the verse in the current translation', async () => {
    const screen = await show({ contexts: [entry('PHP.4.6-PHP.4.7')] });

    await fireEvent.press(screen.getByLabelText('Open context'));
    expect(router.push).toHaveBeenCalledWith('/context/PHP.4.6?translation=KJV');
  });

  it.each([
    ['no entry covers the verse', { contexts: [entry('PHP.4.8')] }],
    ['there is no context pack', null],
  ])('hides the action when %s', async (_case, context) => {
    const screen = await show(context);

    expect(screen.queryByLabelText('Open context')).toBeNull();
    expect(screen.getByLabelText('Share verse')).toBeTruthy();
  });
});

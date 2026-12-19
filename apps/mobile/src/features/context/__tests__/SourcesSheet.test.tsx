import { render } from '@testing-library/react-native';
import sample from '../../../../../../fixtures/api/bible-sample.json';

import { usePacks } from '../../../data/PacksProvider';
import { ThemeProvider } from '../../../theme/ThemeProvider';
import { SourcesSheet } from '../SourcesSheet';

jest.mock('expo-router', () => ({ router: { back: jest.fn() } }));
jest.mock('../../../data/PacksProvider', () => ({ usePacks: jest.fn() }));

const show = (sources: unknown) => {
  jest
    .mocked(usePacks)
    .mockReturnValue({ packs: { sources } } as unknown as ReturnType<typeof usePacks>);
  return render(
    <ThemeProvider themeName="light">
      <SourcesSheet />
    </ThemeProvider>,
  );
};

describe('SourcesSheet', () => {
  it('says how the notes were made and credits the pack sources', async () => {
    const screen = await show({ translations: sample.translations, datasets: sample.datasets });

    expect(screen.getByText('About these notes')).toBeTruthy();
    expect(
      screen.getByText(
        "Drafted with AI and reviewed by a person before publishing. They don't cite outside sources.",
      ),
    ).toBeTruthy();
    expect(screen.getByText('Berean Standard Bible (BSB)')).toBeTruthy();
    expect(screen.getByText('King James Version (KJV)')).toBeTruthy();
    expect(screen.getByText('World English Bible (WEB)')).toBeTruthy();
    expect(screen.getByText('All public domain.')).toBeTruthy();
    expect(
      screen.getByText('Topic data: Holy Algorithm (holyalgorithm.app), CC BY 4.0'),
    ).toBeTruthy();
  });

  it('keeps the note about the notes without a sources pack', async () => {
    const screen = await show(null);

    expect(screen.getByText('About these notes')).toBeTruthy();
    expect(screen.queryByText('Bible text')).toBeNull();
    expect(screen.queryByText('Topic data')).toBeNull();
  });
});

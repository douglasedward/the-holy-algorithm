import { fireEvent, render } from '@testing-library/react-native';

import { ThemeProvider } from '../../theme/ThemeProvider';
import { Button } from '../Button';

describe('Button', () => {
  it('renders a label and handles presses', async () => {
    const onPress = jest.fn();
    const screen = await render(
      <ThemeProvider themeName="light">
        <Button label="Continue" onPress={onPress} />
      </ThemeProvider>,
    );

    fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

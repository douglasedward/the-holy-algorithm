jest.mock('expo-crypto', () => ({
  randomUUID: jest.fn(() => 'test-intent'),
}));

import { consumeNoteIntent, createNoteIntent } from '../noteIntent';

describe('note sheet navigation', () => {
  it('authorizes only an in-app intent matching the verse and translation once', () => {
    const intent = createNoteIntent('PHP.4.6', 'BSB');

    expect(consumeNoteIntent(intent, 'PHP.4.6', 'KJV')).toBe(false);
    expect(consumeNoteIntent(intent, 'PHP.4.6', 'BSB')).toBe(false);

    const nextIntent = createNoteIntent('PHP.4.6', 'BSB');
    expect(consumeNoteIntent(nextIntent, 'PHP.4.6', 'BSB')).toBe(true);
    expect(consumeNoteIntent(nextIntent, 'PHP.4.6', 'BSB')).toBe(false);
  });
});

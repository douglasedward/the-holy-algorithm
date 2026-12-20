import { formatDay } from '../dates';

describe('formatDay', () => {
  const now = new Date(2026, 11, 19);

  it('shows the month and day, and the year only when it is not this year', () => {
    expect(formatDay('2026-12-09', now)).toBe('December 9');
    expect(formatDay('2025-01-01', now)).toBe('January 1, 2025');
  });
});

import { getVotdOsis } from '../today';

describe('verse of the day selection', () => {
  const pack = {
    days: [
      { date: '02-28', osis: 'PHP.4.6' },
      { date: '03-01', osis: 'PHP.4.7' },
    ],
  };

  it('selects the entry for the device calendar date', () => {
    expect(getVotdOsis(pack, new Date(2026, 1, 28))).toBe('PHP.4.6');
  });

  it('uses February 28 on leap day because the pack contains 365 dates', () => {
    expect(getVotdOsis(pack, new Date(2024, 1, 29))).toBe('PHP.4.6');
  });

  it('returns no entry when the date is absent', () => {
    expect(getVotdOsis(pack, new Date(2026, 0, 1))).toBeNull();
  });
});

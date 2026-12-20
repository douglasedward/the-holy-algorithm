import { act, renderHook } from '@testing-library/react-native';

import { createTestDatabase } from '../../testing/sqlite';
import { migrateUserDatabase } from '../migrations';
import {
  completeRitual,
  countRitualDays,
  getRitualDay,
  getRitualThoughts,
  setRitualThought,
  useRitualDay,
  useRitualThoughts,
} from '../ritual';
import { localDateKey } from '../today';
import { getUserDatabase } from '../user';

jest.mock('../user', () => ({ getUserDatabase: jest.fn() }));

function createDb() {
  const db = createTestDatabase();
  migrateUserDatabase(db);
  jest.mocked(getUserDatabase).mockReturnValue(db);
  return db;
}

const day = (date: string, thought: string | null = null) => ({
  date,
  osis: 'PHP.4.6-PHP.4.7',
  translation: 'BSB' as const,
  thought,
});

describe('ritual days', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('keys a day by the local calendar date', () => {
    expect(localDateKey(new Date(2026, 0, 5, 0, 0, 1))).toBe('2026-01-05');
    expect(localDateKey(new Date(2026, 11, 31, 23, 59, 59))).toBe('2026-12-31');
  });

  it('records a finished day with its trimmed thought', () => {
    const db = createDb();
    jest.spyOn(Date, 'now').mockReturnValue(100);
    completeRitual(db, day('2026-12-19', '  Peace today.  '));

    expect(getRitualDay(db, '2026-12-19')).toEqual({
      ...day('2026-12-19', 'Peace today.'),
      completedAt: 100,
    });
    expect(getRitualDay(db, '2026-12-18')).toBeNull();
  });

  it('keeps one day, its verse and its first completion when read again', () => {
    const db = createDb();
    jest.spyOn(Date, 'now').mockReturnValueOnce(100).mockReturnValueOnce(200);
    completeRitual(db, day('2026-12-19', 'First.'));
    completeRitual(db, { ...day('2026-12-19', 'Second.'), osis: 'PSA.34.18' });

    expect(countRitualDays(db, '2026-12-19')).toBe(1);
    expect(getRitualDay(db, '2026-12-19')).toEqual({
      ...day('2026-12-19', 'Second.'),
      completedAt: 100,
    });
  });

  it("counts only the days of that date's month", () => {
    const db = createDb();
    for (const date of ['2025-12-19', '2026-11-30', '2026-12-01', '2026-12-31', '2027-01-01']) {
      completeRitual(db, day(date));
    }

    expect(countRitualDays(db, '2026-12-19')).toBe(2);
    expect(countRitualDays(db, '2026-10-01')).toBe(0);
  });

  it('lists only days with a thought, newest first', () => {
    const db = createDb();
    completeRitual(db, day('2026-12-17', 'Earlier.'));
    completeRitual(db, day('2026-12-19', 'Later.'));
    completeRitual(db, day('2026-12-18', '   '));

    expect(getRitualThoughts(db).map((entry) => entry.date)).toEqual(['2026-12-19', '2026-12-17']);
  });

  it('deletes a thought but keeps the day', () => {
    const db = createDb();
    completeRitual(db, day('2026-12-19', 'A thought.'));
    setRitualThought(db, '2026-12-19', '');

    expect(getRitualDay(db, '2026-12-19')?.thought).toBeNull();
    expect(countRitualDays(db, '2026-12-19')).toBe(1);
  });

  it('refreshes mounted screens', async () => {
    const db = createDb();
    const today = await renderHook(() => useRitualDay('2026-12-19'));
    const thoughts = await renderHook(() => useRitualThoughts());
    expect(today.result.current).toBeNull();
    expect(thoughts.result.current).toEqual([]);

    await act(async () => completeRitual(db, day('2026-12-19', 'A thought.')));

    expect(today.result.current?.thought).toBe('A thought.');
    expect(thoughts.result.current).toHaveLength(1);
  });
});

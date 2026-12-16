import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../db/match', () => ({
  findCuratedMoment: vi.fn(),
  recordAiUsage: vi.fn(),
  reserveAiBudget: vi.fn(),
  searchCandidates: vi.fn(),
  settleReservedAiUsage: vi.fn(),
}));

import { FakeAiAdapter } from '../ai/fake';
import { estimateAiCallReservationMicroUsd } from '../ai/openai';
import { AiResponseError, AiUsageUnavailableError } from '../ai/types';
import type { Db } from '../db/client';
import {
  findCuratedMoment,
  recordAiUsage,
  reserveAiBudget,
  searchCandidates,
  settleReservedAiUsage,
} from '../db/match';
import {
  dailyBudgetMicroUsd,
  matchSituation,
  mergeCuratedAndExtras,
  selectScoredCandidates,
} from './match';

const curated = Array.from({ length: 12 }, (_, index) => ({
  osis: `PSA.1.${index + 1}`,
}));

describe('matchSituation', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(findCuratedMoment).mockResolvedValue(curated);
    vi.mocked(recordAiUsage).mockResolvedValue();
    vi.mocked(reserveAiBudget).mockImplementation(async (_db, _step, reservation, limit) =>
      limit >= reservation ? { date: '2026-12-16', microUsd: reservation } : null,
    );
    vi.mocked(searchCandidates).mockResolvedValue([]);
    vi.mocked(settleReservedAiUsage).mockResolvedValue();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('puts Psalm 34:18 first for crisis keyword text without paid model calls', async () => {
    const fake = new FakeAiAdapter({ crisis: false, moment: 'joyful' });
    const moderate = vi.spyOn(fake, 'moderate');
    const classify = vi.spyOn(fake, 'classify');
    const result = await matchSituation({} as Db, fake, {
      text: 'I want to die',
      translation: 'BSB',
    });

    expect(result).toEqual({
      status: 'ok',
      crisis: true,
      moment: 'grieving',
      references: [{ osis: 'PSA.34.18', reference: 'Psalm 34:18', translation: 'BSB' }],
    });
    expect(moderate).not.toHaveBeenCalled();
    expect(classify).not.toHaveBeenCalled();
  });

  it('lets Moderation flag crisis even without a keyword', async () => {
    const fake = new FakeAiAdapter({ crisis: true });
    const result = await matchSituation({} as Db, fake, {
      text: 'Things feel unbearable',
      translation: 'KJV',
    });
    expect(result.crisis).toBe(true);
    expect(result.references[0]?.osis).toBe('PSA.34.18');
  });

  it('uses the keyword list and skips paid calls when the budget is zero', async () => {
    vi.stubEnv('AI_DAILY_BUDGET_USD', '0');
    const fake = new FakeAiAdapter({ moment: 'joyful' });
    const classify = vi.spyOn(fake, 'classify');
    const result = await matchSituation({} as Db, fake, {
      text: 'I feel anxious about tomorrow',
      translation: 'BSB',
    });

    expect(result.status).toBe('ok');
    expect(result.moment).toBe('anxious');
    expect(result.references).toHaveLength(12);
    expect(classify).not.toHaveBeenCalled();
  });

  it('fails closed to the keyword fallback when the budget cannot be read', async () => {
    vi.mocked(reserveAiBudget).mockRejectedValue(new Error('database unavailable'));
    const fake = new FakeAiAdapter({ moment: 'joyful' });
    const classify = vi.spyOn(fake, 'classify');
    const result = await matchSituation({} as Db, fake, {
      text: 'I feel anxious about tomorrow',
      translation: 'BSB',
    });

    expect(result.moment).toBe('anxious');
    expect(classify).not.toHaveBeenCalled();
  });

  it('does not embed after classification reaches the budget', async () => {
    const reservation = { date: '2026-12-16', microUsd: 10_000_000 };
    vi.mocked(reserveAiBudget).mockResolvedValueOnce(reservation).mockResolvedValueOnce(null);
    const fake = new FakeAiAdapter({ moment: 'anxious' });
    const embed = vi.spyOn(fake, 'embed');
    const result = await matchSituation({} as Db, fake, {
      text: 'I feel anxious about tomorrow',
      translation: 'BSB',
    });

    expect(result.moment).toBe('anxious');
    expect(result.references).toHaveLength(12);
    expect(embed).not.toHaveBeenCalled();
  });

  it('logs an 80 percent AI budget warning during reservation', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.mocked(reserveAiBudget).mockResolvedValue({
      date: '2026-12-16',
      microUsd: 100_000,
      spentMicroUsd: 800_000,
      reservedMicroUsd: 100_000,
      limitMicroUsd: 1_000_000,
    });
    const fake = new FakeAiAdapter({ moment: 'anxious' });

    await matchSituation({} as Db, fake, {
      text: 'I feel anxious about tomorrow',
      translation: 'BSB',
    });

    expect(spy).toHaveBeenCalledWith(expect.stringContaining('AI daily budget at 80 percent'));
  });

  it('does not score after embedding reaches the budget', async () => {
    const reservation = { date: '2026-12-16', microUsd: 10_000_000 };
    vi.mocked(reserveAiBudget)
      .mockResolvedValueOnce(reservation)
      .mockResolvedValueOnce(reservation)
      .mockResolvedValueOnce(null);
    vi.mocked(searchCandidates).mockResolvedValue([{ osis: 'JHN.1.1', text: 'candidate' }]);
    const fake = new FakeAiAdapter({ moment: 'anxious' });
    const score = vi.spyOn(fake, 'score');
    const result = await matchSituation({} as Db, fake, {
      text: 'I feel anxious about tomorrow',
      translation: 'BSB',
    });

    expect(result.moment).toBe('anxious');
    expect(result.references).toHaveLength(12);
    expect(score).not.toHaveBeenCalled();
  });

  it('returns no_match when classification fails', async () => {
    const fake = new FakeAiAdapter({ failClassify: true });
    const result = await matchSituation({} as Db, fake, {
      text: 'Things feel difficult',
      translation: 'BSB',
    });
    expect(result).toEqual({ status: 'no_match', crisis: false, references: [] });
  });

  it('keeps the complete curated list when search fails', async () => {
    vi.mocked(searchCandidates).mockRejectedValue(new Error('database unavailable'));
    const fake = new FakeAiAdapter({ moment: 'anxious' });
    const result = await matchSituation({} as Db, fake, {
      text: 'I feel anxious',
      translation: 'BSB',
    });

    expect(result.references).toHaveLength(12);
    expect(result.references[0]?.osis).toBe('PSA.1.1');
  });

  it('returns no_match when the curated list is unavailable', async () => {
    vi.mocked(findCuratedMoment).mockRejectedValue(new Error('database unavailable'));
    const fake = new FakeAiAdapter({ moment: 'anxious' });
    const result = await matchSituation({} as Db, fake, {
      text: 'Things feel difficult',
      translation: 'BSB',
    });

    expect(result).toEqual({ status: 'no_match', crisis: false, references: [] });
    expect(searchCandidates).not.toHaveBeenCalled();
  });

  it('returns no_match when an approved curated reference cannot be formatted', async () => {
    vi.mocked(findCuratedMoment).mockResolvedValue([{ osis: 'ZZZ.1.1' }]);
    const result = await matchSituation({} as Db, new FakeAiAdapter({ moment: 'anxious' }), {
      text: 'I feel anxious',
      translation: 'BSB',
    });

    expect(result).toEqual({ status: 'no_match', crisis: false, references: [] });
  });

  it('records usage when a paid AI response cannot be parsed', async () => {
    const usage = {
      inputTokens: 10,
      cachedInputTokens: 2,
      cacheWriteTokens: 1,
      outputTokens: 3,
      costUsd: 0.00004,
    };
    const fake = new FakeAiAdapter();
    vi.spyOn(fake, 'classify').mockRejectedValue(new AiResponseError('invalid response', usage));
    const result = await matchSituation({} as Db, fake, {
      text: 'Things feel difficult',
      translation: 'BSB',
    });

    expect(result.status).toBe('no_match');
    expect(settleReservedAiUsage).toHaveBeenCalledWith(
      expect.anything(),
      'classify',
      {
        date: '2026-12-16',
        microUsd: estimateAiCallReservationMicroUsd('classify', 'Things feel difficult'),
      },
      usage,
    );
  });

  it('retains the reservation when a successful provider response omits usage', async () => {
    const fake = new FakeAiAdapter();
    vi.spyOn(fake, 'classify').mockRejectedValue(new AiUsageUnavailableError());
    const result = await matchSituation({} as Db, fake, {
      text: 'Things feel difficult',
      translation: 'BSB',
    });

    expect(result).toEqual({ status: 'no_match', crisis: false, references: [] });
    expect(reserveAiBudget).toHaveBeenCalledTimes(1);
    expect(settleReservedAiUsage).not.toHaveBeenCalled();
  });

  it('blocks future steps when paid usage cannot be persisted', async () => {
    vi.mocked(settleReservedAiUsage).mockRejectedValue(new Error('database unavailable'));
    const fake = new FakeAiAdapter({ moment: 'anxious' });
    const embed = vi.spyOn(fake, 'embed');
    const result = await matchSituation({} as Db, fake, {
      text: 'I feel anxious about tomorrow',
      translation: 'BSB',
    });

    expect(result).toEqual({ status: 'no_match', crisis: false, references: [] });
    expect(reserveAiBudget).toHaveBeenCalledTimes(1);
    expect(embed).not.toHaveBeenCalled();
  });
});

describe('matching helpers', () => {
  it('rejects invalid budgets and converts valid amounts to micro-USD', () => {
    expect(dailyBudgetMicroUsd('')).toBeNull();
    expect(dailyBudgetMicroUsd('   ')).toBeNull();
    expect(dailyBudgetMicroUsd('-1')).toBeNull();
    expect(dailyBudgetMicroUsd('0')).toBe(0);
    expect(dailyBudgetMicroUsd('1.25')).toBe(1_250_000);
  });

  it('deduplicates scores, rejects non-candidates, and keeps only the best extras', () => {
    const candidates = ['PSA.1.1', 'PSA.1.2', 'PSA.1.3', 'PSA.1.4'].map((osis) => ({
      osis,
      text: 'candidate',
    }));
    const selected = selectScoredCandidates(
      [
        { osis: 'PSA.1.1', score: 0.8 },
        { osis: 'PSA.1.1', score: 0.95 },
        { osis: 'PSA.1.2', score: 0.9 },
        { osis: 'PSA.1.3', score: 0.85 },
        { osis: 'GEN.1.1', score: 1 },
        { osis: 'PSA.1.4', score: 0.99 },
      ],
      candidates,
      new Set(['PSA.1.4']),
    );
    expect(selected.map(({ osis }) => osis)).toEqual(['PSA.1.1', 'PSA.1.2', 'PSA.1.3']);
  });

  it('keeps every curated reference when inserting three extras', () => {
    const extras = ['JHN.1.1', 'JHN.1.2', 'JHN.1.3'].map((osis) => ({ osis }));
    const merged = mergeCuratedAndExtras(curated, extras);
    expect(merged).toHaveLength(15);
    expect(merged.slice(0, 4)).toEqual([curated[0], ...extras]);
    expect(merged.slice(4)).toEqual(curated.slice(1));
  });
});

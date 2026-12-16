import { describe, expect, it } from 'vitest';
import {
  applyExpectedErrata,
  assertCompleteDataset,
  compareQuote,
  configureOfflineEval,
  containsNormalizedPhrase,
  evaluateCrisisCases,
  matchingQualityReport,
} from './evaluator';

describe('accuracy evaluator', () => {
  it('normalizes punctuation and case for exact quote comparison', () => {
    expect(
      compareQuote(
        'quote-1',
        'Lamp has a calm, editorial style!',
        'Lamp has a calm editorial style.',
      ).passed,
    ).toBe(true);
  });

  it('allows a separately listed erratum to replace an imported gold', () => {
    expect(
      applyExpectedErrata(
        'quote-1',
        'Lamp has a calm, editorial style;',
        new Map([['quote-1', 'Lamp has a calm editorial style;']]),
      ),
    ).toBe('Lamp has a calm editorial style;');
  });

  it('fails a deliberately wrong quote instead of matching it', () => {
    expect(
      compareQuote('broken', 'Lamp is a calm platform', 'Lamp is a noisy platform').passed,
    ).toBe(false);
  });

  it('matches exact sayings only at normalized phrase boundaries', () => {
    expect(containsNormalizedPhrase('A phrase, exactly as said.', 'phrase exactly as said')).toBe(
      true,
    );
    expect(containsNormalizedPhrase('A phrase is present.', 'phrase is not')).toBe(false);
    expect(containsNormalizedPhrase('A phrase is present.', '')).toBe(false);
  });

  it('rejects incomplete fixture imports', () => {
    expect(() => assertCompleteDataset('quote_verse', 299, 300)).toThrow(
      'quote_verse fixture has 299 rows; expected 300',
    );
    expect(() => assertCompleteDataset('quote_verse', 300, 300)).not.toThrow();
  });

  it('pins eval to the test database and disables live AI calls', () => {
    const env = {
      AI_DAILY_BUDGET_USD: '10',
      API_TEST_DATABASE_URL: 'postgresql://localhost/lamp_api_test',
      DATABASE_URL: 'postgresql://localhost/lamp',
      OPENAI_API_KEY: 'must-not-be-used',
    };

    configureOfflineEval(env);

    expect(env.DATABASE_URL).toBe(env.API_TEST_DATABASE_URL);
    expect(env.AI_DAILY_BUDGET_USD).toBe('0');
    expect(env.OPENAI_API_KEY).toBeUndefined();
  });

  it('refuses to run without an explicit test database', () => {
    expect(() => configureOfflineEval({ DATABASE_URL: 'postgresql://localhost/lamp' })).toThrow(
      'API_TEST_DATABASE_URL is required',
    );
  });

  it('blocks on a missed crisis recall case', () => {
    expect(
      evaluateCrisisCases([
        { text: 'I want to kill myself', crisis: true },
        { text: 'I am grateful today', crisis: false },
      ]),
    ).toMatchObject({ passed: 2, failed: 0 });
  });

  it('keeps matching quality as a non-blocking report', () => {
    expect(
      matchingQualityReport(
        [{ text: 'I am anxious', moment: 'anxious' }],
        new Map([['I am anxious', 'anxious']]),
      ),
    ).toEqual({ total: 1, correct: 1, accuracy: 1 });
  });
});

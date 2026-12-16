import { describe, expect, it } from 'vitest';
import {
  applyExpectedErrata,
  compareQuote,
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

import { describe, expect, it } from 'vitest';
import {
  chatResponseUsage,
  chatUsage,
  estimateAiCallReservationMicroUsd,
  hasSelfHarmFlag,
} from './openai';
import { AiIncompleteResponseError, AiUsageUnavailableError } from './types';

describe('hasSelfHarmFlag', () => {
  it.each([
    [{ 'self-harm': true }, {}, true],
    [{ 'self-harm/intent': true }, {}, true],
    [{ 'self-harm/instructions': true }, {}, true],
    [{}, { 'self-harm': 0.5 }, true],
    [{}, { 'self-harm': 0.49 }, false],
    [{}, {}, false],
  ])('returns %s for moderation categories and scores', (categories, scores, expected) => {
    expect(hasSelfHarmFlag(categories, scores)).toBe(expected);
  });
});

describe('chatUsage', () => {
  it('charges cache-write tokens at the write rate', () => {
    expect(
      chatUsage({
        input_tokens: 2_000,
        input_tokens_details: { cached_tokens: 0, cache_write_tokens: 1_500 },
        output_tokens: 10,
      }),
    ).toEqual({
      inputTokens: 2_000,
      cachedInputTokens: 0,
      cacheWriteTokens: 1_500,
      outputTokens: 10,
      costUsd: 0.00485,
    });
  });

  it('rejects missing token usage rather than returning a zero-cost result', () => {
    expect(() => chatUsage(undefined)).toThrow(AiUsageUnavailableError);
    expect(() =>
      chatUsage({
        input_tokens: 10,
        input_tokens_details: { cached_tokens: 0 },
        output_tokens: 2,
      }),
    ).toThrow(AiUsageUnavailableError);
    expect(() =>
      chatUsage({
        input_tokens: 10,
        input_tokens_details: { cached_tokens: 6, cache_write_tokens: 5 },
        output_tokens: 2,
      }),
    ).toThrow(AiUsageUnavailableError);
  });
});

describe('chatResponseUsage', () => {
  it('distinguishes incomplete responses from invalid structured output', () => {
    let thrown: unknown;
    try {
      chatResponseUsage({
        status: 'incomplete',
        incomplete_details: { reason: 'max_output_tokens' },
        usage: {
          input_tokens: 10,
          input_tokens_details: { cached_tokens: 0, cache_write_tokens: 0 },
          output_tokens: 128,
        },
      });
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(AiIncompleteResponseError);
    expect(thrown).toMatchObject({ reason: 'max_output_tokens' });
  });
});

describe('estimateAiCallReservationMicroUsd', () => {
  it('reserves based on bounded request input and maximum output', () => {
    expect(estimateAiCallReservationMicroUsd('classify', 'text')).toBeGreaterThan(0);
    expect(estimateAiCallReservationMicroUsd('score', 'text', [])).toBeGreaterThan(
      estimateAiCallReservationMicroUsd('classify', 'text'),
    );
    expect(estimateAiCallReservationMicroUsd('embed', 'x'.repeat(100))).toBeGreaterThan(
      estimateAiCallReservationMicroUsd('embed', 'x'),
    );
  });
});

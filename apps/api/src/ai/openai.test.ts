import { describe, expect, it } from 'vitest';
import { hasSelfHarmFlag } from './openai';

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

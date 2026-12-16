import { describe, expect, it } from 'vitest';
import { containsCrisisKeyword } from './crisis';
import { findMomentByKeywords } from './moments';

describe('free-text fallbacks', () => {
  it('detects crisis keywords case-insensitively', () => {
    expect(containsCrisisKeyword('I WANT TO DIE')).toBe(true);
    expect(containsCrisisKeyword('I feel encouraged')).toBe(false);
  });

  it('finds moments from the server-side keyword fallback', () => {
    expect(findMomentByKeywords('I am anxious about tomorrow')).toBe('anxious');
    expect(findMomentByKeywords('I am worrying about tomorrow')).toBe('anxious');
    expect(findMomentByKeywords('I am celebrating good news')).toBe('joyful');
    expect(findMomentByKeywords('I feel encouraged')).toBe('hopeful');
    expect(findMomentByKeywords('ordinary words')).toBeNull();
  });
});

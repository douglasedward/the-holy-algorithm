import { describe, expect, it } from 'vitest';
import { FakeAiAdapter } from '../ai/fake';
import type { Db } from '../db/client';
import { matchSituation } from './match';

describe('matchSituation', () => {
  it('puts Psalm 34:18 first for crisis keyword text without paid model calls', async () => {
    const fake = new FakeAiAdapter({ crisis: false, moment: 'joyful' });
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
});

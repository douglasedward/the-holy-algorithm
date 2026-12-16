import type { MomentId } from '@lamp/shared/moments';
import type { AiAdapter, AiCandidate, AiUsage } from './types';

const zero: AiUsage = {
  inputTokens: 0,
  cachedInputTokens: 0,
  cacheWriteTokens: 0,
  outputTokens: 0,
  costUsd: 0,
};

export class FakeAiAdapter implements AiAdapter {
  readonly name = 'fake';
  constructor(
    private readonly options: {
      crisis?: boolean;
      moment?: MomentId | null;
      embedding?: number[];
      scores?: { osis: string; score: number }[];
      failClassify?: boolean;
    } = {},
  ) {}
  async moderate() {
    return { crisis: this.options.crisis ?? false, usage: zero };
  }
  async classify() {
    if (this.options.failClassify) throw new Error('Fake classification failure');
    return { moment: this.options.moment ?? null, usage: zero };
  }
  async embed() {
    return {
      embedding: this.options.embedding ?? Array.from({ length: 1536 }, () => 0),
      usage: zero,
    };
  }
  async score(_text: string, candidates: AiCandidate[]) {
    return {
      scores: this.options.scores ?? candidates.map((c) => ({ osis: c.osis, score: 0.9 })),
      usage: zero,
    };
  }
}

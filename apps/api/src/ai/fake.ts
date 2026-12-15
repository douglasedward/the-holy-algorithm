import type { MomentId } from '@lamp/shared/moments';
import type { AiAdapter, AiCandidate, AiUsage } from './types';

const zero: AiUsage = { inputTokens: 0, outputTokens: 0, costUsd: 0 };

export class FakeAiAdapter implements AiAdapter {
  readonly name = 'fake';
  constructor(
    private readonly options: {
      crisis?: boolean;
      moment?: MomentId | null;
      embedding?: number[];
      scores?: { osis: string; score: number }[];
    } = {},
  ) {}
  async moderate() {
    return { crisis: this.options.crisis ?? false, usage: zero };
  }
  async classify() {
    return { moment: this.options.moment ?? null, usage: zero };
  }
  async embed() {
    return {
      embedding: this.options.embedding ?? Array.from({ length: 1536 }, () => 0),
      usage: zero,
    };
  }
  async score(_text: string, candidates: AiCandidate[]) {
    return this.options.scores ?? candidates.map((c) => ({ osis: c.osis, score: 0.9 }));
  }
}

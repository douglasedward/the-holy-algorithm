import type { MomentId } from '@lamp/shared/moments';

export interface AiCandidate {
  osis: string;
  text: string;
}

export interface AiUsage {
  inputTokens: number;
  cachedInputTokens: number;
  cacheWriteTokens: number;
  outputTokens: number;
  costUsd: number;
}

export class AiUsageUnavailableError extends Error {
  constructor() {
    super('AI response usage is missing or invalid');
    this.name = 'AiUsageUnavailableError';
  }
}

export class AiResponseError extends Error {
  constructor(
    message: string,
    readonly usage: AiUsage,
  ) {
    super(message);
    this.name = 'AiResponseError';
  }
}

export class AiIncompleteResponseError extends AiResponseError {
  constructor(
    readonly reason: string,
    usage: AiUsage,
  ) {
    super(`AI response is incomplete: ${reason}`, usage);
    this.name = 'AiIncompleteResponseError';
  }
}

export interface AiAdapter {
  readonly name: string;
  moderate(text: string): Promise<{ crisis: boolean; usage: AiUsage }>;
  classify(text: string): Promise<{ moment: MomentId | null; usage: AiUsage }>;
  embed(text: string): Promise<{ embedding: number[]; usage: AiUsage }>;
  score(
    text: string,
    candidates: AiCandidate[],
  ): Promise<{ scores: { osis: string; score: number }[]; usage: AiUsage }>;
}

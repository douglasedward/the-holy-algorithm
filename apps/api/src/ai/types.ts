import type { MomentId } from '@lamp/shared/moments';

export interface AiCandidate {
  osis: string;
  text: string;
}

export interface AiUsage {
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

export interface AiAdapter {
  readonly name: string;
  moderate(text: string): Promise<{ crisis: boolean; usage: AiUsage }>;
  classify(text: string): Promise<{ moment: MomentId | null; usage: AiUsage }>;
  embed(text: string): Promise<{ embedding: number[]; usage: AiUsage }>;
  score(text: string, candidates: AiCandidate[]): Promise<{ osis: string; score: number }[]>;
}

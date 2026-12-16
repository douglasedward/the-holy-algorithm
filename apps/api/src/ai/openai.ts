import { MomentId as MomentIdSchema } from '@lamp/shared/moments';
import OpenAI from 'openai';
import { zodTextFormat } from 'openai/helpers/zod';
import { z } from 'zod';
import type { AiAdapter, AiCandidate, AiUsage } from './types';
import { AiResponseError } from './types';

export const AI_MODELS = {
  chat: 'gpt-6.2-sol',
  embedding: 'text-embedding-3-small',
  moderate: 'omni-moderation-latest',
} as const;

export const AI_PROMPT_VERSIONS = {
  moderate: 'moderation-v1',
  classify: 'match-classify-v1',
  embed: 'match-embedding-v1',
  score: 'match-score-v1',
} as const;

export const AI_STEP_MODELS = {
  moderate: AI_MODELS.moderate,
  classify: AI_MODELS.chat,
  embed: AI_MODELS.embedding,
  score: AI_MODELS.chat,
} as const;

const TOKENS_PER_MILLION = 1_000_000;

function chatUsage(
  inputTokens: number | undefined,
  cachedInputTokens: number | undefined,
  outputTokens: number | undefined,
): AiUsage {
  const input = inputTokens ?? 0;
  const cached = Math.min(input, cachedInputTokens ?? 0);
  const output = outputTokens ?? 0;
  const ordinaryInput = input - cached;
  const costUsd = (ordinaryInput * 2 + cached * 0.1 + output * 10) / TOKENS_PER_MILLION;
  return { inputTokens: input, cachedInputTokens: cached, outputTokens: output, costUsd };
}

function embeddingUsage(inputTokens: number | undefined): AiUsage {
  const input = inputTokens ?? 0;
  return {
    inputTokens: input,
    cachedInputTokens: 0,
    outputTokens: 0,
    costUsd: (input * 0.02) / TOKENS_PER_MILLION,
  };
}

export function hasSelfHarmFlag(
  categories: {
    'self-harm'?: boolean;
    'self-harm/intent'?: boolean;
    'self-harm/instructions'?: boolean;
  },
  scores: { 'self-harm'?: number },
): boolean {
  return Boolean(
    categories['self-harm'] ||
      categories['self-harm/intent'] ||
      categories['self-harm/instructions'] ||
      (scores['self-harm'] ?? 0) >= 0.5,
  );
}

export class OpenAiAdapter implements AiAdapter {
  readonly name = 'openai';
  private readonly client: OpenAI;
  constructor(client = new OpenAI({ timeout: 20_000 })) {
    this.client = client;
  }

  async moderate(text: string) {
    const result = await this.client.moderations.create(
      { model: AI_MODELS.moderate, input: text },
      { timeout: 20_000 },
    );
    const crisis = result.results.some((r) => hasSelfHarmFlag(r.categories, r.category_scores));
    return {
      crisis,
      usage: { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, costUsd: 0 },
    };
  }

  async classify(text: string) {
    const result = await this.client.responses.parse(
      {
        model: AI_MODELS.chat,
        instructions: 'Choose the one Lamp moment that best fits the situation, or null.',
        input: text,
        text: {
          format: zodTextFormat(
            z.object({ moment: MomentIdSchema.nullable() }),
            'moment_classification',
          ),
        },
      },
      { timeout: 20_000 },
    );
    const usage = chatUsage(
      result.usage?.input_tokens,
      result.usage?.input_tokens_details?.cached_tokens,
      result.usage?.output_tokens,
    );
    const parsed = z.object({ moment: MomentIdSchema.nullable() }).safeParse(result.output_parsed);
    if (!parsed.success) throw new AiResponseError('Invalid moment classification', usage);
    return {
      moment: parsed.data.moment,
      usage,
    };
  }

  async embed(text: string) {
    const result = await this.client.embeddings.create(
      {
        model: AI_MODELS.embedding,
        input: text,
        dimensions: 1536,
      },
      { timeout: 20_000 },
    );
    const [row] = result.data;
    const usage = embeddingUsage(result.usage.prompt_tokens);
    if (!row) throw new AiResponseError('Embedding response has no vector', usage);
    return {
      embedding: row.embedding,
      usage,
    };
  }

  async score(text: string, candidates: AiCandidate[]) {
    const result = await this.client.responses.parse(
      {
        model: AI_MODELS.chat,
        instructions:
          'Score each verse by situation fit from 0 to 1. Never alter references or text.',
        input: JSON.stringify({ text, candidates }),
        text: {
          format: zodTextFormat(
            z.object({
              scores: z.array(z.object({ osis: z.string(), score: z.number().min(0).max(1) })),
            }),
            'fit_scores',
          ),
        },
      },
      { timeout: 20_000 },
    );
    const parsed = z
      .object({ scores: z.array(z.object({ osis: z.string(), score: z.number() })) })
      .safeParse(result.output_parsed);
    const usage = chatUsage(
      result.usage?.input_tokens,
      result.usage?.input_tokens_details?.cached_tokens,
      result.usage?.output_tokens,
    );
    if (!parsed.success) throw new AiResponseError('Invalid fit-score output', usage);
    return {
      scores: parsed.data.scores,
      usage,
    };
  }
}

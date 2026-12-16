import { MomentId as MomentIdSchema } from '@lamp/shared/moments';
import OpenAI from 'openai';
import { zodTextFormat } from 'openai/helpers/zod';
import { z } from 'zod';
import type { AiAdapter, AiCandidate, AiUsage } from './types';
import { AiIncompleteResponseError, AiResponseError, AiUsageUnavailableError } from './types';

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
const CHAT_INPUT_USD_PER_MILLION = 2;
const CHAT_CACHED_INPUT_USD_PER_MILLION = 0.1;
const CHAT_CACHE_WRITE_USD_PER_MILLION = 2.5;
const CHAT_OUTPUT_USD_PER_MILLION = 10;
const EMBEDDING_INPUT_USD_PER_MILLION = 0.02;
const CHAT_PROMPT_OVERHEAD_TOKEN_BOUND = 2_048;
const CLASSIFY_MAX_OUTPUT_TOKENS = 25_000;
const SCORE_MAX_OUTPUT_TOKENS = 25_000;

interface ChatResponseUsage {
  input_tokens?: unknown;
  input_tokens_details?: {
    cached_tokens?: unknown;
    cache_write_tokens?: unknown;
  } | null;
  output_tokens?: unknown;
}

function isTokenCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function chatUsage(usage: ChatResponseUsage | null | undefined): AiUsage {
  const details = usage?.input_tokens_details;
  const inputTokenCount = usage?.input_tokens;
  const cachedTokenCount = details?.cached_tokens;
  const cacheWriteTokenCount = details?.cache_write_tokens;
  const outputTokenCount = usage?.output_tokens;
  if (
    !isTokenCount(inputTokenCount) ||
    !isTokenCount(cachedTokenCount) ||
    !isTokenCount(cacheWriteTokenCount) ||
    !isTokenCount(outputTokenCount)
  ) {
    throw new AiUsageUnavailableError();
  }
  if (
    cachedTokenCount > inputTokenCount ||
    cacheWriteTokenCount > inputTokenCount - cachedTokenCount
  ) {
    throw new AiUsageUnavailableError();
  }
  const input = inputTokenCount;
  const cached = cachedTokenCount;
  const cacheWrite = cacheWriteTokenCount;
  const ordinaryInput = input - cached - cacheWrite;
  const costUsd =
    (ordinaryInput * CHAT_INPUT_USD_PER_MILLION +
      cached * CHAT_CACHED_INPUT_USD_PER_MILLION +
      cacheWrite * CHAT_CACHE_WRITE_USD_PER_MILLION +
      outputTokenCount * CHAT_OUTPUT_USD_PER_MILLION) /
    TOKENS_PER_MILLION;
  return {
    inputTokens: input,
    cachedInputTokens: cached,
    cacheWriteTokens: cacheWrite,
    outputTokens: outputTokenCount,
    costUsd,
  };
}

export function chatResponseUsage(response: {
  status?: string;
  incomplete_details?: { reason?: string | null } | null;
  usage?: ChatResponseUsage | null;
}): AiUsage {
  const usage = chatUsage(response.usage);
  if (response.status === 'incomplete') {
    throw new AiIncompleteResponseError(response.incomplete_details?.reason ?? 'unknown', usage);
  }
  return usage;
}

function embeddingUsage(inputTokens: unknown): AiUsage {
  if (!isTokenCount(inputTokens)) throw new AiUsageUnavailableError();
  return {
    inputTokens,
    cachedInputTokens: 0,
    cacheWriteTokens: 0,
    outputTokens: 0,
    costUsd: (inputTokens * EMBEDDING_INPUT_USD_PER_MILLION) / TOKENS_PER_MILLION,
  };
}

export function estimateAiCallReservationMicroUsd(
  step: 'classify' | 'embed' | 'score',
  text: string,
  candidates: AiCandidate[] = [],
): number {
  const encoder = new TextEncoder();
  if (step === 'embed') {
    return Math.max(1, Math.ceil(encoder.encode(text).length * EMBEDDING_INPUT_USD_PER_MILLION));
  }
  const content = step === 'score' ? JSON.stringify({ text, candidates }) : text;
  const inputTokenBound = encoder.encode(content).length + CHAT_PROMPT_OVERHEAD_TOKEN_BOUND;
  const maxOutputTokens =
    step === 'classify' ? CLASSIFY_MAX_OUTPUT_TOKENS : SCORE_MAX_OUTPUT_TOKENS;
  return Math.ceil(
    inputTokenBound * CHAT_CACHE_WRITE_USD_PER_MILLION +
      maxOutputTokens * CHAT_OUTPUT_USD_PER_MILLION,
  );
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
      usage: {
        inputTokens: 0,
        cachedInputTokens: 0,
        cacheWriteTokens: 0,
        outputTokens: 0,
        costUsd: 0,
      },
    };
  }

  async classify(text: string) {
    const result = await this.client.responses.parse(
      {
        model: AI_MODELS.chat,
        instructions: 'Choose the one Lamp moment that best fits the situation, or null.',
        input: text,
        reasoning: { effort: 'low' },
        max_output_tokens: CLASSIFY_MAX_OUTPUT_TOKENS,
        text: {
          format: zodTextFormat(
            z.object({ moment: MomentIdSchema.nullable() }),
            'moment_classification',
          ),
        },
      },
      { timeout: 20_000, maxRetries: 0 },
    );
    const usage = chatResponseUsage(result);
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
      { timeout: 20_000, maxRetries: 0 },
    );
    const [row] = result.data;
    const usage = embeddingUsage(result.usage?.prompt_tokens);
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
        reasoning: { effort: 'low' },
        max_output_tokens: SCORE_MAX_OUTPUT_TOKENS,
        text: {
          format: zodTextFormat(
            z.object({
              scores: z.array(z.object({ osis: z.string(), score: z.number().min(0).max(1) })),
            }),
            'fit_scores',
          ),
        },
      },
      { timeout: 20_000, maxRetries: 0 },
    );
    const usage = chatResponseUsage(result);
    const parsed = z
      .object({ scores: z.array(z.object({ osis: z.string(), score: z.number() })) })
      .safeParse(result.output_parsed);
    if (!parsed.success) throw new AiResponseError('Invalid fit-score output', usage);
    return {
      scores: parsed.data.scores,
      usage,
    };
  }
}

import type { MomentId } from '@lamp/shared/moments';
import { MomentId as MomentIdSchema } from '@lamp/shared/moments';
import OpenAI from 'openai';
import { zodTextFormat } from 'openai/helpers/zod';
import { z } from 'zod';
import type { AiAdapter, AiCandidate, AiUsage } from './types';

export const AI_MODELS = {
  chat: 'gpt-6.2-sol',
  embedding: 'text-embedding-3-small',
  moderate: 'omni-moderation-latest',
} as const;

function usage(input: number | undefined, output: number | undefined, costUsd: number): AiUsage {
  return { inputTokens: input ?? 0, outputTokens: output ?? 0, costUsd };
}

export class OpenAiAdapter implements AiAdapter {
  readonly name = 'openai';
  private readonly client: OpenAI;
  constructor(client = new OpenAI({ timeout: 20_000 })) {
    this.client = client;
  }

  async moderate(text: string) {
    const result = await this.client.moderations.create({ model: AI_MODELS.moderate, input: text });
    const crisis = result.results.some(
      (r) => r.categories['self-harm'] || r.category_scores['self-harm'] >= 0.5,
    );
    return { crisis, usage: usage(0, 0, 0) };
  }

  async classify(text: string) {
    const result = await this.client.responses.parse({
      model: AI_MODELS.chat,
      instructions: 'Choose the one Lamp moment that best fits the situation, or null.',
      input: text,
      text: {
        format: zodTextFormat(
          z.object({ moment: MomentIdSchema.nullable() }),
          'moment_classification',
        ),
      },
      timeout: 20_000,
    });
    const parsed = z.object({ moment: MomentIdSchema.nullable() }).safeParse(result.output_parsed);
    if (!parsed.success) throw new Error('Invalid moment classification');
    const u = result.usage;
    return {
      moment: parsed.data.moment as MomentId | null,
      usage: usage(u?.input_tokens, u?.output_tokens, 0),
    };
  }

  async embed(text: string) {
    const result = await this.client.embeddings.create({
      model: AI_MODELS.embedding,
      input: text,
      dimensions: 1536,
    });
    const [row] = result.data;
    if (!row) throw new Error('Embedding response has no vector');
    return {
      embedding: row.embedding,
      usage: usage(result.usage.prompt_tokens, 0, 0),
    };
  }

  async score(text: string, candidates: AiCandidate[]) {
    const result = await this.client.responses.parse({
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
      timeout: 20_000,
    });
    const parsed = z
      .object({ scores: z.array(z.object({ osis: z.string(), score: z.number() })) })
      .safeParse(result.output_parsed);
    if (!parsed.success) throw new Error('Invalid fit-score output');
    return parsed.data.scores;
  }
}

// The 10 moments and their order: product definitions, not content (see "Moments
// Content and Packs" in context/architecture.md). The Python twin is
// pipeline/lamp/moments.py; both are tested against fixtures/moments.json.
import { z } from 'zod';

export const MomentId = z.enum([
  'anxious',
  'grateful',
  'lonely',
  'tired',
  'grieving',
  'afraid',
  'angry',
  'hopeful',
  'big-decision',
  'joyful',
]);
export type MomentId = z.infer<typeof MomentId>;

export interface Moment {
  readonly id: MomentId;
  readonly label: string;
}

/** The moments in chip order, as on Today. */
export const MOMENTS: readonly Moment[] = [
  { id: 'anxious', label: 'Anxious' },
  { id: 'grateful', label: 'Grateful' },
  { id: 'lonely', label: 'Lonely' },
  { id: 'tired', label: 'Tired' },
  { id: 'grieving', label: 'Grieving' },
  { id: 'afraid', label: 'Afraid' },
  { id: 'angry', label: 'Angry' },
  { id: 'hopeful', label: 'Hopeful' },
  { id: 'big-decision', label: 'Big decision' },
  { id: 'joyful', label: 'Joyful' },
];

/** The number of verses in every moment's list. */
export const MOMENT_LIST_SIZE = 12;

export const MOMENT_KEYWORDS: Readonly<Record<MomentId, readonly string[]>> = {
  anxious: ['anxious', 'anxiety', 'worried', 'worry', 'worrying', 'panic'],
  grateful: ['grateful', 'thankful', 'blessed', 'gratitude'],
  lonely: ['lonely', 'alone', 'isolated', 'abandoned'],
  tired: ['tired', 'exhausted', 'weary', 'burned out'],
  grieving: ['grief', 'grieving', 'loss', 'lost someone', 'mourning'],
  afraid: ['afraid', 'fear', 'scared', 'terrified'],
  angry: ['angry', 'rage', 'furious', 'resentful'],
  hopeful: ['hopeful', 'hope', 'encouraged', 'future'],
  'big-decision': ['decision', 'choose', 'choice', 'direction', 'wisdom'],
  joyful: ['joyful', 'joy', 'happy', 'celebrating'],
};

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsKeyword(text: string, keyword: string): boolean {
  const phrase = keyword.split(/\s+/).map(escapeRegex).join('\\s+');
  return new RegExp(`(?:^|[^\\p{L}\\p{N}])${phrase}(?:$|[^\\p{L}\\p{N}])`, 'u').test(text);
}

export function findMomentByKeywords(text: string): MomentId | null {
  const normalized = text.toLocaleLowerCase();
  for (const moment of MOMENTS) {
    if (MOMENT_KEYWORDS[moment.id].some((keyword) => containsKeyword(normalized, keyword))) {
      return moment.id;
    }
  }
  return null;
}

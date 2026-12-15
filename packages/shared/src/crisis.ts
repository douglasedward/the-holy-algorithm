export const CRISIS_KEYWORDS: readonly string[] = [
  'kill myself',
  'suicide',
  'end my life',
  'want to die',
  "don't want to live",
  'dont want to live',
  'self harm',
  'hurt myself',
  'no reason to live',
];

/** Server and mobile run this synchronously before any paid AI call. */
export function containsCrisisKeyword(text: string): boolean {
  const normalized = text.toLocaleLowerCase();
  return CRISIS_KEYWORDS.some((keyword) => normalized.includes(keyword));
}

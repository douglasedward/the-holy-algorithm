import type { HelplinesPack } from '@lamp/shared/schemas';

// The crisis lines, hand-entered and never drafted: US only for v1, plus the fallback for
// every other region (decided 2026-12-15). Each entry names where it was checked. A change
// ships with the next publish, which validates it. See "Moments Content and Packs" in
// context/architecture.md and the SupportCard in context/ui-context.md.
export const HELPLINES: Omit<HelplinesPack, 'format'> = {
  regions: [
    {
      region: 'US',
      name: '988 Suicide & Crisis Lifeline',
      call: '988',
      text: '988',
      url: 'https://988lifeline.org',
      source: 'https://988lifeline.org',
    },
  ],
  fallback: { name: 'Find a helpline', url: 'https://findahelpline.com' },
};

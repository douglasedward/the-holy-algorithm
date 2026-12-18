import type { Translation } from '@lamp/shared/schemas';
import { randomUUID } from 'expo-crypto';

type NoteIntent = {
  osis: string;
  translation: Translation;
};

const noteIntents = new Map<string, NoteIntent>();

export function createNoteIntent(osis: string, translation: Translation): string {
  const intent = randomUUID();
  noteIntents.set(intent, { osis, translation });
  return intent;
}

export function consumeNoteIntent(
  intent: string | undefined,
  osis: string,
  translation: string | undefined,
): boolean {
  if (!intent) return false;

  const expected = noteIntents.get(intent);
  noteIntents.delete(intent);
  return expected?.osis === osis && expected.translation === translation;
}

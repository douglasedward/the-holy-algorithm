import { z } from 'zod';
import sample from '../../../../fixtures/api/bible-sample.json';

const SampleVerse = z.strictObject({
  translation_id: z.string(),
  book_id: z.string(),
  chapter: z.number(),
  verse: z.number(),
  osis: z.string(),
  text: z.string().nullable(),
  omitted: z.boolean(),
});

const SampleChapter = z.strictObject({
  translation_id: z.string(),
  book_id: z.string(),
  chapter: z.number(),
  osis: z.string(),
  verse_count: z.number(),
  superscription: z.string().nullable(),
});

const SampleBible = z.object({
  chapters: z.array(SampleChapter),
  verses: z.array(SampleVerse),
});

const sampleBible = SampleBible.parse(sample);

export function getSampleBibleVerse(osis: string) {
  const verse = sampleBible.verses.find(
    (entry) => entry.translation_id === 'BSB' && entry.osis === osis,
  );
  if (!verse || verse.text === null || verse.omitted) {
    throw new Error(`Missing BSB fixture text: ${osis}`);
  }
  return { ...verse, text: verse.text, omitted: false };
}

export function getSampleBibleChapter(osis: string) {
  const chapter = sampleBible.chapters.find(
    (entry) => entry.translation_id === 'BSB' && entry.osis === osis,
  );
  if (!chapter) throw new Error(`Missing BSB fixture chapter: ${osis}`);
  return chapter;
}

// The approved content the pack tests run on: fixtures/api/content-sample.json, real Holy
// Algorithm references (no verse text), written by
// pipeline/tests/fixtures/write_content_fixtures.py.
import { readFileSync } from 'node:fs';
import type { ApprovedRow } from '../db/packs';

interface SampleDraft {
  kind: 'moment_verse' | 'votd';
  group_key: string;
  item_key: string;
  position: number;
  osis: string;
}

const sample: { drafts: SampleDraft[] } = JSON.parse(
  readFileSync(new URL('../../../../fixtures/api/content-sample.json', import.meta.url), 'utf-8'),
);

function rows(kind: SampleDraft['kind']): ApprovedRow[] {
  return sample.drafts
    .filter((d) => d.kind === kind)
    .map((d) => ({
      groupKey: d.group_key,
      itemKey: d.item_key,
      position: d.position,
      osis: d.osis,
    }));
}

export const sampleMomentVerses = rows('moment_verse');
export const sampleVotd = rows('votd');

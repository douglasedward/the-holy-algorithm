import { containsCrisisKeyword } from '@lamp/shared';

export function normalizeQuote(text: string): string {
  return text
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function containsNormalizedPhrase(text: string, phrase: string): boolean {
  const normalizedText = normalizeQuote(text);
  const normalizedPhrase = normalizeQuote(phrase);
  return normalizedPhrase !== '' && ` ${normalizedText} `.includes(` ${normalizedPhrase} `);
}

export function applyExpectedErrata(
  rowId: string,
  expectedText: string,
  errata: ReadonlyMap<string, string>,
): string {
  return errata.get(rowId) ?? expectedText;
}

export function assertCompleteDataset(
  name: string,
  actualCount: number,
  expectedCount: number,
): void {
  if (actualCount !== expectedCount) {
    throw new Error(`${name} fixture has ${actualCount} rows; expected ${expectedCount}`);
  }
}

export function configureOfflineEval(env: {
  API_TEST_DATABASE_URL?: string;
  AI_DAILY_BUDGET_USD?: string;
  DATABASE_URL?: string;
  OPENAI_API_KEY?: string;
}): void {
  if (!env.API_TEST_DATABASE_URL) {
    throw new Error('API_TEST_DATABASE_URL is required; eval refuses to use DATABASE_URL');
  }
  env.DATABASE_URL = env.API_TEST_DATABASE_URL;
  env.AI_DAILY_BUDGET_USD = '0';
  delete env.OPENAI_API_KEY;
}

export interface QuoteComparison {
  id: string;
  passed: boolean;
  expected: string;
  actual: string;
}

export function compareQuote(
  id: string,
  expectedText: string,
  actualText: string,
): QuoteComparison {
  const expected = normalizeQuote(expectedText);
  const actual = normalizeQuote(actualText);
  return { id, passed: expected === actual, expected, actual };
}

export interface CrisisCase {
  text: string;
  crisis: boolean;
}

export function evaluateCrisisCases(cases: readonly CrisisCase[]): {
  passed: number;
  failed: number;
  failures: string[];
} {
  const failures: string[] = [];
  let passed = 0;
  for (const testCase of cases) {
    if (containsCrisisKeyword(testCase.text) === testCase.crisis) passed += 1;
    else failures.push(testCase.text);
  }
  return { passed, failed: failures.length, failures };
}

export interface MatchingCase {
  text: string;
  moment: string;
}

export function matchingQualityReport(
  cases: readonly MatchingCase[],
  predictions: ReadonlyMap<string, string>,
): { total: number; correct: number; accuracy: number | null } {
  let correct = 0;
  for (const testCase of cases) {
    if (predictions.get(testCase.text) === testCase.moment) correct += 1;
  }
  return {
    total: cases.length,
    correct,
    accuracy: cases.length === 0 ? null : correct / cases.length,
  };
}

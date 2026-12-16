import { containsCrisisKeyword } from '@lamp/shared';

export function normalizeQuote(text: string): string {
  return text
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function applyExpectedErrata(
  rowId: string,
  expectedText: string,
  errata: ReadonlyMap<string, string>,
): string {
  return errata.get(rowId) ?? expectedText;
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

import { closeDb, getDb } from '../src/db/client';
import { getAiCostDashboard } from '../src/db/match';

function utcDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function parseDay(value: string | undefined): string {
  if (!value) return utcDate();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error('Day must use YYYY-MM-DD');
  }
  return value;
}

async function main(): Promise<void> {
  const day = parseDay(process.argv[2]);
  const row = await getAiCostDashboard(getDb(), day);
  console.log(
    JSON.stringify({
      date: day,
      calls: row.calls,
      inputTokens: row.inputTokens,
      cachedInputTokens: row.cachedInputTokens,
      cacheWriteTokens: row.cacheWriteTokens,
      outputTokens: row.outputTokens,
      costMicroUsd: row.costMicroUsd,
      reservedMicroUsd: row.reservedMicroUsd,
    }),
  );
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });

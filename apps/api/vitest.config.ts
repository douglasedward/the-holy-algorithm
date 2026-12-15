import { defineConfig } from 'vitest/config';

// The route tests run against API_TEST_DATABASE_URL (the `lamp_api_test` database), which
// src/db/test-database.ts resets and loads. The app reads DATABASE_URL, so the tests point
// it there; they never see a DATABASE_URL from the shell.
export default defineConfig({
  test: {
    globalSetup: ['./src/db/test-database.ts'],
    env: { DATABASE_URL: process.env.API_TEST_DATABASE_URL ?? '', SENTRY_DSN: '' },
    fileParallelism: false,
  },
});

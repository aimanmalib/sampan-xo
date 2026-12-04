import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 30_000,
    // Tests never read real wallet phrases: every script and readEnvFile stop before the .env file (src/wallet-guard.ts).
    env: { SAMPAN_XO_KERING: '1' },
  },
});

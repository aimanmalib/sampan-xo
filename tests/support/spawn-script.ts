import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
export const noNetworkPreload = new URL('./no-network.ts', import.meta.url).href;

/**
 * Runs a repository script the only way tests may: SAMPAN_XO_KERING=1 in an explicit environment (a spawned process
 * does not inherit vitest's test.env) and the no-network preload. Extra variables come last and may not unset KERING.
 */
export const spawnScript = (args: string[], extra: Record<string, string> = {}) =>
  spawnSync(process.execPath, ['--import', 'tsx', '--import', noNetworkPreload, ...args], {
    cwd: repoRoot,
    encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '', ...extra, SAMPAN_XO_KERING: '1' },
  });

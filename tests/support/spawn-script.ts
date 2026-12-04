import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

export const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
export const noNetworkPreload = new URL('./no-network.ts', import.meta.url).href;

export type ScriptResult = { status: number | null; stdout: string; stderr: string };

/**
 * Runs a repository script the only way tests may: SAMPAN_XO_KERING=1 in an explicit environment (a spawned process
 * does not inherit vitest's test.env) and the no-network preload. Extra variables come last and may not unset KERING.
 * Asynchronous, so the test worker stays responsive while the script starts (a blocking spawn timed out vitest's RPC).
 */
export const spawnScript = (args: string[], extra: Record<string, string> = {}): Promise<ScriptResult> =>
  new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--import', 'tsx', '--import', noNetworkPreload, ...args], {
      cwd: repoRoot,
      env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '', ...extra, SAMPAN_XO_KERING: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => (stdout += chunk));
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk));
    child.on('error', reject);
    child.on('close', (status) => resolve({ status, stdout, stderr }));
  });

/** Spawned scripts must stop at a guard, never at the network preload. */
export const expectNoNetwork = (child: { status: number | null; stderr: string }) => {
  expect(child.status).not.toBe(97);
  expect(child.stderr).not.toMatch(/NETWORK BLOCKED/);
};

/** The script stopped at its own guard call: exit status and the first stderr line `<error name>: <script> ...`. */
export const expectGuardStop = (child: { status: number | null; stderr: string }, status: 2 | 3, line: RegExp) => {
  expectNoNetwork(child);
  expect(child.status).toBe(status);
  expect(child.stderr).toMatch(line);
};

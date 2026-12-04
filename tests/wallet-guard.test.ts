import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { mnemonicVariable, readEnvFile, readMnemonic } from '../src/env.js';
import { DryRunStop, guardBeforeWalletRead, LiveBroadcastRefused } from '../src/wallet-guard.js';
import { noNetworkPreload, spawnScript } from './support/spawn-script.js';

// The public BIP39 test vector; never a real wallet.
const vectorPhrase = `${'abandon '.repeat(11)}about`;
const scriptTimeout = 90_000;

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const tempEnvFile = (): string => {
  const dir = mkdtempSync(join(tmpdir(), 'wallet-guard-'));
  dirs.push(dir);
  const path = join(dir, '.env');
  writeFileSync(path, `${mnemonicVariable('maker')}=${vectorPhrase}\n`, { mode: 0o600 });
  return path;
};

/** Spawned scripts must stop at a guard, never at the network preload. */
const expectNoNetwork = (child: { status: number | null; stderr: string }) => {
  expect(child.status).not.toBe(97);
  expect(child.stderr).not.toMatch(/NETWORK BLOCKED/);
};

describe('wallet guard unit', () => {
  const networks = ['chipnet', 'mainnet'] as const;
  const hidupValues = [undefined, '1', 'true'];
  const keringValues = [undefined, '1'];
  for (const network of networks) {
    for (const broadcast of [true, false]) {
      for (const hidup of hidupValues) {
        for (const kering of keringValues) {
          const live = network === 'mainnet' && broadcast && hidup !== '1';
          const expected = live ? LiveBroadcastRefused : kering ? DryRunStop : undefined;
          it(`${network} broadcast=${broadcast} HIDUP=${hidup} KERING=${kering} -> ${expected?.name ?? 'passes'}`, () => {
            const env: NodeJS.ProcessEnv = {};
            if (hidup !== undefined) env.SAMPAN_XO_HIDUP = hidup;
            if (kering !== undefined) env.SAMPAN_XO_KERING = kering;
            const call = () => guardBeforeWalletRead({ script: 'test.ts', network, broadcast }, env);
            if (expected === undefined) {
              expect(call).not.toThrow();
              return;
            }
            let caught: unknown;
            try {
              call();
            } catch (error) {
              caught = error;
            }
            expect(caught).toBeInstanceOf(expected);
            expect((caught as Error).name).toBe(expected.name);
            expect((caught as Error).message).toMatch(live ? /SAMPAN_XO_HIDUP=1/ : /SAMPAN_XO_KERING.*stopped before reading wallet phrases/);
          });
        }
      }
    }
  }

  it('reads process.env by default, where the test config sets SAMPAN_XO_KERING', () => {
    expect(process.env.SAMPAN_XO_KERING).toBe('1');
    expect(() => guardBeforeWalletRead({ script: 'test.ts', network: 'chipnet', broadcast: false })).toThrow(DryRunStop);
  });
});

describe('env file layer', () => {
  it('never opens .env under SAMPAN_XO_KERING', () => {
    const path = tempEnvFile();
    expect(process.env.MAKER_MNEMONIC).toBeUndefined();
    expect(() => readEnvFile(path)).toThrow(DryRunStop);
    expect(() => readMnemonic('maker', path)).toThrow(/SAMPAN_XO_KERING is set/);
  });

  it('control: the same file is read once SAMPAN_XO_KERING is unset', () => {
    const path = tempEnvFile();
    const saved = process.env.SAMPAN_XO_KERING;
    delete process.env.SAMPAN_XO_KERING;
    try {
      expect(readEnvFile(path).MAKER_MNEMONIC).toBe(vectorPhrase);
      expect(readMnemonic('maker', path)).toBe(vectorPhrase);
    } finally {
      process.env.SAMPAN_XO_KERING = saved;
    }
  });

  it('still takes a phrase already in process.env', () => {
    process.env.MAKER_MNEMONIC = vectorPhrase;
    try {
      expect(readMnemonic('maker', tempEnvFile())).toBe(vectorPhrase);
    } finally {
      delete process.env.MAKER_MNEMONIC;
    }
  });
});

// The preload is tests/support/no-network.ts; spawnScript adds it to every spawned script.
describe('no network preload', () => {
  for (const [name, code] of [
    ['net.connect', "require('node:net').connect(9, '127.0.0.1')"],
    ['tls.connect', "require('node:tls').connect(9, '127.0.0.1')"],
  ]) {
    it(`ends a process that calls ${name} with status 97`, () => {
      const child = spawnSync(process.execPath, ['--import', 'tsx', '--import', noNetworkPreload, '-e', `${code}; setTimeout(() => {}, 5000)`], {
        encoding: 'utf8',
        env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '', SAMPAN_XO_KERING: '1' },
      });
      expect(child.status).toBe(97);
      expect(child.stderr).toMatch(/NETWORK BLOCKED/);
    }, scriptTimeout);
  }
});

describe('run script guards', () => {
  it('refuses a mainnet broadcast without SAMPAN_XO_HIDUP=1', () => {
    const child = spawnScript(['scripts/run.ts', 'open', 'swapmain1', '--network', 'mainnet']);
    expectNoNetwork(child);
    expect(child.status).toBe(2);
    expect(child.stderr).toMatch(/^LiveBroadcastRefused: .*SAMPAN_XO_HIDUP=1/m);
  }, scriptTimeout);

  it('stops a mainnet dry run before reading wallet phrases', () => {
    const child = spawnScript(['scripts/run.ts', 'open', 'swapmain1', '--network', 'mainnet', '--dry-run']);
    expectNoNetwork(child);
    expect(child.status).toBe(3);
    expect(child.stderr).toMatch(/^DryRunStop: run\.ts open: SAMPAN_XO_KERING/m);
  }, scriptTimeout);

  it('stops fill-under-amount on chipnet before reading wallet phrases', () => {
    const child = spawnScript(['scripts/run.ts', 'fill-under-amount', 'run9']);
    expectNoNetwork(child);
    expect(child.status).toBe(3);
    expect(child.stderr).toMatch(/^DryRunStop: run\.ts fill-under-amount: SAMPAN_XO_KERING/m);
  }, scriptTimeout);

  it('keeps refusing fill on mainnet before the guard', () => {
    const child = spawnScript(['scripts/run.ts', 'fill-start', 'swapmain1', '--network', 'mainnet']);
    expectNoNetwork(child);
    expect(child.status).toBe(2);
    expect(child.stderr).toMatch(/not allowed on mainnet/);
  }, scriptTimeout);
});

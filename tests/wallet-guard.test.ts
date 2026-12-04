import { spawnSync } from 'node:child_process';
import { lockingBytecodeToCashAddress } from '@bitauth/libauth';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { mnemonicVariable, readEnvFile, readMnemonic } from '../src/env.js';
import { DryRunStop, guardBeforeWalletRead, LiveBroadcastRefused } from '../src/wallet-guard.js';
import { expectGuardStop, expectNoNetwork, noNetworkPreload, spawnScript } from './support/spawn-script.js';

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
  it('refuses a mainnet broadcast without SAMPAN_XO_HIDUP=1', async () => {
    const child = await spawnScript(['scripts/run.ts', 'open', 'swapmain1', '--network', 'mainnet']);
    expectNoNetwork(child);
    expect(child.status).toBe(2);
    expect(child.stderr).toMatch(/^LiveBroadcastRefused: .*SAMPAN_XO_HIDUP=1/m);
  }, scriptTimeout);

  it('stops a mainnet dry run before reading wallet phrases', async () => {
    const child = await spawnScript(['scripts/run.ts', 'open', 'swapmain1', '--network', 'mainnet', '--dry-run']);
    expectNoNetwork(child);
    expect(child.status).toBe(3);
    expect(child.stderr).toMatch(/^DryRunStop: run\.ts open: SAMPAN_XO_KERING/m);
  }, scriptTimeout);

  it('stops fill-under-amount on chipnet before reading wallet phrases', async () => {
    const child = await spawnScript(['scripts/run.ts', 'fill-under-amount', 'run9']);
    expectNoNetwork(child);
    expect(child.status).toBe(3);
    expect(child.stderr).toMatch(/^DryRunStop: run\.ts fill-under-amount: SAMPAN_XO_KERING/m);
  }, scriptTimeout);

  it('keeps refusing fill on mainnet before the guard', async () => {
    const child = await spawnScript(['scripts/run.ts', 'fill-start', 'swapmain1', '--network', 'mainnet']);
    expectNoNetwork(child);
    expect(child.status).toBe(2);
    expect(child.stderr).toMatch(/not allowed on mainnet/);
  }, scriptTimeout);
});

// Every other script that reads .env calls the guard (`// guard:call`) before its first wallet read. The expected line
// names the script, so a missing call is red even though src/env.ts would still stop the read (with another message).
// Describe names follow scripts/check-wallet-guards.sh: scripts/<name>.ts -> "<name> script guards".
const live = (script: string) => new RegExp(`^LiveBroadcastRefused: ${script.replace(/\./g, '\\.')}.*SAMPAN_XO_HIDUP=1`, 'm');
const dry = (script: string) => new RegExp(`^DryRunStop: ${script.replace(/\./g, '\\.')}: SAMPAN_XO_KERING`, 'm');

/** A well-formed chipnet address (P2PKH of twenty zero bytes); nothing is ever sent to it. */
const chipnetAddress = (() => {
  const result = lockingBytecodeToCashAddress({ bytecode: Uint8Array.from([0x76, 0xa9, 0x14, ...new Uint8Array(20), 0x88, 0xac]), prefix: 'bchtest' });
  if (typeof result === 'string') throw new Error(result);
  return result.address;
})();

type Case = { args: string[]; status: 2 | 3; line: RegExp };
const cases: Record<string, Record<string, Case>> = {
  deposit: {
    'refuses the mainnet payer deposit without SAMPAN_XO_HIDUP=1': { args: ['payer', '--network', 'mainnet'], status: 2, line: live('deposit.ts payer') },
    'stops a mainnet dry run': { args: ['payer', '--network', 'mainnet', '--dry-run'], status: 3, line: dry('deposit.ts payer') },
    'stops a chipnet deposit': { args: ['maker'], status: 3, line: dry('deposit.ts maker') },
  },
  'landing-run': {
    'refuses a mainnet land without SAMPAN_XO_HIDUP=1': { args: ['land', 'mainnet1', '--network', 'mainnet'], status: 2, line: live('landing-run.ts land') },
    'stops a mainnet giveBack dry run': { args: ['giveBack', 'mainnet1', '--network', 'mainnet', '--dry-run'], status: 3, line: dry('landing-run.ts giveBack') },
    'stops a chipnet land': { args: ['land', 'landing1'], status: 3, line: dry('landing-run.ts land') },
    'stops convert-under-rate': { args: ['convert-under-rate', 'landing1'], status: 3, line: dry('landing-run.ts convert-under-rate') },
  },
  send: {
    'stops a send': { args: ['maker', chipnetAddress, 'sats', '1000'], status: 3, line: dry('send.ts maker') },
    'stops a dry-run send': { args: ['taker', chipnetAddress, 'sats', '1000', 'landing1', '--dry-run'], status: 3, line: dry('send.ts taker') },
  },
  'mint-test-token': {
    'stops fund': { args: ['fund'], status: 3, line: dry('mint-test-token.ts fund') },
    'stops a dry-run fund': { args: ['fund', '--dry-run'], status: 3, line: dry('mint-test-token.ts fund') },
  },
  wallets: {
    'stops addresses': { args: ['addresses'], status: 3, line: dry('wallets.ts addresses') },
    'stops add on mainnet': { args: ['add', '--network', 'mainnet'], status: 3, line: dry('wallets.ts add') },
    'stops balance on mainnet': { args: ['balance', '--network', 'mainnet'], status: 3, line: dry('wallets.ts balance') },
  },
  'check-coins': {
    'stops the coin check': { args: ['maker'], status: 3, line: dry('check-coins.ts maker') },
  },
};

for (const [name, tests] of Object.entries(cases)) {
  describe(`${name} script guards`, () => {
    for (const [title, { args, status, line }] of Object.entries(tests)) {
      it(title, async () => expectGuardStop(await spawnScript([`scripts/${name}.ts`, ...args]), status, line), scriptTimeout);
    }
  });
}

import { appendFileSync, chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { AccountName } from './config.js';
import type { MainnetAccountName, Network } from './landing-network.js';
import { DryRunStop, dryMessage } from './wallet-guard.js';

/** Chipnet names stay MAKER_MNEMONIC and so on; mainnet names carry a MAINNET_ prefix so the two can never be mixed. */
export const mnemonicVariable = (account: AccountName | MainnetAccountName, network: Network = 'chipnet'): string =>
  `${network === 'mainnet' ? 'MAINNET_' : ''}${account.toUpperCase()}_MNEMONIC`;

/** Parses KEY=VALUE lines. Comments and blank lines are skipped; surrounding quotes are removed. */
export const parseEnv = (text: string): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq < 1) continue;
    out[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim().replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
};

/** Reads a .env file. Under SAMPAN_XO_KERING the file is never opened: values already in process.env still count. */
export const readEnvFile = (path: string): Record<string, string> => {
  if (process.env.SAMPAN_XO_KERING) throw new DryRunStop(dryMessage('readEnvFile')); // guard:env-dry
  return existsSync(path) ? parseEnv(readFileSync(path, 'utf8')) : {};
};

/** Returns the mnemonic for one account, from the process environment first, then the .env file. */
export const readMnemonic = (account: AccountName | MainnetAccountName, envPath: string, network: Network = 'chipnet'): string => {
  const name = mnemonicVariable(account, network);
  const value = process.env[name] ?? readEnvFile(envPath)[name] ?? '';
  if (value === '') throw new Error(`${name} is not set (see .env.example)`);
  return value;
};

/** Writes a new .env readable by the owner only. Refuses to overwrite an existing file. */
export const writeNewEnvFile = (path: string, values: Record<string, string>): void => {
  if (existsSync(path)) throw new Error(`${path} already exists; refusing to overwrite wallet phrases`);
  const body = Object.entries(values).map(([k, v]) => `${k}=${v}`).join('\n') + '\n';
  writeFileSync(path, body, { mode: 0o600, flag: 'wx' });
  chmodSync(path, 0o600);
};

/**
 * Appends new variables to an existing .env without touching the lines already there.
 * Refuses a name that is already set, so an existing wallet phrase can never be replaced.
 */
export const appendEnvVariables = (path: string, values: Record<string, string>): void => {
  if (!existsSync(path)) throw new Error(`${path} does not exist; use generate first`);
  const text = readFileSync(path, 'utf8');
  const present = parseEnv(text);
  const taken = Object.keys(values).filter((name) => name in present);
  if (taken.length > 0) throw new Error(`${path} already sets ${taken.join(', ')}; refusing to overwrite wallet phrases`);
  const lead = text === '' || text.endsWith('\n') ? '' : '\n';
  appendFileSync(path, lead + Object.entries(values).map(([k, v]) => `${k}=${v}`).join('\n') + '\n');
  chmodSync(path, 0o600);
};

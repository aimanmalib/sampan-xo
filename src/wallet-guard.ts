/**
 * Guard run by every script before it reads a wallet phrase.
 *
 * A mainnet broadcast needs SAMPAN_XO_HIDUP=1, set on purpose by the caller. With SAMPAN_XO_KERING set (tests set it
 * always), a script stops here on any network, so no wallet phrase is read and no engine connects. The live check runs
 * first, so a test can tell the two guards apart: without the live line, the dry stop answers with another error.
 * Each guard is one line with a tag, so scripts/check-wallet-guards.sh can remove it and expect a red test.
 */
import type { Network } from './landing-network.js';

export type GuardContext = { script: string; network: Network; broadcast: boolean };

export class LiveBroadcastRefused extends Error {
  readonly name = 'LiveBroadcastRefused';
  readonly exitCode = 2;
}

export class DryRunStop extends Error {
  readonly name = 'DryRunStop';
  readonly exitCode = 3;
}

const liveMessage = (script: string) => `${script}: a mainnet broadcast needs SAMPAN_XO_HIDUP=1 set by the caller`;
export const dryMessage = (where: string) => `${where}: SAMPAN_XO_KERING is set; stopped before reading wallet phrases`;

export const guardBeforeWalletRead = ({ script, network, broadcast }: GuardContext, env: NodeJS.ProcessEnv = process.env): void => {
  if (network === 'mainnet' && broadcast && env.SAMPAN_XO_HIDUP !== '1') throw new LiveBroadcastRefused(liveMessage(script)); // guard:live
  if (env.SAMPAN_XO_KERING) throw new DryRunStop(dryMessage(script)); // guard:dry
};

/** For scripts: prints one line `<name>: <message>` and exits 2 or 3; any other error is thrown again. */
export const exitOnGuardError = (error: unknown): never => {
  if (error instanceof LiveBroadcastRefused || error instanceof DryRunStop) {
    console.error(`${error.name}: ${error.message}`);
    process.exit(error.exitCode);
  }
  throw error;
};

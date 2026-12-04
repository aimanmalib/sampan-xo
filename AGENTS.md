# Notes for coding agents

- Node 22, TypeScript strict, ES modules, `tsx` for scripts, vitest for tests. Pin dependency versions exactly.
- Chipnet, except one minimum mainnet Landing run (land, then giveBack) set in `config/mainnet.json`; its limits are checked in `src/landing-network.ts`. No other mainnet transactions, no real tokens.
- Never print or commit wallet phrases. `.env` stays untracked; `.env.example` lists variable names only.
- Values that may change belong in `config/chipnet.json`, not in code.
- Keep modules small. Entry points in `scripts/` stay thin; logic lives in `src/` and `template/`.
- Offline gate: `bash scripts/gerbang-ujian.sh` (typecheck, unit tests and wallet guard mutants, no network).
- Wallet guard: tests run with `SAMPAN_XO_KERING=1` (vitest `test.env`; every spawned script gets it explicitly plus the
  `tests/support/no-network.ts` preload), so scripts stop in `src/wallet-guard.ts` and `readEnvFile` never opens `.env`.
  A mainnet broadcast needs `SAMPAN_XO_HIDUP=1`, set explicitly by an authorised caller; never set it in tests or scripts.
  Each guard line carries a `// guard:<tag>` comment; `scripts/check-wallet-guards.sh` removes each in a copy and expects a red test.
- `JOURNAL.md` is written during the work: timestamped UTC entries, facts only, verbatim errors.
- `FEEDBACK.md` is written by the entrant by hand. Agents do not write, draft, edit or polish it.
- Commit messages and all tracked text in English.

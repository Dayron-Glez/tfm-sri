// Comandos del motor (PLAN §9.1):
//
//   pnpm sri applicability -- --building seville-house [--json]
import { parseArgs } from 'node:util';
import { runApplicability } from './cli/applicability.ts';

const { values: options, positionals } = parseArgs({
  args: process.argv.slice(2).filter((argument) => argument !== '--'),
  allowPositionals: true,
  options: {
    building: { type: 'string', default: 'seville-house' },
    json: { type: 'boolean', default: false },
  },
});

const COMMANDS: Record<string, () => void | Promise<void>> = {
  applicability: () => runApplicability(options),
};

const [command] = positionals;
const run = command === undefined ? undefined : COMMANDS[command];
if (!run) throw new Error(`Indica un comando: ${Object.keys(COMMANDS).join(', ')}`);
await run();

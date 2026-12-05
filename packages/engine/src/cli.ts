// Comandos del motor (PLAN §9.1):
//
//   pnpm sri applicability -- --building seville-house [--json]
//   pnpm sri infer -- --building seville-house --from 2026-11-21 --to 2026-11-28 [--database sri_real] [--json]
//   pnpm sri estimate -- --building seville-house --from 2026-11-21 --to 2026-11-28 [--database sri_real] [--json]
//   pnpm sri compare -- --building seville-house [--database sri_sim] [--diary docs/escenarios.csv] [--export carpeta] [--json]
//   pnpm sri sensitivity -- [--config config/sensibilidad.yaml] [--export docs/resultados/sensibilidad] [--json]
import { parseArgs } from 'node:util';
import { runApplicability } from './cli/applicability.ts';
import { runCompare } from './cli/compare.ts';
import { runSensitivity } from './cli/sensitivity.ts';
import { runEstimate } from './cli/estimate.ts';
import { runInfer } from './cli/infer.ts';

const { values: options, positionals } = parseArgs({
  args: process.argv.slice(2).filter((argument) => argument !== '--'),
  allowPositionals: true,
  options: {
    building: { type: 'string', default: 'seville-house' },
    json: { type: 'boolean', default: false },
    from: { type: 'string' },
    to: { type: 'string' },
    database: { type: 'string' },
    config: { type: 'string' },
    export: { type: 'string' },
    diary: { type: 'string' },
  },
});

const COMMANDS: Record<string, () => void | Promise<void>> = {
  applicability: () => runApplicability(options),
  infer: () => runInfer(options),
  estimate: () => runEstimate(options),
  compare: () => runCompare(options),
  sensitivity: () => runSensitivity(options),
};

const [command] = positionals;
const run = command === undefined ? undefined : COMMANDS[command];
if (!run) throw new Error(`Indica un comando: ${Object.keys(COMMANDS).join(', ')}`);
await run();

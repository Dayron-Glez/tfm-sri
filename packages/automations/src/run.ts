// Servicio de automatizaciones locales: escucha los dispositivos de las reglas
// activas en Zigbee2MQTT y enciende o apaga sus enchufes.
//
//   pnpm automations                                       → reglas con enabled: true
//   pnpm automations -- --force bathroom-window-cuts-heater → prueba una regla desactivada
//   pnpm automations -- --dry-run                          → todas las reglas, sin actuar: solo anota
//
// El simulacro sirve para probar las reglas de un escenario antes de que empiece
// sin alterar la referencia: no publica nada, ni órdenes ni eventos.
import { parseArgs } from 'node:util';
import { loadAutomationSettings, loadProfile, type AutomationRule } from '@sri/shared';
import mqtt from 'mqtt';
import { evaluate, INITIAL_RULE_STATE, observe, type RuleAction, type RuleState } from './rule.ts';
import { autoOnViolations } from './safety.ts';

const Z2M_BASE_TOPIC = 'zigbee2mqtt';
const EVENTS_BASE_TOPIC = 'sri/automations';
const EVALUATE_EVERY_MILLISECONDS = 1_000;

const { values: options } = parseArgs({
  // pnpm 10 reenvía el «--» de `pnpm automations -- …` como argumento.
  args: process.argv.slice(2).filter((argument) => argument !== '--'),
  options: {
    mqtt: { type: 'string', default: process.env.MQTT_URL ?? 'mqtt://localhost:1883' },
    force: { type: 'string', multiple: true, default: [] },
    'dry-run': { type: 'boolean', default: false },
  },
});

const settings = loadAutomationSettings();
const unknownForced = options.force.filter((id) => !settings.rules.some((rule) => rule.id === id));
if (unknownForced.length > 0) throw new Error(`No hay ninguna regla con id ${unknownForced.join(', ')}`);

const dryRun = options['dry-run'];
const rules = settings.rules.filter((rule) => dryRun || rule.enabled || options.force.includes(rule.id));
if (rules.length === 0) {
  console.log('Ninguna regla activa (todas tienen enabled: false en config/automatizaciones.yaml).');
  console.log('Para probar una sin activarla: pnpm automations -- --force <id>');
  process.exit(0);
}

const profile = loadProfile(settings.building);
const violations = autoOnViolations(rules, profile);
if (violations.length > 0) throw new Error(`Reglas no permitidas:\n${violations.join('\n')}`);
const timeZone = profile.timezone;

const states = new Map<string, RuleState>(rules.map((rule) => [rule.id, INITIAL_RULE_STATE]));
const devices = new Set(rules.flatMap((rule) => [rule.when.device, rule.then.device]));
const client = mqtt.connect(options.mqtt);

const log = (message: string) => console.log(`${new Date().toISOString()} ${message}`);

function act(actions: RuleAction[]): void {
  for (const action of actions) {
    if (dryRun) {
      log(`[simulacro] [${action.rule}] ${action.device} → ${action.state} (${action.reason})`);
      continue;
    }
    client.publish(`${Z2M_BASE_TOPIC}/${action.device}/set`, JSON.stringify({ state: action.state }));
    client.publish(
      `${EVENTS_BASE_TOPIC}/${action.rule}`,
      JSON.stringify({
        at: new Date().toISOString(),
        device: action.device,
        state: action.state,
        reason: action.reason,
      }),
    );
    log(`[${action.rule}] ${action.device} → ${action.state} (${action.reason})`);
  }
}

function step(rule: AutomationRule, run: (state: RuleState) => { state: RuleState; actions: RuleAction[] }): void {
  const result = run(states.get(rule.id) ?? INITIAL_RULE_STATE);
  states.set(rule.id, result.state);
  act(result.actions);
}

client.on('connect', () => {
  client.subscribe([...devices].map((device) => `${Z2M_BASE_TOPIC}/${device}`));
  const labels = rules.map((rule) => `${rule.id}${rule.enabled || dryRun ? '' : ' (forzada)'}`);
  log(`conectado a ${options.mqtt}${dryRun ? ' en simulacro, sin actuar' : ''}; reglas: ${labels.join(', ')}`);
});

client.on('message', (topic, buffer) => {
  let payload: unknown;
  try {
    payload = JSON.parse(buffer.toString());
  } catch {
    return;
  }
  if (typeof payload !== 'object' || payload === null) return;
  const message = { device: topic.slice(Z2M_BASE_TOPIC.length + 1), payload: payload as Record<string, unknown> };
  const now = Date.now();
  for (const rule of rules) step(rule, (state) => observe(rule, state, message, now, timeZone));
});

client.on('error', (error) => log(`MQTT: ${error.message}`));

const timer = setInterval(() => {
  const now = Date.now();
  for (const rule of rules) step(rule, (state) => evaluate(rule, state, now, timeZone));
}, EVALUATE_EVERY_MILLISECONDS);

process.on('SIGINT', () => {
  clearInterval(timer);
  client.end(false, {}, () => process.exit(0));
});

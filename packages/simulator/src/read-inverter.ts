// Lee el inversor con su mapa y muestra los valores canónicos.
//
//   node src/read-inverter.ts                      → el simulado, en 127.0.0.1
//   node src/read-inverter.ts --host 192.168.200.1 → el real, por su punto de acceso (fase 6)
import { parseArgs } from 'node:util';
import { isConnected, loadMaps, loadProfile, registerWordCount, type ModbusInstallation } from '@sri/shared';
import Modbus from 'modbus-serial';
import { decodeAllRegisters } from './modbus.ts';

const { values: options } = parseArgs({
  // pnpm 10 reenvía el «--» de `pnpm sim -- …` como argumento.
  args: process.argv.slice(2).filter((argument) => argument !== '--'),
  options: {
    building: { type: 'string', default: 'vivienda-sevilla' },
    host: { type: 'string', default: '127.0.0.1' },
    port: { type: 'string' },
  },
});

const profile = loadProfile(options.building);
const inverter = profile.installations
  .filter(isConnected)
  .find((installation): installation is ModbusInstallation => installation.connector === 'modbus-tcp');
if (!inverter) throw new Error(`${profile.building} no tiene ninguna instalación modbus-tcp`);
const map = loadMaps().modbusById.get(inverter.source.map);
if (!map) throw new Error(`No hay mapa Modbus «${inverter.source.map}»`);

const port = options.port ? Number(options.port) : inverter.source.port;
// modbus-serial es CommonJS: desde ESM, la clase cliente está en `.default` (D-40).
const client = new Modbus.default();
await client.connectTCP(options.host, { port });
client.setID(inverter.source.unitId);
client.setTimeout(5000);
// Lo que pida el mapa: el inversor real ignora lo que llega en los primeros segundos.
await new Promise((resolve) => setTimeout(resolve, map.connectSettleSeconds * 1000));

const wordsByAddress = new Map<number, number[]>();
for (const register of map.registers) {
  const response = await client.readHoldingRegisters(register.address, registerWordCount(register.type));
  wordsByAddress.set(register.address, response.data);
}
client.close(() => {});
const valuesByName = decodeAllRegisters(map, (address) => wordsByAddress.get(address) ?? []);

console.log(`${inverter.id} @ ${options.host}:${port} (unidad ${inverter.source.unitId}, mapa ${map.id})`);
for (const register of map.registers) {
  const metric = register.metric ? `  → ${register.metric}` : '';
  console.log(
    `  ${String(register.address).padEnd(6)} ${register.name.padEnd(26)} ${String(valuesByName[register.name]).padStart(10)} ${register.unit}${metric}`,
  );
}
for (const derived of map.derived) {
  const total = derived.sumOf.reduce((sum, metric) => {
    const register = map.registers.find((candidate) => candidate.metric === metric);
    return sum + (register ? (valuesByName[register.name] ?? 0) : 0);
  }, 0);
  console.log(
    `  ${'—'.padEnd(6)} ${`${derived.metric} (= ${derived.sumOf.join(' + ')})`.padEnd(26)} ${String(total).padStart(10)}`,
  );
}

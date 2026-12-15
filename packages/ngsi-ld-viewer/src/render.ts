// La página del visor, hecha en el servidor: sin JavaScript en el navegador, se
// recarga sola cada pocos segundos. Los textos que llegan del broker se escapan
// siempre: los escribe otro sistema.
import type { BuildingView, DeviceView, Measurement, NetworkView } from './network.ts';

export const REFRESH_SECONDS = 10;

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

const decimals = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });
const degrees = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** «40,42 N, 3,70 O»: con signo, latitud y longitud se confunden con la coma decimal. */
const coordinates = (lat: number, lon: number) =>
  `${degrees.format(Math.abs(lat))} ${lat < 0 ? 'S' : 'N'}, ${degrees.format(Math.abs(lon))} ${lon < 0 ? 'O' : 'E'}`;

/** Las unidades UN/CEFACT que usan los Smart Data Models. */
const UNIT_SYMBOLS: Record<string, string> = {
  CEL: '°C',
  P1: '%',
  '59': 'ppm',
  LUX: 'lx',
  WTT: 'W',
  KWH: 'kWh',
  D54: 'W/m²',
};

const MEASUREMENT_NAMES: Record<string, string> = {
  temperature: 'Temperatura',
  humidity: 'Humedad',
  co2: 'CO₂',
  illuminance: 'Luz',
  contact: 'Ventana',
  power: 'Potencia',
  energy: 'Energía',
  state: 'Estado',
  brightness: 'Brillo',
  setpoint: 'Consigna',
  supply_temp: 'Impulsión',
  return_temp: 'Retorno',
  mode: 'Modo',
  pv_power: 'Fotovoltaica',
  grid_power: 'Red',
  load_power: 'Consumo',
  grid_import_energy: 'Energía comprada',
  grid_export_energy: 'Energía vertida',
  battery_soc: 'Carga',
  battery_power: 'Potencia de la batería',
  solar_radiation: 'Radiación solar',
  price: 'Precio',
};

const INSTALLATION_TYPES: Record<string, string> = {
  environment_sensor: 'Sensores',
  heating_emitter: 'Radiador',
  heat_pump: 'Bomba de calor',
  ducted_ac: 'Climatización por conductos',
  split_ac: 'Split',
  lighting_circuit: 'Luz',
  circuit_meter: 'Enchufe medido',
  dhw_heater: 'Termo',
  ventilation_unit: 'Ventilación',
  ev_charger: 'Cargador del coche',
  pv_inverter: 'Inversor fotovoltaico',
  battery: 'Batería',
  weather_service: 'Meteorología',
  grid_tariff: 'Tarifa',
};

const ZONES: Record<string, string> = {
  living_room: 'Salón',
  kitchen: 'Cocina',
  bedroom: 'Dormitorio',
  bathroom: 'Baño',
  office: 'Despacho',
  exterior: 'Exterior',
};

const label = (names: Record<string, string>, key: string) => names[key] ?? key.replaceAll('_', ' ');

/** El valor como lo diría una persona; `contact` 1 es la ventana cerrada, como en Zigbee2MQTT. */
function measurementText(measurement: Measurement): string {
  const { name, value, unitCode } = measurement;
  if (name === 'contact') return value === 1 || value === true ? 'cerrada' : 'abierta';
  if (name === 'state') return value === 1 || value === true ? 'encendido' : 'apagado';
  if (typeof value !== 'number') return String(value);
  const unit = unitCode === undefined ? '' : (UNIT_SYMBOLS[unitCode] ?? unitCode);
  // Con espacio duro: el número y su unidad no se separan al saltar de línea.
  return `${decimals.format(value)}${unit === '' ? '' : `\u00a0${unit}`}`;
}

function ago(isoTime: string, now: Date): string {
  const seconds = Math.max(0, Math.round((now.getTime() - Date.parse(isoTime)) / 1000));
  if (seconds < 60) return `hace ${seconds} s`;
  if (seconds < 3600) return `hace ${Math.round(seconds / 60)} min`;
  if (seconds < 86_400) return `hace ${Math.round(seconds / 3600)} h`;
  return `hace ${Math.round(seconds / 86_400)} d`;
}

const shortDate = (isoDate: string) => isoDate.slice(0, 10).split('-').reverse().join('/');

function deviceRow(device: DeviceView, now: Date): string {
  const latest = device.measurements
    .map((item) => item.observedAt)
    .sort()
    .at(-1);
  const values =
    device.measurements.length === 0
      ? '<span class="muted">sin valores recientes</span>'
      : device.measurements
          .map(
            (item) =>
              `<span class="value"><span class="muted">${escapeHtml(label(MEASUREMENT_NAMES, item.name))}</span> ${escapeHtml(measurementText(item))}</span>`,
          )
          .join('');
  return `<tr>
      <td>${escapeHtml(device.zone === undefined ? 'Todo el edificio' : label(ZONES, device.zone))}</td>
      <td>${escapeHtml(device.installationType === undefined ? device.installation : label(INSTALLATION_TYPES, device.installationType))}<div class="muted small">${escapeHtml(device.installation)}</div></td>
      <td class="values">${values}</td>
      <td class="muted nowrap">${latest === undefined ? '—' : `<time datetime="${escapeHtml(latest)}">${escapeHtml(ago(latest, now))}</time>`}</td>
    </tr>`;
}

function buildingCard(building: BuildingView, now: Date): string {
  const { estimate, location } = building;
  const score =
    estimate === undefined
      ? '<p class="muted">Todavía no ha publicado su estimación.</p>'
      : `<p class="score">${estimate.value === null ? '<span class="muted">sin puntuación</span>' : `${escapeHtml(decimals.format(estimate.value))} %`}</p>
        <p class="muted small">Estimación del SRI${estimate.period === undefined ? '' : `, del ${escapeHtml(shortDate(estimate.period.from))} al ${escapeHtml(shortDate(estimate.period.to))}`}. Es una estimación, no un certificado.</p>`;
  const place =
    location === undefined
      ? ''
      : `<a href="https://www.openstreetmap.org/?mlat=${location.lat}&amp;mlon=${location.lon}#map=12/${location.lat}/${location.lon}">${escapeHtml(coordinates(location.lat, location.lon))}</a> · `;
  return `<section class="card">
    <header>
      <h2>${escapeHtml(building.name)}</h2>
      ${building.simulated ? '<span class="badge">Simulado</span>' : ''}
    </header>
    <p class="muted small">${place}<code>${escapeHtml(building.id)}</code></p>
    ${score}
    <table>
      <thead><tr><th>Estancia</th><th>Equipo</th><th>Último valor</th><th>Cuándo</th></tr></thead>
      <tbody>${building.devices.map((device) => deviceRow(device, now)).join('')}</tbody>
    </table>
  </section>`;
}

const STYLE = `
  :root { color-scheme: light dark; --ink: #1d2433; --muted: #5d6779; --line: #d9dee7; --card: #fff; --page: #f3f5f8; --accent: #b4521f; }
  @media (prefers-color-scheme: dark) { :root { --ink: #e7eaf0; --muted: #9aa3b2; --line: #2e3442; --card: #1a1f2a; --page: #11151c; --accent: #f08a4b; } }
  * { box-sizing: border-box; }
  body { margin: 0; font: 15px/1.5 system-ui, sans-serif; color: var(--ink); background: var(--page); }
  main { max-width: 72rem; margin: 0 auto; padding: 2rem 1.25rem 3rem; }
  h1 { margin: 0 0 .25rem; font-size: 1.6rem; }
  h2 { margin: 0; font-size: 1.2rem; }
  .muted { color: var(--muted); }
  .small { font-size: .85rem; }
  .nowrap { white-space: nowrap; }
  .grid { display: grid; gap: 1.25rem; grid-template-columns: repeat(auto-fit, minmax(min(28rem, 100%), 1fr)); margin-top: 1.5rem; }
  .card { background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 1.25rem; overflow-x: auto; }
  .card header { display: flex; align-items: center; gap: .75rem; }
  .badge { font-size: .75rem; font-weight: 600; color: var(--accent); border: 1px solid currentColor; border-radius: 999px; padding: 0 .55rem; }
  .score { font-size: 2rem; font-weight: 700; margin: .75rem 0 0; }
  table { width: 100%; border-collapse: collapse; margin-top: 1rem; font-size: .9rem; }
  th, td { text-align: left; vertical-align: top; padding: .45rem .5rem; border-top: 1px solid var(--line); }
  th { font-weight: 600; color: var(--muted); border-top: 0; }
  .values .value { display: inline-block; margin-right: .9rem; }
  .note { margin-top: 2rem; padding: 1rem 1.25rem; border-left: 3px solid var(--accent); background: var(--card); }
  a { color: inherit; }
  code { font-size: .85em; }
`;

/** La página entera. Con `error`, el broker no ha respondido y se dice tal cual. */
export function renderPage(input: { network: NetworkView } | { error: string }, brokerUrl: string, now: Date): string {
  const content =
    'error' in input
      ? `<p class="note">El broker no responde: ${escapeHtml(input.error)}. Se vuelve a intentar cada ${REFRESH_SECONDS} s.</p>`
      : input.network.buildings.length === 0
        ? '<p class="note">Todavía no hay edificios publicados en el broker.</p>'
        : `<p class="muted">${input.network.buildings.length} edificios, ${input.network.buildings.reduce((total, building) => total + building.devices.length, 0)} equipos.</p>
           <div class="grid">${input.network.buildings.map((building) => buildingCard(building, now)).join('')}</div>`;
  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="refresh" content="${REFRESH_SECONDS}">
  <title>Visor de la red NGSI-LD</title>
  <style>${STYLE}</style>
</head>
<body>
  <main>
    <h1>Visor de la red NGSI-LD</h1>
    <p class="muted">Un sistema aparte: lee de <code>${escapeHtml(brokerUrl)}</code> lo que cada edificio publica en NGSI-LD, con los Smart Data Models <code>Building</code>, <code>Device</code> y <code>KeyPerformanceIndicator</code>. No usa nada del sistema que lo publica. Se actualiza cada ${REFRESH_SECONDS} s.</p>
    ${content}
    <p class="note small">Qué no se comparte: la ocupación de las estancias no sale de ningún edificio, y la ubicación llega redondeada a unos 1 km.</p>
  </main>
</body>
</html>
`;
}

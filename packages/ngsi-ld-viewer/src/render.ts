// La página del visor, hecha en el servidor: sin JavaScript en el navegador, se
// recarga sola cada pocos segundos. Los textos que llegan del broker se escapan
// siempre: los escribe otro sistema. Las gráficas son SVG hechos aquí, sin
// librerías.
import type { BuildingView, DeviceView, Measurement, NetworkView } from './network.ts';

export const REFRESH_SECONDS = 10;

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

const decimals = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });
const smallDecimals = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });
/** Un decimal, o dos por debajo de 10: un contador que empieza (0,02 kWh) no sale como 0. */
const formatNumber = (value: number) => (Math.abs(value) < 10 ? smallDecimals : decimals).format(value);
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
  return `${formatNumber(value)}${unit === '' ? '' : `\u00a0${unit}`}`;
}

const SPARK_WIDTH = 120;
const SPARK_HEIGHT = 24;
const SPARK_PADDING = 3;

/**
 * Los vértices de la línea, como mucho cuatro por columna de píxeles (el
 * primero, el mínimo, el máximo y el último): así seis horas de lecturas cada
 * 30 s no hacen pesada la página, y un pico breve no desaparece.
 */
function compress(vertices: readonly [number, number][]): [number, number][] {
  const columns = new Map<number, [number, number][]>();
  for (const vertex of vertices) {
    const column = Math.round(vertex[0]);
    const list = columns.get(column);
    if (list === undefined) columns.set(column, [vertex]);
    else list.push(vertex);
  }
  const kept: [number, number][] = [];
  for (const list of columns.values()) {
    const first = list[0];
    const last = list.at(-1);
    if (first === undefined || last === undefined) continue;
    const lowest = list.reduce((low, vertex) => (vertex[1] > low[1] ? vertex : low));
    const highest = list.reduce((high, vertex) => (vertex[1] < high[1] ? vertex : high));
    for (const vertex of [first, highest, lowest, last]) if (kept.at(-1) !== vertex) kept.push(vertex);
  }
  return kept;
}

/**
 * La evolución de una medida, en escalones: cada valor vale hasta que llega el
 * siguiente, que es como informan los equipos (al cambiar o cada cierto tiempo),
 * y el último llega hasta ahora. El eje de tiempo es el mismo en toda la página
 * para poder comparar; el vertical va del mínimo al máximo de la propia medida.
 */
function sparkline(measurement: Measurement, start: number, end: number): string {
  const { history } = measurement;
  const last = history?.at(-1);
  if (history === undefined || last === undefined) return '';
  const values = history.map((point) => point.value);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const x = (time: number) =>
    SPARK_PADDING +
    ((Math.min(Math.max(time, start), end) - start) / Math.max(1, end - start)) * (SPARK_WIDTH - 2 * SPARK_PADDING);
  const y = (value: number) =>
    high === low
      ? SPARK_HEIGHT / 2
      : SPARK_PADDING + ((high - value) / (high - low)) * (SPARK_HEIGHT - 2 * SPARK_PADDING);
  const vertices: [number, number][] = [];
  let previous: number | undefined;
  for (const point of history) {
    const pointX = x(Date.parse(point.at));
    if (previous !== undefined) vertices.push([pointX, y(previous)]);
    vertices.push([pointX, y(point.value)]);
    previous = point.value;
  }
  vertices.push([x(end), y(last.value)]);
  const points = compress(vertices)
    .map(([pointX, pointY]) => `${pointX.toFixed(1)},${pointY.toFixed(1)}`)
    .join(' ');
  const name = label(MEASUREMENT_NAMES, measurement.name);
  const range =
    high === low
      ? `siempre ${measurementText({ ...measurement, value: low })}`
      : `entre ${measurementText({ ...measurement, value: low })} y ${measurementText({ ...measurement, value: high })}`;
  const description = `${name}: ${range}, ${history.length} valores`;
  return `<svg class="spark" width="${SPARK_WIDTH}" height="${SPARK_HEIGHT}" viewBox="0 0 ${SPARK_WIDTH} ${SPARK_HEIGHT}" role="img" aria-label="${escapeHtml(description)}"><title>${escapeHtml(description)}</title><polyline points="${points}"/><circle cx="${x(end).toFixed(1)}" cy="${y(last.value).toFixed(1)}" r="2"/></svg>`;
}

/** Desde cuándo dibujar: el primer valor del histórico, sin pasar de lo pedido. */
function historyStart(network: NetworkView, now: Date): number | undefined {
  if (network.history === undefined) return undefined;
  const earliest = network.buildings
    .flatMap((building) => building.devices)
    .flatMap((device) => device.measurements)
    .map((measurement) => measurement.history?.[0]?.at)
    .filter((at) => at !== undefined)
    .map((at) => Date.parse(at))
    .reduce((first, time) => Math.min(first, time), Number.POSITIVE_INFINITY);
  if (!Number.isFinite(earliest)) return undefined;
  return Math.max(earliest, now.getTime() - network.history.hours * 3_600_000);
}

function ago(isoTime: string, now: Date): string {
  const seconds = Math.max(0, Math.round((now.getTime() - Date.parse(isoTime)) / 1000));
  if (seconds < 60) return `hace ${seconds} s`;
  if (seconds < 3600) return `hace ${Math.round(seconds / 60)} min`;
  if (seconds < 86_400) return `hace ${Math.round(seconds / 3600)} h`;
  return `hace ${Math.round(seconds / 86_400)} d`;
}

const shortDate = (isoDate: string) => isoDate.slice(0, 10).split('-').reverse().join('/');

function deviceRow(device: DeviceView, now: Date, start: number | undefined): string {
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
              `<span class="value"><span class="muted">${escapeHtml(label(MEASUREMENT_NAMES, item.name))}</span> ${escapeHtml(measurementText(item))}${start === undefined ? '' : sparkline(item, start, now.getTime())}</span>`,
          )
          .join('');
  return `<tr>
      <td>${escapeHtml(device.zone === undefined ? 'Todo el edificio' : label(ZONES, device.zone))}</td>
      <td>${escapeHtml(device.installationType === undefined ? device.installation : label(INSTALLATION_TYPES, device.installationType))}<div class="muted small">${escapeHtml(device.installation)}</div></td>
      <td class="values">${values}</td>
      <td class="muted nowrap">${latest === undefined ? '—' : `<time datetime="${escapeHtml(latest)}">${escapeHtml(ago(latest, now))}</time>`}</td>
    </tr>`;
}

function buildingCard(building: BuildingView, now: Date, start: number | undefined): string {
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
      <thead><tr><th>Estancia</th><th>Equipo</th><th>Último valor${start === undefined ? '' : ' y evolución'}</th><th>Cuándo</th></tr></thead>
      <tbody>${building.devices.map((device) => deviceRow(device, now, start)).join('')}</tbody>
    </table>
  </section>`;
}

const STYLE = `
  :root { color-scheme: light dark; --ink: #1d2433; --muted: #5d6779; --line: #d9dee7; --card: #fff; --page: #f3f5f8; --accent: #b4521f; --spark: #1f6f9c; }
  @media (prefers-color-scheme: dark) { :root { --ink: #e7eaf0; --muted: #9aa3b2; --line: #2e3442; --card: #1a1f2a; --page: #11151c; --accent: #f08a4b; --spark: #6cb4e0; } }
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
  .values .value { display: inline-block; margin-right: .9rem; vertical-align: top; }
  .spark { display: block; margin-top: .1rem; overflow: visible; }
  .spark polyline { fill: none; stroke: var(--spark); stroke-width: 1.5; stroke-linejoin: round; }
  .spark circle { fill: var(--spark); }
  .note { margin-top: 2rem; padding: 1rem 1.25rem; border-left: 3px solid var(--accent); background: var(--card); }
  a { color: inherit; }
  code { font-size: .85em; }
`;

/** Qué dibujan las líneas, o por qué no hay. */
function historyNote(network: NetworkView, start: number | undefined, now: Date): string {
  if (network.history === undefined) return '';
  if (!network.history.available)
    return ' El broker no sirve el histórico (la API temporal NGSI-LD no responde): solo se ve el último valor.';
  if (start === undefined) return ' Todavía no hay histórico en el broker.';
  return ` Las líneas son la evolución desde ${escapeHtml(ago(new Date(start).toISOString(), now))} (como mucho, las últimas ${network.history.hours} h), leída de la API temporal NGSI-LD del broker; pasa el ratón por encima para ver el rango.`;
}

/** La página entera. Con `error`, el broker no ha respondido y se dice tal cual. */
export function renderPage(input: { network: NetworkView } | { error: string }, brokerUrl: string, now: Date): string {
  const start = 'error' in input ? undefined : historyStart(input.network, now);
  const content =
    'error' in input
      ? `<p class="note">El broker no responde: ${escapeHtml(input.error)}. Se vuelve a intentar cada ${REFRESH_SECONDS} s.</p>`
      : input.network.buildings.length === 0
        ? '<p class="note">Todavía no hay edificios publicados en el broker.</p>'
        : `<p class="muted">${input.network.buildings.length} edificios, ${input.network.buildings.reduce((total, building) => total + building.devices.length, 0)} equipos.${historyNote(input.network, start, now)}</p>
           <div class="grid">${input.network.buildings.map((building) => buildingCard(building, now, start)).join('')}</div>`;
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

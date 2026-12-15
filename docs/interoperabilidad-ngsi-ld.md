# Interoperabilidad NGSI-LD (FIWARE)

> Decisiones D-48 y D-49 (`docs/decisiones.md`). Fase 5b del `PLAN.md`, **recortable**.
> **FIWARE es opcional: nada del núcleo depende de él.** El motor y el almacenamiento no leen nunca del broker.

| Pieza | Estado (05/12/2026) |
|---|---|
| Correspondencia del modelo canónico con NGSI-LD (este documento) | Hecha |
| `@context` propio: [`config/ngsi-ld/context.jsonld`](../config/ngsi-ld/context.jsonld) | Hecho |
| Perfil `fiware` en `docker-compose.dev.yml` (Orion-LD 1.12.0 + MongoDB 6.0) | Hecho y probado (apartado 4) |
| Exportador `packages/ngsi-ld-export` (`pnpm ngsi-ld`) | Hecho (D-100). Desactivado por defecto en [`config/ngsi-ld/exportador.yaml`](../config/ngsi-ld/exportador.yaml) |
| Prueba de integración con Orion-LD | Hecha (`broker.test.ts`; se salta sin el perfil `fiware`) |
| Consulta de ejemplo con la respuesta real **del exportador** | Hecha (apartado 5, con los datos de la vivienda) |

---

## 1. Correspondencia del modelo canónico con entidades NGSI-LD

Se usan los **Smart Data Models** cuando existe uno adecuado, y un **`@context` propio** (prefijo `sri:`) para lo que no tienen. Modelos comprobados en smartdatamodels.org (repositorios del 08/11/2026):

- **Building**: [dataModel.Building/Building](https://github.com/smart-data-models/dataModel.Building/blob/master/Building/README.md) (`schema.json`: `https://smart-data-models.github.io/dataModel.Building/Building/schema.json`). Obligatorios: `id`, `type`, `category`, `address`. `category` admite `house` y `residential`.
- **Device**: [dataModel.Device/Device](https://github.com/smart-data-models/dataModel.Device/blob/master/Device/README.md) (`https://smart-data-models.github.io/dataModel.Device/Device/schema.json`). Obligatorios: `id`, `type`, `controlledProperty`. Relación con el activo que controla: `controlledAsset`.
- **DeviceMeasurement**: [dataModel.Device/DeviceMeasurement](https://github.com/smart-data-models/dataModel.Device/blob/master/DeviceMeasurement/README.md): `numValue`, `unit` (UN/CEFACT), `controlledProperty`, `refDevice`, `dateObserved`. Se reserva para la extensión con histórico (apartado 3).
- **KeyPerformanceIndicator**: [dataModel.KeyPerformanceIndicator](https://github.com/smart-data-models/dataModel.KeyPerformanceIndicator) (`https://smart-data-models.github.io/dataModel.KeyPerformanceIndicator/keyPerformanceIndicator/schema.json`): `kpiValue`, `calculationPeriod`, `calculationMethod` (`automatic`), `process` o `product`, `category`.
- **No hay modelo para una zona o estancia** dentro de un edificio en `dataModel.Building` (solo `Building`, `BuildingOperation`, `BuildingType` y `VibrationsObserved`), así que la zona usa el contexto propio.

| Modelo canónico (`packages/shared`) | Entidad NGSI-LD | Modelo | Atributos |
|---|---|---|---|
| Edificio (`Profile.building`, `location`, `timezone`) | `Building` · `urn:ngsi-ld:Building:{building}` | **Smart Data Model** | `category: ["residential"]` (vale para cualquier perfil: el sistema solo usa las ponderaciones residenciales), `name` (el nombre legible del perfil, si lo tiene), `location` (GeoProperty, la del perfil redondeada a dos decimales). Sin `address`: el perfil no guarda el municipio, y la dirección exacta nunca sale (D-25); el `Building` no cumple ese obligatorio del Smart Data Model |
| Zona (`Profile.zones[]`) | `Zone` · `urn:ngsi-ld:Zone:{building}:{zone}` | **Contexto propio** (`sri:Zone`) | `kind`, `floor`, `use`, `refBuilding` (Relationship) |
| Instalación (`Profile.installations[]`), con o sin datos | `Device` · `urn:ngsi-ld:Device:{building}:{installation}` | **Smart Data Model** + atributos propios | `controlledProperty` (métricas canónicas que aporta), `controlledAsset` → `Building`; propios: `installationType`, `origin`, `declarative`, `refZone`, `servedZones` (equipos de clima, `serves`) |
| Medida (`Reading`): último valor de cada métrica | Propiedad del `Device` con el nombre de la métrica (p. ej. `pv_power`) | **Contexto propio** para el nombre; `observedAt` y `unitCode` son del núcleo NGSI-LD | `value`, `observedAt` (= `Reading.ts`), `unitCode` (tabla de unidades), subpropiedad `quality` si es `suspect` |
| Estimación del SRI (salida de `scoring`, fase 4) | `KeyPerformanceIndicator` · `urn:ngsi-ld:KeyPerformanceIndicator:{building}:sri` (`…:sri:sim` la de `sri_sim`) | **Smart Data Model** + atributos propios | `process: "Smart Readiness Indicator"`, `calculationMethod: "automatic"`, `calculationPeriod`, `category: ["quantitative"]`, `kpiValue` **solo si hay ponderaciones oficiales**; propios: `estimateStatus` (`estimate`, o `not_scored` si nada puntúa), `simulation` y `database` (la base de la que sale), `coverage`, `services` (estado, niveles y `usesSimulatedData` por servicio), `refBuilding` |

**Reglas de la correspondencia:**
- **`origin` viaja también aquí** (CLAUDE.md): cada `Device` lleva `origin`, y la estimación, `usesSimulatedData` por servicio. Un consumidor externo distingue siempre lo simulado. Con `database: sri_sim`, todas las instalaciones salen `simulated`: en esa base lo simulado lo marca la base, no el perfil, porque un backfill conserva el `origin` del perfil (#248).
- **Ningún número del SRI se inventa** (D-47): si la estimación no tiene puntuación (impactos o ponderaciones a `null`), la entidad no lleva `kpiValue`, en lugar de llevar un 0.
- **Privacidad (D-25):** se exporta el último estado, no series; la ocupación por dormitorio no se exporta (solo agregados, como en la web).
- **Identificadores**: `urn:ngsi-ld:{Tipo}:{building}[:{id}]`, con los mismos ids del perfil, así que la correspondencia es reversible.

Unidades (`METRIC_UNITS` → código UN/CEFACT, como pide `DeviceMeasurement.unit`):

| Unidad canónica | Métricas | `unitCode` |
|---|---|---|
| °C | temperature, setpoint, supply_temp, return_temp | `CEL` |
| % | humidity, brightness, battery_soc | `P1` |
| ppm | co2 | `59` |
| lx | illuminance | `LUX` |
| W | power, pv_power, grid_power, load_power, battery_power | `WTT` |
| kWh | energy | `KWH` |
| W/m² | solar_radiation | `D54` |
| €/kWh | price | sin código UN/CEFACT: se añade la subpropiedad `unitText: "EUR/kWh"` |
| (adimensional) | occupancy, contact, state, mode | sin `unitCode` |

Los convenios de signo y de las métricas 0/1 son los canónicos (`packages/shared/src/model.ts`): `grid_power` positivo = importación, `battery_power` positivo = carga, `contact` 1 = cerrada.

## 2. Por qué es opcional y cómo se activa

**Por qué opcional (D-48, D-49).** Un context broker guarda el **estado actual** de las entidades; el histórico necesita más piezas (en el Compose de despliegue, una TimescaleDB propia del broker con TRoE, D-128). La evaluación del SRI se hace con series temporales en el motor propio, así que el broker no aporta nada a la inferencia y pasar todos los datos por él multiplicaría las piezas que deben aguantar la campaña. Lo que sí aporta es **interoperabilidad**: un estándar abierto de ETSI, encaje con los espacios de datos de energía (FIWARE está en la arquitectura de referencia de Enershare) y que un cliente con una plataforma FIWARE reciba los resultados sin cambiar su sistema.

**Garantías:**
- El motor y el almacenamiento no leen nunca del broker. El exportador es una salida más, como la web.
- Ningún paquete del núcleo (`shared`, `connectors`, `simulator`, `collector`, `engine`, `web`) depende de `ngsi-ld-export`.
- Sin el perfil `fiware`, `docker compose` arranca solo Mosquitto y TimescaleDB, y los resultados no cambian.

**Cómo se activa (fase 5b):**
1. Arrancar el broker: `pnpm fiware:up` (equivale a `docker compose -f docker-compose.dev.yml --profile fiware up -d orion-ld orion-mongo`). Orion-LD queda en `http://localhost:1026` (solo `127.0.0.1`).
2. En `config/ngsi-ld/exportador.yaml`, `enabled: true` (**desactivado por defecto**), la URL del broker, la del MQTT de los topics canónicos y la de la API del motor. Para probarlo sin tocar ese fichero, `NGSI_LD_CONFIG` apunta a otra copia.
3. Arrancar el exportador con `pnpm ngsi-ld` (con `pnpm ingest` y `pnpm api` en marcha). Da de alta el edificio, sus zonas y sus instalaciones; se suscribe a `sri/{building}/#` y cada `flushSeconds` envía el último valor de cada métrica; cada `estimateEverySeconds` pide la estimación a la API del motor. Todo con `POST /ngsi-ld/v1/entityOperations/upsert?options=update`, que conserva los atributos que no llegan en cada envío. La ocupación no se exporta nunca (`excludedMetrics`).
4. Pararlo todo: `pnpm fiware:stop`. El perfil no tiene `restart`, así que no arranca solo.

## 3. Cómo extenderlo

| Extensión | Qué hace falta |
|---|---|
| **Histórico en el broker (API temporal)** | Hecho en el Compose de despliegue (D-128): Orion-LD guarda cada cambio con TRoE en `orion-troe` y sirve `/ngsi-ld/v1/temporal/entities` (apartado 6). Falta en el perfil `fiware` de desarrollo, y una política de retención para una red real |
| **Otros brokers NGSI-LD** | Scorpio y Stellio implementan el mismo estándar: basta con cambiar la URL del broker en la configuración del exportador. El perfil podría tener un servicio por broker |
| **Entrada desde FIWARE** | Un adaptador de lectura (`connectors`, contrato `Connector`) que se suscriba a entidades de un broker existente (`POST /ngsi-ld/v1/subscriptions`) y emita lecturas canónicas, para evaluar edificios que ya publican en NGSI-LD. Sería una fuente más del collector: el motor seguiría leyendo solo del collector |
| **Espacios de datos de energía** | Conectar la salida del broker a un conector de espacio de datos (p. ej. el de Enershare) para compartir la estimación con terceros autorizados |
| **Nuevos modelos de datos** | Al añadir un tipo de instalación, buscar primero su Smart Data Model (p. ej. `dataModel.Energy` o `dataModel.Environment`) y solo si no existe ampliar `config/ngsi-ld/context.jsonld` |

**Publicar el contexto propio.** En la prueba del apartado 4 el contexto propio va dentro de cada entidad. Una consulta que no lo envía recibe los atributos propios con su IRI completo (`https://github.com/Dayron-Glez/tfm-sri/ngsi-ld#origin`); para nombres cortos, el exportador debería servir `context.jsonld` en una URL y los clientes enviarlo en la cabecera `Link`.

## 4. Prueba de funcionamiento del broker (real, 08/11/2026)

Perfil `fiware` arrancado con `pnpm fiware:up`. Las entidades son **de ejemplo**: siguen la correspondencia del apartado 1, pero las crea un script a mano, no el exportador; el valor `1234` W es un marcador, no una medida (por eso `origin: simulated`). Se borraron tras la prueba.

**Versión:**

```bash
curl -s http://localhost:1026/version
```

```json
{
  "orionld version": "1.12.0",
  "orion version":   "1.15.0-next",
  "uptime":          "0 d, 0 h, 0 m, 12 s",
  "git_hash":        "2991434c3df28d2690b28e7b194a771e1d0aa3f9",
  "compile_time":    "Wed Jan 28 11:35:54 UTC 2026",
  "compiled_by":     "root",
  "compiled_in":     "",
  "release_date":    "Wed Jan 28 11:35:54 UTC 2026",
  "doc":             "https://fiware-orion.readthedocs.org/en/master/"
}
```

**Alta o actualización (upsert)** de un `Building` y un `Device`, con `@context` = contexto de `dataModel.Building` + contexto de `dataModel.Device` + `{ "sri": "https://github.com/Dayron-Glez/tfm-sri/ngsi-ld#" }` en cada entidad:

```bash
curl -s -X POST http://localhost:1026/ngsi-ld/v1/entityOperations/upsert \
  -H 'Content-Type: application/ld+json' --data @entidades.json
```

Respuesta: `201` con los ids creados.

```json
["urn:ngsi-ld:Building:seville-house","urn:ngsi-ld:Device:seville-house:inverter"]
```

**Consulta: instalaciones de un edificio** (con el contexto de `dataModel.Device` en `Link`):

```bash
curl -s -G http://localhost:1026/ngsi-ld/v1/entities \
  -d type=Device -d 'q=controlledAsset=="urn:ngsi-ld:Building:seville-house"' \
  -H 'Link: <https://raw.githubusercontent.com/smart-data-models/dataModel.Device/master/context.jsonld>; rel="http://www.w3.org/ns/json-ld#context"; type="application/ld+json"' \
  -H 'Accept: application/json'
```

```json
[{"id":"urn:ngsi-ld:Device:seville-house:inverter","type":"Device","controlledProperty":{"type":"Property","value":["pv_power","grid_power","load_power"]},"controlledAsset":{"type":"Relationship","object":"urn:ngsi-ld:Building:seville-house"},"https://github.com/Dayron-Glez/tfm-sri/ngsi-ld#installationType":{"type":"Property","value":"pv_inverter"},"https://github.com/Dayron-Glez/tfm-sri/ngsi-ld#origin":{"type":"Property","value":"simulated"},"https://github.com/Dayron-Glez/tfm-sri/ngsi-ld#pv_power":{"type":"Property","value":1234,"unitCode":"WTT","observedAt":"2026-11-08T12:00:00.000Z"}}]
```

Lo que muestra: los atributos del Smart Data Model salen con su nombre corto porque el cliente envía su contexto; los propios, con el IRI completo (apartado 3, «Publicar el contexto propio»). Sin ningún contexto, el `type` sale expandido (`https://smartdatamodels.org/dataModel.Building/Building`).

## 5. El exportador con los datos de la vivienda (real, 05/12/2026)

`pnpm fiware:up`, y `pnpm ngsi-ld` durante unos 45 s con `pnpm ingest` y `pnpm api` en marcha y una copia de la configuración con `enabled: true`. Las pruebas automáticas (`packages/ngsi-ld-export`) comprueban:
- las entidades, sin broker: el edificio, sus zonas y sus instalaciones con `origin`; el último valor de cada métrica con su `unitCode`; la ocupación fuera; la estimación sin `kpiValue` si nada puntúa;
- con Orion-LD (se saltan si no responde): que el broker acepta todas las entidades (un `207` con errores parciales es un fallo) y que un segundo envío **actualiza** el último valor sin duplicar la entidad ni perder sus atributos;
- que ningún paquete del núcleo depende del exportador.

**Instalaciones del edificio** (el mismo `Link` que en el apartado 4): 14 `Device`, uno por instalación del perfil.

```bash
curl -s -G http://localhost:1026/ngsi-ld/v1/entities \
  -d type=Device -d 'q=controlledAsset=="urn:ngsi-ld:Building:seville-house"' \
  -H 'Link: <https://raw.githubusercontent.com/smart-data-models/dataModel.Device/master/context.jsonld>; rel="http://www.w3.org/ns/json-ld#context"; type="application/ld+json"' \
  -H 'Accept: application/json'
```

Una de ellas, el sensor del despacho, tras un par de minutos (`GET /ngsi-ld/v1/entities/urn:ngsi-ld:Device:seville-house:office_environment`, mismo `Link`): sus atributos del alta y el último valor de cada métrica, que se actualiza en el mismo atributo:

```json
{"id":"urn:ngsi-ld:Device:seville-house:office_environment","type":"Device","controlledProperty":{"type":"Property","value":["temperature","humidity"]},"controlledAsset":{"type":"Relationship","object":"urn:ngsi-ld:Building:seville-house"},"https://github.com/Dayron-Glez/tfm-sri/ngsi-ld#installationType":{"type":"Property","value":"environment_sensor"},"https://github.com/Dayron-Glez/tfm-sri/ngsi-ld#origin":{"type":"Property","value":"measured"},"https://github.com/Dayron-Glez/tfm-sri/ngsi-ld#declarative":{"type":"Property","value":false},"https://github.com/Dayron-Glez/tfm-sri/ngsi-ld#refZone":{"type":"Relationship","object":"urn:ngsi-ld:Zone:seville-house:office"},"temperature":{"type":"Property","value":20.2,"observedAt":"2026-12-05T16:29:40.382Z","unitCode":"CEL"},"humidity":{"type":"Property","value":52.3,"observedAt":"2026-12-05T16:29:40.382Z","unitCode":"P1"}}
```

**La estimación del SRI** (con el contexto de `dataModel.KeyPerformanceIndicator` en `Link`):

```bash
curl -s 'http://localhost:1026/ngsi-ld/v1/entities/urn:ngsi-ld:KeyPerformanceIndicator:seville-house:sri?attrs=kpiValue,calculationPeriod' \
  -H 'Link: <https://raw.githubusercontent.com/smart-data-models/dataModel.KeyPerformanceIndicator/master/context.jsonld>; rel="http://www.w3.org/ns/json-ld#context"; type="application/ld+json"' \
  -H 'Accept: application/json'
```

```json
{"id":"urn:ngsi-ld:KeyPerformanceIndicator:seville-house:sri","type":"KeyPerformanceIndicator","calculationPeriod":{"type":"Property","value":{"from":"2026-11-28","to":"2026-12-05"}},"kpiValue":{"type":"Property","value":9.69290482}}
```

Es la **estimación del SRI** de esos 7 días (D-47), no un certificado; `estimateStatus`, `coverage` y `services` (con `usesSimulatedData` por servicio) van en la misma entidad con el contexto propio.

**Lo que enseñó la prueba.** El `@context` propio declaraba `refBuilding`, `refZone` y `servedZones` con `"@type": "@id"`, y Orion-LD rechazaba esas entidades (`BadRequestData`) dentro de un `207` que parecía un éxito. Se quitó el `@type` (en NGSI-LD el tipo lo da la propia `Relationship`) y el exportador trata un `207` con errores como un fallo.

## 6. La red de demo y su visor (#249, #250, D-127)

El apartado 5 enseña un edificio. La red de demo enseña para qué sirve el estándar: varios edificios, cada uno con su sistema, publican en el mismo broker, y un sistema que no sabe nada de ellos los lee todos.

**Cómo se monta.** `docker compose --profile red up -d` (perfil `red` del Compose de despliegue; los pasos, en el [manual de despliegue](despliegue.md#21-red-de-demo-ngsi-ld-opcional)):

| Pieza | Qué hace |
|---|---|
| `red-seed` | Rellena en `sri_sim` los últimos 7 días de cada edificio, para que tengan estimación del SRI desde el principio |
| Por edificio: `red-mosquitto-N`, `red-sim-N`, `red-ingest-N` | Su sistema: el simulador habla los protocolos nativos y la ingesta los traduce al modelo canónico y los guarda en `sri_sim` |
| Por edificio: `red-ngsi-N` | Su exportador, con su fichero en `config/ngsi-ld/red/`: publica su edificio en el broker común |
| `orion-ld`, `orion-mongo`, `orion-troe` | El broker común y su histórico (TRoE, D-128) |
| `red-visor` | El sistema aparte que lee la red |

Los edificios son `sim-building-2` (Sevilla) y `sim-building-3` (un piso en Madrid). La vivienda no entra: sus datos de ahora caerían en el periodo de la campaña simulada de la demo.

**Lo que ve un sistema externo.** Las entidades de cada edificio llevan su id delante (`urn:ngsi-ld:Device:sim-building-3:living_room_environment`), así que conviven en el broker sin pisarse. Una consulta por tipo trae las de toda la red:

```bash
# Los edificios
curl -s -G http://127.0.0.1:1026/ngsi-ld/v1/entities -d type=Building -d options=keyValues \
  -H 'Link: <https://raw.githubusercontent.com/smart-data-models/dataModel.Building/master/context.jsonld>; rel="http://www.w3.org/ns/json-ld#context"; type="application/ld+json"'

# Sus equipos, con el último valor de cada métrica
curl -s -G http://127.0.0.1:1026/ngsi-ld/v1/entities -d type=Device -d limit=1000 \
  -H 'Link: <https://raw.githubusercontent.com/smart-data-models/dataModel.Device/master/context.jsonld>; rel="http://www.w3.org/ns/json-ld#context"; type="application/ld+json"'
```

Todo sale `simulated` (la red escribe en `sri_sim`, #248), las estimaciones son las entidades `…:sri:sim` y la ocupación no sale.

**El histórico** (#254, D-128). Orion-LD guarda cada cambio en su propia base (`orion-troe`) y lo sirve con la API temporal NGSI-LD. Por ejemplo, los valores de los equipos de la última hora:

```bash
curl -s -G http://127.0.0.1:1026/ngsi-ld/v1/temporal/entities -d type=Device \
  -d timerel=after -d timeAt=$(date -u -d '-1 hour' +%Y-%m-%dT%H:%M:%SZ) \
  -H 'Link: <https://raw.githubusercontent.com/smart-data-models/dataModel.Device/master/context.jsonld>; rel="http://www.w3.org/ns/json-ld#context"; type="application/ld+json"'
```

Cada atributo llega como la lista de sus valores, cada uno con su `observedAt`. El histórico empieza cuando arranca el broker: la semilla de 7 días va a `sri_sim`, no al broker.

**El visor** (`packages/ngsi-ld-viewer`, <http://127.0.0.1:8090>) hace esas tres consultas (`Building`, `Device` y `KeyPerformanceIndicator`) y enseña cada edificio con su estimación del SRI y el último valor de sus equipos. Con la consulta temporal dibuja además, bajo cada valor, su evolución de las últimas horas (`HISTORY_HOURS`, 6 por defecto); si la API temporal no responde, lo dice y sigue con el último valor. En `/api/red` da lo mismo en JSON.
- No declara ni importa ningún paquete del sistema; un test lo comprueba. Lo que sabe lo saca del broker: los Smart Data Models por su contexto, y los atributos propios (`origin`, `installationType`, `refZone`…) por su nombre corto, porque sin el contexto propio llegan con su IRI completo.
- Es la prueba de que la interoperabilidad no depende de conocer el sistema.

**Lo que haría falta para una red real.**
- Un broker accesible y protegido, con HTTPS y control de acceso (en FIWARE, Keycloak y un proxy de permisos). El de la demo solo escucha en `127.0.0.1` y no pide credenciales.
- Ids únicos entre organizaciones: un prefijo por organización, o un *tenant* NGSI-LD para cada una.
- Una política de retención del histórico del broker: `orion-troe` crece mientras la red esté en marcha.
- Publicar el `@context` propio en una URL estable, para que los clientes reciban nombres cortos.

La CI levanta la red en cada cambio y comprueba lo que vería un sistema externo: los dos edificios con su estimación, sus equipos con el último valor, que cambia, todo simulado y sin la ocupación, y la API temporal con varios valores de un equipo. Comprueba también que el visor los lee y dibuja su evolución, y que nada llega a `sri_real`.

## Fuentes

- FIWARE, catálogo de componentes: <https://github.com/FIWARE/Catalogue>
- FIWARE Academy, Orion-LD: <https://fiware-academy.readthedocs.io/en/latest/core/orion-ld.html>
- FIWARE, tutorial NGSI-LD de series temporales: <https://ngsi-ld-tutorials.readthedocs.io/en/latest/time-series-data.html>
- Orion-LD, TRoE y la API temporal: <https://github.com/FIWARE/context.Orion-LD/blob/develop/doc/manuals-ld/troe.md>
- Mintaka, archivado en mayo de 2026: <https://github.com/FIWARE/mintaka>
- FIWARE, tutoriales NGSI-LD (versiones de Orion-LD y MongoDB usadas en el perfil): <https://github.com/FIWARE/tutorials.Getting-Started/tree/NGSI-LD>
- FIWARE, proyecto Enershare: <https://www.fiware.org/project/enershare.html>
- Smart Data Models: <https://smartdatamodels.org> y los repositorios enlazados en el apartado 1

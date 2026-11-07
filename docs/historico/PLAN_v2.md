# Plan de proyecto para Claude Code — TFM: Evaluación automatizada del SRI mediante monitorización IoT ambiental y energética

> Documento de arranque para una sesión de Claude Code. Léelo entero antes de escribir código.
> Guárdalo en la raíz del repositorio como `PLAN.md` y crea un `CLAUDE.md` corto que lo referencie (ver sección 13).
>
> **Versión 2 (31/10/2026).** Cambios respecto a la v1: marco general independiente del edificio, capa genérica de conexión con adaptadores configurables, modelo de datos canónico, catálogo completo de los 54 servicios como datos, monitorización ambiental y energética tratadas como una sola, y prueba de generalidad con un segundo edificio simulado. El alcance de la **inferencia** sigue siendo de 8 servicios. Resumen de cambios en la sección 16.

---

## 1. Contexto

- **Autor:** estudiante del Máster Universitario en Sistemas Inteligentes en Energía y Transporte (Universidad de Sevilla, Escuela Politécnica Superior). Desarrollador full stack (TypeScript, React, Vue/Nuxt, Node). Trabaja a tiempo completo: el proyecto avanza en fines de semana.
- **Entrega del TFM:** febrero de 2027.
- **Caso de uso:** su vivienda en Sevilla, con sensores Zigbee e instalación fotovoltaica con inversor Huawei SUN2000.
- **Principio de diseño:** **lo general cubre todo lo que se pueda; la implementación del caso de uso solo configura lo que existe en la vivienda.** El software no debe saber nada específico de esta vivienda: la vivienda es un fichero de configuración.
- **Restricción práctica:** hardware comercial, sin firmware propio. Implementación sencilla y con pocas piezas.

### Qué es el SRI (lo mínimo para entender el código)

El *Smart Readiness Indicator* es un indicador europeo que puntúa la capacidad de un edificio para usar tecnología inteligente. Se evalúa **servicio a servicio** (54 servicios en 9 dominios en el método B; p. ej. «control de la iluminación por ocupación»). Cada servicio tiene **niveles de funcionalidad** (0 = manual, más alto = más automático). Los niveles se convierten en puntuaciones por 7 criterios de impacto, se agregan por dominio y se obtiene un porcentaje y una clase.

Hoy el SRI lo calcula una persona inspeccionando el edificio. **El TFM propone deducir el nivel de cada servicio a partir de datos medidos**, observando el comportamiento real de las instalaciones, ambiental y energético.

---

## 2. Objetivo del software

Construir un sistema que:

1. **Se conecte a cualquier instalación** mediante adaptadores configurables por protocolo (MQTT/Zigbee2MQTT, Modbus TCP, HTTP/REST; BACnet documentado como interfaz), y traduzca sus datos a un **modelo canónico común**.
2. **Describa el edificio como datos:** zonas, instalaciones y puntos de medida en un fichero de perfil.
3. **Determine automáticamente qué servicios del catálogo de 54 son aplicables** a ese edificio y cuáles se pueden inferir por medición, cuáles solo parcialmente y cuáles son declarativos.
4. **Almacene** las mediciones con histórico.
5. **Infiera el nivel de funcionalidad** de los servicios con regla implementada (8 en esta versión), con confianza y evidencia por servicio.
6. **Calcule una puntuación SRI** (inferidos + declarativos por cuestionario).
7. **Lo muestre en una web sencilla.**
8. **Se pueda desarrollar y probar entero con datos simulados**, incluido un segundo edificio simulado con instalaciones distintas para demostrar la generalidad.

---

## 3. Alcance

### 3.1 Marco general (datos y estructura, para cualquier edificio)

- **Catálogo completo de los 54 servicios** (método B, Verbeke et al., 2020, tabla 72) en `catalogo.json`: dominio, código, nombre, niveles, puntuaciones de impacto y clase de medibilidad (I = inferible, P = parcial, D = declarativo, N = no aplica en general), con el **motivo** de cada N (`constructivo` o `instalacion_atipica`).
- **Criterio de extracción:** solo se trabajan servicios de control y gestión de instalaciones e indicadores energéticos. **Nada de carácter constructivo** (transmitancias, aislamiento, estanqueidad, puentes térmicos, orientación): no deja huella en una monitorización y no tiene sentido en este tipo de aplicación. Los servicios que dependen de una solución constructiva (H-1b y C-1b, sistemas termoactivos o TABS) se marcan N con motivo `constructivo` y el motor nunca los evalúa.
- **Catálogo de tipos de instalación** en `instalaciones.json`, con las variables que cada una puede aportar y los servicios que informa:

| Tipo de instalación | Variables típicas | Dominios SRI que informa |
|---|---|---|
| `environment_sensor` | temperatura, humedad, CO₂, iluminancia, ocupación, contacto de ventana | calefacción, refrigeración, ventilación, iluminación, envolvente dinámica |
| `heating_emitter` / `split_ac` | estado, consigna, potencia | calefacción, refrigeración, control |
| `heat_pump` (aerotermia) | potencia eléctrica, impulsión, retorno, modo, arranques | calefacción, refrigeración, ACS, flexibilidad |
| `dhw_heater` (termo, aerotermo ACS) | potencia, temperatura del depósito | ACS |
| `ventilation_unit` | estado, caudal o velocidad, potencia | ventilación |
| `lighting_circuit` | estado, potencia | iluminación |
| `pv_inverter` | generación, red (importación/exportación), consumo | electricidad |
| `battery` | estado de carga, potencia de carga/descarga | electricidad |
| `ev_charger` | potencia, energía por sesión, estado | recarga de vehículo eléctrico |
| `circuit_meter` (pinza o enchufe con medida) | potencia, energía | electricidad, informe de consumo |
| `grid_tariff` (señal externa, p. ej. PVPC) | precio horario | flexibilidad e interacción con la red |

### 3.2 Caso de uso (lo que se infiere en esta versión): 8 servicios

| Código | Servicio | Qué se deduce | Capacidades necesarias |
|---|---|---|---|
| H-1a | Control de emisión de calor | ¿Cada estancia mantiene su propia temperatura o van a la par? | `temperature` por zona interior |
| MC-3 | Gestión horaria de la climatización | ¿El clima sigue un horario repetido o se usa a mano? | `temperature` por zona (+ potencia del equipo si existe) |
| V-1a | Control del caudal de aire | ¿El CO₂ se mantiene acotado con ocupación? | `co2` + `occupancy` |
| L-1a | Iluminación por ocupación | ¿La luz se apaga sola tras la ausencia? | `occupancy` + `illuminance` |
| L-2 | Regulación por luz natural | ¿La luz artificial baja con luz natural? | `illuminance` + `pv_power` (indicador de luz natural) |
| DE-2 | Ventana combinada con climatización | ¿El clima se detiene al abrir la ventana? | `contact` + `temperature` |
| E-3 | Almacenamiento de electricidad | ¿Hay batería y cómo se gestiona? | `battery_soc`, `battery_power` |
| E-4 | Optimización del autoconsumo | ¿Las cargas se desplazan a las horas de sol? | `pv_power`, `grid_power`, `load_power` (+ potencia de circuito) |

Las reglas declaran **capacidades** (tipo de instalación + métrica + ámbito), **nunca nombres de dispositivo**. Así la misma regla funciona en cualquier edificio que tenga esas capacidades.

**Fuera de alcance (siempre):** cualquier indicador constructivo del edificio.

**Fuera de alcance de esta versión:** reglas para el resto de servicios (quedan como «aplicable, sin regla» o declarativos), BACnet real (solo la interfaz del adaptador), Datadis, machine learning, certificación oficial, multiusuario y autenticación compleja.

---

## 4. Hardware (solo para la fase 6)

| Pieza | Cantidad | Uso |
|---|---|---|
| Receptor Zigbee USB Sonoff ZBDongle-E | 1 | Coordinador para Zigbee2MQTT |
| Sonoff SNZB-02D (temperatura/humedad) | 3 | Salón, dormitorio, exterior |
| Aqara Motion Sensor P1 (movimiento + luz) | 2 | Salón, dormitorio |
| Sensor CO₂ HEIMAN HS3AQ (variante Zigbee) | 1 | Salón |
| Sonoff SNZB-04P (contacto de ventana) | 1 | Ventana del salón |
| Sonoff S60ZBTPF (enchufe con medición) | 1 (opcional) | Escenarios y consumo de un circuito |
| Inversor Huawei SUN2000 | existente | Modbus TCP (lo activa el instalador) |

---

## 5. Arquitectura

### 5.1 Dónde corre todo: el ordenador habitual del autor

**Decisión tomada:** no se compra ningún equipo adicional. Todo corre en el ordenador habitual del autor con Docker.

- **Fases 0–5 (desarrollo):** todo con datos simulados; el ordenador se enciende y apaga con normalidad.
- **Campaña de medición (fase 8, 4–6 semanas):** el ordenador se deja encendido sin suspensión, con los contenedores en marcha.
- **Requisitos:** suspensión desactivada, arranque automático de Docker y de los contenedores (`restart: unless-stopped`) y detección de huecos.
- **El inversor Huawei guarda su propio histórico en FusionSolar:** sirve de respaldo para E-3 y E-4.

### 5.2 Capas

| Capa | Qué hace | Paquete |
|---|---|---|
| Dispositivos | Sensores Zigbee, inversor, equipos (o el simulador) | — |
| Conexión | **Adaptadores** por protocolo que leen datos nativos y emiten lecturas canónicas | `connectors` |
| Mensajería | Mosquitto; topics canónicos | infra |
| Almacenamiento | Collector → base de datos de series temporales | `collector` |
| Plataforma | OpenRemote (visualización en vivo, assets) | infra |
| Evaluación | Aplicabilidad, dataset, KPIs, reglas, cálculo, comparación | `engine` |
| Presentación | API y web | `engine/api`, `web` |

### 5.3 Flujo de datos

```
Zigbee2MQTT ──(zigbee2mqtt/#)──▶ adaptador mqtt-z2m ──┐
Inversor ─────(Modbus TCP)─────▶ adaptador modbus-tcp ─┼──▶ topics canónicos ──▶ Mosquitto ──▶ Collector ──▶ BD
API externa ──(HTTP)───────────▶ adaptador http-poll ──┘   sri/{building}/{zone}/{installation}/{metric}      │
                                                                         └──▶ OpenRemote (agente MQTT)        │
                                     Perfil del edificio (YAML) ──▶ Motor SRI (DataSource) ◀───────────────────┘
                                                                        │
                                                                        ▼
                                                               API del motor ──▶ Web
```

### 5.4 Principios clave

1. **El simulador habla los protocolos nativos**, no el formato canónico: publica como Zigbee2MQTT, expone un servidor Modbus TCP con los registros del inversor y una API HTTP. Así los adaptadores se prueban de verdad. Cuando llega el hardware, se apaga el simulador y nada más cambia.
2. **Añadir una instalación nueva = editar configuración**, no código: una entrada en el perfil del edificio y, si el protocolo ya existe, un mapeo de campos o registros.
3. **El motor solo conoce el modelo canónico y las capacidades.**

---

## 6. Stack

- **Lenguaje:** TypeScript (estricto) en todo el código propio.
- **Runtime:** Node.js 22.
- **Monorepo:** pnpm workspaces.
- **Broker:** Mosquitto (Docker).
- **Base de datos del collector:** PostgreSQL + TimescaleDB (Docker); alternativa SQLite. Decidir en la fase 0.
- **Plataforma IoT:** OpenRemote (Docker).
- **Modbus:** `modbus-serial` (cliente) y un servidor Modbus TCP simulado en el simulador.
- **Configuración:** YAML validado con zod.
- **Validación de datos:** zod.
- **Tests:** Vitest.
- **Web:** Vue 3 + Vite o React + Vite (elegir en la fase 0). Gráficas con ECharts o Chart.js.
- **API del motor:** Fastify o Express, pocas rutas.
- **Logs:** pino.

---

## 7. Estructura del repositorio

```
tfm-sri/
├─ PLAN.md
├─ CLAUDE.md
├─ docker-compose.dev.yml          mosquitto + db (+ openremote opcional)
├─ infra/
│  ├─ mosquitto/mosquitto.conf
│  └─ zigbee2mqtt/configuration.yaml   (fase 6)
├─ config/
│  ├─ catalogo.json                54 servicios SRI (datos)
│  ├─ instalaciones.json           tipos de instalación → métricas → servicios
│  ├─ umbrales.yaml                umbrales de las reglas
│  └─ edificios/
│     ├─ vivienda-sevilla.yaml     perfil del caso de uso
│     └─ edificio-sim-2.yaml       segundo edificio simulado (prueba de generalidad)
├─ packages/
│  ├─ shared/        modelo canónico, esquemas zod, carga de configuración
│  ├─ connectors/    núcleo de adaptadores + mqtt-z2m, modbus-tcp, http-poll; interfaz bacnet
│  ├─ simulator/     edificios simulados en protocolos nativos
│  ├─ collector/     topics canónicos → base de datos
│  ├─ engine/        aplicabilidad, dataset, KPIs, reglas, cálculo, comparación, API, CLI
│  └─ web/           web de resultados
└─ docs/
   ├─ escenarios.csv             diario de escenarios (verdad conocida)
   └─ decisiones.md              registro de decisiones de diseño
```

---

## 8. Modelo de datos y contratos

### 8.1 Modelo canónico

```ts
type InstallationType =
  | 'environment_sensor' | 'heating_emitter' | 'split_ac' | 'heat_pump' | 'dhw_heater'
  | 'ventilation_unit' | 'lighting_circuit' | 'pv_inverter' | 'battery' | 'ev_charger'
  | 'circuit_meter' | 'grid_tariff';

type Metric =
  | 'temperature' | 'humidity' | 'co2' | 'illuminance' | 'occupancy' | 'contact'
  | 'power' | 'energy' | 'state' | 'setpoint' | 'supply_temp' | 'return_temp' | 'mode'
  | 'pv_power' | 'grid_power' | 'load_power' | 'battery_soc' | 'battery_power' | 'price';

interface Reading {
  ts: string;                // ISO UTC; si el origen no trae marca, la pone el adaptador
  building: string;          // 'vivienda-sevilla'
  zone: string;              // 'salon' | '*' para todo el edificio
  installation: string;      // id del perfil, p. ej. 'inversor'
  installationType: InstallationType;
  metric: Metric;
  value: number;             // booleanos como 0/1
  unit: string;              // '°C', 'ppm', 'lx', 'W', '%', '€/kWh'...
  quality?: 'ok' | 'suspect';
}
```

Topic canónico: `sri/{building}/{zone}/{installation}/{metric}` con el `Reading` como payload.

### 8.2 Perfil del edificio (ejemplo resumido)

```yaml
building: vivienda-sevilla
timezone: Europe/Madrid
zones:
  - { id: salon, kind: interior }
  - { id: dormitorio, kind: interior }
  - { id: exterior, kind: exterior }
installations:
  - id: salon_ambiente
    type: environment_sensor
    zone: salon
    connector: mqtt-z2m
    source: { devices: [salon_temp, salon_motion, salon_co2, salon_window] }
  - id: inversor
    type: pv_inverter
    zone: '*'
    connector: modbus-tcp
    source: { host: 192.168.1.50, port: 502, unitId: 1, map: huawei-sun2000 }
  - id: bateria
    type: battery
    zone: '*'
    connector: modbus-tcp
    source: { ref: inversor, map: huawei-sun2000-battery }
declarative:                       # respuestas del cuestionario para servicios D
  DHW-1a: 0
```

Los mapeos de campos y registros (`huawei-sun2000`, modelos de Zigbee2MQTT) viven en `packages/connectors/maps/` como datos.

### 8.3 Contrato de un adaptador

```ts
interface Connector {
  type: 'mqtt-z2m' | 'modbus-tcp' | 'http-poll' | 'bacnet';
  start(installations: InstallationConfig[], emit: (r: Reading) => void): Promise<void>;
  stop(): Promise<void>;
  health(): ConnectorHealth;      // último dato, errores, huecos
}
```

- **mqtt-z2m:** se suscribe a `zigbee2mqtt/{device}` y traduce campos con el mapa del modelo.
- **modbus-tcp:** sondea registros cada N s según el mapa (dirección, tipo, escala, unidad).
- **http-poll:** consulta una URL cada N s y extrae valores con rutas JSON. Caso real opcional: precio PVPC de la API pública de REE.
- **bacnet:** solo la interfaz y su documentación (sin implementación) en esta versión.

### 8.4 Formatos nativos que imita el simulador (Zigbee2MQTT)

| Topic | Payload (JSON) |
|---|---|
| `zigbee2mqtt/salon_temp` | `{ "temperature": 21.4, "humidity": 52.1, "battery": 98, "linkquality": 120 }` |
| `zigbee2mqtt/salon_motion` | `{ "occupancy": true, "illuminance": 184, "battery": 100 }` |
| `zigbee2mqtt/salon_co2` | `{ "co2": 712, "temperature": 21.6, "humidity": 50 }` |
| `zigbee2mqtt/salon_window` | `{ "contact": true, "battery": 100 }` (`true` = cerrada) |
| `zigbee2mqtt/salon_plug` | `{ "state": "ON", "power": 850.2, "energy": 12.4 }` |

Notas:
- Los sensores Zigbee **no envían a intervalo fijo**: el simulador debe imitarlo.
- `grid_power` negativo = exportación a red.
- **Verificar los nombres exactos de campos y registros** contra la documentación de Zigbee2MQTT y del inversor en la fase 6 y ajustar los mapas.

### 8.5 Tablas (collector)

```
points(
  id           serial primary key,
  building     text, zone text, installation text,
  installation_type text, metric text, unit text,
  unique(building, zone, installation, metric)
)
measurements(
  ts        timestamptz,
  point_id  int references points(id),
  value     double precision,
  quality   text
)
```
Hypertable de TimescaleDB por `ts` si se usa TimescaleDB.

### 8.6 Diario de escenarios (verdad conocida)

`docs/escenarios.csv`:
```
desde;hasta;edificio;zona;servicio;nivel_esperado;descripcion
2026-11-28;2026-12-11;vivienda-sevilla;*;*;base;Vivienda tal como está
2026-12-12;2026-12-25;vivienda-sevilla;salon;MC-3;1;Horario programado en el split
2026-12-12;2026-12-25;vivienda-sevilla;dormitorio;L-1a;2;Luz que se apaga sola sin presencia
2026-12-12;2026-12-25;vivienda-sevilla;*;E-4;1;Aparato programado con el enchufe en horas de sol
2026-12-26;2027-01-08;vivienda-sevilla;*;H-1a;2;Consignas distintas por estancia
```
El simulador usa el mismo formato.

---

## 9. El motor SRI

### 9.1 Módulos

| Módulo | Responsabilidad |
|---|---|
| `applicability` | Con el perfil del edificio, `catalogo.json` e `instalaciones.json`, clasifica los 54 servicios: inferible con regla, inferible sin regla aún, parcial, declarativo, no aplica |
| `datasource` | `DataSource.getSeries(point, from, to)` y búsqueda por capacidad; `CollectorSource` y `OpenRemoteSource` |
| `dataset` | Remuestreo a 5 min, huecos, zona horaria, segmentación por día/semana/franja |
| `kpi` | Funciones puras sobre series. 100 % testeadas |
| `rules` | Una regla por servicio: KPIs → `{ nivel, confianza, evidencia }` |
| `scoring` | Niveles (inferidos + declarativos) → puntuación SRI |
| `compare` | Inferencia frente al diario de escenarios |
| `api` | Expone resultados a la web |
| `cli` | `sri applicability`, `sri infer`, `sri compare` (todos con `--building`) |

### 9.2 Contrato de una regla

```ts
type Confidence = 'alta' | 'media' | 'baja';

interface Capability {
  installationType: InstallationType | InstallationType[];
  metric: Metric;
  scope: 'zone' | 'building';
  optional?: boolean;
}

interface Evidence {
  kpi: string;
  value: number;
  from: string; to: string;
  series: PointRef[];
  explanation: string;          // en castellano
}

interface RuleResult {
  serviceId: ServiceId;
  zone: string | '*';
  level: number | 'desconocido';
  confidence: Confidence;
  evidence: Evidence[];
}

interface ServiceRule {
  serviceId: ServiceId;
  requires: Capability[];
  evaluate(ds: Dataset, window: { from: Date; to: Date }): RuleResult[];
}
```

Si al edificio le falta una capacidad obligatoria, la regla no se ejecuta y el servicio aparece como «no evaluable por falta de datos», indicando qué faltaría instalar.

### 9.3 Reglas iniciales (umbrales en `config/umbrales.yaml`)

Los umbrales son **orientativos**: se ajustan con los primeros días de datos y se congelan antes de la ventana de evaluación.

- **H-1a – Control de emisión de calor.** KPIs: diferencia media de temperatura entre zonas interiores en horas de uso; correlación entre zonas; desviación estándar por zona. Regla: medias distintas (> 1,5 °C) y estables → control por estancia; muy correlacionadas y sin diferencia → central; siguen a la exterior → sin control.
- **MC-3 – Gestión horaria.** KPIs: arranques (subidas rápidas desacopladas de la exterior, o encendidos si hay potencia del equipo); dispersión de la hora de arranque en laborables. Regla: misma hora (± 20 min) en ≥ 70 % de días → programado; irregular → manual.
- **V-1a – Control del caudal de aire.** KPIs: CO₂ máximo y percentil 95 con ocupación; pendiente en periodos ocupados; tiempo > 1000 ppm. Regla: acotado con ocupación prolongada → por demanda; crece sostenido → sin control o caudal fijo.
- **L-1a – Iluminación por ocupación.** KPIs: minutos hasta caída de iluminancia tras fin de ocupación nocturna; % de ausencias con luz > 30 min. Regla: mediana < 10 min → automático; frecuente luz en vacío → manual; pocos eventos → desconocido.
- **L-2 – Regulación por luz natural.** KPIs: relación entre iluminancia interior ocupada y `pv_power`, separando la contribución artificial. Regla: la artificial baja con luz natural alta → regulación; sin relación → manual.
- **DE-2 – Ventana combinada con clima.** KPIs: cambio de tendencia de temperatura/potencia tras abrir con clima activo. Regla: el clima deja de actuar en minutos → combinado; si no → no.
- **E-3 – Almacenamiento.** KPIs: existencia de `battery_soc`; carga con excedente y descarga sin sol. Regla: sin batería → 0; patrón carga-sol/descarga-noche → control básico.
- **E-4 – Autoconsumo.** KPIs: tasa de autoconsumo; fracción del consumo desplazable en horas solares frente a la línea base. Regla: desplazamiento significativo → optimización; sin cambio → ninguna.

### 9.4 Cálculo SRI

- Puntuaciones de impacto y ponderaciones cargadas desde `catalogo.json` (datos, no código).
- Primera versión: puntuación de servicio = nivel / nivel máximo; SRI parcial = media ponderada de los servicios evaluados (inferidos + declarativos). Preparado para sustituir por las ponderaciones oficiales cuando se cargue la hoja oficial.
- El resultado indica siempre la **cobertura**: cuántos servicios aplicables se infirieron, cuántos se declararon y cuántos quedaron sin evaluar.
- Dos versiones: «vivienda tal como estaba» y «con la plataforma instalada» (efecto observador).

### 9.5 Comparación con escenarios

Para cada servicio, zona y semana: nivel inferido frente a esperado. Métricas: aciertos (%), matriz de confusión, semana de estabilización.

---

## 10. El simulador

Objetivo: generar datos realistas **con verdad conocida**, **en los protocolos nativos**, para cualquier perfil de edificio.

### 10.1 Edificio 1: la vivienda

- Zonas: `salon`, `dormitorio`, `exterior`.
- **Exterior:** temperatura sinusoidal diaria (invierno sevillano: mínima ~6 °C, máxima ~17 °C) + ruido.
- **Interior:** modelo térmico de primer orden por zona: `dT/dt = (T_ext - T)/τ + aporte_clima`; termostato con consigna, histéresis y horario según escenario.
- **Ocupación:** horarios plausibles con aleatoriedad.
- **Luz:** natural según hora y radiación (correlacionada con la FV simulada); artificial con ocupación de noche y apagado según escenario.
- **CO₂:** balance simple: sube con ocupantes, baja con ventilación según escenario; base 420 ppm.
- **Ventana:** aperturas ocasionales; el clima se para o no según escenario.
- **Inversor:** FV con curva diaria y días nublados; batería opcional. Expuesto como **servidor Modbus TCP** con el mapa de registros del SUN2000.

### 10.2 Edificio 2: prueba de generalidad

Un edificio ficticio con instalaciones que la vivienda no tiene, para demostrar que el sistema se adapta solo con configuración:
- **Bomba de calor (aerotermia)** con potencia, impulsión, retorno y modo, expuesta por **HTTP** (adaptador `http-poll`).
- **Termo de ACS** y **cargador de vehículo eléctrico** con potencia, por Modbus TCP o MQTT.
- Sin reglas nuevas obligatorias: basta con que `sri applicability` clasifique bien sus servicios y que las reglas existentes (H-1a, MC-3, E-4) funcionen sobre sus capacidades.

### 10.3 Escenarios y modos

- Perfiles: `casa_basica`, `casa_smart`, `diario` (lee `docs/escenarios.csv`).
- **Tiempo real:** publica y expone los protocolos al ritmo real.
- **Acelerado / backfill:** genera semanas de datos en segundos y los escribe en canónico directamente en la base de datos (para probar el motor).
- Semilla aleatoria configurable.

---

## 11. La web

Una sola página con secciones:

1. **Resumen:** SRI parcial (%), cobertura y niveles de los servicios evaluados con su confianza.
2. **Edificio:** zonas, instalaciones y la clasificación de los 54 servicios (inferible, parcial, declarativo, no aplica, falta de datos).
3. **Servicio:** explicación en castellano y gráfica de evidencia.
4. **Escenarios:** inferido frente a esperado por semana; aciertos.
5. **Datos:** estado de adaptadores y puntos (último dato, errores, huecos).

Selector de edificio (vivienda / edificio simulado 2). Sin login.

---

## 12. Fases

Cada fase termina con criterios de aceptación verificables.

### Fase 0 — Arranque (1 sesión)
- Monorepo, `CLAUDE.md`, `docs/decisiones.md`; decidir Vue o React y TimescaleDB o SQLite.
- `docker-compose.dev.yml` con Mosquitto y la base de datos.
- **Aceptación:** `docker compose up` levanta todo; `pnpm test` pasa.

### Fase 1 — Modelo canónico, configuración y simulador básico
- `shared`: modelo canónico, esquemas zod, carga y validación de perfiles, `catalogo.json` (54 servicios) e `instalaciones.json`.
- `simulator`: edificio 1 en tiempo real (`casa_basica`), con Zigbee2MQTT simulado y servidor Modbus TCP del inversor.
- **Aceptación:** los perfiles y catálogos validan; `mosquitto_sub -t 'zigbee2mqtt/#'` muestra mensajes válidos; un cliente Modbus lee los registros del inversor simulado.

### Fase 2 — Adaptadores y collector
- `connectors`: núcleo, `mqtt-z2m` y `modbus-tcp`, con mapas como datos.
- `collector`: topics canónicos → `points` + `measurements`; backfill del simulador.
- **Aceptación:** con el perfil de la vivienda, todas las instalaciones llegan a la base de datos en canónico; backfill de 6 semanas sin huecos inesperados.

### Fase 3 — Motor: aplicabilidad, dataset y KPIs
- `applicability`, `datasource` por capacidad, `dataset`, KPIs.
- **Aceptación:** `sri applicability --building vivienda-sevilla` clasifica los 54 servicios; cobertura de `kpi` ≥ 90 %; los KPIs distinguen `casa_basica` de `casa_smart`.

### Fase 4 — Motor: reglas, cálculo y comparación
- Las 8 reglas con capacidades, umbrales en configuración, `scoring` con cobertura, `compare`, CLI.
- **Aceptación:** nivel correcto en ≥ 7 de 8 servicios con `casa_basica` y `casa_smart`; con `diario`, cambios detectados en la semana correcta.

### Fase 4b — Prueba de generalidad (recortable)
- Adaptador `http-poll`; edificio simulado 2 (bomba de calor, ACS, cargador de VE).
- **Aceptación:** el edificio 2 se incorpora **sin tocar código del motor**, solo con su perfil y mapas; `sri applicability` lo clasifica y las reglas compatibles se ejecutan.

### Fase 5 — API y web
- API y web con las cinco secciones.
- **Aceptación:** del resumen a la evidencia de cada servicio; selector de edificio funcional.

### Fase 6 — Hardware real
- Zigbee2MQTT en el `docker-compose`; emparejar sensores con los nombres del perfil; ajustar mapas a los campos reales.
- Activar el adaptador `modbus-tcp` contra el inversor real.
- **Aceptación:** 48 h de datos reales sin huecos > 30 min; el motor se ejecuta sobre ellos sin errores.

### Fase 7 — OpenRemote
- Assets (Vivienda → zonas, instalaciones, Evaluación SRI) suscritos a los topics canónicos; panel en Insights.
- **Aceptación:** datos en vivo en OpenRemote; resultado del motor escrito en el asset Evaluación SRI.

### Fase 8 — Campaña y resultados
- Línea base 2 semanas, escenario 1 (2 semanas), escenario 2 (2 semanas), anotado en `docs/escenarios.csv`.
- **Aceptación:** tabla de aciertos por servicio y semana, gráfica de estabilidad y tabla de cobertura.

### Calendario orientativo (fines de semana)

| Fin de semana | Fases |
|---|---|
| 1 (31 oct) | Fases 0 y 1; comprar el hardware; pedir al instalador el Modbus TCP |
| 2 (7 nov) | Fase 2 |
| 3 (14 nov) | Fase 6 (llega el hardware); el motor sigue con el simulador |
| 4 (21 nov) | Fase 3; ajustar umbrales con los primeros datos reales |
| 5 (28 nov) | Fase 4; congelar reglas v1; **empieza la campaña** |
| 6 (5–8 dic, puente) | Fase 5 y fase 4b |
| 7 (12 dic) | Fase 7; activar escenario 1 |
| 9 (26 dic) | Activar escenario 2 |
| 11 (9 ene) | Fin de la campaña; `sri compare` y resultados |
| 8–15 | Redacción de la memoria hasta la entrega de febrero |

Si algo se retrasa, la fase 4b se recorta antes que nada y la campaña empieza una semana después.

---

## 13. Instrucciones para Claude Code

Contenido sugerido para `CLAUDE.md`:

```
# TFM SRI — instrucciones
- Lee PLAN.md antes de cualquier tarea. Trabaja por fases (§12); al terminar una, comprueba sus criterios y propón un commit.
- Principio: lo general cubre cualquier edificio; la vivienda es solo configuración (config/edificios/*.yaml).
- El motor nunca usa nombres de dispositivo ni de zona fijos: solo el modelo canónico y capacidades.
- Añadir una instalación o un protocolo ya soportado = configuración y mapas, no código del motor.
- El catálogo de 54 servicios y las ponderaciones son datos (config/), nunca código.
- Hay reglas para 8 servicios; no añadas reglas nuevas sin preguntar. Nada constructivo (transmitancias, aislamiento...) entra en el sistema.
- TypeScript estricto, sin `any`. Esquemas zod para todo dato externo y toda configuración.
- KPIs = funciones puras con tests (Vitest). Umbrales en config/umbrales.yaml.
- El simulador habla protocolos nativos (Zigbee2MQTT, Modbus TCP, HTTP), no el formato canónico.
- Registra cada decisión en docs/decisiones.md con fecha y motivo.
- Prefiere lo simple: si dudas entre dos soluciones, elige la de menos piezas.
- Textos de la web y comentarios en castellano; identificadores en inglés.
```

Forma de trabajar: pedir un plan de la fase antes de escribir código; una fase por sesión como máximo; tests siempre antes de cerrar una fase.

---

## 14. Decisiones abiertas

| Decisión | Opciones | Cuándo |
|---|---|---|
| Duración de la campaña | 4 semanas / 6 semanas | Antes de la fase 8 |
| Base de datos | TimescaleDB / SQLite | Fase 0 |
| Framework web | Vue / React | Fase 0 |
| Formato de los perfiles | YAML / JSON | Fase 1 |
| Lectura del inversor en OpenRemote | Topics canónicos / agente Modbus de OpenRemote | Fase 7 |
| Señal externa real en `http-poll` | Precio PVPC (API pública de REE) / solo simulado | Fase 4b |
| Puntuaciones oficiales SRI | Simplificadas / hoja oficial | Cuando se cargue la hoja oficial |

---

## 15. Riesgos

| Riesgo | Mitigación |
|---|---|
| Sobreingeniería de la capa de conexión | Solo tres adaptadores implementados (mqtt-z2m, modbus-tcp, http-poll); BACnet solo como interfaz; mapas como datos |
| Campos o registros reales distintos a los supuestos | Mapas centralizados en `connectors/maps`; ajustar en la fase 6 |
| El instalador no activa Modbus TCP | Punto de acceso WiFi del inversor; en último caso, E-3/E-4 con datos exportados de FusionSolar |
| Reglas que funcionan en simulación y no en real | Umbrales en configuración; ajustar con los primeros días reales antes de congelar |
| Falta de tiempo | Recortar por este orden: fase 4b, fase 7, partes de la web. El núcleo es simulador + adaptadores + collector + motor |
| El ordenador se apaga o suspende durante la campaña | Suspensión desactivada, reinicio automático, Mosquitto con persistencia, huecos visibles en «Datos» |

---

## 16. Cambios respecto a la v1

| Tema | v1 | v2 |
|---|---|---|
| Enfoque | Software hecho para la vivienda | Marco general; la vivienda es un perfil de configuración |
| Conexión | Simulador y lector del inversor publicando en topics fijos | Capa `connectors` con adaptadores por protocolo y mapas como datos |
| Datos | Tabla por dispositivo y métrica | Modelo canónico (edificio, zona, instalación, tipo, métrica, unidad) + tablas `points`/`measurements` |
| Catálogo | Solo los 8 servicios | Los 54 servicios como datos + tipos de instalación (incluidas aerotermia, ACS, VE, batería, circuitos y señal de red); exclusión explícita de lo constructivo |
| Reglas | Requieren dispositivos concretos | Requieren capacidades; si faltan, se informa qué habría que instalar |
| Motor | Inferencia de 8 servicios | + módulo de aplicabilidad de los 54 y cobertura en el resultado |
| Monitorización | Sensores e inversor tratados aparte | Ambiental y energética como una sola monitorización del edificio |
| Simulador | Publicaba en formato final | Habla protocolos nativos; segundo edificio para probar la generalidad |
| Web | 4 secciones | 5 secciones (nueva «Edificio») y selector de edificio |
| Fases | 0–8 | Fases 1–3 reorganizadas y nueva fase 4b recortable |

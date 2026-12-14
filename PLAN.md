# Plan de proyecto — TFM: Evaluación automatizada del SRI mediante monitorización IoT ambiental y energética

> Documento de arranque para cada sesión de Claude Code. Léelo entero antes de escribir código.
> El porqué de cada decisión está en `docs/decisiones.md` (citadas como D-nn). La compra de hardware, en `docs/compras.md`.
>
> **Versión 3.1 (08/11/2026).** La v3 fusionó la v2 (31/10/2026) con las decisiones D-01 a D-28 de la revisión del 07–08/11/2026 (sección 16). La v3.1 incorpora las decisiones D-44 en adelante, tomadas al redactar la memoria (sección 17). La v2 se conserva en `docs/historico/PLAN_v2.md`.

---

## 1. Contexto

- **Autor:** estudiante del Máster Universitario en Sistemas Inteligentes en Energía y Transporte (Universidad de Sevilla, Escuela Politécnica Superior). Desarrollador full stack (TypeScript, React, Vue/Nuxt, Node). Trabaja a tiempo completo: el proyecto avanza en fines de semana.
- **Entrega del TFM:** febrero de 2027.
- **Caso de uso:** vivienda familiar de tres plantas en Sevilla, con instalación fotovoltaica (inversor Huawei SUN2000-5KTL-L1 con medidor de red, sin batería) y sistema solar térmico de ACS. El autor trabaja en la oficina de la planta 3, donde estará el ordenador que recoge los datos.
- **Principio de diseño:** **lo general cubre todo lo que se pueda; la implementación del caso de uso solo configura lo que existe en la vivienda.** El software no debe saber nada específico de esta vivienda: la vivienda es un fichero de configuración.
- **Restricción práctica:** hardware comercial, sin firmware propio, presupuesto mínimo (unos 100 €). Implementación sencilla y con pocas piezas.
- **Ética:** los sensores de ocupación registran el comportamiento de los convivientes. Hay consentimiento informado y la web y la memoria muestran evidencias agregadas, no horarios personales (D-25).

### Qué es el SRI (lo mínimo para entender el código)

El *Smart Readiness Indicator* es un indicador europeo que puntúa la capacidad de un edificio para usar tecnología inteligente. Se evalúa **servicio a servicio** (54 servicios en 9 dominios en el método B; p. ej. «control de la iluminación por ocupación»). Cada servicio tiene **niveles de funcionalidad** (0 = manual, más alto = más automático). Los niveles se convierten en puntuaciones por 7 criterios de impacto, se agregan por dominio con las ponderaciones de la zona climática y se obtiene un porcentaje y una clase.

Hoy el SRI lo calcula una persona inspeccionando el edificio. **El TFM propone deducir el nivel de cada servicio a partir de datos medidos**, observando el comportamiento real de las instalaciones, ambiental y energético.

**Nivel efectivo frente a nivel instalado (D-16).** El SRI puntúa la capacidad instalada; los datos muestran el comportamiento. El sistema infiere el **nivel de funcionalidad efectivo**: si el split tiene programador pero no se usa, verá nivel 0. Esta distinción es un punto central de la memoria. Además, los niveles altos de varios servicios exigen comunicación con un BACS, que no se ve en los datos: por eso el catálogo guarda, por servicio, el **nivel máximo detectable por datos**.

---

## 2. Objetivo del software

Construir un sistema que:

1. **Se conecte a cualquier instalación** mediante adaptadores configurables por protocolo (MQTT/Zigbee2MQTT, Modbus TCP, HTTP/REST, importación de ficheros; BACnet documentado como interfaz) y traduzca sus datos a un **modelo canónico común**.
2. **Describa el edificio como datos:** zonas, plantas, instalaciones, qué zonas sirve cada equipo y puntos de medida, en un fichero de perfil.
3. **Determine automáticamente qué servicios del catálogo de 54 son aplicables** y cuáles se pueden inferir con los datos disponibles, indicando qué faltaría instalar para los demás.
4. **Almacene** las mediciones con histórico y con su **origen** (medido o simulado) en todo el recorrido.
5. **Infiera el nivel de funcionalidad** de los servicios con regla implementada (8), con confianza (submuestras de días, D-85) y evidencia por servicio.
6. **Calcule una estimación del SRI** con el método oficial (impactos y ponderaciones de la metodología) y la cobertura de servicios evaluados. El resultado se llama siempre **«estimación del SRI»**: no es una puntuación ni un certificado oficial (D-36, D-47).
7. **Lo muestre en una web sencilla** (React).
8. **Se pueda desarrollar y probar entero con datos simulados**, incluido un segundo edificio simulado para demostrar la generalidad, y permita un **modo híbrido** con sensores virtuales identificados junto a los reales (D-28).

---

## 3. Alcance

### 3.1 Marco general (datos y estructura, para cualquier edificio)

- **Catálogo completo de los 54 servicios** (método B, Verbeke et al., 2020, tabla 72) en `config/catalogo.json`: dominio, código, nombre, niveles, **puntuaciones de impacto por criterio**, nivel máximo oficial, **nivel máximo detectable por datos** y clase de medibilidad (I = inferible, P = parcial, D = declarativo, N = no aplica en general), con el **motivo** de cada N (`constructivo` o `instalacion_atipica`). Incluye las **ponderaciones por dominio** de la zona climática Sur de Europa (D-15).
- **Criterio de extracción:** solo servicios de control y gestión de instalaciones e indicadores energéticos. **Nada constructivo** (transmitancias, aislamiento, estanqueidad, puentes térmicos, orientación). H-1b y C-1b (TABS) se marcan N con motivo `constructivo` y el motor nunca los evalúa.
- **Catálogo de tipos de instalación** en `config/instalaciones.json`, con las variables que cada uno aporta y los servicios que informa:

| Tipo de instalación | Variables típicas | Dominios SRI que informa |
|---|---|---|
| `environment_sensor` | temperatura, humedad, CO₂, iluminancia, ocupación, contacto de ventana | calefacción, refrigeración, ventilación, iluminación, envolvente dinámica |
| `heating_emitter` / `split_ac` / `ducted_ac` | estado, consigna, potencia; **zonas que sirve** | calefacción, refrigeración, control |
| `heat_pump` (aerotermia) | potencia eléctrica, impulsión, retorno, modo, arranques | calefacción, refrigeración, ACS, flexibilidad |
| `dhw_heater` (termo, solar térmica) | potencia, temperatura del depósito | ACS |
| `ventilation_unit` | estado, caudal o velocidad, potencia | ventilación |
| `lighting_circuit` | estado, brillo, potencia | iluminación |
| `pv_inverter` | generación, red (importación/exportación), consumo | electricidad |
| `battery` | estado de carga, potencia de carga/descarga | electricidad |
| `ev_charger` | potencia, energía por sesión, estado | recarga de vehículo eléctrico |
| `circuit_meter` (pinza o enchufe con medida) | potencia, energía | electricidad, informe de consumo |
| `weather_service` (p. ej. Open-Meteo) | temperatura exterior, radiación solar | contexto para calefacción, iluminación natural |
| `grid_tariff` (señal externa, p. ej. PVPC) | precio horario | flexibilidad e interacción con la red |

### 3.2 Servicios con regla de inferencia: 8

| Código | Servicio | Qué se deduce | Capacidades necesarias |
|---|---|---|---|
| H-1a | Control de emisión de calor | ¿Las estancias **servidas por el mismo equipo** mantienen temperaturas propias o van a la par? | `temperature` en ≥ 2 zonas interiores servidas por el mismo equipo (`serves`) |
| MC-3 | Gestión horaria de la climatización | ¿El clima arranca a horas repetidas o a mano? | `power` o `state` del equipo (o `temperature` de la zona como alternativa) |
| V-1a | Control del caudal de aire | ¿El CO₂ se mantiene acotado con ocupación? | `co2` + `occupancy` |
| L-1a | Iluminación por ocupación | ¿La luz se apaga sola tras la ausencia? | `occupancy` + (`state` o `power` del circuito de luz **o** `illuminance`) |
| L-2 | Regulación por luz natural | ¿La luz artificial baja con luz natural? | `illuminance` + `solar_radiation` (o `pv_power`) |
| DE-2 | Ventana combinada con climatización | ¿El clima se detiene al abrir la ventana? | `contact` + `power`/`state` del equipo de la misma zona |
| E-3 | Almacenamiento de electricidad | ¿Hay batería y cómo se gestiona? | `battery_soc`, `battery_power` |
| E-4 | Optimización del autoconsumo | ¿Las cargas se desplazan a las horas de sol? | `pv_power`, `grid_power`, `load_power` (+ potencia de circuito) |

Las reglas declaran **capacidades** (tipo de instalación + métrica + ámbito, con alternativas), **nunca nombres de dispositivo**. Así la misma regla funciona en cualquier edificio que tenga esas capacidades.

**Los códigos H-1a, MC-3, V-1a, L-1a, L-2, DE-2, E-3 y E-4 son los oficiales**: coinciden con la hoja de cálculo del SRI v4.6, y en el catálogo el `id` de cada servicio es su código oficial (D-69).

**Fuera de alcance (siempre):** cualquier indicador constructivo. **Fuera de esta versión:** reglas para el resto de servicios (quedan como «aplicable, sin regla» o declarativos), BACnet real (solo la interfaz), plataformas IoT de terceros como OpenRemote (D-44), FIWARE como dependencia (solo una exportación NGSI-LD opcional, fase 5b, D-48 y D-49), Datadis, machine learning, certificación oficial, multiusuario y autenticación compleja.

### 3.3 Validación (D-27, D-28)

| Servicio | Validación real | Solo simulación / virtual |
|---|---|---|
| MC-3 | **0 → 1** (programador semanal del calefactor del baño P2; potencia del enchufe, D-62) | resto de niveles |
| L-1a | **0 → 2** (lámpara del dormitorio P3 con enchufe S60ZBTPF + automatización, D-51) | resto |
| E-4 | 0 en toda la campaña (la lavadora no puede empezar a una hora fija, D-95; medidor del inversor + enchufe) | 0 → 1 → 0 (`journal`, D-93) y resto |
| DE-2 | **0 → 1** (ventana del baño P2 que corta el calefactor, con automatización propia, D-62) | resto |
| E-3 | **no presente** en el triaje: la vivienda no tiene batería y no se puntúa (D-46) | edificio simulado 2 con batería |
| H-1a | no evaluable en real (falta un 2.º sensor del mismo equipo) | 0, 1 y 2; planta baja virtual |
| V-1a | no evaluable en real (sin CO₂) | todos; salón virtual |
| L-2 | no evaluable en real (sin iluminancia) | todos; salón virtual |

- **Campaña de seis semanas en invierno, en tres fases de dos semanas** (D-45; sustituye al A-B-A de D-19), después de la semana de calibración:
  - **Referencia** (28/11–11/12): la vivienda tal como está.
  - **Escenario 1** (12/12–25/12): programador semanal del calefactor del baño (MC-3, baño P2). La lavadora programada (E-4) salió de la campaña real el 04/12 (D-95).
  - **Escenario 2** (26/12–08/01): luz que se apaga sola en el dormitorio P3 (L-1a, dormitorio P3) y ventana del baño que corta el calefactor (DE-2, baño P2); MC-3 vuelve a la referencia.
- Dentro de cada escenario, **cada cambio afecta a un servicio y una zona distintos**, para que un efecto no se confunda con otro. Los escenarios no se acumulan: MC-3 da subida y bajada (0 → 1 → 0); L-1a y DE-2, subida tras cuatro semanas de referencia.
- **Ausencias con la lámpara encendida (L-1a, D-78, D-95).** Desde el 04/12 (el enchufe estuvo en OFF del 21/11 al 04/12) y hasta el final de la campaña, quien use el dormitorio P3 sale dejando la lámpara encendida al menos 3 veces por semana, en días distintos, y está fuera al menos 30 min. Se hace igual en todos los periodos y no se anota cuándo. Sin esas ausencias apenas hay eventos, porque la lámpara se apaga casi siempre al salir. Con ellas, la referencia muestra que la luz se queda encendida y el escenario 2, que la automatización la apaga.
- **Lavadora (E-4, D-79, D-95).** Se usa como siempre toda la campaña: su hora de inicio depende de cada día y no puede ser fija. E-4 se evalúa en real con el nivel 0, y su subida a 1 se prueba solo en simulación.
- **En la vivienda se infieren 7 servicios; en simulación, 8** (D-46). De los 7 de la vivienda, 4 se evalúan con datos reales (MC-3, L-1a, E-4, DE-2); 3 de ellos cambian de nivel en la campaña (E-4 se queda en 0, D-95). Otros 3 se evalúan solo con instalaciones virtuales (H-1a, V-1a, L-2). E-3 sale «no presente».
- Los servicios «no evaluables» los detecta `sri applicability` indicando qué faltaría instalar.
- **Los datos virtuales nunca entran en la validación real** (D-28).

---

## 4. Hardware y fuentes de datos

Escalón «núcleo» (D-27), **comprado el 08/11/2026 por 120,95 €** (D-51), en la planta 3 junto al receptor salvo el enchufe y el contacto del baño de la planta 2 (D-62); sin repetidores. Detalle, enlaces y variantes a evitar en `docs/compras.md`.

| Pieza | Cant. | Ubicación | Uso |
|---|---|---|---|
| Sonoff ZBDongle-E + alargador USB 2.0 | 1 | Oficina, en el portátil | Coordinador de Zigbee2MQTT |
| Sonoff S60ZBTPF | 3 | Calefactor del baño P2; lavadora y lámpara (dormitorio P3) | MC-3, DE-2; E-4; actuador y potencia de la luz (L-1a). También repetidores |
| Lámpara de mesita E27 + bombilla LED de 5 W | 1 | Dormitorio P3 | La luz que evalúa L-1a; el plafón (LED integrado) no se monitoriza (D-51) |
| Sonoff SNZB-03P | 1 | Dormitorio P3 | Presencia (L-1a) |
| Sonoff SNZB-04P | 1 | Ventana del baño P2 | DE-2 |
| Sonoff SNZB-02D | 1 | Oficina | Temperatura interior (el vapor del baño lo estropearía, D-62) |

**Otras fuentes:**
- **Inversor SUN2000-5KTL-L1** (sin SDongle, con medidor de red): Modbus TCP por su **punto de acceso Wi-Fi propio** (puerto 6607) con un segundo adaptador Wi-Fi USB; si no llega, **exportaciones de FusionSolar** importadas a posteriori (D-23, D-25).
- **Open-Meteo** (sin clave): temperatura exterior y radiación solar, con el adaptador `http-poll` (D-26).
- **Solar térmica de ACS** (Chromagen): instalación **declarativa** en el perfil (D-24).
- **Planta baja:** instalaciones **virtuales** (`origin: simulated`) para salón y cocina hasta que, si se compra, se sustituyan por reales (D-28).

### 4.1 Climatización de la vivienda (D-01)

| Planta | Estancias | Equipo | Control |
|---|---|---|---|
| Baja | Salón, cocina | Conductos PB | Un termostato para la planta |
| 2 | Dormitorio | Conductos P2 | Un termostato para la planta |
| 2 | Baño | Calefactor eléctrico de pared (enchufado) | Programador semanal propio |
| 3 | Oficina | Split (no se mide desde D-62) | Mando propio |
| 3 | Dormitorio con lavadora | — | — |

---

## 5. Arquitectura

### 5.1 Dónde corre todo: el portátil del autor (planta 3)

- **Zigbee2MQTT nativo en Windows** como servicio, leyendo el receptor por `COM` (D-07). Sin `usbipd`.
- **Mosquitto y TimescaleDB en Docker** (`restart: unless-stopped`).
- **Collector** en Node (servicio o contenedor).
- **Durante la campaña (D-08):** el portátil siempre encendido; suspensión desactivada, cerrar la tapa no hace nada, ahorro de energía selectivo de USB desactivado; **Windows Update pausado 5 semanas desde el 05/12/2026**. La batería del portátil hace de SAI.
- **Zigbee (D-06):** canal elegido lejos del Wi-Fi antes de emparejar; emparejar primero los dispositivos enchufados y después los de pilas en su sitio.

### 5.1b Despliegue reproducible (fase 8, D-117)

Fuera de la vivienda, el sistema se despliega con un `docker-compose.yml` propio, en Windows, macOS o Linux: una sola imagen del proyecto, la API sirviendo la web compilada, `config/` montada como volumen y perfiles `demo` (edificio simulado con semilla fija), `edificio` (ingesta y automatizaciones) y `zigbee` (solo Linux). El equipo de referencia para medir un edificio es un Linux siempre encendido; el portátil del autor queda como variante Windows. Detalle en `docs/despliegue.md` y `docs/arquitectura.md`.

### 5.2 Capas

| Capa | Qué hace | Paquete |
|---|---|---|
| Dispositivos | Sensores Zigbee, inversor, servicios externos (o el simulador) | — |
| Conexión | **Adaptadores** por protocolo que leen datos nativos y emiten lecturas canónicas | `connectors` |
| Mensajería | Mosquitto; topics canónicos | infra |
| Almacenamiento | Ingesta (`pnpm ingest`): adaptadores + escritura en TimescaleDB (`sri_real` / `sri_sim`) + mensajes crudos, en un solo proceso (D-52) | `collector` |
| Evaluación | Aplicabilidad, dataset, KPIs, reglas, confianza, cálculo, comparación | `engine` |
| Presentación | API y web | `engine/api`, `web` |
| Interoperabilidad (opcional) | Exportación NGSI-LD del último estado y de la estimación del SRI a Orion-LD (fase 5b, D-49) | `ngsi-ld-export` |

Sin plataforma IoT de terceros (D-44): la visualización en vivo y los resultados se ven solo en la web propia, y el motor lee solo del collector.

### 5.3 Flujo de datos

```
Zigbee2MQTT ──(zigbee2mqtt/#)──▶ adaptador mqtt-z2m ───────┐
Inversor ─────(Modbus TCP AP)──▶ adaptador modbus-tcp ─────┼──▶ topics canónicos ──▶ Mosquitto ──▶ Collector ──▶ TimescaleDB
Open-Meteo ───(HTTP)───────────▶ adaptador http-poll ──────┘   sri/{building}/{zone}/{installation}/{metric}        │
FusionSolar ──(XLSX, a posteriori)▶ pnpm import-exports ──▶ TimescaleDB, solo en los huecos del inversor (D-97)     │
Simulador (instalaciones origin: simulated) ──▶ zigbee2mqtt/#                                                       │
                                   Perfil del edificio (YAML) ──▶ Motor SRI (DataSource) ◀──────────────────────────┘
                                                                         │
                                                                         ▼
                                                                API del motor ──▶ Web (React)
```

Implementación (D-52): los adaptadores y la escritura en la base de datos corren en un solo proceso, `pnpm ingest`, que además publica cada lectura en su topic canónico. Los topics canónicos son una salida (web en vivo, exportación NGSI-LD); el collector no los vuelve a leer.

Opcional (perfil `fiware`, fase 5b): `topics canónicos sri/#` + `API del motor` ──▶ exportador NGSI-LD ──▶ Orion-LD. Es solo una salida: nada vuelve del broker al motor ni al almacenamiento (D-49).

### 5.4 Principios clave

1. **El simulador habla los protocolos nativos**, no el formato canónico: publica como Zigbee2MQTT y expone un servidor Modbus TCP con los registros del inversor. Las respuestas HTTP (la meteorología, o la bomba de calor del edificio simulado 2) solo se simulan dentro del backfill, en memoria; en vivo, la meteorología es la de Open-Meteo. Así los adaptadores se prueban de verdad.
2. **El simulador lee el perfil:** en un edificio simulado simula todo; en la vivienda real simula **solo las instalaciones con `origin: simulated`**. Al pasar una instalación a `measured`, deja de simularla sin tocar código (D-28).
3. **Añadir una instalación nueva = editar configuración**, no código: una entrada en el perfil y, si el protocolo ya existe, un mapa de campos o registros.
4. **El motor solo conoce el modelo canónico y las capacidades.**
5. **El origen de cada dato viaja en todo el recorrido** (perfil → lectura → `points` → resultado → web) y nunca se reescribe el pasado.
6. **FIWARE es opcional: nada del núcleo depende de él** (D-48). El motor y el almacenamiento nunca leen del broker; sin el perfil `fiware`, todo funciona igual.

---

## 6. Stack

- **Lenguaje:** TypeScript (estricto) en todo el código propio.
- **Runtime:** Node.js 22 (instalado: 22.18).
- **Monorepo:** pnpm workspaces (instalado: pnpm 10.30).
- **Broker:** Mosquitto (Docker).
- **Base de datos:** PostgreSQL + **TimescaleDB** (Docker), con dos bases: `sri_real` y `sri_sim` (D-09, D-11).
- **Zigbee2MQTT:** nativo en Windows (D-07).
- **Modbus:** `modbus-serial` (cliente) y un servidor Modbus TCP simulado.
- **Configuración:** YAML validado con zod.
- **Validación de datos:** zod.
- **Tests:** Vitest.
- **Web:** **React + Vite**, con **shadcn/ui** (base Base UI) sobre **Tailwind CSS v4**, **TanStack Query** para los datos de la API y gráficas con el Chart de shadcn sobre **Recharts** (D-103). Hasta la fase 5c, gráficas con ECharts (`echarts-for-react`).
- **API del motor:** Fastify, pocas rutas.
- **Logs:** pino.
- **Interoperabilidad (opcional, fase 5b):** Orion-LD 1.12.0 y MongoDB 6.0 en el perfil `fiware` de Docker Compose; Smart Data Models y un `@context` propio (`config/ngsi-ld/context.jsonld`). Detalle en `docs/interoperabilidad-ngsi-ld.md` (D-49).

---

## 7. Estructura del repositorio

```
tfm-sri/
├─ PLAN.md
├─ CLAUDE.md
├─ docker-compose.dev.yml          mosquitto + timescaledb (+ perfil opcional fiware: orion-ld + mongo)
├─ infra/
│  ├─ mosquitto/mosquitto.conf
│  └─ zigbee2mqtt/configuration.example.yaml   (fase 6; la real no se versiona: lleva la clave de red)
├─ config/
│  ├─ catalogo.json                54 servicios SRI + impactos + ponderaciones (datos)
│  ├─ instalaciones.json           tipos de instalación → métricas → dominios
│  ├─ mapas/                       campos Zigbee2MQTT, registros Modbus y rutas HTTP (D-37)
│  ├─ ingesta.yaml                 umbral de linkquality, lotes, tiempos de espera y tolerancia de huecos
│  ├─ escenarios/                  escenarios del simulador: basic_house… (D-38)
│  ├─ ngsi-ld/context.jsonld       @context propio para la exportación NGSI-LD (D-49)
│  ├─ umbrales.yaml                umbrales de las reglas y cortes de confianza
│  └─ edificios/
│     ├─ seville-house.yaml     perfil del caso de uso (real + virtual)
│     └─ sim-building-2.yaml       segundo edificio simulado (prueba de generalidad)
├─ packages/
│  ├─ shared/        modelo canónico, esquemas zod, carga de configuración
│  ├─ connectors/    núcleo de adaptadores + mqtt-z2m, modbus-tcp, http-poll; lector de exportaciones (file-import); interfaz bacnet
│  ├─ simulator/     edificios e instalaciones simuladas en protocolos nativos
│  ├─ collector/     ingesta (adaptadores → base de datos + topics canónicos), migraciones, backfill e informe de huecos
│  ├─ engine/        aplicabilidad, dataset, KPIs, reglas, confianza, cálculo, comparación, API, CLI
│  ├─ web/           web de resultados (React)
│  └─ ngsi-ld-export/ exportación opcional a Orion-LD (fase 5b; ningún paquete del núcleo depende de él)
└─ docs/
   ├─ escenarios.csv             diario de escenarios (verdad conocida)
   ├─ decisiones.md              registro de decisiones de diseño
   ├─ compras.md                 hardware, enlaces y variantes
   ├─ interoperabilidad-ngsi-ld.md  correspondencia con NGSI-LD, activación y extensiones (D-49)
   └─ historico/PLAN_v2.md
```

---

## 8. Modelo de datos y contratos

### 8.1 Modelo canónico

```ts
type InstallationType =
  | 'environment_sensor' | 'heating_emitter' | 'split_ac' | 'ducted_ac' | 'heat_pump' | 'dhw_heater'
  | 'ventilation_unit' | 'lighting_circuit' | 'pv_inverter' | 'battery' | 'ev_charger'
  | 'circuit_meter' | 'weather_service' | 'grid_tariff';

type Metric =
  | 'temperature' | 'humidity' | 'co2' | 'illuminance' | 'occupancy' | 'contact'
  | 'power' | 'energy' | 'state' | 'brightness' | 'setpoint' | 'supply_temp' | 'return_temp' | 'mode'
  | 'pv_power' | 'grid_power' | 'load_power' | 'battery_soc' | 'battery_power'
  | 'solar_radiation' | 'price';

type Origin = 'measured' | 'simulated';

interface Reading {
  ts: string;                // ISO UTC; si el origen no trae marca, la pone el adaptador
  building: string;          // 'seville-house'
  zone: string;              // 'office' | '*' para todo el edificio
  installation: string;      // id del perfil, p. ej. 'bathroom_f2_heater'
  installationType: InstallationType;
  metric: Metric;
  value: number;             // booleanos como 0/1
  unit: string;              // '°C', 'ppm', 'lx', 'W', 'W/m²', '%', '€/kWh'...
  origin: Origin;            // del perfil; obligatorio (D-28)
  quality?: 'ok' | 'suspect';  // p. ej. linkquality muy bajo (D-13)
}
```

Topic canónico: `sri/{building}/{zone}/{installation}/{metric}` con el `Reading` como payload.

### 8.2 Perfil del edificio (ejemplo resumido)

```yaml
building: seville-house
timezone: Europe/Madrid
location: { lat: 37.39, lon: -5.98 }      # aproximada; para Open-Meteo
zones:
  - { id: living_room,    kind: interior, floor: 0 }
  - { id: kitchen,        kind: interior, floor: 0 }
  - { id: bedroom_f2,     kind: interior, floor: 2 }
  - { id: bathroom_f2,    kind: interior, floor: 2 }
  - { id: office,         kind: interior, floor: 3 }
  - { id: bedroom_f3,     kind: interior, floor: 3 }
  - { id: exterior,       kind: exterior }
installations:
  - id: bathroom_f2_heater
    type: heating_emitter
    zone: bathroom_f2
    serves: [bathroom_f2]
    connector: mqtt-z2m
    source: { devices: [bathroom_f2_heater] }  # enchufe S60ZBTPF (D-62)
  - id: bathroom_f2_environment
    type: environment_sensor
    zone: bathroom_f2
    connector: mqtt-z2m
    source: { devices: [bathroom_f2_window] }
  - id: office_environment
    type: environment_sensor
    zone: office
    connector: mqtt-z2m
    source: { devices: [office_temp] }
  - id: bedroom_f3_light
    type: lighting_circuit
    zone: bedroom_f3
    connector: mqtt-z2m
    source: { devices: [bedroom_f3_lamp] }   # enchufe S60ZBTPF de la lámpara (D-51)
  - id: bedroom_f3_environment
    type: environment_sensor
    zone: bedroom_f3
    connector: mqtt-z2m
    source: { devices: [bedroom_f3_presence] }
  - id: washing_machine
    type: circuit_meter
    zone: bedroom_f3
    connector: mqtt-z2m
    source: { devices: [washing_machine] }
  - id: ducted_ac_f0                           # virtual hasta que se compre hardware
    type: ducted_ac
    zone: living_room
    serves: [living_room, kitchen]
    origin: simulated
  - id: living_room_environment
    type: environment_sensor
    zone: living_room
    origin: simulated
    connector: mqtt-z2m
    source: { devices: [living_room_co2, living_room_presence] }
  - id: living_room_light                      # bombilla regulable virtual, para L-2 (D-83)
    type: lighting_circuit
    zone: living_room
    origin: simulated
    connector: mqtt-z2m
    source: { devices: [living_room_lamp] }
  - id: inverter
    type: pv_inverter
    zone: '*'
    connector: modbus-tcp
    source: { host: 192.168.200.1, port: 6607, unitId: 0, map: huawei-sun2000-l1 }   # AP propio; verificar en fase 6
  - id: weather
    type: weather_service
    zone: exterior
    connector: http-poll
    source: { provider: open-meteo, every: 15m, vars: [temperature_2m, shortwave_radiation] }
  - id: solar_dhw
    type: dhw_heater
    zone: '*'
    declarative: true                          # sin comunicaciones (D-24)
declarative:                                   # respuestas del cuestionario para servicios D
  DHW-1a: 0
```

- `origin` vale `measured` por defecto.
- `serves` es obligatorio en los equipos de climatización: H-1a solo compara zonas servidas por el mismo equipo (D-02).
- Los mapas de campos y registros (`huawei-sun2000-l1`, modelos de Zigbee2MQTT) viven en `config/mapas/` como datos; los usan el adaptador y el simulador (D-37). Cada dispositivo declara su `model`.

### 8.3 Contrato de un adaptador

```ts
interface Connector {
  type: 'mqtt-z2m' | 'modbus-tcp' | 'http-poll' | 'file-import' | 'bacnet';
  start(installations: InstallationConfig[], emit: (r: Reading) => void): Promise<void>;
  stop(): Promise<void>;
  health(): ConnectorHealth;      // último dato, errores, huecos
}
```

- **mqtt-z2m:** se suscribe a `zigbee2mqtt/{device}` y traduce campos con el mapa del modelo; marca `quality: 'suspect'` con `linkquality` muy bajo.
- **modbus-tcp:** sondea registros cada N s según el mapa (dirección, tipo, escala, unidad).
- **http-poll:** consulta una URL cada N s y extrae valores con rutas JSON. Caso real: Open-Meteo.
- **file-import:** no lee en directo. Traduce las exportaciones de una plataforma (FusionSolar) con su mapa de ficheros, y `pnpm import-exports` las escribe solo en los huecos de la fuente en directo de la misma instalación (respaldo por ficheros, D-97).
- **bacnet:** solo la interfaz y su documentación (sin implementación).

### 8.4 Formatos nativos (Zigbee2MQTT) del caso de uso

| Topic | Dispositivo | Payload (JSON, campos principales) |
|---|---|---|
| `zigbee2mqtt/office_temp` | SNZB-02D | `{ "temperature": 21.4, "humidity": 52.1, "battery": 98, "linkquality": 120 }` |
| `zigbee2mqtt/bathroom_f2_window` | SNZB-04P | `{ "contact": true, "battery": 100 }` (`true` = cerrada) |
| `zigbee2mqtt/bathroom_f2_heater` | S60ZBTPF | `{ "state": "ON", "power": 1850.2, "energy": 12.4, "voltage": 231, "current": 8.0 }` |
| `zigbee2mqtt/washing_machine` | S60ZBTPF | igual |
| `zigbee2mqtt/bedroom_f3_presence` | SNZB-03P | `{ "occupancy": true, "battery": 100 }` |
| `zigbee2mqtt/bedroom_f3_lamp` | S60ZBTPF (lámpara) | igual que el del calefactor; luz encendida = `power` > umbral |
| `zigbee2mqtt/living_room_co2` *(virtual)* | HS3AQ | `{ "co2": 712, "temperature": 21.6, "humidity": 50 }` |
| `zigbee2mqtt/living_room_presence` *(virtual)* | Aqara P1 | `{ "occupancy": true, "illuminance": 184 }` |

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
  origin       text not null,                       -- 'measured' | 'simulated'
  unique(building, zone, installation, metric, origin)
)
measurements(
  ts        timestamptz not null,
  point_id  int not null references points(id),
  value     double precision not null,
  quality   text not null default 'ok',             -- 'ok' | 'suspect'
  primary key (point_id, ts)                        -- una repetida se ignora: nunca se sobrescribe (D-53)
)                                                   -- hypertable por ts
raw_messages(
  received_at timestamptz,
  connector   text,
  source      text,                                 -- topic, host:registro, fichero
  payload     jsonb
)                                                   -- para reprocesar si un mapa estaba mal (D-12)
```

- Esquema real en `packages/collector/migrations/` (migraciones SQL numeradas, D-53).
- **Dos bases de datos:** `sri_real` (vivienda, incluidas sus instalaciones virtuales) y `sri_sim` (backfills y edificios simulados). Se eligen con una variable de entorno (D-11).
- `origin` en la clave única: pasar una instalación de virtual a real crea un punto nuevo y el histórico no se mezcla (D-28).

### 8.6 Diario de escenarios (verdad conocida)

`docs/escenarios.csv`:
```
desde;hasta;edificio;zona;servicio;nivel_esperado;descripcion
2026-11-21;2026-11-27;seville-house;*;*;calibracion;Semana de calibración (no se evalúa)
2026-11-28;2026-12-11;seville-house;*;*;base;Referencia: vivienda tal como está
2026-11-28;2026-12-11;seville-house;bathroom_f2;MC-3;0;Referencia: el calefactor del baño se enciende y se apaga a mano
…
2026-12-12;2026-12-25;seville-house;*;*;base;Escenario 1: el resto de servicios sigue como en la referencia
2026-12-12;2026-12-25;seville-house;bathroom_f2;MC-3;1;Escenario 1: programador semanal del calefactor del baño de la planta 2
2026-12-12;2026-12-25;seville-house;*;E-4;0;Escenario 1: la lavadora sigue poniéndose a cualquier hora (D-95)
2026-12-26;2027-01-08;seville-house;*;*;base;Escenario 2: el resto de servicios vuelve a la referencia (MC-3 y E-4 incluidos)
2026-12-26;2027-01-08;seville-house;bedroom_f3;L-1a;2;Escenario 2: luz que se apaga sola sin presencia
2026-12-26;2027-01-08;seville-house;bathroom_f2;DE-2;1;Escenario 2: la ventana del baño corta el calefactor (automatización)
```
Comprobar los números de nivel contra el catálogo antes de la campaña. Cada periodo lleva el nivel de los cuatro servicios de la campaña (MC-3, E-4, L-1a y DE-2), también el de referencia (D-92). El simulador usa el mismo formato (escenario `journal`).

---

## 9. El motor SRI

### 9.1 Módulos

| Módulo | Responsabilidad |
|---|---|
| `applicability` | Con el perfil, `catalogo.json` e `instalaciones.json`, clasifica los 54 servicios: inferible con regla, inferible sin regla aún, parcial, declarativo, no aplica, **no presente** (el edificio no tiene la instalación de la que trata el servicio, p. ej. E-3 sin `battery`: no se puntúa, D-46), **no evaluable por falta de datos (indicando qué instalar)** |
| `datasource` | `DataSource.getSeries(point, from, to)` y búsqueda por capacidad; una sola implementación, `CollectorSource`: el motor nunca lee de una plataforma ni de un broker (D-44, D-80) |
| `dataset` | Remuestreo a 5 min, huecos (distinguiendo fallo de un dispositivo y caída general; cortes de luz por `load_power ≈ 0`, D-13), zona horaria, segmentación por día/semana/franja |
| `kpi` | Funciones puras sobre series. 100 % testeadas |
| `rules` | Una regla por servicio: KPIs → nivel y evidencia |
| `confidence` | Submuestras de días sin reposición: % de submuestras con el mismo nivel (D-14, D-85) |
| `scoring` | Niveles (inferidos + declarativos) → estimación del SRI con el método oficial y su cobertura |
| `compare` | Inferencia frente al diario de escenarios; excluye servicios con datos simulados |
| `api` | Expone resultados a la web |
| `cli` | `sri applicability`, `sri infer`, `sri compare` (todos con `--building`) |

### 9.2 Contrato de una regla

```ts
type Confidence = 'alta' | 'media' | 'baja';

interface Capability {
  installationType: InstallationType | InstallationType[];
  metric: Metric | Metric[];          // alternativas: basta una
  scope: 'zone' | 'building' | 'served_zones';
  optional?: boolean;
}

interface Evidence {
  kpi: string;
  value: number;
  from: string; to: string;
  series: PointRef[];
  explanation: string;          // en castellano; agregada, sin horarios personales
}

interface RuleResult {
  serviceId: ServiceId;
  zone: string | '*';
  level: number | 'desconocido';
  confidence: Confidence;       // la calcula `confidence`, no la regla
  agreement: number;            // 0..1 (D-85)
  usesSimulatedData: boolean;   // true si alguna serie tiene origin: simulated
  evidence: Evidence[];
}

interface ServiceRule {
  serviceId: ServiceId;
  requires: Capability[];
  evaluate(ds: Dataset, window: { from: Date; to: Date }): Omit<RuleResult, 'confidence' | 'agreement'>;
}
```

- Si falta una capacidad obligatoria, la regla no se ejecuta y el servicio aparece como «no evaluable por falta de datos», indicando qué faltaría instalar.
- `evaluate` es una **función pura**: el módulo `confidence` la vuelve a ejecutar sobre submuestras de días (200, cada una con el 80 % de los días, sin repetir ninguno y con semilla fija, D-85) y la confianza es el % de submuestras en que coincide el nivel (alta ≥ 90 %, media ≥ 70 %; cortes en `umbrales.yaml`).

### 9.3 Reglas iniciales (umbrales en `config/umbrales.yaml`)

Los umbrales son **orientativos**: se ajustan solo con la semana de calibración (21–27/11) y se congelan con el tag `reglas-v1` antes de la evaluación (D-21).

- **H-1a – Control de emisión de calor.** Solo compara zonas **servidas por el mismo equipo** (`serves`). KPIs: diferencia de temperatura entre esas zonas en horas de uso (mediana, descartando picos cortos sin respuesta del equipo, p. ej. cocinar, D-17); correlación; desviación por zona. Regla: diferencias estables > 1,5 °C → control por estancia; muy correlacionadas y sin diferencia → central; siguen a la exterior → sin control.
- **MC-3 – Gestión horaria.** KPIs: arranques (encendidos en la potencia o el estado del equipo; si no hay, subidas rápidas de temperatura desacopladas de la exterior); dispersión de la hora de arranque. Regla: misma hora (± 20 min) en ≥ 70 % de los días → programado; irregular → manual. Los arranques tras un corte de luz no cuentan.
- **V-1a – Control del caudal de aire.** KPIs: CO₂ máximo y percentil 95 con ocupación; pendiente en periodos ocupados; tiempo > 1000 ppm. Regla: acotado con ocupación prolongada → por demanda; crece sostenido → sin control o caudal fijo.
- **L-1a – Iluminación por ocupación.** KPIs: minutos hasta que la luz se apaga tras el fin de la ocupación (del `state` de la luz o, si la mide un enchufe, de su `power` por encima de un umbral; si no, de la caída de iluminancia); % de ausencias con luz > 30 min. Regla: mediana < 10 min → automático; luz frecuente en vacío → manual; pocos eventos → desconocido.
- **L-2 – Regulación por luz natural.** KPIs: relación entre iluminancia interior ocupada y `solar_radiation` (o `pv_power`), separando la contribución artificial. Regla: la artificial baja con luz natural alta → regulación; sin relación → manual.
- **DE-2 – Ventana combinada con clima.** KPIs: tras abrir la ventana con el equipo en marcha, tiempo hasta que la potencia cae a reposo. Regla: se detiene en minutos → combinado; sigue igual → no.
- **E-3 – Almacenamiento.** KPIs: carga con excedente y descarga sin sol. Regla: patrón carga-sol/descarga-noche → control básico; sin patrón → sin control. Si el edificio no tiene batería, la regla no se ejecuta: `applicability` marca el servicio «no presente» (D-46). Se valida solo con el edificio simulado 2.
- **E-4 – Autoconsumo.** KPIs: tasa de autoconsumo; fracción del consumo desplazable (circuitos medidos) en horas solares; regularidad de la hora de inicio de sus ciclos, como MC-3 (D-79). Regla: ciclos que empiezan a la misma hora (± 20 min) → programación; irregulares y sin desplazamiento a las horas solares frente a la línea base → ninguna.

### 9.4 Cálculo de la estimación del SRI

- El resultado del motor se llama siempre **«estimación del SRI»**, en la API, en la web, en la CLI y en la memoria (D-47).

- **Oficial desde el principio** (D-15): puntuaciones de impacto por criterio y ponderaciones por dominio (Sur de Europa) cargadas de `catalogo.json`.
- «No aplicable» y «no presente» no son nivel 0: cambian el denominador (triaje, D-46).
- El resultado indica siempre la **cobertura**: servicios aplicables inferidos, declarados, no evaluables y, aparte, los que usan datos simulados.
- Dos versiones: «vivienda tal como estaba» y «con la plataforma instalada» (efecto observador).

### 9.5 Comparación y resultados

- **Real (referencia, escenario 1, escenario 2; D-45):** por servicio, zona y semana, nivel inferido frente a esperado. Aciertos (%), matriz de confusión, detección de la subida al entrar en un escenario y de la bajada al salir (MC-3; E-4 solo en simulación, D-95), y semana de estabilización (contraste de H3: menos de dos semanas).
- **Simulación (D-20):** escenarios difíciles (ocupación irregular, huecos, días nublados seguidos, horario desactivado a mitad de semana) y **curvas de sensibilidad**: aciertos frente a días de datos, % de huecos y ruido. Resultado clave: días necesarios para inferir cada servicio.
- `sri compare` infiere cada semana con los días desde que empieza su periodo: la semana 2 usa 14 días (ventana acumulada, D-93).
- `sri compare --export` genera las tablas de la campaña para la memoria; `sri sensitivity --export`, las curvas y los escenarios difíciles, simulados en memoria con `config/sensibilidad.yaml` (D-94).

---

## 10. El simulador

Objetivo: generar datos realistas **con verdad conocida**, **en los protocolos nativos**, para cualquier perfil de edificio.

### 10.1 Modos

- **Edificio simulado completo** (`sri_sim`): perfiles `basic_house`, `smart_house`, `journal` (lee `docs/escenarios.csv`) y escenarios difíciles.
- **Híbrido** (`sri_real`): simula **solo las instalaciones `origin: simulated`** del perfil de la vivienda (planta baja), usando como entrada la **temperatura exterior y la radiación reales de Open-Meteo** (gemelo digital parcial, D-28).
- **Tiempo real** (publica al ritmo real) y **acelerado / backfill** (semanas en segundos, escritas en canónico directamente en `sri_sim`).
- Semilla aleatoria configurable.

### 10.2 Modelo de la vivienda

- **Exterior:** temperatura sinusoidal diaria (invierno sevillano: mínima ~6 °C, máxima ~17 °C) + ruido; en modo híbrido, la real.
- **Interior:** modelo térmico de primer orden por zona: `dT/dt = (T_ext - T)/τ + aporte_clima`. Cada equipo de climatización tiene un termostato con consigna, histéresis y horario, y **calienta todas las zonas que sirve** (`serves`).
- **Ocupación:** horarios plausibles con aleatoriedad.
- **Luz:** natural según la radiación; artificial con ocupación de noche y apagado según escenario.
- **CO₂:** sube con ocupantes, baja con ventilación según escenario; base 420 ppm.
- **Ventana:** aperturas ocasionales; el clima se para o no según escenario.
- **Inversor:** FV con curva diaria y días nublados, medidor de red, sin batería; expuesto como **servidor Modbus TCP** con el mapa del SUN2000-L1.

### 10.3 Edificio 2: prueba de generalidad

Edificio ficticio con instalaciones que la vivienda no tiene: **bomba de calor** (por HTTP), **termo de ACS**, **cargador de vehículo eléctrico** y **batería** (para probar E-3). El perfil `sim-building-2.yaml` existe desde antes de la fase 4b con el inversor y la batería, porque es el único perfil con batería (D-46); la fase 4b le añade el resto. Basta con que `sri applicability` lo clasifique bien y que las reglas existentes funcionen sobre sus capacidades **sin tocar el código del motor**.

---

## 11. La web (React)

Una sola página con secciones:

1. **Resumen:** estimación del SRI (%), cobertura y niveles de los servicios evaluados con su confianza.
2. **Edificio:** zonas, plantas, instalaciones (medidas, virtuales, declarativas) y la clasificación de los 54 servicios.
3. **Servicio:** explicación en castellano y gráfica de evidencia.
4. **Escenarios:** inferido frente a esperado por semana; aciertos.
5. **Datos:** estado de adaptadores y puntos (último dato, errores, huecos, `linkquality`).

- **Etiqueta «simulado»** visible en cada servicio, gráfica y punto con datos virtuales (D-28).
- Evidencias **agregadas** en las vistas de ocupación (no series crudas de presencia por dormitorio).
- Selector de edificio (vivienda / edificio simulado 2). Sin login.

---

## 12. Fases

Cada fase termina con criterios de aceptación verificables. Una fase por sesión como máximo.

### Fase 0 — Arranque
- Monorepo pnpm, `docker-compose.dev.yml` con Mosquitto y TimescaleDB (bases `sri_real` y `sri_sim`), Vitest, TypeScript estricto, esqueleto de los seis paquetes.
- **Aceptación:** `docker compose -f docker-compose.dev.yml up` levanta todo; `pnpm test` y `pnpm typecheck` pasan.

### Fase 1 — Modelo canónico, configuración y simulador básico
- `shared`: modelo canónico (con `origin`), esquemas zod, carga y validación de perfiles; `catalogo.json` (54 servicios con impactos, ponderaciones y nivel máximo detectable) e `instalaciones.json`.
- `simulator`: edificio en tiempo real (`basic_house`), con Zigbee2MQTT simulado y servidor Modbus TCP del inversor.
- **Aceptación:** perfiles y catálogos validan; **el catálogo tiene los 9 dominios** (de la hoja oficial o, si no ha llegado el 13/11/2026, de la tabla 72, con lo que no esté en la fuente a `null` y «NO ENCONTRADO»); `mosquitto_sub -t 'zigbee2mqtt/#'` muestra mensajes válidos; un cliente Modbus lee el inversor simulado. La fase sigue abierta hasta tener el catálogo completo (D-50).

### Fase 2 — Adaptadores y collector
- `connectors`: núcleo, `mqtt-z2m`, `modbus-tcp` y `http-poll` (Open-Meteo), con mapas como datos.
- `collector`: topics canónicos → `points` + `measurements` + `raw_messages`; backfill del simulador en `sri_sim`.
- **Aceptación:** con el perfil de la vivienda, todas las instalaciones llegan en canónico con su `origin`; backfill de 6 semanas sin huecos inesperados.
- **Estado (08/11/2026): cumplida.** Las 9 instalaciones con datos llegan con su `origin` (simulador en modo `full` + `pnpm ingest`), y `pnpm gaps` no encuentra huecos inesperados en las 26 series de un backfill de 6 semanas (877 752 medidas, 43 s). Decisiones D-52 a D-56.

### Fase 3 — Motor: aplicabilidad, dataset y KPIs
- `applicability`, `datasource` por capacidad, `dataset`, KPIs.
- **Aceptación:** `sri applicability --building seville-house` clasifica los 54 servicios e indica qué falta para H-1a, V-1a y L-2 en real; cobertura de `kpi` ≥ 90 %; los KPIs distinguen `basic_house` de `smart_house`.

### Fase 4 — Motor: reglas, confianza, cálculo y comparación
- Las 8 reglas con capacidades, umbrales en configuración, confianza por submuestras de días (D-85), `scoring` oficial con cobertura, `compare`, CLI.
- **Aceptación:** `basic_house`/`smart_house` correctos (prueba de que funciona); escenarios difíciles y **curvas de sensibilidad** generadas; con `journal`, los cambios de nivel de la campaña detectados en la semana correcta. Tag **`reglas-v1`** antes del 08/12/2026.

### Fase 4b — Prueba de generalidad (recortable)
- Edificio simulado 2 (bomba de calor por HTTP, ACS, cargador de VE, batería). (`file-import` pasa a la fase 6, D-39.)
- **Aceptación:** el edificio 2 se incorpora **sin tocar el código del motor**; `sri applicability` lo clasifica y las reglas compatibles se ejecutan.
- **Estado (05/12/2026): cumplida.** `sim-building-2` (bomba de calor por HTTP, ACS, VE y batería) entra con configuración, mapas y simulador; `sri applicability` clasifica sus 54 servicios y `sri infer` da los niveles de su escenario en H-1a, MC-3, DE-2 y E-3 (D-99).

### Fase 5 — API y web
- API (Fastify) y web React con las cinco secciones, etiquetas de «simulado» y selector de edificio.
- **Aceptación:** del resumen a la evidencia de cada servicio; los datos virtuales se distinguen a simple vista.
- **Estado (04/12/2026): cumplida.** `pnpm api` y `pnpm dev:web`: «Ver evidencia» en el resumen lleva a la evidencia del servicio, con sus gráficas por días; todo lo virtual, y todo lo de `sri_sim`, lleva «simulado». Contrato zod en `@sri/shared/api` y gráficas por días (D-96).

### Fase 5b — Interoperabilidad NGSI-LD (recortable)
- Paquete `ngsi-ld-export`: publica en Orion-LD el último estado de cada instalación (de los topics canónicos) y la última estimación del SRI (de la API del motor), creando o actualizando entidades (`entityOperations/upsert`) según `docs/interoperabilidad-ngsi-ld.md`.
- Se activa por configuración (**desactivado por defecto**); Orion-LD y su MongoDB solo en el perfil `fiware` (`pnpm fiware:up`).
- **Aceptación:** con el simulador en marcha, las entidades aparecen y se actualizan en Orion-LD (prueba de integración que se salta sin el perfil); sin el perfil, `pnpm test` y el resto del sistema funcionan igual; ningún paquete del núcleo depende de `ngsi-ld-export`; el documento incluye una consulta curl con la respuesta real del exportador.
- **Estado (05/12/2026): cumplida.** `pnpm ngsi-ld` publica en Orion-LD el edificio, sus zonas, sus instalaciones con el último valor y la estimación; la prueba de integración se salta sin el perfil, un test comprueba que nada del núcleo depende del exportador y el apartado 5 de `docs/interoperabilidad-ngsi-ld.md` trae la consulta real (D-100).

### Fase 5c — Rediseño de la web
- La web de la fase 5 pasa a shadcn/ui, Tailwind CSS v4, TanStack Query y Recharts, según el lienzo de diseño «Rediseño web SRI» (D-103): barra lateral, navegación por hash con enlaces que se pueden compartir, panel de evidencia, estados de carga, error, vacío, cálculo largo y API apagada, y modo claro y oscuro.
- Se conservan las funciones puras de `sections/*-view.ts` y `format.ts` con sus tests; la API no cambia.
- **Aceptación:** la de la fase 5, y además: cada gráfica con su tabla; contraste AA en los dos modos; todo usable con teclado y a 390 px de ancho; la API apagada se explica sola.

### Fase 6 — Hardware real
- Zigbee2MQTT nativo en Windows (servicio, `COM`); elegir canal; emparejar con los nombres del perfil; ajustar mapas a los campos reales; OTA del SNZB-02D.
- Inversor por su punto de acceso Wi-Fi y adaptador `file-import` de FusionSolar (**no recortable**, D-39).
- Modo híbrido: la planta baja virtual en `sri_real`.
- **Aceptación:** 48 h de datos reales sin huecos > 30 min en las fuentes propias. En el inversor no cuentan los huecos en que faltó su red, si el sistema se recupera en menos de 5 min (`pnpm gaps`, D-70). El motor se ejecuta sobre esos datos sin errores.

### Fase 7 — Campaña y resultados
- Calibración (21–27/11) y seis semanas de campaña (D-45): referencia (28/11–11/12), escenario 1 (12/12–25/12) y escenario 2 (26/12–08/01), anotado en `docs/escenarios.csv`.
- **Aceptación:** tabla de aciertos por servicio y semana, detección de cada cambio de nivel (subida y, en MC-3 y E-4, bajada), gráfica de estabilidad, tabla de cobertura y curvas de sensibilidad.

### Fase 8 — Despliegue reproducible
- Empieza **después de la campaña** (09/01/2027): hasta entonces no se toca el portátil de la vivienda (D-117).
- Imagen del proyecto y `docker-compose.yml` de despliegue con versiones fijadas, otro nombre de proyecto que el de desarrollo y la CI construyendo la imagen (#200).
- La API sirve la web compilada en su mismo puerto (#201).
- Perfil `demo`: campaña simulada (`journal`) con semilla fija en `sri_sim` (#202).
- Perfil `zigbee`: Zigbee2MQTT en contenedor, solo en Linux (#203).
- **Manual de despliegue** `docs/despliegue.md` (#204): requisitos, modo demo, edificio propio (sensores o datos ya medidos), seguridad, operación y copias, variante Windows, problemas frecuentes y lista de comprobación.
- **Manual de arquitectura** `docs/arquitectura.md` (#205), con diagramas de archify en `docs/arquitectura/`: capas, flujo de datos con `origin`, secuencia del motor, modelo de datos y despliegue. Sirven también como figuras de la memoria.
- Licencia y publicación del repositorio, si el autor lo decide (#206).
- Orden: #200 → #201 → #202; #203 tras #200; los manuales al final, cuando lo que describen ya existe. #206 va aparte.
- **Aceptación:** desde un clon limpio, en una máquina que nunca ha visto el proyecto (Windows y Linux; macOS si hay acceso), una persona sin contexto llega a la web del modo demo siguiendo solo el manual; dos ejecuciones desde cero de la demo dan la misma estimación del SRI; ninguna imagen sin versión fija; los diagramas coinciden con el código.

### Calendario (fines de semana) (D-22)

| Fin de semana | Qué |
|---|---|
| 2 (07–08/11) | Plan v3; **pedir el hardware**; fase 0 |
| 3 (14/11) | Fases 1 y 2 |
| 4 (21/11) | Fase 6: emparejar e iniciar la calibración; fase 3 |
| 5 (28/11) | Fase 3; **empieza la referencia** |
| 6 (05–08/12) | Fase 4; **tag `reglas-v1`**; pausar Windows Update |
| 7 (12/12) | **Escenario 1**; fase 5 |
| 8 (19/12) | Margen / fase 4b |
| 9 (26/12) | **Escenario 2** |
| 10 (02/01) | Fase 5b (recortable) |
| 11 (09/01) | Fin de la campaña; `sri compare`; empieza la fase 8 |
| 12 (16/01) | Fase 8: imagen, Compose, demo y manuales (hito el 24/01) |
| 12–15 | Memoria (la semana 12, junto a la fase 8) |

Orden de recorte si hay retrasos: fase 5b → fase 4b → partes de la web → perfil `zigbee` de la fase 8. El modo demo y los dos manuales no se recortan: el manual de despliegue lo exige el TFM.

---

## 13. Instrucciones para Claude Code

Las reglas permanentes están en `CLAUDE.md`. Forma de trabajar: pedir un plan de la fase antes de escribir código; una fase por sesión como máximo; tests siempre antes de cerrar una fase; registrar cada decisión nueva en `docs/decisiones.md`.

---

## 14. Decisiones abiertas

| Decisión | Opciones | Cuándo |
|---|---|---|
| Lectura del inversor | Punto de acceso Wi-Fi (Modbus 6607) / exportaciones de FusionSolar | Fase 6 (según cobertura en la planta 3) |
| Suficiencia del escalón «núcleo» | Confirmar con el tutor / ampliar a la planta baja | Antes de comprar |
| Automatización de la luz en el escenario 2 (apagar el enchufe de la lámpara) | Regla mínima propia / automatización de Zigbee2MQTT | Fase 6 |
| Ampliación a la planta baja | Seguir virtual / comprar (unos 120 €) | Cuando haya presupuesto |
| Histórico en el broker NGSI-LD | Solo último estado / API temporal con Mintaka | Tras la fase 5b, si hay tiempo (D-49) |
| Publicar el repositorio | Público con licencia (tras consultar a soporte del SRI por el catálogo) / privado, con la copia entregada | **Decidido el 14/12/2026:** público, con licencia MIT (#206, D-117) |

---

## 15. Riesgos

| Riesgo | Mitigación |
|---|---|
| El hardware llega tarde | Pedirlo el 08/11; el desarrollo sigue con el simulador; la campaña se desplaza una semana |
| Sobreingeniería de la capa de conexión | Solo cuatro adaptadores reales; BACnet solo como interfaz; mapas como datos |
| Campos o registros reales distintos a los supuestos | Mapas en `connectors/maps`; `raw_messages` para reprocesar |
| La Wi-Fi del inversor no llega a la planta 3 | Exportaciones de FusionSolar (E-4 no necesita tiempo real) |
| Reglas que funcionan en simulación y no en real | Umbrales en configuración, calibración con la primera semana real, congelación con tag |
| Datos virtuales confundidos con reales | `origin` obligatorio en todo el recorrido; `compare` los excluye; etiqueta en la web y en los pies de figura |
| Corte de cobertura Zigbee | Todo en la planta 3; alargador USB; canal elegido; `linkquality` vigilado |
| El portátil se reinicia o suspende | Suspensión, tapa y USB configurados; Windows Update pausado; servicios con arranque automático; huecos visibles |
| Dependencia accidental de FIWARE | Paquete aparte del que no depende ningún paquete del núcleo; perfil de Compose aparte; prueba de integración que se salta sin el broker (D-48) |
| El despliegue rompe la campaña o sus datos | La fase 8 empieza el 09/01/2027; el Compose de despliegue usa otro nombre de proyecto y no puede tocar el volumen de la campaña; no se levantan los dos a la vez (D-117) |
| Falta de tiempo | Recortar por este orden: fase 5b, fase 4b, partes de la web. El núcleo es simulador + adaptadores + collector + motor |

---

## 16. Cambios de la v3 respecto a la v2

| Tema | v2 | v3 |
|---|---|---|
| Hardware | 7 tipos, 3 zonas genéricas | Escalón «núcleo» (unos 100 €) en la planta 3; planta baja virtual (D-27, D-28) |
| Vivienda | Salón, dormitorio, exterior | Tres plantas, `floor` por zona y `serves` por equipo de clima (D-01, D-02) |
| Validación | ≥ 7/8 en simulación; escenario H-1a | A-B-A sobre MC-3, L-1a, E-4; curvas de sensibilidad; H-1a fijo/no evaluable (D-03, D-19, D-20) |
| Origen del dato | No existía | `origin` en lectura, punto, resultado y web (D-28) |
| Infraestructura | Todo en Docker, USB mapeado | Z2M nativo en Windows; Mosquitto y TimescaleDB en Docker (D-07, D-09) |
| Plataforma | OpenRemote (fase 7) | Eliminada; Orion como trabajo futuro (D-10) |
| Base de datos | Una, sin decidir | TimescaleDB con `sri_real` y `sri_sim`; `raw_messages` (D-11, D-12) |
| Confianza | Sin definir | Bootstrap por días (D-14); después, submuestras sin reposición (D-85) |
| Cálculo SRI | Simplificado primero | Oficial desde la fase 1 (D-15) |
| Exterior y luz natural | Sensor exterior; `pv_power` | Open-Meteo con `http-poll` (D-26) |
| Inversor | Modbus TCP del instalador | AP Wi-Fi propio o FusionSolar; sin batería; con medidor (D-23, D-25) |
| Web | Vue o React | React + Vite; etiquetas «simulado»; evidencias agregadas |
| Fases | 0–8 con OpenRemote | 0–7 sin OpenRemote; calendario revisado (D-22) |

---

## 17. Cambios de la v3.1 (decisiones de la memoria, 08/11/2026)

| Tema | v3 | v3.1 |
|---|---|---|
| FIWARE | Exportación NGSI-LD como trabajo futuro (D-10) | Fase 5b recortable: exportación opcional a Orion-LD (perfil `fiware`); nunca dependencia (D-48, D-49) |
| Códigos de servicio | H-1a, MC-3… sin aclarar su origen | Marcados como identificadores internos hasta la hoja oficial (D-35) |
| Ingesta | Adaptadores → MQTT canónico → collector | Un solo proceso (`pnpm ingest`) que escribe y publica los topics canónicos (D-52) |
| Luz del dormitorio P3 | Bombilla Hue en el plafón | Lámpara de mesita con enchufe S60ZBTPF; el plafón no se monitoriza (D-51) |
| Cierre de la fase 1 | Con el catálogo parcial (D-34) | Abierta hasta tener los 9 dominios del catálogo (D-50) |
| Resultado | «SRI» | Siempre «estimación del SRI», nunca puntuación oficial (D-47) |
| Almacenamiento (E-3) | 0 fijo en la vivienda (D-04) | «No presente» en la vivienda; 7 servicios en la vivienda y 8 en simulación; perfil `sim-building-2` con batería (D-46) |
| Campaña | A-B-A (D-19) | Seis semanas: referencia, escenario 1 y escenario 2, sin acumular cambios (D-45) |
| Plataforma IoT | OpenRemote eliminada (D-10) | Sin plataforma de terceros; motivos documentados; `DataSource` con una sola implementación (D-44) |

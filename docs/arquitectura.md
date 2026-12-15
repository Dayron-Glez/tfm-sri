# Arquitectura del sistema

Cómo está hecho el sistema que mide un edificio y calcula la **estimación del SRI** (nunca una puntuación ni un certificado oficial, D-47). Cada sección explica una vista y enlaza su diagrama, generado con la skill archify (D-117). Los diagramas son HTML autónomos: los enlaces los abren en GitHub Pages, y descargados se abren en el navegador sin conexión. Sirven también como figuras de la memoria.

| Vista | Diagrama | Qué responde |
|---|---|---|
| [Capas](#capas) | [capas.html](https://dayron-glez.github.io/tfm-sri/arquitectura/capas.html) | Qué piezas hay y quién habla con quién |
| [Flujo de datos](#flujo-de-datos) | [flujo-datos.html](https://dayron-glez.github.io/tfm-sri/arquitectura/flujo-datos.html) | Cómo llega una lectura hasta la web, con su `origin` |
| [El motor](#el-motor) | [motor.html](https://dayron-glez.github.io/tfm-sri/arquitectura/motor.html) | Qué pasa al pedir una estimación del SRI |
| [Modelo de datos](#modelo-de-datos) | [datos.html](https://dayron-glez.github.io/tfm-sri/arquitectura/datos.html) | Qué se guarda y en qué base |
| [Despliegue](#despliegue) | [despliegue.html](https://dayron-glez.github.io/tfm-sri/arquitectura/despliegue.html) | Qué corre en Docker, qué fuera y qué se publica |

El porqué de cada decisión está en [`decisiones.md`](decisiones.md), con su número (D-nn). El plan completo, en [`PLAN.md`](../PLAN.md).

## Principios

Cinco reglas atraviesan todas las vistas (PLAN §5.4):

1. **Lo general cubre cualquier edificio; la vivienda es solo configuración.** Un edificio nuevo, o una instalación nueva con un protocolo ya soportado, es un perfil en `config/edificios/` y un mapa en `config/mapas/`, no código. El motor no conoce nombres de dispositivos ni de zonas: solo el modelo canónico y las capacidades.
2. **`origin` (`measured` | `simulated`) viaja en todo el recorrido:** perfil → `Reading` → `points` (parte de su clave única) → resultado de cada regla → web, donde lo simulado siempre se etiqueta (D-28). Los datos simulados nunca entran en la validación real.
3. **Dos bases separadas** (D-11): `sri_real`, la vivienda con sus instalaciones virtuales, y `sri_sim`, los backfills y los edificios simulados. Un backfill nunca escribe en `sri_real`.
4. **El simulador habla los protocolos nativos**, no el formato canónico, y lee el perfil para saber qué simular. En vivo publica el JSON de Zigbee2MQTT y levanta un servidor Modbus TCP; la respuesta HTTP de la meteorología la simula solo el backfill, en memoria (en vivo se usa Open-Meteo real). Así los adaptadores se prueban de verdad.
5. **FIWARE es opcional** (D-48, D-49): la exportación NGSI-LD es solo una salida. Nada del núcleo lee del broker, y sin el perfil `fiware` todo funciona igual. No hay plataforma IoT de terceros (D-44).

## Capas

[Ver el diagrama](https://dayron-glez.github.io/tfm-sri/arquitectura/capas.html)

| Capa | Qué hace | Paquete | Decisiones |
|---|---|---|---|
| Dispositivos y fuentes | Sensores y enchufes Zigbee, el inversor (Modbus TCP), la meteorología (Open-Meteo por HTTP) o el simulador, que habla los mismos protocolos | `simulator` | D-28, D-38 |
| Conexión | Un adaptador por protocolo lee el dato nativo y lo convierte en lectura canónica con los mapas de `config/mapas/` | `connectors` | D-13 |
| Mensajería | Mosquitto; cada lectura se publica en `sri/{edificio}/{zona}/{instalación}/{métrica}`. Es solo una salida: la lee el exportador NGSI-LD, y ni la ingesta, ni el motor, ni la web se suscriben a ella | infra | D-52, D-66 |
| Almacenamiento | La ingesta corre en un solo proceso: adaptadores, escritura en TimescaleDB y mensajes crudos. Las exportaciones de FusionSolar rellenan los huecos del inversor | `collector` | D-09, D-11, D-52, D-97 |
| Evaluación | Aplicabilidad de los 54 servicios, dataset, KPIs, reglas, confianza, cálculo y comparación con el diario | `engine` | D-75, D-85, D-93 |
| Presentación | La API (solo lectura, contrato zod) y la web en React | `engine/api`, `web` | D-96 |
| Automatizaciones | Reglas locales que escuchan los topics nativos de Zigbee2MQTT (no los canónicos) y cortan o encienden enchufes según los sensores | `automations` | D-62 |
| Interoperabilidad (opcional) | Exporta el último estado y la estimación del SRI a Orion-LD en NGSI-LD | `ngsi-ld-export` | D-48, D-49 |

`shared` es la base común: el modelo canónico, los esquemas zod de toda la configuración y el contrato de la API.

Mosquitto aparece dos veces en el recorrido: antes de los adaptadores, con los topics nativos de Zigbee2MQTT (`zigbee2mqtt/#`), y después de la ingesta, con los canónicos (`sri/#`), que son solo una salida. Los adaptadores no son un proceso aparte: corren dentro de la ingesta (D-52).

## Flujo de datos

[Ver el diagrama](https://dayron-glez.github.io/tfm-sri/arquitectura/flujo-datos.html)

Una lectura nace en su protocolo nativo: un mensaje de Zigbee2MQTT, un registro Modbus del inversor o una respuesta de Open-Meteo. El adaptador de su protocolo la traduce, con el mapa de esa instalación, a un `Reading` canónico que lleva el `origin` de la instalación en el perfil. La ingesta la publica en su topic canónico y la escribe en TimescaleDB. La serie se identifica en `points` por edificio, zona, instalación, métrica y `origin`, y cada valor va a `measurements`.

El motor lee las series por su `DataSource` y prepara el dataset: remuestreo y huecos (D-75). Cada regla decide un nivel con su `origin`, de modo que la web marca «simulado» todo lo que sale de una serie simulada, y la comparación con el diario las deja fuera de la validación real.

`sri_real` recibe solo la ingesta de la vivienda y sus instalaciones virtuales; ahí `origin` separa lo medido de lo simulado. `sri_sim` recibe los backfills: semanas de simulación escritas en canónico, como la campaña simulada de la memoria (D-93, D-101). El backfill conserva el `origin` del perfil, así que en `sri_sim` puede haber series `measured` que son simuladas: allí lo que marca la simulación es la base, y la API y la web tratan todo `sri_sim` como simulado. El backfill se niega a escribir en otra base que no sea `sri_sim`; la ingesta escribe en la que diga `PGDATABASE`.

## El motor

[Ver el diagrama](https://dayron-glez.github.io/tfm-sri/arquitectura/motor.html)

La web pide la estimación de un edificio para una ventana de días (1 a 62; en `sri_real`, hasta ayer). La API la calcula al pedirla y la guarda: la misma ventana no se recalcula hasta que se pulsa «Recalcular» (D-96).

1. **Aplicabilidad:** qué servicios del catálogo de 54 se infieren con regla, cuáles se declaran y cuáles no aplican, según el perfil.
2. **Dataset:** las series de la ventana, remuestreadas, con los huecos marcados (D-75).
3. **Reglas y KPIs:** cada uno de los 8 servicios con regla calcula sus KPIs (funciones puras sobre el dataset) y les aplica los umbrales de `config/umbrales.yaml`, congelados en el tag `reglas-v1` (D-21). Cada resultado dice si usa datos simulados.
4. **Confianza:** la misma regla, repetida sobre submuestras de días sin reposición; cuanto más coinciden con el nivel, más confianza (D-85).
5. **Cálculo:** el método oficial con las ponderaciones del catálogo, que son datos (`config/`) y no código.

Cada ventana calculada se guarda en memoria (una por edificio, base y ventana); dos peticiones iguales a la vez se calculan una sola vez, y un fallo no se guarda.

La respuesta pasa por su esquema zod antes de salir: el contrato se cumple o la ruta falla.

## Modelo de datos

[Ver el diagrama](https://dayron-glez.github.io/tfm-sri/arquitectura/datos.html)

Las dos bases (D-11) tienen el mismo esquema, que crea el collector con sus migraciones (`packages/collector/migrations/`). `points` identifica cada serie, con `origin` en su clave única. `measurements` guarda los valores en el tiempo. `raw_messages` guarda los mensajes nativos tal como llegaron, y `source_states` el estado de cada fuente (leyendo, sin red, sin dispositivo). Nunca se reescribe el pasado: un cambio de origen crea una serie nueva.

## Despliegue

[Ver el diagrama](https://dayron-glez.github.io/tfm-sri/arquitectura/despliegue.html)

Fuera de la vivienda, el sistema se despliega con `docker-compose.yml` (D-117), en Windows, macOS o Linux. Es una sola imagen del proyecto, en dos etapas: compila la web y ejecuta los `.ts` con Node, sin compilar (D-29). Cada servicio es esa imagen con otro comando.

| Perfil | Servicios | Para qué |
|---|---|---|
| (siempre) | `timescaledb`, `mosquitto`, `api` | La base, el broker y la API, que sirve también la web compilada |
| `demo` | `demo-seed` | Genera una vez en `sri_sim` la campaña simulada de `config/demo.yaml` |
| `edificio` | `ingest`, `automations` | Medir un edificio real (`SRI_BUILDING`), con reinicio automático |
| `zigbee` | `zigbee2mqtt` | Zigbee2MQTT con el receptor USB (`ZIGBEE_SERIAL`), solo en Linux |
| `fiware` | `orion-ld`, `orion-mongo`, `orion-troe` | El broker NGSI-LD, opcional, con su histórico (TRoE, D-128) |
| `red` | `orion-ld`, `orion-mongo`, `orion-troe`, `red-seed`, `red-visor` y, por edificio, `red-mosquitto-N`, `red-sim-N`, `red-ingest-N`, `red-ngsi-N` | La red de demo NGSI-LD: dos edificios simulados en vivo publican en el mismo broker, y un visor aparte la lee, con la evolución de cada medida (D-127, D-128) |

La configuración (`config/`) se monta de solo lectura: cambiar de edificio no exige reconstruir la imagen. La web y el broker se publican en `127.0.0.1` salvo que se pida otra cosa (`SRI_BIND`), y la base no publica ningún puerto. En Linux, Zigbee2MQTT corre en el perfil `zigbee`, con su configuración en `infra/zigbee2mqtt/data/`: esa carpeta lleva la clave de la red, así que no entra ni en el repositorio ni en la imagen. En Windows y macOS corre fuera de Docker, porque allí Docker no puede usar el receptor USB, y se conecta al broker por su puerto publicado.

Cómo se pone en marcha, paso a paso, está en el [manual de despliegue](despliegue.md).

La vivienda de la campaña es la variante Windows del autor: Zigbee2MQTT nativo (D-07, D-61), Mosquitto y TimescaleDB con `docker-compose.dev.yml` y la ingesta y las automatizaciones con tareas programadas. Los dos Compose no se levantan a la vez: comparten puertos.

## Regenerar los diagramas

Cada diagrama sale de un candidato JSON en [`arquitectura/fuentes/`](arquitectura/fuentes/). Para cambiarlo, se edita el JSON y se vuelve a generar con archify; por ejemplo, el de capas:

```
node <skill archify>/bin/archify.mjs finalize architecture docs/arquitectura/fuentes/capas.architecture.json docs/arquitectura/capas.html --repo-root . --quality showcase
```

archify valida la forma del diagrama, no que el contenido sea cierto: cada cambio se contrasta antes con el código.

# TFM SRI — Evaluación automatizada del Smart Readiness Indicator con datos IoT

Infiere el nivel de los servicios del SRI europeo a partir de datos medidos (sensores Zigbee, inversor fotovoltaico, Open-Meteo) de una vivienda en Sevilla, y calcula con el método oficial una **estimación del SRI** (no es una puntuación ni un certificado oficial). El plan completo está en [`PLAN.md`](PLAN.md) y el porqué de cada decisión, en [`docs/decisiones.md`](docs/decisiones.md).

## Requisitos

- Node.js ≥ 22.18 (ejecuta los `.ts` directamente, sin compilar: D-29)
- pnpm 10
- Docker Desktop (con WSL 2)

## Primera vez

```bash
pnpm install
cp .env.example .env        # opcional: el compose y psql funcionan con los valores por defecto
pnpm infra:up               # Mosquitto + TimescaleDB (crea sri_real y sri_sim la primera vez)
pnpm test
pnpm typecheck
```

## Levantar el proyecto

Qué se puede levantar depende de la fase en la que esté el desarrollo (`PLAN.md` §12):

| Pieza | Comando | Disponible desde |
|---|---|---|
| Infraestructura (Mosquitto en `localhost:1883`, TimescaleDB en `localhost:5432`) | `pnpm infra:up` | Fase 0 ✅ |
| Web (React + Vite) en <http://localhost:5173> | `pnpm dev:web` | Fase 0 ✅ (esqueleto) |
| Simulador en tiempo real (`casa_basica`): Zigbee2MQTT en `zigbee2mqtt/#` + inversor Modbus TCP en `127.0.0.1:6607` | `pnpm sim` | Fase 1 ✅ |
| Adaptadores + collector (datos → `sri_real` / `sri_sim`) | — | Fase 2 |
| Motor (CLI `sri applicability`, `sri infer`, `sri compare`) | — | Fases 3 y 4 |
| API del motor (la web lee de aquí) | — | Fase 5 |
| Zigbee2MQTT nativo en Windows (hardware real) | — | Fase 6 |

Con Docker Desktop abierto, la infraestructura arranca sola (`restart: unless-stopped`).

## Comandos

| Comando | Qué hace |
|---|---|
| `pnpm infra:up` | Levanta Mosquitto y TimescaleDB |
| `pnpm infra:ps` | Estado de los contenedores |
| `pnpm infra:logs` | Logs de los contenedores en directo |
| `pnpm infra:stop` | Para los contenedores **sin borrar datos** |
| `pnpm fiware:up` / `pnpm fiware:stop` | Arranca o para el perfil opcional `fiware` (Orion-LD en `localhost:1026` + MongoDB). Nada del sistema lo necesita ([`docs/interoperabilidad-ngsi-ld.md`](docs/interoperabilidad-ngsi-ld.md)) |
| `pnpm dev:web` | Web en modo desarrollo (recarga al guardar) |
| `pnpm sim` | Simulador en tiempo real (`--building`, `--scenario`, `--mode full\|hybrid`, `--step-seconds`, `--seed`) |
| `pnpm sim:inverter` | Lee el inversor por Modbus con su mapa (`--host` para el real) |
| `pnpm test` / `pnpm test:watch` | Tests (Vitest) una vez / en continuo |
| `pnpm typecheck` | Comprobación de tipos de todo el monorepo |
| `pnpm --filter @sri/<paquete> add <lib>` | Añade una dependencia a un paquete |

### Ver los datos

```bash
docker exec tfm-sri-mosquitto-1 mosquitto_sub -t "#" -v          # todos los mensajes MQTT
docker exec tfm-sri-mosquitto-1 mosquitto_sub -t "zigbee2mqtt/#" -v   # solo los de Zigbee2MQTT (real o simulado)
docker exec -it tfm-sri-timescaledb-1 psql -U sri -d sri_sim       # consola SQL (o -d sri_real)
```

### ⚠️ Borrar los datos

`docker compose -f docker-compose.dev.yml down -v` elimina los volúmenes: **se pierden todas las mediciones** y las bases se recrean vacías. No usarlo a partir del inicio de la campaña (21/11/2026).

## Flujo de trabajo

- **Commits:** Conventional Commits en castellano (`tipo(ámbito): descripción`), atómicos y firmados. El hook `commit-msg` rechaza los que no siguen el formato.
- **Antes de cada commit** (Husky): Prettier formatea los ficheros preparados y se ejecutan los tests.
- **CI** (GitHub Actions): formato, tipos y tests en `main` y en cada PR, que recibe la etiqueta `test passed` o `test failed`.
- **Etiquetas:** en issues y PR salen solas de las casillas «Tipo de cambio» y «Área» de las plantillas (`.github/labels.json`).

| Comando | Qué hace |
|---|---|
| `pnpm format` / `pnpm format:check` | Formatea con Prettier / comprueba el formato (lo que mira la CI) |

## Estructura

```
config/        catálogo SRI, tipos de instalación, mapas, escenarios y perfiles de edificio (datos)
infra/         configuración de Mosquitto y del arranque de TimescaleDB
packages/
  shared/      modelo canónico, esquemas zod, carga de configuración
  connectors/  adaptadores por protocolo (mqtt-z2m, modbus-tcp, http-poll, file-import)
  simulator/   edificios simulados en protocolos nativos
  collector/   topics canónicos → TimescaleDB
  engine/      aplicabilidad, KPIs, reglas, confianza, estimación del SRI, API y CLI
  web/         web de resultados (React + Vite)
docs/          decisiones, compras y diario de escenarios
```

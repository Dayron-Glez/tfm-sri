# TFM SRI — Evaluación automatizada del Smart Readiness Indicator con datos IoT

Infiere el nivel de los servicios del SRI europeo a partir de datos medidos (sensores Zigbee, inversor fotovoltaico, Open-Meteo) de una vivienda en Sevilla, y calcula con el método oficial una **estimación del SRI** (no es una puntuación ni un certificado oficial). El plan completo está en [`PLAN.md`](PLAN.md) y el porqué de cada decisión, en [`docs/decisiones.md`](docs/decisiones.md).

**Documentación en línea: <https://dayron-glez.github.io/tfm-sri/>**, con la guía paso a paso del despliegue, los diagramas de arquitectura y los manuales.

**Para ponerlo en marcha en otro equipo** (la demo sin hardware, un edificio propio o datos ya medidos), con Docker Compose: [guía paso a paso](https://dayron-glez.github.io/tfm-sri/despliegue-guia.html) y [manual de despliegue](docs/despliegue.md). Cómo está hecho: [manual de arquitectura](docs/arquitectura.md). Este README es para desarrollar el proyecto.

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
| Infraestructura (Mosquitto de la vivienda en `localhost:1883`, Mosquitto de pruebas en `localhost:1884`, TimescaleDB en `localhost:5432`) | `pnpm infra:up` | Fase 0 ✅ |
| Web de resultados (React + Vite) en <http://localhost:5173>: resumen, edificio, servicio con su evidencia, escenarios y datos (necesita `pnpm api`) | `pnpm dev:web` | Fase 5 ✅ |
| Simulador en tiempo real (`basic_house`): Zigbee2MQTT en `zigbee2mqtt/#` del broker de pruebas + inversor Modbus TCP en `127.0.0.1:6607` | `pnpm sim -- --simulate-measured` | Fase 1 ✅ |
| Ingesta: adaptadores → `sri_real` / `sri_sim` + topics canónicos `sri/#` | `pnpm ingest` | Fase 2 ✅ |
| Backfill acelerado en `sri_sim` e informe de huecos | `pnpm backfill`, `pnpm gaps` | Fase 2 ✅ |
| Importar exportaciones de FusionSolar en los huecos del inversor (`sri_real`) | `pnpm import-exports` | Fase 6 |
| Campaña simulada: niveles del diario por fecha y zona (escenario `journal`) | `pnpm backfill -- --scenario journal` | Fase 4 |
| Motor: aplicabilidad de los 54 servicios para un perfil | `pnpm sri applicability` | Fase 3 |
| Motor: niveles de los servicios con regla y su confianza | `pnpm sri infer` | Fase 4 |
| Motor: estimación del SRI con el método oficial | `pnpm sri estimate` | Fase 4 |
| Motor: niveles inferidos semana a semana frente al diario de la campaña | `pnpm sri compare` | Fase 4 |
| Motor: escenarios difíciles y curvas de sensibilidad (simulación en memoria) | `pnpm sri sensitivity` | Fase 4 |
| API del motor (la web lee de aquí) en <http://127.0.0.1:3001> | `pnpm api` | Fase 5 ✅ |
| Exportación NGSI-LD opcional a Orion-LD (desactivada por defecto en `config/ngsi-ld/exportador.yaml`) | `pnpm fiware:up`, `pnpm ngsi-ld` | Fase 5b ✅ |
| Red de demo NGSI-LD: dos edificios simulados en vivo publican en el mismo broker, y un visor aparte en <http://127.0.0.1:8090> la lee | `docker compose --profile red up -d` | Fase 8 |
| Zigbee2MQTT nativo en Windows (hardware real), interfaz en <http://localhost:8080> | tarea programada `Zigbee2MQTT` | Fase 6 ✅ |

Con Docker Desktop abierto, la infraestructura arranca sola (`restart: unless-stopped`).

### Zigbee2MQTT (hardware real)

Corre nativo en Windows en `C:\zigbee2mqtt`, fuera del repositorio (D-61). Instalación, una sola vez:

1. `git clone --depth 1 https://github.com/Koenkk/zigbee2mqtt.git C:\zigbee2mqtt`, y dentro `pnpm install --frozen-lockfile` y `pnpm run build`.
2. Copiar [`infra/zigbee2mqtt/configuration.example.yaml`](infra/zigbee2mqtt/configuration.example.yaml) a `C:\zigbee2mqtt\data\configuration.yaml` y poner el `COM` del receptor (Administrador de dispositivos → Puertos).
3. En una terminal de administrador: `powershell -ExecutionPolicy Bypass -File infra\zigbee2mqtt\instalar-tarea.ps1`. Registra la tarea programada `Zigbee2MQTT`, que arranca con Windows sin iniciar sesión y espera a que Mosquitto acepte conexiones antes de lanzar Zigbee2MQTT. Si el script cambia, se vuelve a ejecutar igual.
4. Para que todo vuelva solo tras un reinicio (D-61): Docker Desktop solo arranca con la sesión abierta.
   - Docker Desktop → *Settings* → *General* → «Start Docker Desktop when you sign in to your computer».
   - Configuración → Cuentas → Opciones de inicio de sesión → desactivar «permitir solo el inicio de sesión de Windows Hello».
   - [Autologon](https://learn.microsoft.com/sysinternals/downloads/autologon) como administrador → contraseña de la cuenta (no el PIN) → *Enable*. Con cuenta de Microsoft: usuario = correo, dominio = `MicrosoftAccount`.
   - Bloqueo un minuto después de entrar, en una terminal de administrador:
     `$a = New-ScheduledTaskAction -Execute 'rundll32.exe' -Argument 'user32.dll,LockWorkStation'; $t = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME; $t.Delay = 'PT1M'; Register-ScheduledTask -TaskName 'BloquearTrasInicio' -Action $a -Trigger $t`

Al primer arranque, Zigbee2MQTT genera la clave de red y la escribe en su `configuration.yaml`. **Guarda una copia de `C:\zigbee2mqtt\data\` fuera del portátil**: sin la clave y `coordinator_backup.json` hay que volver a emparejar todos los dispositivos. Nunca se sube al repositorio.

- Parar: `Stop-ScheduledTask Zigbee2MQTT` y después cerrar el `node` que queda (`Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object CommandLine -like '*zigbee2mqtt*' | Invoke-CimMethod -MethodName Terminate`).
- Arrancar: `Start-ScheduledTask Zigbee2MQTT`.
- Registros: `C:\zigbee2mqtt\data\log\`.
- **Tras emparejar o reconfigurar un SNZB-02D**, volver a aplicarle los umbrales de informe de 0,2 °C y 2 % (D-63): Zigbee2MQTT le pone 1 °C y 1 %.

### Automatizaciones (vivienda)

Las arranca con Windows la tarea programada `Automatizaciones` (D-62), que espera a Mosquitto igual que Zigbee2MQTT. Instalación, una vez y otra si cambia el script, en una terminal de administrador: `powershell -ExecutionPolicy Bypass -File infra\automatizaciones\instalar-tarea.ps1`.

- Solo actúan las reglas con `enabled: true`. Tras cambiar la configuración: `Stop-ScheduledTask Automatizaciones`, cerrar el `node` que queda (`Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object CommandLine -like '*run.ts*' | Invoke-CimMethod -MethodName Terminate`) y `Start-ScheduledTask Automatizaciones`.
- Registro de lo que hacen: `%ProgramData%\tfm-sri\automatizaciones.log`.

### Ingesta (vivienda)

La arranca con Windows la tarea programada `Ingesta` (D-64), que espera a Mosquitto y a TimescaleDB y escribe siempre en `sri_real`. Instalación, una vez y otra si cambia el script, en una terminal de administrador: `powershell -ExecutionPolicy Bypass -File infra\ingesta\instalar-tarea.ps1`.

- Tras cambiar el perfil o los mapas: `Stop-ScheduledTask Ingesta`, cerrar el `node` que queda (igual que arriba, con `'*ingest.ts*'`) y `Start-ScheduledTask Ingesta`.
- Estado de los adaptadores, cada minuto: `%ProgramData%\tfm-sri\ingesta.log`.
- Durante la campaña, esta copia del repositorio se queda en `main`: las tres tareas leen de aquí la configuración.
- **La planta baja virtual** (D-68) la publica la tarea `Simulador`, en modo `hybrid`: `powershell -ExecutionPolicy Bypass -File infra\simulador\instalar-tarea.ps1` en una terminal de administrador. Log en `%ProgramData%\tfm-sri\simulador.log`; para reiniciarla, como las demás, con `'*cli.ts*'`.
- **El inversor** se lee por su punto de acceso con el adaptador USB (TP-Link), dedicado a él (D-67). Con `<SSID>` = el nombre `SUN2000-…` del inversor y `<adaptador>` = el nombre del TP-Link en `netsh wlan show interfaces`:
  `netsh wlan set profileparameter name="<SSID>" interface="<adaptador>" connectionmode=auto` y `netsh wlan set profileorder name="<SSID>" interface="<adaptador>" priority=1`. El TP-Link no debe tener el perfil de la Wi-Fi de casa (`netsh wlan show profiles interface="<adaptador>"`): si lo tiene, tras un corte del punto de acceso se queda en la de casa. Ojo: al borrarlo en el TP-Link, Windows lo borró también del adaptador interno; ten la contraseña a mano (D-67).

## Comandos

| Comando | Qué hace |
|---|---|
| `pnpm infra:up` | Levanta los dos Mosquitto (vivienda y pruebas) y TimescaleDB |
| `pnpm infra:ps` | Estado de los contenedores |
| `pnpm infra:logs` | Logs de los contenedores en directo |
| `pnpm infra:stop` | Para los contenedores **sin borrar datos** |
| `pnpm fiware:up` / `pnpm fiware:stop` | Arranca o para el perfil opcional `fiware` (Orion-LD en `localhost:1026` + MongoDB). Nada del sistema lo necesita ([`docs/interoperabilidad-ngsi-ld.md`](docs/interoperabilidad-ngsi-ld.md)) |
| `pnpm dev:web` | Web de resultados en modo desarrollo, con `pnpm api` en marcha (Vite le pasa `/api`). Cinco secciones: resumen (estimación del SRI y niveles), edificio (zonas, instalaciones y los 54 servicios), servicio (evidencia y gráficas por días), escenarios (la campaña frente al diario) y datos (estado de la ingesta en 24 h). Lo simulado lleva la etiqueta «simulado» (D-28, D-96) |
| `pnpm sim` | Simulador en tiempo real (`--building`, `--scenario`, `--mode full\|hybrid`, `--step-seconds`, `--seed`). En `full`, un perfil con instalaciones reales exige `--simulate-measured` (D-57); `hybrid` simula solo las virtuales, con el tiempo real de Open-Meteo. `full` publica en el broker de pruebas (`localhost:1884`) y `hybrid` en el de la vivienda (D-66); `--mqtt` lo cambia |
| `pnpm ingest` | Ingesta del perfil (`--building`): lee los adaptadores, escribe en la base de `PGDATABASE` y publica `sri/#`. `--modbus-host 127.0.0.1` lee el inversor del simulador. En la vivienda la arranca con Windows la tarea `Ingesta` (D-64) |
| `pnpm backfill` | Semanas simuladas en segundos, solo en `sri_sim` (`--building`, `--scenario`, `--from AAAA-MM-DD`, `--days`, `--seed`, `--raw`). Con `--scenario journal`, los niveles cambian por fecha y zona según `docs/escenarios.csv` (D-92) |
| `pnpm gaps` | Informe de huecos de un perfil (`--building`, `--from`, `--to`); sale con código 1 si hay huecos inesperados |
| `pnpm import-exports` | Importa exportaciones de una plataforma en una instalación con respaldo por ficheros: `-- --installation inverter <ficheros o carpetas>` (`--building`). Solo escribe en los huecos de la fuente en directo y reimportar no duplica nada; va a `sri_real` si no se indica `PGDATABASE` (D-97) |
| `pnpm sri applicability` | Clasifica los 54 servicios para un perfil (`--building`, `--json`) y dice qué falta instalar para evaluar cada regla con datos medidos (D-74). No lee la base de datos: las series salen de los mapas |
| `pnpm sri infer` | Estimación de los niveles de los servicios con regla de un edificio, con su confianza y sus evidencias (`--building`, `--from AAAA-MM-DD`, `--to AAAA-MM-DD` sin incluirlo, en días locales; `--database sri_real\|sri_sim`, `--json`). Marca los niveles que usan datos simulados (D-28, D-89) |
| `pnpm sri estimate` | Estimación del SRI con el método oficial (Sur de Europa, residencial) a partir de los niveles de `sri infer` y de los declarados en el perfil, con las mismas opciones. Da el total, la clase, las funcionalidades clave, los criterios y la cobertura. Los no evaluables quedan fuera del cálculo (D-91). No es un certificado oficial (D-47) |
| `pnpm sri compare` | Niveles inferidos semana a semana frente a `docs/escenarios.csv`: aciertos, matriz de confusión, semana en que se detecta y se estabiliza cada cambio de nivel y cobertura de datos de cada nivel (`--building`, `--database sri_real\|sri_sim`, `--export <carpeta>` para los CSV y una gráfica de estabilidad por servicio en SVG, `--json`). En `sri_real` compara solo las semanas acabadas, y las unidades con datos simulados van aparte; en `sri_sim`, todo es simulación (D-28, D-93) |
| `pnpm sri sensitivity` | Simula en memoria los escenarios de `config/sensibilidad.yaml` y da el acierto de las reglas frente a días de datos, huecos y ruido, los días que necesita cada servicio y los niveles de los escenarios difíciles (`--config`, `--export <carpeta>` para los CSV, `--json`). Tarda unos minutos y no escribe en ninguna base (D-94) |
| `pnpm api` | API del motor en <http://127.0.0.1:3001> (`API_PORT` y `API_HOST` lo cambian): `GET /api/buildings`, `GET /api/buildings/:id` y, con `?database=sri_real\|sri_sim`, `…/estimate` y `…/services/:serviceId` (`&from=&to=`, por defecto los últimos 7 días), `…/comparison`, `…/data-status` (últimas 24 h) y `POST …/refresh`, que vacía lo calculado. Las respuestas siguen el contrato zod de `@sri/shared/api`, y las gráficas de evidencia son por días (D-96) |
| `pnpm sim:inverter` | Lee el inversor por Modbus con su mapa (`--host` para el real) |
| `pnpm automations` | Automatizaciones locales de [`config/automatizaciones.yaml`](config/automatizaciones.yaml) con `enabled: true` (D-62). `-- --force <id>` prueba una regla desactivada; `-- --dry-run` evalúa todas sin actuar, solo anota lo que haría. En la vivienda las arranca con Windows la tarea `Automatizaciones` (ver abajo) |
| `pnpm test` / `pnpm test:watch` | Tests (Vitest) una vez / en continuo |
| `pnpm test:coverage` | Toda la suite y la cobertura de los KPIs (`packages/engine/src/kpi`); falla por debajo del 90 %, también en la CI |
| `pnpm typecheck` | Comprobación de tipos de todo el monorepo |
| `pnpm --filter @sri/<paquete> add <lib>` | Añade una dependencia a un paquete |

### Ver los datos

```bash
docker exec tfm-sri-mosquitto-1 mosquitto_sub -t "#" -v          # todos los mensajes MQTT
docker exec tfm-sri-mosquitto-1 mosquitto_sub -t "zigbee2mqtt/#" -v   # solo los de Zigbee2MQTT (real o simulado)
docker exec tfm-sri-mosquitto-1 mosquitto_sub -t "sri/#" -v           # lecturas canónicas que publica la ingesta
docker exec tfm-sri-mosquitto-test-1 mosquitto_sub -t "#" -v     # broker de pruebas: tests y simulador (D-66)
docker exec -it tfm-sri-timescaledb-1 psql -U sri -d sri_sim       # consola SQL (o -d sri_real)
```

### Probar la ingesta con el simulador

Siempre en `sri_sim` y con el broker de pruebas: el simulador en modo `full` inventa también las instalaciones reales, y en el broker de la vivienda la tarea `Ingesta` las guardaría en `sri_real` (D-66).

```bash
pnpm sim -- --simulate-measured                                   # terminal 1
PGDATABASE=sri_sim pnpm ingest -- --mqtt mqtt://localhost:1884 --modbus-host 127.0.0.1   # terminal 2
PGDATABASE=sri_sim pnpm backfill -- --from 2026-10-01 --days 42  # o 6 semanas de golpe
PGDATABASE=sri_sim pnpm gaps -- --from 2026-10-01 --to 2026-11-12
```

### ⚠️ Borrar los datos

`docker compose -f docker-compose.dev.yml down -v` elimina los volúmenes: **se pierden todas las mediciones** y las bases se recrean vacías. No usarlo a partir del inicio de la campaña (21/11/2026).

## Flujo de trabajo

- **Ramas y PR** (D-59): `main` está protegida y solo cambia por PR con la CI en verde. Cada entregable es una issue (con el *milestone* de su fase), una rama `tipo/n-descripcion` y un PR con `Closes #n`, que se fusiona con commit de merge.

```bash
git switch main && git pull
git switch -c feat/2-catalogo-dominios
git push -u origin feat/2-catalogo-dominios
gh pr create --web                 # abre la plantilla: marca tipo y área y pon Closes #n
```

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

## Licencia y fuentes

El código está bajo la licencia [MIT](LICENSE), © 2026 Dayron González García.

Los datos del catálogo del SRI en [`config/catalogo.json`](config/catalogo.json) **no** están bajo esa licencia. Son los códigos de los 54 servicios, sus niveles, impactos y ponderaciones, y las clases. Proceden de la hoja de cálculo oficial del paquete de evaluación del SRI, versión 4.6, de la Comisión Europea (DG ENER), que se descarga de su biblioteca pública de CIRCABC. Se extraen con [`scripts/extraer_hoja_sri.py`](scripts/extraer_hoja_sri.py), que cita la hoja y el rango de cada dato (D-69). El `.xlsx` no se versiona (D-36).

Lo que calcula el sistema es una **estimación del SRI** con el método oficial. No es una puntuación ni un certificado oficial (D-47).

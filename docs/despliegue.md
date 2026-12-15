# Manual de despliegue

Cómo poner en marcha el sistema en un equipo que nunca lo ha visto: para verlo funcionar con un edificio simulado (modo demo), para medir un edificio con sus sensores o para analizar datos ya medidos. Todo corre con Docker Compose, igual en Windows, macOS y Linux (D-117).

Lo que se obtiene es una **estimación del SRI**, calculada con el método oficial a partir de los datos. No es una puntuación ni un certificado oficial (D-47).

| Para | Ve a |
|---|---|
| Ver el sistema sin hardware, en unos minutos | [Modo demo](#2-modo-demo) |
| Medir un edificio con sensores | [Edificio propio](#3-edificio-propio) |
| Analizar datos ya medidos | [Datos ya medidos](#35-datos-ya-medidos) |
| Copias, actualizaciones y registros | [Operación](#5-operación) |
| Algo no funciona | [Problemas frecuentes](#7-problemas-frecuentes) |

**¿Primera vez?** Empieza por la [guía paso a paso](https://dayron-glez.github.io/tfm-sri/despliegue-guia.html): una página con el camino dibujado y, en cada paso, los comandos listos para copiar, los enlaces oficiales y lo que debes ver si ha ido bien. También se puede descargar `docs/despliegue-guia.html` y abrirla sin conexión. Este manual es la referencia completa.

Qué corre en cada contenedor y qué se publica está en el [diagrama de arquitectura del despliegue](https://dayron-glez.github.io/tfm-sri/arquitectura/despliegue.html) y en el [manual de arquitectura](arquitectura.md#despliegue).

## 1. Qué hace falta

- **Docker con Compose v2:**
  - Windows y macOS: [Docker Desktop](https://docs.docker.com/desktop/). En Windows, con WSL 2, que el instalador propone activar. Docker Desktop tiene que estar abierto para usar `docker`.
  - Linux: [Docker Engine](https://docs.docker.com/engine/install/) con el plugin de Compose. Para usar `docker` sin `sudo`, añade tu usuario al grupo `docker` (`sudo usermod -aG docker $USER`) y vuelve a entrar en la sesión. Si no, antepón `sudo` a cada comando.
  - Para comprobarlo, `docker compose version` tiene que responder con la v2.
- **[Git](https://git-scm.com/downloads)**, para obtener el proyecto. También vale la copia entregada con el TFM: en ese caso, el paso 1 de la demo es descomprimirla y entrar en su carpeta.
- **Equipo:** cualquiera de 64 bits que mueva Docker (Docker Desktop pide al menos 4 GB de RAM), con unos GB libres para las imágenes. La demo ocupa unos 330 MB en la base.
- **Para medir un edificio de forma continua,** un equipo Linux siempre encendido: un mini PC o una Raspberry Pi de 64 bits. Ahí Docker es un servicio del sistema y arranca sin abrir sesión, y el receptor Zigbee puede ir dentro de Docker (perfil `zigbee`). Un portátil Windows también sirve, con más piezas: es la [variante del autor](#6-variante-windows-del-autor).
- **Hardware, solo para medir:** un receptor Zigbee compatible con Zigbee2MQTT y los sensores y enchufes del edificio. La lista que se usó, con precios y el porqué de cada modelo, está en [`compras.md`](compras.md). Para la demo no hace falta nada.

## 2. Modo demo

Enseña el sistema con la campaña simulada de la memoria: 44 días de la vivienda en el escenario `journal`, con semilla fija (D-93, D-101). Dos ejecuciones desde cero dan la misma estimación del SRI, y la CI lo comprueba en cada cambio. Todo lo que se ve lleva la etiqueta «simulado».

1. **Obtener el proyecto** y entrar en su carpeta:

   ```bash
   git clone https://github.com/Dayron-Glez/tfm-sri.git
   cd tfm-sri
   ```

2. **Crear el `.env`** a partir del ejemplo:

   ```bash
   cp .env.example .env          # Linux y macOS
   Copy-Item .env.example .env   # Windows (PowerShell)
   ```

   Abre `.env` y cambia `PGPASSWORD=sri_dev` por una contraseña propia. Queda guardada en la base al primer arranque.

3. **Arrancar el núcleo y la demo:**

   ```bash
   docker compose --profile demo up -d
   ```

   La primera vez construye la imagen del proyecto, que tarda unos minutos. Después, `demo-seed` genera la campaña en `sri_sim`, que tarda unos 3 minutos. Para seguir el progreso:

   ```bash
   docker compose logs -f demo-seed
   ```

   Termina con una línea `[demo] … lecturas, … medidas nuevas en … s`, y el contenedor se para solo. Si se vuelve a lanzar, dice que la campaña ya está y no hace nada. Si se cortó a medias, la completa sin duplicar datos.

4. **Abrir la web** en <http://127.0.0.1:8080/#resumen?base=sri_sim&desde=2026-12-12&hasta=2026-12-19>.

   El enlace abre la base simulada (`base=sri_sim`) y una semana del escenario 1. La web abre por defecto la base real, que en la demo está vacía; se cambia abajo a la izquierda, en «Base de datos». El primer cálculo de una semana tarda unos segundos; después se guarda.

Para pararla: `docker compose --profile demo down`. Los datos se conservan; para borrarlos, `docker compose --profile demo down --volumes` (ver [Operación](#5-operación)).

### 2.1 Red de demo NGSI-LD (opcional)

Enseña la interoperabilidad (D-49, D-127). Dos edificios simulados, el edificio 2 de Sevilla y un piso de Madrid, tienen cada uno su propio sistema y publican en un mismo broker NGSI-LD (Orion-LD), como lo haría una red de edificios. Un visor aparte, que no usa nada del sistema, lee el broker y los enseña.

1. **Arrancarla**, con el `.env` ya creado (pasos 1 y 2 de arriba):

   ```bash
   docker compose --profile red up -d
   ```

   Primero `red-seed` rellena en `sri_sim` los últimos 7 días de cada edificio, en menos de un minuto. Después arrancan los simuladores, que hablan los protocolos nativos (Zigbee2MQTT y Modbus TCP), las ingestas y los exportadores.

2. **Abrir el visor** en <http://127.0.0.1:8090> (`VISOR_PORT`). Cada edificio sale con su estimación del SRI de esos 7 días y el último valor de cada equipo. Los valores llegan como en un edificio real: los del inversor, la batería y el cargador del edificio 2, cada 30 s; los de los sensores y enchufes Zigbee, cuando cambian. Bajo cada valor, una línea dibuja su evolución desde que arrancó la red (como mucho, las últimas 6 h), leída del histórico del broker. La página se recarga sola. Todo lleva la marca «Simulado», y la ocupación no sale de ningún edificio.

3. **Consultar el broker directamente**, como lo haría cualquier otro sistema NGSI-LD. Por ejemplo, las estimaciones del SRI de toda la red:

   ```bash
   curl -s -G http://127.0.0.1:1026/ngsi-ld/v1/entities -d type=KeyPerformanceIndicator -d options=keyValues \
     -H 'Link: <https://raw.githubusercontent.com/smart-data-models/dataModel.KeyPerformanceIndicator/master/context.jsonld>; rel="http://www.w3.org/ns/json-ld#context"; type="application/ld+json"'
   ```

   El broker guarda también el histórico y lo sirve con la API temporal NGSI-LD (`/ngsi-ld/v1/temporal/entities`). Más consultas en [interoperabilidad-ngsi-ld.md](interoperabilidad-ngsi-ld.md).

La red escribe solo en `sri_sim` y no toca la campaña simulada del modo demo: la vivienda no entra en la red. Hace falta conexión a internet: el broker descarga los contextos de los Smart Data Models y la meteorología es la real (Open-Meteo). La bomba de calor del edificio 2 sale sin valores recientes: habla HTTP, y en vivo el simulador no la sirve.

Para pararla: `docker compose --profile red down`. El histórico del broker se queda en el volumen `sri_orion-troe-data`; para empezar de cero, `docker volume rm sri_orion-troe-data` con la red parada (no uses `down --volumes`: borraría también la base del despliegue). No se reinicia sola tras apagar el ordenador; se vuelve a lanzar con el mismo `up`.

## 3. Edificio propio

Medir un edificio es configuración, no código: un perfil en `config/edificios/`, los mapas de sus dispositivos en `config/mapas/` y sus sensores conectados. La carpeta `config/` se monta en los contenedores de solo lectura, así que cambiarla no exige reconstruir la imagen.

### 3.1 El perfil del edificio

Un perfil es un YAML con el edificio, sus zonas y sus instalaciones. Los dos de ejemplo son [`seville-house.yaml`](../config/edificios/seville-house.yaml) (la vivienda) y [`sim-building-2.yaml`](../config/edificios/sim-building-2.yaml) (un edificio simulado con bomba de calor, ACS, cargador y batería). El esquema completo, con lo que acepta cada campo, está en [`packages/shared/src/profile.ts`](../packages/shared/src/profile.ts).

```yaml
building: mi-edificio # id: minúsculas, dígitos, «_» y «-»
name: Mi edificio # nombre para la web
timezone: Europe/Madrid
location: { lat: 40.42, lon: -3.70 } # para la meteorología

zones:
  - { id: salon, kind: interior, floor: 0, use: living }
  - { id: exterior, kind: exterior }

installations:
  - id: salon_ambiente
    type: environment_sensor
    zone: salon
    connector: mqtt-z2m
    source:
      devices: [{ id: salon_temp, model: SNZB-02D }] # id = friendly_name en Zigbee2MQTT

  - id: tiempo
    type: weather_service
    zone: exterior
    connector: http-poll
    source: { provider: open-meteo, every: 15m, vars: [temperature_2m, shortwave_radiation] }
```

- **`type`** es un tipo de [`config/instalaciones.json`](../config/instalaciones.json). De él salen sus capacidades, que deciden qué servicios del SRI se pueden evaluar.
- **`serves`** dice qué zonas atiende un equipo de climatización. La regla H-1a solo compara zonas servidas por el mismo equipo.
- **`origin`** es `measured` por defecto. Con `simulated`, la instalación la simula el simulador y todo lo que sale de ella se etiqueta en la web (D-28).
- **Una instalación sin `connector`** es declarativa: su nivel va en `declarative`, como el de un cuestionario (D-24).

Para comprobar el perfil y saber qué se podrá evaluar con él:

```bash
docker compose run --rm api node packages/engine/src/cli.ts applicability --building mi-edificio
```

Clasifica los 54 servicios del catálogo y dice, para cada regla, qué falta instalar para evaluarla con datos medidos (D-74). Si el perfil tiene un error, lo dice y no sigue. No lee la base de datos.

### 3.2 Sensores Zigbee

El adaptador `mqtt-z2m` lee los mensajes que Zigbee2MQTT publica en el broker del despliegue (`zigbee2mqtt/<friendly_name>`). Cada modelo necesita su mapa en `config/mapas/z2m/`. Hoy hay mapas para SNZB-02D, SNZB-03P, SNZB-04P, S60ZBTPF, HS3AQ-EFA, RTCGQ14LM y bombillas Hue blancas. Otro modelo necesita su mapa, que se escribe copiando uno parecido: es configuración, no código. Si falta un mapa, la ingesta no arranca y dice cuál.

**En Linux,** con el perfil `zigbee` (#203):

1. Conecta el receptor y busca su ruta estable con `ls /dev/serial/by-id/`. Ponla en `ZIGBEE_SERIAL` en `.env`.
2. Copia [`infra/zigbee2mqtt/configuration.example.yaml`](../infra/zigbee2mqtt/configuration.example.yaml) a `infra/zigbee2mqtt/data/configuration.yaml`. Ajusta el `adapter` a tu receptor (`ember` para el Sonoff ZBDongle-E; ver la [documentación de Zigbee2MQTT](https://www.zigbee2mqtt.io/guide/adapters/)) y el `channel` lejos del de tu Wi-Fi. El canal se fija antes de emparejar: cambiarlo después obliga a emparejarlo todo otra vez. El broker, el puerto serie y la interfaz web los fija el Compose.
3. `docker compose --profile zigbee up -d`.
4. Empareja los dispositivos desde la interfaz de Zigbee2MQTT, en <http://127.0.0.1:8081> (`ZIGBEE_FRONTEND_PORT`), y ponles los `friendly_name` del perfil.

Al primer arranque, Zigbee2MQTT escribe la clave de la red en `infra/zigbee2mqtt/data/`. Esa carpeta no se versiona ni entra en la imagen. **Guarda una copia fuera del equipo:** sin la clave y `coordinator_backup.json` hay que volver a emparejar todos los dispositivos.

**En Windows y macOS,** Docker no puede usar el receptor USB. Zigbee2MQTT se instala aparte, siguiendo su [guía oficial](https://www.zigbee2mqtt.io/guide/installation/), con la misma configuración de ejemplo y `mqtt.server: mqtt://localhost:1883`. El broker del despliegue publica ese puerto (`MQTT_PORT`) en la propia máquina. En Windows, el proyecto trae un script que lo deja como tarea programada: ver la [variante del autor](#6-variante-windows-del-autor).

### 3.3 Inversor y otras fuentes

- **Inversor por Modbus TCP:** `connector: modbus-tcp`, con su `host`, `port`, `unitId` y el mapa de registros (`map`) en `config/mapas/modbus/`. Hay mapas para los Huawei SUN2000-L1 y la batería LUNA2000. El contenedor de la ingesta llega a la red local a través de la del anfitrión. Si el inversor solo se ve por su propio punto de acceso Wi-Fi, el anfitrión tiene que estar conectado a él, como en la vivienda (D-60, D-67).
- **Open-Meteo:** `connector: http-poll` con `provider: open-meteo`. No necesita cuenta; usa la `location` del perfil.
- **Equipos con API local por HTTP:** `connector: http-poll` con un mapa en `config/mapas/http/`, como el de la bomba de calor del edificio simulado 2.

### 3.4 Arrancar la medición

En `.env`, pon el id del perfil en `SRI_BUILDING` y arranca el perfil `edificio`:

```bash
docker compose --profile edificio up -d                 # con Zigbee2MQTT fuera de Docker
docker compose --profile edificio --profile zigbee up -d # en Linux, con el receptor en Docker
```

`ingest` lee las fuentes del perfil, escribe en `sri_real` y crea el esquema la primera vez. `automations` ejecuta las reglas de [`config/automatizaciones.yaml`](../config/automatizaciones.yaml) que tengan `enabled: true`. Las que trae nombran dispositivos de la vivienda: en otro edificio, desactívalas o escribe las suyas. Los dos servicios se reinician solos.

Para que la medición siga tras un reinicio del equipo, Docker tiene que arrancar con él. Los contenedores vuelven solos (`restart: unless-stopped`).
- En Linux: `sudo systemctl enable docker`, una sola vez.
- En Windows y macOS, Docker Desktop solo arranca al iniciar sesión: activa «Start Docker Desktop when you sign in» en sus ajustes. Para medir sin sesión abierta, ver la [variante del autor](#6-variante-windows-del-autor).

En la web, la sección «Datos» enseña el estado de cada fuente en las últimas 24 h. La estimación del SRI se calcula sobre una ventana de 1 a 62 días: cuantos más días con datos, más fiable es cada nivel (D-85).

### 3.5 Datos ya medidos

Las exportaciones de una plataforma se importan en las series de una instalación con respaldo por ficheros (`fileBackup` en el perfil). Solo se escriben donde faltó la fuente en directo, y reimportar no duplica nada (D-97):

```bash
docker compose run --rm -e PGDATABASE=sri_real -v "/ruta/a/las/exportaciones:/exports:ro" \
  api node packages/collector/src/import-exports.ts --building mi-edificio --installation inverter /exports
```

**Límite actual:** solo hay mapa para las exportaciones `.xlsx` de FusionSolar (`config/mapas/file/fusionsolar.json`). Otro formato necesita su mapa y, si su estructura es muy distinta, código en el adaptador `file-import`.

## 4. Seguridad

- **Todo se publica en `127.0.0.1`:** la web y la API (`SRI_PORT`, 8080), el broker (`MQTT_PORT`, 1883) y la interfaz de Zigbee2MQTT (`ZIGBEE_FRONTEND_PORT`, 8081). La base de datos no publica ningún puerto.
- **`SRI_BIND=0.0.0.0` lo abre a la red local.** La web no tiene usuarios ni contraseñas y el broker es anónimo: hazlo solo en una red de confianza.
- **Para entrar desde fuera, una VPN** (WireGuard, Tailscale o la del router). No abras puertos en el router: expondrías la base de datos de ocupación del edificio y su red Zigbee.
- **`.env` lleva la contraseña de la base** y no se versiona. Cambia la del ejemplo antes del primer arranque.
- **La clave de la red Zigbee** está en `infra/zigbee2mqtt/data/` o en la carpeta de Zigbee2MQTT. No la subas a ningún repositorio.
- **Los datos de ocupación** (presencia, ventanas, consumos) revelan rutinas personales. La web solo enseña evidencias agregadas, nunca horarios. Antes de compartir una copia de `sri_real`, piensa quién vive en el edificio.

## 5. Operación

| Para | Comando |
|---|---|
| Ver qué corre | `docker compose ps` |
| Parar sin borrar nada | `docker compose stop` |
| Arrancar de nuevo | `docker compose --profile edificio up -d` (con los perfiles que uses) |
| Registros en directo | `docker compose logs -f ingest` (o `api`, `automations`, `zigbee2mqtt`) |
| Informe de huecos | `docker compose exec -e PGDATABASE=sri_real api node packages/collector/src/gaps.ts --building mi-edificio --from 2027-01-01 --to 2027-01-08` |
| Estimación por la consola | `docker compose exec api node packages/engine/src/cli.ts estimate --building mi-edificio --database sri_real --from 2027-01-01 --to 2027-01-08` |
| Borrarlo todo, datos incluidos | `docker compose --profile demo --profile edificio --profile zigbee down --volumes` |

El informe de huecos dice, por serie, si hay huecos inesperados. Sale con código 1 si los hay. No cuenta los huecos en que faltó la red del equipo, si el sistema se recuperó a tiempo (D-70).

### 5.1 Actualizar

```bash
git pull
docker compose build
docker compose --profile edificio up -d
```

Los datos están en volúmenes y sobreviven a la actualización. La ingesta aplica sola las migraciones del esquema al arrancar. Haz antes una copia de seguridad.

### 5.2 Copias de seguridad

Cada base se copia con `pg_dump` dentro de su contenedor:

```bash
docker compose exec -T timescaledb pg_dump -U sri -Fc sri_real > sri_real.dump
```

Usa el `PGUSER` de tu `.env` si lo cambiaste. Guarda la copia fuera del equipo, junto con la de Zigbee2MQTT.

Para restaurarla, en un despliegue con la misma versión de TimescaleDB:

```bash
docker compose stop api ingest automations
docker compose exec -T timescaledb psql -U sri -d postgres -c "DROP DATABASE sri_real" -c "CREATE DATABASE sri_real"
docker compose exec -T timescaledb psql -U sri -d sri_real -c "CREATE EXTENSION timescaledb" -c "SELECT timescaledb_pre_restore()"
docker compose exec -T timescaledb pg_restore -U sri -d sri_real --no-owner < sri_real.dump
docker compose exec -T timescaledb psql -U sri -d sri_real -c "SELECT timescaledb_post_restore()"
docker compose --profile edificio up -d
```

`pg_restore` avisa de que la extensión ya existe: es normal. TimescaleDB necesita `timescaledb_pre_restore()` y `timescaledb_post_restore()` alrededor de la restauración. La CI ensaya esta restauración en cada cambio con la base de la demo, y comprueba que la estimación del SRI sale igual.

## 6. Variante Windows del autor

La vivienda de la campaña no usa este Compose: es un portátil Windows con `docker-compose.dev.yml` (Mosquitto y TimescaleDB) y el resto con tareas programadas que arrancan con Windows sin abrir sesión (D-61 a D-64):

| Tarea | Qué arranca | Instalación |
|---|---|---|
| `Zigbee2MQTT` | Zigbee2MQTT nativo, en `C:\zigbee2mqtt` | `infra\zigbee2mqtt\instalar-tarea.ps1` |
| `Ingesta` | `pnpm ingest` en `sri_real` | `infra\ingesta\instalar-tarea.ps1` |
| `Automatizaciones` | las reglas activas | `infra\automatizaciones\instalar-tarea.ps1` |
| `Simulador` | la planta baja virtual, en modo `hybrid` (D-68) | `infra\simulador\instalar-tarea.ps1` |

Cada script se ejecuta una vez en una terminal de administrador, con `powershell -ExecutionPolicy Bypass -File <script>`. Las tareas esperan a que el broker (y la base, la ingesta) acepten conexiones. Para que todo vuelva solo tras un reinicio hacen falta además el arranque de Docker Desktop con la sesión, el inicio de sesión automático y el bloqueo tras entrar. El paso a paso, con los comandos para parar y reiniciar cada tarea, está en el [README](../README.md#zigbee2mqtt-hardware-real).

Sirve para medir con un portátil, pero tiene más piezas que el Compose y depende de que Windows no se actualice ni se reinicie a destiempo. Para un despliegue nuevo, mejor Linux.

## 7. Problemas frecuentes

| Síntoma | Causa y solución |
|---|---|
| `Copia .env.example en .env y pon una contraseña propia en PGPASSWORD` | Falta `.env` o no tiene `PGPASSWORD`: paso 2 de la demo |
| `port is already allocated` | Otro programa usa el puerto. Cambia `SRI_PORT`, `MQTT_PORT` o `ZIGBEE_FRONTEND_PORT` en `.env`. En el equipo de la campaña, el Compose de desarrollo usa los mismos puertos: no se levantan a la vez |
| La web abre pero no hay datos de la demo | Está en la base real. Usa el enlace de la demo o cambia a «Simulación» abajo a la izquierda |
| `demo-seed` sigue en marcha | Generar 44 días tarda unos minutos: `docker compose logs -f demo-seed` |
| Cambié la contraseña en `.env` y la base no arranca | La contraseña se guarda en el volumen al primer arranque. Vuelve a la anterior, o borra los volúmenes si no hay nada que conservar |
| La ingesta se para con `Faltan mapas` | Un dispositivo del perfil no tiene mapa en `config/mapas/`: añádelo o corrige el `model` |
| La ingesta no recibe nada de Zigbee | El `friendly_name` no coincide con el `id` del perfil, o Zigbee2MQTT no llega al broker. `docker compose exec mosquitto mosquitto_sub -t 'zigbee2mqtt/#' -v` enseña lo que llega |
| `zigbee2mqtt` se reinicia sin parar | `ZIGBEE_SERIAL` no apunta al receptor, el `adapter` no es el suyo o falta `infra/zigbee2mqtt/data/configuration.yaml`: `docker compose logs zigbee2mqtt` |
| El perfil `zigbee` no ve el USB en Windows o macOS | Docker no puede usarlo allí: instala Zigbee2MQTT aparte (apartado 3.2) |
| El inversor sale «sin red» | El anfitrión no llega a la red del inversor. Si es su punto de acceso Wi-Fi, comprueba que el equipo sigue conectado a él |
| La estimación tarda | La primera de cada ventana se calcula al pedirla. Con datos cada pocos segundos, 14 días tardan unos segundos; después se guarda |

## 8. Lista de comprobación

**Demo**

- [ ] `docker compose version` responde con la v2 (en Linux, sin `sudo` o con él en cada comando)
- [ ] `.env` existe y tiene una `PGPASSWORD` propia
- [ ] `docker compose ps` enseña `timescaledb`, `mosquitto` y `api` en marcha, y la base y la API `healthy`
- [ ] `docker compose logs demo-seed` termina con `[demo] … medidas nuevas`
- [ ] El enlace de la demo enseña la estimación del SRI de la semana, con la etiqueta «simulado»

**Edificio propio**

- [ ] `applicability --building <id>` no da errores y dice qué servicios se podrán evaluar
- [ ] `SRI_BUILDING` tiene el id del perfil
- [ ] Zigbee2MQTT llega al broker: `mosquitto_sub -t 'zigbee2mqtt/#'` enseña mensajes
- [ ] `docker compose logs ingest` enseña `[ingest] <id> → sri_real`, y las fuentes por red en `reading`
- [ ] La sección «Datos» de la web enseña lecturas de las últimas 24 h
- [ ] Hay una copia de la carpeta de Zigbee2MQTT fuera del equipo
- [ ] Tras un día, el informe de huecos no da huecos inesperados
- [ ] Docker arranca con el equipo (`systemctl enable docker` en Linux)
- [ ] Hay una copia de seguridad programada de `sri_real`

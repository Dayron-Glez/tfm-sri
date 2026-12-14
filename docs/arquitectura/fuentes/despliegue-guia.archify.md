# ¿Cómo despliego el SRI en mi equipo? {#despliegue-guia}

Instala Docker, descarga el proyecto, crea el `.env` y arranca un perfil de Docker Compose. La demo se ve en el navegador unos 5 minutos después, sin hardware.

- Todo corre en contenedores: no hace falta instalar Node, pnpm ni PostgreSQL.[](source:compose)
- Los mismos comandos sirven en Windows, macOS y Linux. Solo el receptor Zigbee necesita Linux para ir dentro de Docker.
- La demo genera una campaña simulada fija: dos equipos distintos ven la misma estimación del SRI.[](source:demo)
- Un edificio propio es configuración: un fichero YAML con sus zonas y sensores, sin tocar código.

@answer scope="Docker Compose · Windows, macOS o Linux · Estimación del SRI, no un certificado oficial"
@meta locale=es repo_url=https://github.com/Dayron-Glez/tfm-sri.git repo_revision=02049d988092c55c68fee0d9ef2da6b81fbce953
@source manual title="Manual de despliegue (docs/despliegue.md)" path=docs/despliegue.md lines=1:280
@source compose title="docker-compose.yml del despliegue" path=docker-compose.yml lines=1:40
@source demo title="Campaña de la demo (config/demo.yaml)" path=config/demo.yaml lines=1:14
@source docker-desktop title="Docker Desktop: instalación en Windows y macOS" url=https://docs.docker.com/desktop/
@source docker-engine title="Docker Engine: instalación en Linux" url=https://docs.docker.com/engine/install/
@source docker-postinstall title="Docker en Linux: usarlo sin sudo y arrancarlo con el equipo" url=https://docs.docker.com/engine/install/linux-postinstall/
@source git title="Git: descargas" url=https://git-scm.com/downloads
@source z2m-install title="Zigbee2MQTT: instalación" url=https://www.zigbee2mqtt.io/guide/installation/
@source z2m-adapters title="Zigbee2MQTT: receptores compatibles" url=https://www.zigbee2mqtt.io/guide/adapters/
@source z2m-pairing title="Zigbee2MQTT: emparejar dispositivos" url=https://www.zigbee2mqtt.io/guide/usage/pairing_devices.html

## ¿Qué camino sigo? {#camino}

@diagram workflow id=camino-despliegue source=despliegue-pasos.workflow.json title="Del equipo vacío a la web"

@steps id=camino-pasos
| paso-docker | Instalar Docker y Git | Una sola vez por equipo. Comandos y enlaces en [Antes de empezar](block:preparar). | camino-despliegue | instalar |
| paso-clonar | Obtener el proyecto | `git clone` del repositorio, o descomprimir la copia del TFM. | camino-despliegue | clonar |
| paso-env | Crear el .env | Copia `.env.example` y pon tu contraseña de la base. Ver [Obtener el proyecto](block:proyecto). | camino-despliegue | env |
| paso-demo | Arrancar la demo | Para mirar sin hardware: un comando y unos 3 minutos. Ver [La demo](block:demo-panel). | camino-despliegue | demo_up |
| paso-web | Abrir la web | `http://127.0.0.1:8080` en el navegador del mismo equipo, en la base simulada. | camino-despliegue | demo_web |
| paso-perfil | Escribir el perfil | Para medir un edificio: un YAML con sus zonas y sensores. Ver [Tu edificio](block:edificio-panel). | camino-despliegue | perfil |
| paso-validar | Validar el perfil | Dice qué servicios del SRI podrás evaluar y qué falta instalar. | camino-despliegue | validar |
| paso-receptor | Conectar los sensores | Zigbee2MQTT en Docker en Linux, o aparte en Windows y macOS. | camino-despliegue | receptor |
| paso-medir | Arrancar la medición | El perfil `edificio` lee los sensores y guarda en `sri_real`. | camino-despliegue | medir |
| paso-importar | Importar exportaciones | Si ya tienes datos medidos en `.xlsx` de FusionSolar. Ver [Datos ya medidos](block:importar-panel). | camino-despliegue | importar |

## 1 · ¿Qué instalo antes de empezar? {#preparar}

Instala Docker y Git una sola vez. El equipo necesita 64 bits y al menos 4 GB de RAM, que es lo que pide Docker Desktop.

| Sistema | Qué instalar | Dónde |
| --- | --- | --- |
| Windows | Docker Desktop con WSL 2, y Git | [Docker Desktop](https://docs.docker.com/desktop/) · [Git](https://git-scm.com/downloads) |
| macOS | Docker Desktop, y Git | [Docker Desktop](https://docs.docker.com/desktop/) · [Git](https://git-scm.com/downloads) |
| Linux | Docker Engine con el plugin de Compose, y Git | [Docker Engine](https://docs.docker.com/engine/install/) · `sudo apt install git` |

En Windows y macOS, abre Docker Desktop antes de usar `docker`. En Linux, añade tu usuario al grupo `docker` para no escribir `sudo` en cada comando.[](source:docker-postinstall)

```bash title="Solo en Linux: usar docker sin sudo"
sudo usermod -aG docker $USER
# Cierra la sesión y vuelve a entrar para que se aplique.
```

```bash title="Comprueba que Docker responde"
docker compose version
```

```text title="Lo que debes ver"
Docker Compose version v2.x.x
```

@callout level=warning title="Si dice que no encuentra docker"
En Windows y macOS, Docker Desktop no está abierto. En Linux, falta el plugin de Compose o el grupo `docker`.

## 2 · ¿Cómo obtengo el proyecto y creo el .env? {#proyecto}

Descarga el proyecto y entra en su carpeta. Si tienes la copia entregada con el TFM, descomprímela y entra en ella.

```bash title="Descargar el proyecto"
git clone https://github.com/Dayron-Glez/tfm-sri.git
cd tfm-sri
```

El `.env` guarda tu configuración local. Créalo a partir del ejemplo.

```bash title="Linux y macOS"
cp .env.example .env
```

```powershell title="Windows (PowerShell)"
Copy-Item .env.example .env
```

Abre `.env` con cualquier editor y cambia esta línea por una contraseña tuya. Se guarda en la base la primera vez que arranca.

```text title=".env: la única línea obligatoria"
PGPASSWORD=una-contraseña-tuya
```

## 3a · ¿Cómo veo la demo? {#demo-panel}

La demo rellena una base simulada con 44 días de una vivienda y una semilla fija. No necesita hardware.[](source:demo)

```bash title="Arrancar la demo"
docker compose --profile demo up -d
```

La primera vez construye la imagen del proyecto, unos minutos. Después genera la campaña, unos 3 minutos. Sigue el progreso así:

```bash title="Ver el progreso (Ctrl+C para salir)"
docker compose logs -f demo-seed
```

```text title="Lo que debes ver al final"
[demo] seville-house, escenario journal (semilla 42): ... en sri_sim
[demo] ... lecturas, ... medidas nuevas en 150 s
```

Abre este enlace en el navegador del mismo equipo. Lleva a la base simulada y a una semana del escenario 1:

```text title="La web de la demo"
http://127.0.0.1:8080/#resumen?base=sri_sim&desde=2026-12-12&hasta=2026-12-19
```

@callout level=note title="Si la web sale vacía"
Estás en la base real, que en la demo no tiene datos. Cambia a «Simulación» en «Base de datos», abajo a la izquierda.

```bash title="Parar la demo (los datos se conservan)"
docker compose --profile demo down
```

## 3b · ¿Cómo mido mi edificio? {#edificio-panel}

Sigue estos pasos en orden. Cada uno tiene su comando más abajo.

@list ordered=true
| Escribe el perfil del edificio en `config/edificios/<id>.yaml`.
| Valida el perfil: dice qué servicios del SRI podrás evaluar.
| Conecta el receptor Zigbee y empareja los sensores.
| Pon el id del perfil en `SRI_BUILDING` y arranca la medición.
| Comprueba en la web, en «Datos», que llegan lecturas.

```yaml title="config/edificios/mi-edificio.yaml (ejemplo mínimo)"
building: mi-edificio
name: Mi edificio
timezone: Europe/Madrid
location: { lat: 40.42, lon: -3.70 }
zones:
  - { id: salon, kind: interior, floor: 0, use: living }
  - { id: exterior, kind: exterior }
installations:
  - id: salon_ambiente
    type: environment_sensor
    zone: salon
    connector: mqtt-z2m
    source:
      devices: [{ id: salon_temp, model: SNZB-02D }]
  - id: tiempo
    type: weather_service
    zone: exterior
    connector: http-poll
    source: { provider: open-meteo, every: 15m, vars: [temperature_2m, shortwave_radiation] }
```

Los tipos de instalación están en `config/instalaciones.json` y los modelos con mapa, en `config/mapas/z2m/`. Hay dos perfiles completos de ejemplo en `config/edificios/`.

```bash title="Validar el perfil"
docker compose run --rm api node packages/engine/src/cli.ts applicability --building mi-edificio
```

**El receptor Zigbee.** Elige el receptor en la [lista de compatibles](https://www.zigbee2mqtt.io/guide/adapters/). Lo que cambia es el sistema operativo:

| Sistema | Cómo va Zigbee2MQTT |
| --- | --- |
| Linux | Dentro de Docker, con el perfil `zigbee` {good:Todo en el Compose} |
| Windows o macOS | Instalado aparte, según su [guía](https://www.zigbee2mqtt.io/guide/installation/), con `mqtt.server: mqtt://localhost:1883` {caution:Docker no ve el USB} |

```bash title="Linux: preparar y arrancar Zigbee2MQTT"
ls /dev/serial/by-id/                      # copia la ruta del receptor a ZIGBEE_SERIAL en .env
mkdir -p infra/zigbee2mqtt/data
cp infra/zigbee2mqtt/configuration.example.yaml infra/zigbee2mqtt/data/configuration.yaml
# Edita ese fichero: el adapter de tu receptor y un channel lejos del de tu Wi-Fi.
docker compose --profile zigbee up -d
```

Empareja los sensores desde la interfaz de Zigbee2MQTT, en `http://127.0.0.1:8081`, y ponles como nombre el `id` de su `devices` en el perfil. Cómo emparejar cada modelo: [guía de Zigbee2MQTT](https://www.zigbee2mqtt.io/guide/usage/pairing_devices.html).

```bash title="Arrancar la medición (con SRI_BUILDING=mi-edificio en .env)"
docker compose --profile edificio up -d
# En Linux, con el receptor en Docker:
docker compose --profile edificio --profile zigbee up -d
```

```bash title="Comprobar que llegan datos"
docker compose logs -f ingest
docker compose exec mosquitto mosquitto_sub -t 'zigbee2mqtt/#' -v
```

@callout level=warning title="Guarda la clave de la red Zigbee"
Al primer arranque, Zigbee2MQTT escribe la clave en `infra/zigbee2mqtt/data/`. Copia esa carpeta fuera del equipo. Sin ella hay que volver a emparejar todos los sensores. Nunca la subas a un repositorio.

```bash title="Linux: que Docker arranque con el equipo"
sudo systemctl enable docker
```

En Windows y macOS, activa en Docker Desktop «Start Docker Desktop when you sign in».

## 3c · ¿Cómo importo datos ya medidos? {#importar-panel}

Sirve para las exportaciones de una plataforma, como FusionSolar. La instalación del perfil necesita `fileBackup`. Solo rellena los huecos de los datos en directo y no duplica nada.

```bash title="Importar una carpeta de exportaciones"
docker compose run --rm -e PGDATABASE=sri_real \
  -v "/ruta/a/las/exportaciones:/exports:ro" \
  api node packages/collector/src/import-exports.ts \
  --building mi-edificio --installation inverter /exports
```

@callout level=note title="Límite actual"
Solo hay mapa para las exportaciones `.xlsx` de FusionSolar. Otro formato necesita su mapa en `config/mapas/file/`.

## ¿Cómo lo mantengo y lo protejo? {#mantener-panel}

| Para | Comando |
| --- | --- |
| Ver qué corre | `docker compose ps` |
| Parar sin borrar nada | `docker compose stop` |
| Ver registros | `docker compose logs -f ingest` |
| Copia de la base | `docker compose exec -T timescaledb pg_dump -U sri -Fc sri_real > sri_real.dump` |

```bash title="Actualizar (haz antes una copia)"
git pull
docker compose build
docker compose --profile edificio up -d
```

La restauración de una copia tiene cinco pasos y está en el [manual, apartado 5.2](source:manual). La CI la ensaya en cada cambio.

@facts id=seguridad
| Puertos | Solo en `127.0.0.1`: la web en 8080, el broker en 1883, Zigbee2MQTT en 8081 |
| Red local | `SRI_BIND=0.0.0.0` en `.env`. La web no tiene usuarios: solo en una red de confianza |
| Desde fuera | Con una VPN, como [Tailscale](https://tailscale.com/kb/1017/install). Nunca abras puertos en el router |
| Secretos | `.env` y la carpeta de Zigbee2MQTT no van a ningún repositorio |

## ¿Qué hago si algo falla? {#problemas}

| Lo que ves | Qué hacer |
| --- | --- |
| `pon una contraseña propia en PGPASSWORD` | Falta el `.env` o su `PGPASSWORD`: vuelve al paso 2 |
| `port is already allocated` | Otro programa usa el puerto: cambia `SRI_PORT`, `MQTT_PORT` o `ZIGBEE_FRONTEND_PORT` en `.env` |
| La web abre, sin datos | Cambia a «Simulación» en «Base de datos» |
| `Faltan mapas` en la ingesta | Un `model` del perfil no tiene mapa en `config/mapas/` |
| `zigbee2mqtt` se reinicia | Revisa `ZIGBEE_SERIAL` y el `adapter`: `docker compose logs zigbee2mqtt` |
| Cambié la contraseña y la base no arranca | Vuelve a la anterior: la primera queda guardada en el volumen |

Más casos y el detalle de cada paso: [manual de despliegue](source:manual).

## ¿Está todo bien? {#comprobacion}

- [ ] `docker compose version` responde con la v2
- [ ] El `.env` tiene una `PGPASSWORD` propia
- [ ] `docker compose ps` muestra `timescaledb`, `mosquitto` y `api` en marcha
- [ ] La demo termina con `medidas nuevas` y la web la enseña con la etiqueta «simulado»
- [ ] Con tu edificio, la validación del perfil no da errores
- [ ] `docker compose logs ingest` muestra `→ sri_real` sin errores
- [ ] La sección «Datos» de la web enseña lecturas de las últimas 24 h
- [ ] Hay una copia de la carpeta de Zigbee2MQTT y de la base fuera del equipo

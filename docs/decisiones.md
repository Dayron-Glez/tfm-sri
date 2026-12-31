# Registro de decisiones de diseño — TFM SRI

Cada entrada: fecha, decisión, motivo y sección del `PLAN.md` (v2, 31/10/2026) a la que afecta.
Las entradas D-01 a D-28 (07–08/11/2026) salen de la revisión del plan v2 y están incorporadas en `PLAN.md` v3 (08/11/2026). Las referencias a secciones (§) de cada entrada son las de la v2, conservada en `docs/historico/PLAN_v2.md`.

---

## 07/11/2026 — Revisión del plan v2

### Vivienda y climatización (§3.2, §8.2, §10.1)

**D-01. Mapa real de la vivienda.**
- Planta baja: salón y cocina, climatización por conductos con **un termostato para toda la planta**.
- Planta 2: dormitorio, conductos con un termostato para la planta.
- Planta 3: oficina con split propio (enchufado, con temporizador en el mando) y dormitorio con la lavadora.
- Sin batería en la instalación FV (Huawei SUN2000).
- Motivo: condiciona qué niveles SRI existen y se pueden provocar de verdad.

**D-02. El perfil del edificio declara qué zonas sirve cada equipo de climatización** (`serves: [zonas]`) y la planta de cada zona.
- Motivo: H-1a solo puede inferir control por estancia comparando zonas **servidas por el mismo equipo**. Dos zonas con equipos distintos tienen temperaturas distintas sin que haya control por estancia, y la regla daría un falso nivel alto. La topología es un dato de inspección, no algo que se infiere.

**D-03. H-1a en real = nivel 1 (control central) fijo.** Se elimina el escenario «H-1a nivel 2, consignas distintas por estancia» de `escenarios.csv`.
- Motivo: con un termostato por planta no existe control por estancia; cambiar consignas no cambia la capacidad instalada.

**D-04. E-3 en real = nivel 0 fijo** (no hay batería). Se quita la instalación `bateria` del perfil `vivienda-sevilla`; la batería pasa al **edificio simulado 2** para que la regla E-3 siga probándose.

### Hardware (§4)

**D-05. Lista de hardware definitiva** (sustituye a la tabla de §4):

| Pieza | Cant. | Ubicación |
|---|---|---|
| Sonoff ZBDongle-E + alargador USB 2.0 (0,5–1 m) | 1 | Oficina (P3), junto al ordenador |
| Sonoff SNZB-02D | 6 | Salón, cocina, dormitorio P2, oficina, dormitorio P3, exterior (a la sombra y protegido de la lluvia) |
| Aqara P1 (RTCGQ14LM) | 2 | Salón, dormitorio P2 |
| HEIMAN **HS3AQ-EFA** (Zigbee, CO₂ NDIR) | 1 | Salón |
| Sonoff SNZB-04P | 1 | **Ventana de la oficina** |
| Sonoff S60ZBTPF | 4 | Split oficina, lavadora (dormitorio P3), repetidor P2, repetidor PB |
| Bombilla Zigbee regulable | 1 | Dormitorio P2 |

- CO₂: el HS3AQ a secas no tiene Zigbee y el HS3AQ-M mide partículas, no CO₂. Comprar la variante **-EFA** (Zigbee 3.0, NDIR según el fabricante).
- Cocina: segundo sensor del mismo equipo que el salón, para que H-1a pueda evaluarse (ver D-02).
- Contacto de ventana en la oficina: DE-2 necesita ventana + señal del equipo **en la misma estancia**; solo en la oficina hay potencia medida (enchufe del split).
- Bombilla: actuador para provocar L-1a nivel 2 en real y señal directa del estado de la luz.
- Sin emisor IR: DE-2 en real se queda en nivel 0 (el nivel 1 se valida en simulación).

**D-06. Cobertura Zigbee entre plantas:** un repetidor enchufado por planta (2× S60ZBTPF extra en P2 y PB), sin depender de la bombilla.
- Alargador USB para alejar el receptor del ruido de los puertos USB 3.
- Elegir el canal Zigbee lejos del canal Wi-Fi **antes** de emparejar (cambiarlo después obliga a emparejar todo otra vez).
- Emparejar primero los repetidores y luego los sensores de pilas **en su ubicación final**.
- La bombilla solo repite si el interruptor de pared se queda siempre encendido.

### Infraestructura (§5.1, §6)

**D-07. Zigbee2MQTT nativo en Windows** (servicio, `serial.port: COM3`); **Mosquitto y la base de datos siguen en Docker**.
- Motivo: Docker Desktop en Windows necesita `usbipd-win` para ver el receptor, y si el USB se reconecta el contenedor no lo recupera solo. Mosquitto y la base de datos no tocan el USB.

**D-08. El portátil se queda siempre encendido** en la planta 3 durante la campaña.
- Desactivar la suspensión con corriente, configurar que cerrar la tapa no haga nada y desactivar el ahorro de energía selectivo de USB.
- **Windows Update pausado 5 semanas** desde el 05/12/2026 (cubre hasta el fin de la campaña); horas activas la semana anterior.
- La batería del portátil hace de SAI ante cortes cortos.

**D-09. Base de datos: TimescaleDB** (en Docker).
- Motivo: Docker se mantiene para Mosquitto, así que no añade piezas; `time_bucket` simplifica las gráficas de la web.

**D-10. Se eliminan OpenRemote y la fase 7**, junto con `OpenRemoteSource`. El motor lee solo del collector (una sola fuente de verdad).
- La exportación del modelo canónico a **FIWARE Orion (NGSI-LD, Smart Data Models)** queda como **trabajo futuro** de interoperabilidad en la memoria.

### Datos (§8.5)

**D-11. Dos bases de datos separadas: `sri_sim` y `sri_real`** (mismo Postgres; se eligen con una variable de entorno).
- Motivo: un backfill de simulación con `building: vivienda-sevilla` no debe poder mezclarse nunca con la campaña real.

**D-12. Tabla `raw_messages`** (marca de tiempo, conector, origen, payload JSON) además de `points`/`measurements`.
- Motivo: si un mapa de Z2M o Modbus está mal, se corrige y se reprocesa sin perder datos.

**D-13. Calidad del dato:** el adaptador `mqtt-z2m` marca `quality: 'suspect'` con `linkquality` muy bajo. La detección de huecos distingue entre el fallo de **un dispositivo** (cobertura) y el de **todos a la vez** (ordenador o corte de luz), y marca los periodos con `load_power ≈ 0` del inversor (corte de luz) para que MC-3 no tome la vuelta de la luz como un arranque.

### Motor (§9)

**D-14. Confianza por bootstrap de días.** Se remuestrean los días de la ventana (p. ej. 200 veces), se vuelve a ejecutar la regla y la confianza es el % de remuestreos con el mismo nivel: alta ≥ 90 %, media ≥ 70 %, baja < 70 %. Cortes en `umbrales.yaml`.
- Motivo: una sola definición para las 8 reglas; aprovecha que las reglas son funciones puras; se defiende bien metodológicamente.

**D-15. Cálculo SRI oficial desde el principio.** Fase 1: puntuaciones de impacto y ponderaciones por dominio (zona climática Sur de Europa) en `catalogo.json`. Fase 4: scoring oficial directo, sin versión «nivel / nivel máximo».

**D-16. Nivel efectivo frente a nivel instalado.** El sistema infiere el **nivel de funcionalidad efectivo** (comportamiento observado), no la capacidad instalada. `catalogo.json` incluye, por servicio, el **nivel máximo detectable por datos** además del nivel máximo oficial. Es un punto central de discusión en la memoria.
- *22/11/2026:* el nivel máximo detectable es el del catálogo en general, no el de la regla del TFM (D-72).

**D-17. H-1a debe descartar picos cortos de la cocina** (cocinar sube la temperatura sin que actúe el termostato): mediana o exclusión de subidas cortas sin respuesta del equipo. Se resuelve en la fase 3.

### Validación (§9.5, §12 fase 4 y fase 8)

**D-18. Mapa de validación:**

| Servicio | Real | Solo simulación |
|---|---|---|
| MC-3 | 0 → 1 (temporizador del split de la oficina) | resto |
| L-1a | 0 → 2 (bombilla del dormitorio P2 + automatización) | resto |
| E-4 | 0 → 1 (lavadora programada en horas de sol) | resto |
| H-1a | 1 fijo (salón + cocina) | 0 y 2 |
| V-1a | 0 fijo (ventilación por ventana, salón) | por demanda |
| L-2 | 0 fijo | regulación |
| DE-2 | 0 fijo (oficina, con evidencia de potencia) | combinado |
| E-3 | 0 fijo (sin batería) | edificio simulado 2 |

Comprobar los números de nivel (p. ej. L-1a «2») contra el catálogo antes de escribir `escenarios.csv`.

**D-19. Campaña con diseño A-B-A:** línea base A (28/11–11/12), escenario B (12/12–25/12: temporizador del split, luz automática, lavadora en horas de sol) y vuelta a A (26/12–08/01).
- Motivo: diseño clásico de caso único. Detectar la subida y la bajada demuestra que el motor responde a la configuración y no a una deriva (invierno, ocupación).

**D-20. Criterio de aceptación de la fase 4:** `casa_basica`/`casa_smart` se queda como prueba de que funciona; el resultado de la simulación son **escenarios difíciles** (ocupación irregular, huecos, días nublados seguidos, horario desactivado a mitad de semana) y **curvas de sensibilidad**: aciertos frente a días de datos, % de huecos y ruido. De ahí sale cuántos días hacen falta para inferir cada servicio.

**D-21. Calibración y congelación:** los umbrales se ajustan solo con la semana del 21/11 al 27/11. Las reglas v1 se congelan el puente del 05–08/12 con el **tag de git `reglas-v1`**, antes de evaluar con datos de la campaña.

### Calendario (§12)

**D-22. Calendario revisado** (sustituye al de la v2):

| Fin de semana | Qué |
|---|---|
| 2 (07/11) | Fases 0 y 1; pedir el hardware y el Modbus TCP al instalador |
| 3 (14/11) | Fase 2 |
| 4 (21/11) | Fase 6: emparejar e iniciar la semana de calibración |
| 5 (28/11) | Fase 3; empieza la línea base A |
| 6 (05–08/12) | Fase 4; tag `reglas-v1`; pausar Windows Update |
| 7 (12/12) | Escenario B; fase 5 |
| 8 (19/12) | Margen / fase 4b |
| 9 (26/12) | Vuelta a A |
| 11 (09/01) | Fin de la campaña; `sri compare` |
| 12–15 | Memoria |

Orden de recorte si hay retrasos: fase 4b → partes de la web.

---

### Inversor y ACS (07/11/2026, tras las fotos de la instalación)

**D-23. Lectura del inversor.** El equipo es un **SUN2000-5KTL-L1** (monofásico de 5 kW, preparado para batería pero sin ella) **sin SDongle**: se conecta a FusionSolar con su Wi-Fi integrada. Sin SDongle no hay Modbus TCP en la red de casa. Opciones, por orden:
1. Modbus TCP por el **punto de acceso Wi-Fi del propio inversor** (puerto 6607), con un segundo adaptador Wi-Fi USB en el portátil. En el perfil solo cambian `host` y `port`.
2. **Exportación de FusionSolar** importada a posteriori con un conector de ficheros. Siempre disponible.

Los datos del inversor no hacen falta en tiempo real (E-3 es 0 fijo; E-4 y la luz natural de L-2 se calculan después), así que la opción 2 garantiza los resultados aunque falle la 1.
- Seguridad: la Wi-Fi del inversor mantiene la contraseña de fábrica de la etiqueta; cambiarla desde la app FusionSolar (conexión local). No se guarda en el repositorio.

**D-24. Sistema solar térmico de ACS (controlador Chromagen).** Se añade al perfil `vivienda-sevilla` como instalación `dhw_heater` **declarativa** (sin comunicaciones). Entra en la clasificación de aplicabilidad y en la cobertura del SRI; no hay regla de inferencia.

**D-25. Medidor de red confirmado.** La instalación tiene medidor de red y FusionSolar muestra consumo y exportación. El inversor ofrece `grid_power` y `load_power` (por Modbus y en las exportaciones), así que E-4 es viable en real.
- La cuenta de FusionSolar es de los titulares de la vivienda (los tíos del autor). Para las exportaciones hay que pedirles acceso o que añadan al autor como usuario de la planta.
- **Consentimiento:** los sensores de ocupación registran el comportamiento de quienes viven en la casa. Hay que pedir consentimiento informado a los convivientes, no publicar datos que permitan identificar horarios personales y mencionarlo en la memoria (aspectos éticos y RGPD).

**D-26. Recorte de presupuesto (de unos 300 € a unos 240 €).** Modifica D-05:
- **Sin SNZB-02D exterior:** la temperatura exterior y la **radiación solar** salen de [Open-Meteo](https://open-meteo.com/) (gratis, sin clave) con el adaptador `http-poll`. La radiación sustituye a `pv_power` como indicador de luz natural en L-2. Así `http-poll` tiene un uso real en la vivienda y no depende de la fase 4b.
- **Sin SNZB-02D en el salón:** la temperatura y la humedad del salón las da el HEIMAN. Hay que calibrar su temperatura contra el sensor de la cocina (24 h juntos), porque H-1a compara salón y cocina con un umbral de 1,5 °C.
- **Dormitorio P2 con Sonoff SNZB-03P** en vez del Aqara P1: L-1a usa la presencia y el estado de la bombilla, no la iluminancia. Queda un único P1, en el salón.
- **Enchufes:** pack de 4 en oferta.
- Total: 4× SNZB-02D (cocina, dormitorio P2, oficina, dormitorio P3), 1× P1, 1× SNZB-03P. Detalle en `docs/compras.md`.

## 08/11/2026 — Hardware mínimo

**D-27. Escalón «núcleo» (unos 100 €): todo el montaje real en la planta 3.** Sustituye a la lista de D-05 y a los repetidores de D-06, y deja D-26 como referencia de la ampliación.
- **Hardware:** receptor + alargador, 2× S60ZBTPF (split de la oficina y lavadora), SNZB-03P y bombilla Hue en el **dormitorio P3** (se usa a diario), SNZB-04P en la ventana de la oficina y SNZB-02D en la oficina. Exterior y radiación desde Open-Meteo. Detalle en `docs/compras.md`.
- **Motivo:** el experimento central es el A-B-A sobre los servicios que cambian de nivel (MC-3, L-1a, E-4). En una red Zigbee, cada planta tiene un coste fijo (repetidores); concentrar el montaje en la planta del receptor elimina ese coste.
- **L-1a pasa del dormitorio P2 al dormitorio P3.**
- **Nuevo mapa de validación** (sustituye a D-18):

| Servicio | Real | Solo simulación |
|---|---|---|
| MC-3 | 0 → 1 (temporizador del split de la oficina, potencia del enchufe) | resto |
| L-1a | 0 → 2 (bombilla del dormitorio P3 + automatización) | resto |
| E-4 | 0 → 1 (lavadora en horas de sol; medidor del inversor + enchufe) | resto |
| DE-2 | 0 fijo (ventana + potencia del split en la oficina) | combinado |
| E-3 | 0 fijo (sin batería) | edificio simulado 2 |
| H-1a | **no evaluable**: falta un segundo sensor servido por el mismo equipo | 0, 1 y 2 |
| V-1a | **no evaluable**: falta CO₂ | todos |
| L-2 | **no evaluable**: falta iluminancia | todos |

- Los tres «no evaluables» los debe detectar `sri applicability` indicando qué faltaría instalar: así el recorte sirve para demostrar ese módulo.
- Pendiente: confirmar con el tutor que 5 de 8 servicios reales (3 con A-B-A) más la simulación completa es suficiente.
- La ampliación a la planta baja (unos 120 €) queda descrita en `docs/compras.md` por si se retoma.

**D-28. Modo híbrido: sensores virtuales en la vivienda real, siempre identificados.** Las instalaciones que no se compran (planta baja: CO₂, presencia e iluminancia del salón, temperatura del salón y de la cocina) pueden existir como **instalaciones virtuales**: el simulador publica sus topics nativos (Zigbee2MQTT) junto a los sensores reales, y el resto del sistema las trata igual.
- **Marcado obligatorio en todo el recorrido:**
  - Perfil: `origin: measured | simulated` en cada instalación (por defecto `measured`).
  - Base de datos: columna `origin` en `points`, que se rellena desde el perfil.
  - Web: etiqueta visible de «simulado» en cada servicio, gráfica y punto que dependa de datos virtuales.
  - `sri infer`: el resultado indica si la inferencia usa datos simulados.
  - `sri compare`: las tablas de aciertos de la validación real **excluyen** los servicios con datos simulados.
- **Coherencia física:** el simulador de las instalaciones virtuales usa como entrada la temperatura exterior y la radiación reales (Open-Meteo), para que respondan al tiempo que hizo de verdad (gemelo digital parcial).
- **Relación con D-11:** D-11 se mantiene (`sri_sim` y `sri_real` separadas) para impedir que un backfill de simulación contamine la campaña por accidente. Las instalaciones virtuales son declaradas y explícitas, punto a punto, así que viven en `sri_real` con `origin: simulated`.
- **Límite académico:** los datos virtuales sirven para **demostración** (web, defensa, capturas identificadas), nunca como resultado de validación. Presentarlos como medidos sería fabricación de datos. En la memoria, toda figura con datos virtuales lo indica en su pie.
- **Motivo:** en la defensa, la web muestra los 8 servicios funcionando sobre la vivienda entera sin comprar el hardware de la planta baja, y sin comprometer la integridad de los resultados.
- **Sustitución por sensores reales (si se compran más adelante):** es un cambio de configuración, no de código.
  1. En el perfil, la instalación pasa de `origin: simulated` a `measured`.
  2. El simulador **lee el perfil** y solo simula las instalaciones `simulated`, así que deja de publicar ese topic por sí solo. Esto evita que el sensor real y el virtual escriban a la vez en el mismo topic.
  3. Se empareja el sensor real con el **mismo nombre** en Zigbee2MQTT.
  4. **`origin` forma parte de la clave única de `points`** (`building, zone, installation, metric, origin`): el cambio crea un punto nuevo y el histórico virtual se conserva aparte, sin reescribirse.
  5. El sensor real pasa su propia semana de calibración antes de entrar en la validación. Las curvas de sensibilidad (D-20) indican si quedan días suficientes en la campaña para incluir ese servicio.

## 08/11/2026 — Fase 0 (arranque del monorepo)

Las referencias (§) de estas entradas son las de `PLAN.md` v3.

**D-29. TypeScript sin paso de compilación** (§6, §7). Node 22.18+ ejecuta los `.ts` quitando los tipos (*type stripping*), y Vite y Vitest los transforman por su cuenta. No se usa `tsx` ni `tsc` para emitir: `tsc` solo comprueba tipos (`noEmit`).
- Consecuencias en `tsconfig.base.json`: `erasableSyntaxOnly` (prohíbe `enum`, `namespace` y propiedades de parámetro en constructores), `verbatimModuleSyntax` (`import type` explícito) e imports relativos con extensión `.ts` (`allowImportingTsExtensions`).
- Motivo: una pieza menos en desarrollo y en la campaña. Comprobado en la fase 0: `node` ejecuta un `.ts` que importa `@sri/shared` a través del enlace del workspace.

**D-30. Paquetes internos consumidos desde la fuente** (§7). Cada paquete se llama `@sri/<nombre>` y su `exports` apunta a `./src/index.ts`; las dependencias entre paquetes son `workspace:*`. No hay carpetas `dist/` ni orden de compilación.
- Motivo: cambiar `shared` se refleja al instante en los demás paquetes y en la web, sin compilar ni vigilar ficheros.

**D-31. Rigor de tipos sin ESLint** (§6). `strict` + `noUncheckedIndexedAccess` en la base (el acceso a un array devuelve `T | undefined`, útil en los KPIs sobre series). TypeScript 7 (compilador nativo) instalado solo en la raíz; Vitest también, con una configuración única.
- «Sin `any`»: `noImplicitAny` lo impide implícito; el explícito se vigila en revisión. Si aparece, se añade ESLint solo con `no-explicit-any`.
- Motivo: menos piezas.

**D-32. Variables de conexión estándar de libpq** (§8.5, D-11). `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD` y `PGDATABASE` (`sri_real` | `sri_sim`), que `psql` y el cliente `pg` de Node leen sin código. El compose reutiliza las mismas variables para configurar el contenedor y trae valores por defecto, así que arranca sin `.env`.
- La salvaguarda de D-11 («un backfill nunca escribe en `sri_real`») la aplicará el propio backfill en la fase 2, sin fiarse de `PGDATABASE`.

**D-33. Infraestructura de desarrollo en Docker** (§5.1).
- **Volúmenes con nombre** (`mosquitto-data`, `timescaledb-data`), no carpetas del repositorio: en Windows, los datos de Postgres en una carpeta del disco montada en el contenedor dan problemas de permisos y de rendimiento.
- **Puertos publicados solo en `127.0.0.1`**: todos los clientes (Zigbee2MQTT nativo, simulador, collector) están en el portátil. Por eso Mosquitto acepta conexiones anónimas.
- **TimescaleDB sobre PostgreSQL 17** (`latest-pg17`) con **telemetría desactivada**.
- Las bases las crea `infra/timescaledb/init/10-sri-databases.sql`, que se monta como fichero (montar la carpeta ocultaría los scripts de la imagen) y crea la extensión explícitamente en cada base. Solo se ejecuta con el volumen vacío: **el esquema irá en migraciones del collector (fase 2), no en este script**, porque cambiarlo después obligaría a borrar el volumen y sus datos.

## 08/11/2026 — Fase 1 (modelo canónico, configuración y simulador básico)

Las referencias (§) son las de `PLAN.md` v3.

**D-34. Catálogo SRI con huecos explícitos** (§3.1, §9.4; modifica D-15). El informe de 2020 (Verbeke et al.) no publica las puntuaciones de impacto por nivel, las ponderaciones de Europa del Sur residencial ni la escala de clases: solo están en la hoja de cálculo oficial, que se pidió el 08/11/2026 y aún no ha llegado.
- En `config/catalogo.json`, los impactos, `domain_weights` y `sri_classes` van a `null`. El esquema lo admite y **un `null` nunca se convierte en 0**: el cálculo (fase 4) informará de «sin puntuación oficial». Si la hoja no llega a tiempo, la versión «nivel / nivel máximo» se etiqueta como provisional.
- Las reglas que sí da el informe (criterios iguales dentro de cada funcionalidad clave y las tres funcionalidades a 1/3) se guardan como reglas (`equal…`), no como números deducidos.
- La fase 1 se cierra con el catálogo parcial: solo calefacción (10 servicios, tabla 72, extraída por el autor). Los otros 8 dominios llegarán con la hoja; si no ha llegado el 13/11/2026, se extraen de la tabla 72 y se contrastan después.
- Los tests de «54 servicios» y «los pesos suman 1» se saltan (`skipIf`) mientras `domain_weights` sea `null`: quedan a la vista sin romper `pnpm test`. La discrepancia 53/54 de la tabla 72 está anotada en `source.notes`.
- Los números de prueba del cálculo (fase 4) solo existen dentro de los tests, nunca en `config/`.
- Motivo: no inventar datos oficiales y no bloquear el resto de la fase por una fuente externa.
- *13/11/2026:* la hoja no ha llegado en el plazo, así que los 8 dominios restantes se extraen de la tabla 72 (issue #2): el catálogo tiene los 54 servicios. La tabla tiene 54 filas (la discrepancia 53/54 era una fila con la celda de dominio vacía), y el test de los 54 servicios ya no depende de la hoja. El de los pesos sigue saltándose. Los impactos, las ponderaciones y las clases siguen a `null`; no se deducen.
- *17/11/2026:* llega la hoja v4.6 y se cargan los impactos, las ponderaciones, las clases y el triaje (D-69). Ya no queda ningún `null` en el catálogo y el test de los pesos deja de saltarse.

**D-35. Identificador interno y código oficial, separados** (§3.1). Cada servicio tiene un `id` interno estable, que es lo que usan reglas, perfiles y escenarios, y un `code` oficial que vale `null` hasta tener la hoja. `id_origin` indica de dónde sale el `id`: `plan` (los códigos del PLAN: H-1a, MC-3…, **sin verificar**, porque la tabla 72 no da códigos) u `orden_tabla72` (`heating-03`…, por posición). Los datos propios del TFM (clase I/P/D/N, nivel máximo detectable, D-16) van en un bloque `tfm` aparte, con `reviewed: false` mientras sean un borrador.
- Motivo: si un código oficial no coincide con el del plan, solo cambia `code`, y nada de lo que apunta al `id` se rompe.
- *17/11/2026:* sustituida en parte por D-69. Los 8 códigos del plan coinciden con los oficiales, así que el `id` pasa a ser el código oficial en los 54 servicios y desaparecen `code` e `id_origin`. El bloque `tfm` sigue igual.
- *22/11/2026:* el bloque `tfm` se reclasifica con un criterio único y pasa a `reviewed: true` (D-72).

**D-36. Términos de la hoja oficial del SRI.** Leídos el 08/11/2026: no tienen cláusula de licencia ni de redistribución; el paquete solo se obtiene tras registrarse; obligan a aportar estadísticas y a responder encuestas de la CE; y el resultado no da derecho a ninguna puntuación ni certificado oficial.
- El `.xlsx` **no se versiona**. Los valores extraídos pueden ir en `config/catalogo.json` mientras el repositorio sea privado, citando la versión de la hoja.
- Antes de hacer público el repositorio o de reproducir tablas de impactos en la memoria, se pide permiso a support@smartreadinessindicator.eu.
- La web y la memoria dirán que el SRI calculado no es una puntuación ni un certificado oficial.
- *17/11/2026:* el paquete v4.6 está ahora en una carpeta **pública** de CIRCABC, sin registro (el soporte remitió allí el 17/11). Se mantiene todo lo anterior: el `.xlsx` no se versiona y se pide permiso antes de hacer público el repositorio.

**D-37. Mapas en `config/mapas/`, en los dos sentidos** (§7, §8.2; sustituye a «`packages/connectors/maps/`»).
- `config/mapas/z2m/<modelo>.json` (campos de Zigbee2MQTT) y `config/mapas/modbus/<id>.json` (registros), con su esquema zod en `shared`. El adaptador los usa para leer (nativo → canónico) y el simulador para escribir (canónico → nativo); ni `simulator` depende de `connectors` ni al revés.
- Cada dispositivo del perfil declara su modelo: `devices: [{ id, model }]`. Sin él, el simulador no sabría qué campos publicar.
- Cada mapa Zigbee2MQTT lleva `reporting` (intervalo mínimo, máximo y umbral de cambio por métrica): cómo informa el dispositivo real. Solo lo usa el simulador.
- **Unidad canónica fija por métrica** (`METRIC_UNITS`): los mapas convierten y el motor nunca convierte unidades. Convenios: `contact` 1 = cerrada (como Zigbee2MQTT), `grid_power` positivo = importación, `brightness` en %.
- El mapa del SUN2000-L1 sale de fuentes comunitarias (`verified: false`). El medidor de Huawei (37113) da positivo al exportar, así que el mapa invierte el signo (`sign: -1`). Se verifica en la fase 6. Todos los mapas Zigbee2MQTT están también sin verificar; la bombilla usa el modelo provisional `hue-white` hasta saber cuál se compra.
- Motivo: un mapa único evita que conector y simulador discrepen; si un campo está mal, se corrige en un sitio.

**D-38. Escenarios de comportamiento del simulador** (§10.1). `casa_basica`, `casa_smart` y `diario` no son edificios: son escenarios que fijan el **nivel efectivo** de cada servicio y se ejecutan sobre cualquier perfil (`--building … --scenario …`).
- Viven en `config/escenarios/*.yaml`. `diario` será un modo que lea `docs/escenarios.csv` y cambie los niveles por fecha (fase 4). *03/12/2026:* hecho como el escenario `journal` (D-92).
- En la fase 1 solo existe `casa_basica` (todo a nivel 0). El simulador rechaza los niveles que aún no implementa, en vez de simular algo distinto sin avisar.
- Hasta verificar los números de nivel contra la fuente oficial, solo se usan los niveles 0 (manual) y los de H-1a (0 sin control, 1 central, 2 por estancia; tabla 72).
- *01/12/2026:* los números de nivel ya están verificados con la hoja v4.6 (D-69). El simulador implementa además los niveles que usa `smart_house`: H-1a 2, MC-3 1, DE-2 1 y V-1a 3 (D-82), y L-1a 2, L-2 3 y E-4 1 (D-83). Cualquier otro nivel se sigue rechazando.

**D-39. `file-import` sale de la fase 4b** (§12; modifica el orden de recorte). Pasa a la fase 6 y **no se puede recortar**: si falla el punto de acceso Wi-Fi del inversor (D-23), es el único camino de los datos reales, y el A-B-A de E-4 depende de él. Va en la fase 6 porque el lector necesita un fichero real exportado de FusionSolar: hay que pedir una muestra a los titulares (D-25).

**D-40. Librerías de la fase 1** (§6). `zod` 4 (esquemas), `yaml` (perfiles y escenarios), `mqtt` 5 (cliente del simulador; no estaba en el §6) y `modbus-serial` (servidor y cliente Modbus TCP).
- pnpm 10 bloquea el script de instalación de `@serialport/bindings-cpp`, una dependencia de `modbus-serial` que solo hace falta para puertos serie. Para Modbus TCP no hace falta: no se aprueba (comprobado leyendo registros con el servidor y el cliente).
- `modbus-serial` es CommonJS. Desde ESM, la clase cliente se usa como `Modbus.default` y el servidor como `Modbus.ServerTCP`.

**D-41. Simulador en tiempo real** (§10).
- **Modelo determinista con semilla:** `BuildingSimulation.step(stepSeconds)` avanza el reloj simulado; los hábitos usan probabilidades por paso de Poisson (`1 − e^(−paso/espera media)`), así que el comportamiento no depende del tamaño del paso. El mismo modelo servirá para el backfill acelerado de la fase 2.
- **Genérico:** el modelo usa el tipo de cada instalación, `serves` y el **uso de cada zona** (`use: living | kitchen | bedroom | office | other`, campo nuevo del perfil) para elegir los patrones de ocupación. `ratedPower` (opcional) da la potencia nominal (inversor, equipos de clima).
- **Física mínima:** zona térmica de primer orden (τ = 4 h; 0,5 h con la ventana abierta); CO₂ con ocupantes y renovaciones; radiación de cielo despejado (Haurwitz) por la nubosidad del día; FV = potencia nominal × radiación × 0,82; consumo = base + frigorífico + cocina + equipos; red = consumo − FV.
- **Zigbee2MQTT:** publica cuando una métrica cambia su umbral, nunca más a menudo que el intervalo mínimo y como latido al llegar al máximo (±10 %); añade `linkquality` y `bridge/state` (`online`/`offline`, retenido), como el real.
- **Modbus:** servidor en `127.0.0.1` y el **mismo puerto del perfil** (6607): pasar al inversor real solo cambia `host`. Las direcciones fuera del mapa responden «Illegal data address».
- **Modos:** `full` simula todas las instalaciones con adaptador; `hybrid`, solo las `origin: simulated` (su tiempo exterior será el de Open-Meteo a partir de la fase 2). **Riesgo:** desde la fase 6, `full` sobre `vivienda-sevilla` publicaría en los mismos topics que el Zigbee2MQTT real; antes de esa fase se añadirá una salvaguarda.

**D-42. Cambios en el perfil `vivienda-sevilla` respecto al §8.2.** `cocina_ambiente` virtual (SNZB-02D), para que H-1a se pueda simular con dos zonas del mismo equipo; `conductos_p2` declarativa (existe, sin sensores); `model` en cada dispositivo; `use` en cada zona; `ratedPower: 5000` en el inversor; y `every` en el origen Modbus.

**D-43. Flujo de repositorio: hooks, CI y etiquetas** (§6, §13). Adaptado del de `kanban-dashboard`, con menos piezas:
- **Husky** con dos hooks:
  - `pre-commit`: `lint-staged` (Prettier sobre los ficheros preparados) y `pnpm test`;
  - `commit-msg`: un script de shell, sin commitlint, que exige Conventional Commits con los tipos y ámbitos de `CLAUDE.md` y rechaza cualquier atribución de Claude.
- **Prettier** solo como formateador (comillas simples, 120 columnas), en código, JSON y YAML. Los `.md` quedan fuera porque se editan a mano y Prettier reescribiría sus tablas. **Sin ESLint** (D-31).
- **CI** (`ci.yml`, en `main` y en los PR): formato, tipos y tests. No hay build, porque no se compila (D-29). En los PR pone la etiqueta `test passed` o `test failed` y deja un único comentario con el enlace a la ejecución.
- **Etiquetas automáticas** (`labels.yml`) en **issues y PR**: las casillas de «Tipo de cambio» (`feat`, `fix`… → `feature`, `bug`…) y de «Área» (`shared`, `simulator`… → `area: …`) del cuerpo ponen y quitan las etiquetas; si una etiqueta no existe, se crea con su color. Las plantillas de issue traen marcado su tipo.
- **Etiquetas como datos:** `.github/labels.json` define las secciones, las claves y los colores; la lógica está en un único script, `.github/scripts/labels.cjs`, que comparten los dos workflows.
- `*.xlsx` en `.gitignore` (D-36).

## 08/11/2026 — Decisiones tecnológicas tomadas al redactar la memoria

Las referencias (§) son las de `PLAN.md` v3.1. El resumen para el tutor está en `Decisiones_tecnologicas_TFM.docx` (carpeta compartida del TFM, 08/11/2026), cuyas decisiones D1–D5 corresponden a D-44 a D-49. Fuentes citadas en ese documento:
[1] <https://openremote.io/product/> · [2] <https://github.com/openremote/openremote> · [3] <https://openremote.io/open-source/> · [4] <https://github.com/FIWARE/Catalogue> · [5] <https://fiware-academy.readthedocs.io/en/latest/core/orion-ld.html> · [6] <https://ngsi-ld-tutorials.readthedocs.io/en/latest/time-series-data.html> · [7] <https://hub.docker.com/r/fiware/mintaka/> · [8] <https://www.fiware.org/project/enershare.html>

**D-44. Sin plataforma IoT de terceros (OpenRemote)** (§3.2, §5.2, §9.1; amplía D-10 con los motivos). OpenRemote es una plataforma IoT completa: agentes de protocolo, histórico, reglas, paneles e identidades con Keycloak [1, 2]. No se adopta porque:
1. No participa en lo que el TFM evalúa: el motor deduce los niveles del histórico del collector propio.
2. Duplica lo que ya está resuelto: el almacenamiento de series temporales y la web de resultados.
3. Añade servicios pesados (Java, Keycloak, PostgreSQL) que tendrían que funcionar sin interrupción las seis semanas de campaña en el portátil.
4. Se distribuye con AGPLv3 y el software que interactúa estrechamente con él debe publicarse con la misma licencia [3], lo que condiciona convertir el sistema en un servicio comercial.
- Lo que se pierde (paneles listos para usar) lo cubre la web propia: estado de adaptadores, datos y resultados por servicio. La visualización en vivo y los resultados se ven **solo** en esa web.
- `DataSource` mantiene una única implementación, `CollectorSource`. `OpenRemoteSource` nunca llegó a existir en el código; no hay nada que borrar.

**D-45. Campaña de seis semanas en invierno, en tres fases de dos semanas** (§3.3, §8.6, §9.5, §12; sustituye al diseño A-B-A de D-19). Tras la semana de calibración (21–27/11, D-21):

| Fase | Fechas | Cambio | Servicio | Zona |
|---|---|---|---|---|
| Referencia | 28/11–11/12 | Ninguno: la vivienda tal como está | — | — |
| Escenario 1 | 12/12–25/12 | Temporizador del split | MC-3 (0 → 1) | oficina |
| Escenario 1 | 12/12–25/12 | Lavadora en horas de sol | E-4 (0 → 1) | todo el edificio |
| Escenario 2 | 26/12–08/01 | Luz que se apaga sola sin presencia | L-1a (0 → 2) | dormitorio P3 |
| Escenario 2 | 26/12–08/01 | MC-3 y E-4 vuelven a la referencia | MC-3, E-4 (1 → 0) | oficina, todo el edificio |

- **Cada cambio afecta a un servicio y una zona distintos** dentro de su escenario, para que un efecto no se atribuya a otro. La lavadora y la luz están en el mismo dormitorio; por eso E-4 y L-1a van en escenarios distintos.
- **Los escenarios no se acumulan:** MC-3 y E-4 conservan la detección de la subida y de la bajada que daba el A-B-A, y L-1a se compara con cuatro semanas de referencia. Fases de dos semanas para poder contrastar H3 (el nivel se estabiliza en menos de dos semanas).
- Se valoró reducir la campaña a cuatro semanas y se descartó para tener margen (`Decisiones_tecnologicas_TFM.docx`, §6).
- Las fechas no cambian respecto a D-19, así que la pausa de Windows Update de D-08 (5 semanas desde el 05/12) sigue cubriendo la campaña.
- Los números de nivel siguen pendientes de contrastar con la hoja oficial (D-38).

**D-46. La vivienda no tiene batería: E-3 «no presente»** (§3.3, §9.1, §9.3, §9.4, §10.3; sustituye al «E-3 = nivel 0 fijo» de D-04 y de D-27).
- `vivienda-sevilla.yaml` no declara ninguna batería, solo el inversor.
- En la vivienda, el almacenamiento de electricidad sale **«no presente»** en el triaje: no se puntúa y no entra en el denominador, igual que «no aplica». Un nivel 0 penalizaría a la vivienda por una instalación que no tiene y que el SRI no le exige. Lo decide `applicability` a partir del perfil, no la regla: la regla de E-3 ni se ejecuta.
- La regla de E-3 se valida **solo con datos simulados**. El perfil `config/edificios/edificio-sim-2.yaml` se crea ya (antes de la fase 4b) con inversor y batería, y el mapa `config/mapas/modbus/huawei-luna2000.json` (registros 37760 y 37765 de fuentes comunitarias, `verified: false`). Si se recorta la fase 4b, E-3 conserva su perfil.
- Convenio canónico nuevo: `battery_power` positivo = carga (el mismo que Huawei, así que el mapa no invierte el signo).
- Hasta la fase 4 el simulador no simula baterías y rechaza el perfil con un error explícito, en vez de publicar valores inventados (D-38).
- **Recuento:** en la vivienda se infieren 7 servicios (4 con datos reales: MC-3, L-1a, E-4, DE-2; 3 con instalaciones virtuales: H-1a, V-1a, L-2); en simulación, los 8.
- ~~Pendiente: confirmar con la hoja oficial que el triaje del método permite excluir el almacenamiento cuando no existe.~~ *22/11/2026:* confirmado (#3). En la hoja v4.6, `overview_of_services!N41` (triaje de E-3) vale 0, que la cabecera N1 define como «no afecta a la puntuación máxima cuando no está presente en el edificio». Ya estaba cargado en el catálogo como `counts_when_absent: false` (D-69). La precondición de la columna M («solo aplicable si hay generación local») se cumple porque la vivienda tiene FV. E-3 es, por tanto, aplicable pero no presente, y no entra en el denominador. D-46 no cambia.

**D-47. El resultado del motor se llama siempre «estimación del SRI»** (§2, §9.4, §11; precisa D-15 y D-36). Ningún dato del SRI se inventa: los códigos de servicio, las puntuaciones de impacto y las ponderaciones salen solo de la hoja oficial de la Comisión (solicitada el 08/11/2026). Aunque el método de cálculo es el oficial, el resultado no es una puntuación ni un certificado oficial: lo calcula el propio sistema, sin evaluador cualificado, y hasta tener la hoja con un cálculo provisional.
- Se usa el término en la API, la web, la CLI, el README y la memoria (`Decisiones_tecnologicas_TFM.docx`, §6; plantilla de la memoria, §1.5).

**D-48. FIWARE (Orion-LD) no es una pieza del sistema** (§3.2, §5.4, §15; amplía D-10). FIWARE es un ecosistema cuya pieza central es el *context broker*; su API, NGSI, evolucionó de NGSI-v2 al estándar NGSI-LD de ETSI [4], y Orion-LD implementa un subconjunto de sus *endpoints* [5]. No se usa como núcleo porque:
1. Un *context broker* guarda el estado actual; el histórico necesita más piezas (en Orion-LD, la API temporal la da Mintaka, que depende de TimescaleDB [6, 7]).
2. Pasar todos los datos por el broker multiplica las piezas que deben funcionar durante la campaña.
3. La evaluación del SRI se hace con series temporales en el motor propio; el broker no aporta nada a esa parte.
- Regla permanente en `CLAUDE.md`: **FIWARE es opcional: nada del núcleo depende de él.**

**D-49. Compatibilidad con NGSI-LD y un ejemplo de aplicación, como fase recortable** (§5.2, §5.3, §6, §7, §12 fase 5b, §14). El modelo canónico se hace corresponder con entidades NGSI-LD (Smart Data Models donde existen; `@context` propio donde no) y un exportador opcional publica en Orion-LD el último estado de cada instalación y la última estimación del SRI.
- **Por qué sí:** interoperabilidad con un estándar abierto de ETSI, que refuerza que el marco es general y no depende de un fabricante; encaje con los espacios de datos de energía (FIWARE está en la arquitectura de referencia de Enershare [8]); y valor comercial: un cliente con FIWARE recibe los resultados sin cambiar su sistema.
- **Por qué un ejemplo y no solo documentación:** una correspondencia escrita no demuestra que funcione. El ejemplo comprueba con datos del sistema que las entidades se crean y actualizan, y sirve de evidencia en el capítulo 6 y en el anexo L.
- **Por qué no es una dependencia:** el motor y el almacenamiento no leen nunca del broker; sin el perfil, todo funciona igual y los resultados no cambian; la exportación se activa por configuración (desactivada por defecto).
- **Diseño:**
  - Correspondencia en `docs/interoperabilidad-ngsi-ld.md`: `Building`, `Device` y `KeyPerformanceIndicator` (Smart Data Models, comprobados el 08/11/2026) para el edificio, las instalaciones y la estimación; `Zone` y los nombres de las métricas en `config/ngsi-ld/context.jsonld`. El último valor de cada métrica es una propiedad del `Device` con `observedAt` y `unitCode` (UN/CEFACT); `DeviceMeasurement` queda para la extensión con histórico. `origin` viaja también a las entidades, y la estimación no lleva `kpiValue` si no hay ponderaciones oficiales (D-47).
  - **Perfil `fiware`** en `docker-compose.dev.yml`: `quay.io/fiware/orion-ld:1.12.0` y `mongo:6.0` (las versiones de los tutoriales NGSI-LD de FIWARE), puerto solo en `127.0.0.1`, **sin `restart`** para que no cargue el portátil en la campaña. `pnpm fiware:up` / `pnpm fiware:stop`. Probado el 08/11/2026: `/version`, `upsert` y consulta con entidades de ejemplo (respuestas reales en el documento).
  - **Exportador** en un paquete propio, `packages/ngsi-ld-export`, no en `connectors`: los adaptadores leen datos nativos y emiten lecturas canónicas; el exportador hace lo contrario. Lee los topics canónicos `sri/#` (último estado) y la API del motor (estimación). Así, «ningún paquete del núcleo depende de él» se comprueba en los `package.json`.
  - Se hace en la **fase 5b**, después del núcleo (fases 0–5), porque necesita los topics canónicos (fase 2) y la estimación (fases 4 y 5). Orden de recorte: 5b → 4b → partes de la web.
- **Cómo extenderlo** (D4 del documento): API temporal con Mintaka + TimescaleDB; otros brokers NGSI-LD (Scorpio, Stellio) cambiando solo la URL; un adaptador de lectura desde un broker existente; conectores de espacios de datos de energía; nuevos tipos de instalación siguiendo los Smart Data Models.

**D-50. La fase 1 sigue abierta hasta tener el catálogo completo** (§12 fase 1; sustituye a «la fase 1 se cierra con el catálogo parcial» de D-34).
- El criterio de aceptación de la fase 1 exige los **9 dominios** en `config/catalogo.json`, con lo que no esté en la fuente a `null` y «NO ENCONTRADO».
- **Se mantiene el plazo de D-34:** si la hoja oficial no ha llegado el 13/11/2026, los 8 dominios que faltan se extraen de la tabla 72 y se contrastan con la hoja cuando llegue. La nota del autor proponía esperar a la hoja para no extraerlos dos veces; se descarta para no bloquear la fase.
- La nota de estado del catálogo se versiona en `docs/estado-catalogo-sri.md`. Comprobado el 08/11/2026: la calefacción de `config/catalogo.json` coincide con `sri_metodoB_01_calefaccion.json`, y los diez servicios ya llevan «NO ENCONTRADO» en `code`, `impacts` y `applies_to`.
- Motivo: un catálogo con un solo dominio no permite contrastar H1 ni clasificar los servicios de la vivienda (fase 3).

## 08/11/2026 — Compra del hardware

**D-51. La luz de L-1a es una lámpara de mesita con un enchufe S60ZBTPF; el hardware se compra en Amazon** (§3.3, §4, §8.2, §8.4, §9.3; modifica D-27).
- **Por qué no la bombilla Hue:** el plafón del dormitorio P3 es **LED integrado** (sin casquillo). La alternativa de un módulo Zigbee tras el interruptor (Sonoff ZBMINIL2) se descarta: el plafón se enciende desde **dos interruptores** (conmutada) y no se toca la instalación eléctrica de una vivienda que no es del autor.
- **Solución:** lámpara de mesita BRILONER (E27, máx. 10 W) con una bombilla LED de filamento de **5 W**, enchufada a un **tercer S60ZBTPF**. Se enciende y se apaga con su interruptor de cable, como cualquier lámpara; el enchufe queda siempre encendido detrás, mide la potencia (luz encendida = `power` por encima de un umbral) y es el actuador del escenario 2. Bombilla de 5 W o más para que el enchufe distinga bien encendido y apagado. Además, hace de repetidor en el dormitorio.
- **Perfil:** `luz_dormitorio_p3` pasa del modelo provisional `hue-white` a `S60ZBTPF`, con `ratedPower: 5`. Solo configuración: el mapa del S60ZBTPF ya existía y el motor no cambia. El mapa `hue-white` se conserva sin uso.
- **L-1a** acepta la **potencia** del circuito de luz como alternativa al `state` (y a la iluminancia). No es una regla nueva, sino una alternativa más dentro de las capacidades de la misma regla (fase 4).
- **Alcance, para la memoria:** «En el dormitorio se evalúa el circuito de la lámpara; el plafón no está monitorizado». La lámpara tiene que usarse a diario (también en la referencia) para que haya eventos suficientes; con pocos, L-1a sale «desconocido».
- **Compra (08/11/2026):** todo en Amazon.es, **120,95 €** en dos pedidos, con entrega del 9 al 13/11 (antes de la calibración del 21/11). Detalle en `docs/compras.md`. El adaptador Wi-Fi para el inversor no se compra hasta probar la conexión al punto de acceso (D-23).
- **Planta baja: sigue virtual** (D-27, D-28). Revisados los precios el 08/11/2026: el sensor de CO₂ HEIMAN HS3AQ-EFA no está en Amazon.es (solo en Domadoo, unos 45–51 € más envío) y la ampliación completa saldría por unos 105–110 €.

## 08/11/2026 — Fase 2 (adaptadores y collector)

Las referencias (§) son las de `PLAN.md` v3.1. Aceptación cumplida el 08/11/2026 (§12, fase 2).

**D-52. La ingesta corre en un solo proceso** (§5.2, §5.3). `pnpm ingest --building <id>` arranca los adaptadores del perfil, escribe en la base de `PGDATABASE` y publica cada lectura en su topic canónico (`sri/{edificio}/{zona}/{instalación}/{métrica}`).
- Frente a dos procesos (adaptadores → MQTT → collector): un solo servicio que mantener vivo en la campaña, y los mensajes crudos de Modbus y HTTP se guardan directamente, sin otro topic. Los topics canónicos siguen existiendo como salida (web en vivo, exportación NGSI-LD).
- **Contrato `Connector`:** `start(sink)`, `stop()`, `health()`; el `sink` recibe lecturas canónicas y mensajes crudos. Cada adaptador recibe las instalaciones de su protocolo; `createConnectors` los crea desde el perfil e informa de las instalaciones de protocolos sin implementar (`file-import` hasta la fase 6, `bacnet`).
- **La traducción es una función pura** por protocolo (`z2mReadings`, `modbusReadings`, `httpReadings`), separada de la red: se prueba sin servicios y la reutiliza el backfill. Una prueba recorre todos los mapas de Zigbee2MQTT de ida y vuelta (el simulador codifica y el adaptador recupera los mismos valores), así que simulador y adaptador no pueden discrepar sobre un mapa (D-37).
- **Hora:** Zigbee2MQTT y Modbus no la traen, así que es la de recepción; Open-Meteo da la suya (`current.time`, UTC), y es la que se guarda.
- **Modbus:** sondeo cada `every`; reconexión con espera creciente (de 5 s a 5 min) y tiempo máximo para conectar (`modbusTimeoutSeconds`), para que un inversor apagado no bloquee el arranque; espera de 1 s tras conectar, porque algunos inversores Huawei no responden a la primera petición. `--modbus-host` en la ingesta lee los equipos en otra dirección, solo para probar contra el simulador.

**D-53. Esquema, migraciones y escritura** (§8.5; precisa D-12 y D-33).
- `measurements` tiene clave `(point_id, ts)` y la inserción es `ON CONFLICT DO NOTHING`: una medida repetida se ignora y **la primera nunca se sobrescribe** (no se reescribe el pasado). `quality` vale `ok` por defecto. `measurements` (bloques de 7 días) y `raw_messages` (de 1 día) son hypertables.
- **Migraciones propias:** ficheros SQL numerados en `packages/collector/migrations/`, aplicados una vez (`schema_migrations`) y bajo un cerrojo de Postgres, por si la ingesta y un backfill arrancan a la vez. Sin herramienta externa. Una migración aplicada no se edita nunca.
- **Escritura por lotes** cada `flushSeconds`, con caché de puntos. Si la base de datos falla, el lote se reintenta en la siguiente escritura, sin perder el orden, hasta un máximo de 500 000 filas pendientes.
- `pg` (node-postgres) con las variables de libpq (D-32).

**D-54. Backfill acelerado** (§10.1; aplica D-11). `pnpm backfill` ejecuta la simulación de un perfil y un escenario y escribe en canónico.
- Reproduce la cadencia irregular de Zigbee2MQTT (`messagesDue`) y el sondeo de Modbus y HTTP (este, a horas redondas del periodo, como la API), y pasa por las **mismas traducciones de los adaptadores**.
- **Salvaguarda:** pregunta a la base de datos cómo se llama (`current_database()`) y se niega si no es `sri_sim`, lo diga o no `PGDATABASE`. Comprobado contra `sri_real`.
- Sin mensajes crudos por defecto (`--raw` para guardarlos): en simulación no aportan y ocupan.
- 6 semanas de la vivienda: 877 752 medidas en 43 s.

**D-55. Informe de huecos** (§12, aceptación de la fase 2). `pnpm gaps` recorre las series que debe producir el perfil y busca huecos mayores que el **intervalo máximo esperado de cada serie** × `gapTolerance` (1,5). Ese intervalo es el latido del dispositivo en Zigbee2MQTT (`reporting.maxIntervalSeconds` del mapa) o el periodo de sondeo (`every`) en Modbus y HTTP.
- Un umbral fijo (p. ej. 30 min) marcaría como hueco el latido normal de un sensor estable (hasta 1 h) y no vería un inversor parado unos minutos.
- Cuenta el principio y el final de la ventana; sale con código 1 si hay huecos inesperados o series sin datos.

**D-56. Mapas HTTP y ajustes de la ingesta como datos** (§7; amplía D-37).
- `config/mapas/http/<proveedor>.json`: plantilla de URL (`{lat}`, `{lon}`, `{vars}`), ruta de la hora y rutas JSON → métrica, con su esquema zod. El de Open-Meteo está **verificado** con una consulta real del 08/11/2026. El perfil comprueba que existen el proveedor y sus variables.
- `config/ingesta.yaml`: umbral de `linkquality` para `suspect` (30, orientativo; se revisa en la fase 6), escritura cada 2 s, registro de estado cada 60 s, tiempos de espera de Modbus (5 s) y HTTP (15 s) y tolerancia de huecos.
- `zod` y las funciones de los mapas HTTP viven en `shared`, para que el adaptador y el simulador los usen sin depender el uno del otro.

**D-57. Simulador: salvaguarda del modo `full` y tiempo real en el modo híbrido** (§10.1; cierra el riesgo anotado en D-41).
- En modo `full`, un perfil con instalaciones `measured` exige `--simulate-measured`; si no, el simulador se niega a arrancar. Así no puede publicar datos inventados en los topics del Zigbee2MQTT real desde la fase 6.
- En modo `hybrid`, la temperatura exterior y la radiación son las de Open-Meteo (con el mismo mapa HTTP que el adaptador), consultadas cada `every`. Si la API no responde, sigue el último dato o el sintético.

**D-58. Pruebas de integración con servicios reales** (§13).
- Adaptador `mqtt-z2m` contra Mosquitto, adaptador `modbus-tcp` contra el servidor Modbus del simulador (siempre, en el propio proceso) y collector contra TimescaleDB en una base **`sri_test`** que crean y vacían las propias pruebas (nunca `sri_real` ni `sri_sim`). Todas las pruebas con base de datos van en un solo fichero, porque Vitest ejecuta los ficheros en paralelo.
- Sin servicios, esas pruebas se saltan (`skipIf`) en lugar de fallar. En la CI, el workflow levanta Mosquitto y TimescaleDB con el mismo `docker-compose.dev.yml` antes de los tests.
- `connectors` y `collector` usan el simulador como dependencia: `connectors` solo en las pruebas; `collector`, también para el backfill.

## 08/11/2026 — Flujo de ramas, issues y PR

**D-59. `main` solo cambia por PR** (§13; amplía D-43). Hasta la fase 2 se trabajó directamente en `main`, así que las plantillas de issue y PR y las etiquetas de D-43 no se usaban.
- **Ruleset «Proteger main»** (sin excepciones, ni para el administrador):
  - no se puede borrar la rama ni hacer *force push*;
  - todos los commits deben ir firmados;
  - solo se entra por PR, con 0 aprobaciones porque GitHub no deja aprobar los propios PR;
  - el check «Formato, tipos y tests» tiene que pasar, sobre la rama al día con `main`.
- **Solo merge commit.** Squash y rebase están desactivados: los dos sustituyen los commits atómicos por otros que firma GitHub, no la clave SSH del autor. El commit de merge marca qué commits forman cada entregable. La rama se borra al fusionar.
- **Flujo:** issue con su plantilla → rama `tipo/n-descripcion` → PR con `Closes #n` → CI → merge.
- **Planificación en GitHub:**
  - un *milestone* por fase abierta, con la fecha del calendario del §12;
  - una issue por entregable revisable;
  - los entregables de cada fase se crean al planificarla.
- **Lo ya hecho no se reescribe:** las fases 0 y 2 quedan en el historial de `main` tal cual.

## 09/11/2026 — Inversor real por Modbus

**D-60. El inversor se lee por Modbus a través de su punto de acceso, tal como viene** (§8.2, §12 fase 6; resuelve la opción 1 de D-23). Probado el 09/11/2026 desde la planta 3, con la tarjeta Wi-Fi del portátil conectada a `SUN2000-…`. Solo se hicieron lecturas (función 3), sin cambiar ningún ajuste del inversor (D-25).
- **Conexión:**
  - señal del 77 % y ping de 2 ms;
  - el puerto **6607** acepta conexiones y el 502 las rechaza;
  - responde la **unidad 0** (no la 1, la 2 ni la 16);
  - el registro 30000 devuelve `SUN2000-5KTL-L1`.
- **Espera tras conectar:** con 1 s caduca la primera petición, y con **3 s** responden todas. La espera es una propiedad del equipo, así que pasa al mapa (`connectSettleSeconds`). La usan el adaptador y `read-inverter`.
- **Convenios del medidor,** confirmados con la exportación de FusionSolar del mismo día:
  - la potencia es negativa al importar (37113 lleva `sign: -1` para cumplir el convenio canónico);
  - la energía «positiva» es la exportada (37119) y la «negativa», la importada (37121).
- **Mapa ampliado:**
  - **Energías importada y exportada** como métricas canónicas (`grid_import_energy` y `grid_export_energy`, contadores en kWh). Para E-4, la energía de un intervalo sale exacta con una resta, sin integrar muestras de potencia.
  - **Alarmas (32008-32010), temperatura interna (32087) y energía del día (32114)** se leen sin métrica. No generan lecturas, pero quedan en `raw_messages` para explicar huecos y datos raros.
  - **El resto de registros** (strings, tensión de red, aislamiento) no aporta al SRI y no se lee.
- **El adaptador Wi-Fi USB sí se compra,** aunque no por la señal, que basta. El portátil tiene una sola tarjeta Wi-Fi y no hay forma de llevar un cable de red al router. Sin el adaptador, al conectarse al inversor el portátil se queda sin internet (y sin Open-Meteo). Con estas señales vale un adaptador sin antena externa.
- **FusionSolar sigue haciendo falta** (D-39):
  - rellena los huecos de Modbus (portátil apagado, Wi-Fi caída);
  - sirve para validar las lecturas.
  - El inversor queda como una instalación con dos fuentes que escriben en las mismas series (issue #6).

---

## 10/11/2026 — Zigbee2MQTT en Windows

### D-61 · Zigbee2MQTT nativo, arrancado por una tarea programada de Windows

**Decisión.** Zigbee2MQTT 2.14.3 se instala desde su repositorio oficial en `C:\zigbee2mqtt`, fuera de este repositorio, y arranca con una **tarea programada** de Windows:
- se dispara al iniciar el equipo;
- corre como SYSTEM, sin iniciar sesión;
- usa un bucle que lo relanza a los 30 s si se cierra (`infra/zigbee2mqtt/instalar-tarea.ps1`).

**Motivo.**
- El Programador de tareas viene con Windows. Un servicio de verdad necesitaría una herramienta externa (NSSM, WinSW), que es una pieza más que descargar y mantener.
- El bucle cubre el único fallo esperable. Tras un reinicio, Mosquitto no está disponible hasta que Docker Desktop arranca, al iniciar sesión, y Zigbee2MQTT se cierra si no encuentra el broker. Con el bucle, se conecta solo en cuanto aparece.

**Configuración** (`infra/zigbee2mqtt/configuration.example.yaml`; la real no se versiona):
- **Receptor:** Sonoff ZBDongle-E con el adaptador `ember`. Esta unidad lleva el puente USB CP2102N (`VID_10C4&PID_EA60`), no el CH9102, y necesita el controlador CP210x de Silicon Labs. En la vivienda está en `COM3`. Firmware de fábrica EmberZNet 7.4.4, válido para `ember`.
- **Canal 15**, fijado antes de emparejar (D-60). La red se formó en ese canal el 10/11/2026.
- **Interfaz web** solo en `127.0.0.1:8080`.
- **`availability`** activada, para que el informe de huecos tenga también el estado del dispositivo.

**Consecuencias.**
- La clave de red y `coordinator_backup.json` quedan en `C:\zigbee2mqtt\data\`. Hay que guardar una copia fuera del portátil: si se pierden, se empareja todo de nuevo.
- Mientras no se inicie sesión, Mosquitto no está y Zigbee2MQTT no arranca. Los datos de ese rato se pierden y aparecen en el informe de huecos.

**Cambio (12/11/2026): el lanzador espera al broker.** Windows Update reinició el portátil a las 03:32 y nadie inició sesión hasta las 10:06, así que el bucle estuvo relanzando Zigbee2MQTT cada 30 s durante más de 6 h, hasta que Docker Desktop levantó Mosquitto a las 10:12. Cada intento abre una carpeta de log nueva y Zigbee2MQTT solo guarda las 10 últimas, así que los reintentos borraron el log de la noche anterior. Ahora el lanzador comprueba antes de cada arranque que `localhost:1883` acepta conexiones, cada 10 s, y solo entonces arranca Zigbee2MQTT. El relanzado a los 30 s se mantiene para los cierres posteriores. Tras actualizar el script hay que volver a ejecutarlo como administrador para que reescriba `arrancar.cmd`.

**Cambio (13/11/2026): el portátil inicia sesión solo tras un reinicio.** La espera evita perder logs, pero no los datos: sin sesión no hay Docker Desktop, y sin él no hay Mosquitto. El 12/11 se perdieron así unas 6,5 h (03:31–10:12). Docker Desktop solo arranca con una sesión abierta, así que se descarta convertirlo en servicio y se usan dos piezas de Windows:
- **Inicio de sesión automático** con Autologon (Sysinternals, de Microsoft). Guarda la contraseña de la cuenta cifrada en el sistema, nunca en el repositorio. Con una cuenta de Microsoft, el usuario es el correo y el dominio `MicrosoftAccount`. Exige desactivar «Para mejorar la seguridad, permitir solo el inicio de sesión de Windows Hello…»; el PIN sigue sirviendo para desbloquear.
- **Bloqueo un minuto después de entrar:** una tarea programada `BloquearTrasInicio` (al iniciar sesión, con un retraso de 1 min, ejecuta `rundll32.exe user32.dll,LockWorkStation`), para que el portátil no quede abierto. Docker sigue corriendo con la sesión bloqueada.

Se descarta instalar Docker Engine dentro de WSL 2 y arrancarlo como SYSTEM: funcionaría sin sesión, pero es otra instalación de Docker que mantener. Probado el 13/11/2026: reinicio a las 00:07:59, Mosquitto en marcha hacia las 00:09:38 y Zigbee2MQTT conectado a las 00:09:52, al primer intento y con una sola carpeta de log.

---

## 11/11/2026 — Calefactor del baño y automatizaciones locales

### D-62 · El calefactor del baño sustituye al split, y el escenario 2 se prueba con automatizaciones propias

**Contexto.** En invierno el split de la oficina casi no se enciende: la oficina se calienta sola por sus cristales. Con él, MC-3 y DE-2 apenas tendrían datos reales. En cambio, el calefactor eléctrico de pared del baño de la planta 2 (Mellerware Homy Wall) se usa a diario. Este baño está justo debajo del receptor, con `linkquality` de 111 a 138 en enlace directo.

**Decisión.**
- **El enchufe del split pasa al calefactor del baño** (`baño_p2_calefactor`). El split deja de medirse.
- **MC-3 se prueba con el calefactor.** En el escenario 1 se activa su **programador semanal propio** (P3). El enchufe solo mide y nunca lo enciende: el manual prohíbe encenderlo con dispositivos externos.
- **El contacto de ventana pasa a la ventana del baño** (`baño_p2_ventana`), en la esquina superior del marco. **DE-2 se prueba en el escenario 2**, con una automatización que corta el calefactor si la ventana lleva 30 s abierta mientras calienta.
- **El sensor de temperatura se queda en la oficina.** En un baño pequeño, el vapor de la ducha se condensaría en él (admite hasta un 95 % de humedad sin condensación).
- **L-1a en el escenario 2.** La lámpara del dormitorio se apaga a los 5 min sin presencia (con 2 min se apagaba con alguien quieto en la cama). Se enciende al entrar si el sensor marca poca luz (`illumination: dim`), salvo de 22:30 a 7:30 (*13/11/2026:* antes era de 0:00 a 8:00, pero el 11/11 entre las 22:51 y las 23:58 se encendía cada vez que alguien se movía en la cama). Se maneja con su interruptor del cable, con el enchufe siempre en ON.
- **Automatizaciones propias** (`pnpm automations`, reglas en `config/automatizaciones.yaml`). Todas quedan **desactivadas** (`enabled: false`) hasta el escenario 2. *13/11/2026:* las dos de la lámpara se activan hasta el 20/11 para probarlas a diario antes de la campaña; aún no hay referencia que alterar. Se desactivan al empezar la calibración (21/11), que, como la referencia, necesita el dormitorio sin automatizar. *21/11/2026:* desactivadas (#49); el texto anterior decía «antes del escenario 1 (21/11)», pero el escenario 1 empieza el 12/12.

**Motivo.**
- **Un servicio con un nivel de referencia que cambia de verdad.** En la vivienda ninguno de los dos servicios está automatizado. Las automatizaciones solo se activan en el escenario 2, así que la referencia mide la vivienda tal como es.
- **Seguridad.**
  - El 11/11/2026 se comprobó que, cuando el enchufe le devuelve la corriente, el calefactor queda en espera y no arranca solo. Por eso devolverle la corriente al cerrar la ventana es seguro.
  - Una salvaguarda con el perfil impide que una regla encienda algo que no sea una luz.
  - El enchufe del baño va directo a la pared. Detrás de él va el ladrón de la casa, de 16 A, que es el que ya usaban. Tiene la protección de sobrecarga a 2500 W y el botón bloqueado.
- **Encender actúa una vez por entrada;** apagar vigila todo el rato. Así la regla no vuelve a encender una luz que alguien acaba de apagar a mano, y el corte del calefactor no se pierde si empieza a calentar con la ventana ya abierta.

**Consentimiento** (D-25). El 11/11/2026, los convivientes aceptan que se mida el baño (potencia del calefactor y apertura de la ventana), sin imagen ni sonido. Como en el resto del sistema, la web solo muestra evidencias agregadas.

**Limitaciones conocidas.**
- **MC-3 puede confundir una rutina regular** (la ducha a la misma hora) con una programación.
- **DE-2 puede confundir el apagado manual** al abrir la ventana con el automático.
- Las dos se analizarán con los datos de la referencia y forman parte de los resultados.

**Pendiente.** El perfil `vivienda-sevilla` (zona `baño_p2`, calefactor y ventana) y `docs/escenarios.csv` se actualizan en una issue aparte. *13/11/2026:* hecho (issue #16), ya con los ids en inglés de D-65: zona `bathroom_f2` (uso `bathroom`, nuevo en el simulador), `bathroom_f2_heater` como `heating_emitter` y `bathroom_f2_environment` con el contacto. DE-2 se espera en nivel 1 en el escenario 2.

**Cambio (13/11/2026): el servicio arranca con Windows.** Hasta ahora solo corría si se lanzaba a mano, y el reinicio del 12/11 lo dejó parado. Ahora lo arranca una tarea programada `Automatizaciones` (`infra/automatizaciones/instalar-tarea.ps1`), con el mismo lanzador que Zigbee2MQTT (D-61): corre como SYSTEM, espera a que Mosquitto acepte conexiones y lo relanza si se cae. La salida va a `%ProgramData%\tfm-sri\automatizaciones.log`, fuera del repositorio. Si no hay ninguna regla activa, el servicio termina y el lanzador vuelve a mirar a los 5 min, así que activar una regla en la configuración y reiniciar la tarea basta para el cambio de escenario. Nunca lleva `--force`: lo que actúa es lo que dice `enabled` en la configuración versionada.

### D-63 · Ajustes de los dispositivos Zigbee que no se versionan: `retain` y umbrales de informe

**Contexto.** Hay dos ajustes que no viven en este repositorio:
- **`retain`** en la configuración real de Zigbee2MQTT. Sin él, el servicio de automatizaciones arranca sin saber nada: el sensor de presencia solo envía un mensaje cuando algo cambia, y una regla podía quedarse esperando con el cuarto ocupado y con poca luz.
- **Los umbrales de informe**, que se guardan dentro de cada sensor. Al emparejarlo, Zigbee2MQTT le configura al SNZB-02D que informe solo con cambios de **1 °C y 1 %**. El mapa del modelo y el simulador suponen **0,2 °C y 2 %**. Con 1 °C, una oscilación de ±0,8 °C alrededor de la consigna no se vería.

**Decisión.**
- **`retain: true`** en los dispositivos de las automatizaciones (`device_options` en `infra/zigbee2mqtt/configuration.example.yaml`). La ingesta ignora los mensajes retenidos, salvo el estado del puente: con la hora de llegada, un estado de hace horas se guardaría como una medición nueva.
- **SNZB-02D a 0,2 °C y 2 %**, con un informe como mínimo cada hora (latido para el informe de huecos). Aplicado a `oficina_temp` el 11/11/2026, con respuesta `ok` del sensor y comprobado en la base de datos de Zigbee2MQTT. El mapa queda verificado (`verified: true`) y su intervalo mínimo pasa a 10 s, el real.

**Cómo volver a aplicarlos.** Si se empareja de nuevo un SNZB-02D o se pulsa «Reconfigurar» en Zigbee2MQTT, vuelve a 1 °C y 1 %. Se reaplica justo después de pulsar el botón del sensor (dormido no escucha), publicando en `zigbee2mqtt/bridge/request/device/configure_reporting` (el sensor se llama `office_temp` desde D-65):

```json
{"id":"office_temp","endpoint":1,"cluster":"msTemperatureMeasurement","attribute":"measuredValue","minimum_report_interval":10,"maximum_report_interval":3600,"reportable_change":20}
{"id":"office_temp","endpoint":1,"cluster":"msRelativeHumidity","attribute":"measuredValue","minimum_report_interval":10,"maximum_report_interval":3600,"reportable_change":200}
```

**Consecuencia.** El sensor informa más a menudo y la pila dura menos, pero sigue siendo cuestión de meses, y la campaña dura semanas.

## 13/11/2026 — Servicios de la vivienda

### D-64 · La ingesta en `sri_real` arranca con Windows

**Contexto.** Hasta el 13/11, `sri_real` no tenía ni tablas: la ingesta (D-52) solo corría si se lanzaba a mano, y los datos de los sensores solo quedaban en el log de Zigbee2MQTT, que rota. La aceptación de la fase 6 pide 48 h de datos reales sin huecos de más de 30 min, y la calibración empieza el 21/11.

**Decisión.** Una tarea programada `Ingesta` (`infra/ingesta/instalar-tarea.ps1`) arranca `src/ingest.ts` del paquete `collector` con Windows, como SYSTEM y con `PGDATABASE=sri_real`. El lanzador es el mismo que el de Zigbee2MQTT (D-61) y el de las automatizaciones (D-62): espera a que Mosquitto (1883) y TimescaleDB (5432) acepten conexiones y la relanza a los 30 s si se cae. La salida va a `%ProgramData%\tfm-sri\ingesta.log`, fuera del repositorio.

**Motivo.**
- Es la única de las tres piezas cuyo retraso no se recupera: un día sin ingesta es un día sin datos en `sri_real`.
- Fijar `sri_real` en el lanzador, y no en un `.env`, deja claro que solo esta tarea escribe ahí (D-11). Los backfills y las pruebas siguen yendo a `sri_sim`.
- Tres tareas con el mismo lanzador, en vez de un gestor de procesos: cero piezas nuevas.

**Consecuencias.**
- La tarea lee el perfil y los mapas de la copia local del repositorio. Esa copia debe quedarse en `main` durante la campaña, y tras cambiar el perfil hay que reiniciar la tarea.
- Solo se ingieren los dispositivos del perfil. Mientras no se haga #16, el calefactor y la ventana del baño no llegan a `sri_real`, y el split y `oficina_ventana`, que ya no existen, aparecen como huecos.
- El inversor depende de que el portátil esté conectado a su punto de acceso Wi-Fi (#11). Si no lo está, la ingesta lo marca como desconectado y sigue con lo demás.
- El log de estado crece unos pocos MB al día; se puede borrar con la tarea parada.

### D-65 · Los ids de configuración, en inglés

**Contexto.** Los ids de zona e instalación solo admiten minúsculas ASCII, cifras, `_` y `-`, así que la zona del baño no podía llamarse `baño_p2`. Además, esos ids viajan en los topics MQTT, la clave de `points` y las URLs de la web.

**Decisión.** Todos los ids de configuración pasan a inglés: edificios, escenarios simulados, zonas, instalaciones, dispositivos y reglas. Las plantas se escriben `f0`, `f2` y `f3`. Los ficheros que se llaman como su id cambian con él (`config/edificios/seville-house.yaml`, `config/escenarios/basic_house.yaml`). No cambian los nombres de carpetas y ficheros de configuración (`config/edificios`, `automatizaciones.yaml`…), las cabeceras de `docs/escenarios.csv` ni el texto de las decisiones anteriores, que conserva los nombres de su fecha.

| Antes | Ahora |
|---|---|
| `vivienda-sevilla`, `edificio-sim-2`, `casa_basica` (y los futuros `casa_smart`, `diario`) | `seville-house`, `sim-building-2`, `basic_house` (`smart_house`, `journal`) |
| zonas `salon`, `cocina`, `dormitorio_p2`, `oficina`, `dormitorio_p3`, `estar` | `living_room`, `kitchen`, `bedroom_f2`, `office`, `bedroom_f3`, `living_room` |
| `split_oficina`, `oficina_ambiente`, `luz_dormitorio_p3`, `dormitorio_p3_ambiente`, `lavadora` | `office_split`, `office_environment`, `bedroom_f3_light`, `bedroom_f3_environment`, `washing_machine` |
| `conductos_pb`, `conductos_p2`, `salon_ambiente`, `cocina_ambiente` | `ducted_ac_f0`, `ducted_ac_f2`, `living_room_environment`, `kitchen_environment` |
| `inversor`, `meteo`, `acs_solar`, `bateria` | `inverter`, `weather`, `solar_dhw`, `battery` |
| dispositivos `oficina_temp`, `dormitorio_p3_luz`, `dormitorio_p3_presencia`, `lavadora` | `office_temp`, `bedroom_f3_lamp`, `bedroom_f3_presence`, `washing_machine` |
| dispositivos `baño_p2_calefactor`, `baño_p2_ventana` | `bathroom_f2_heater`, `bathroom_f2_window` |
| dispositivos `oficina_split`, `oficina_ventana`, `salon_co2`, `salon_presencia`, `cocina_temp` | `office_split`, `office_window`, `living_room_co2`, `living_room_presence`, `kitchen_temp` |
| reglas `ventana-bano-corta-calefactor`, `dormitorio-sin-presencia-apaga-lampara`, `dormitorio-presencia-con-poca-luz-enciende-lampara` | `bathroom-window-cuts-heater`, `bedroom-no-presence-turns-lamp-off`, `bedroom-dim-presence-turns-lamp-on` |

**Motivo.** Un solo idioma y un solo alfabeto para todo lo que es un identificador, como el código (CLAUDE.md). Se hace el 13/11, antes de la calibración, cuando `sri_real` solo tiene unas horas de datos.

**Consecuencias.**
- Los dispositivos reales se renombran en Zigbee2MQTT con su `friendly_name` nuevo; los umbrales de informe de D-63 no cambian, porque van ligados a la dirección IEEE del dispositivo.
- Los puntos guardados en `sri_real` con `vivienda-sevilla` no se tocan (no se reescribe el pasado) y quedan fuera de la campaña.

### D-66 · Un Mosquitto aparte para los tests y el simulador

**Contexto.** Los tests de integración de `mqtt-z2m` publicaban en el broker de la vivienda (`localhost:1883`), en `zigbee2mqtt/office_temp` y `zigbee2mqtt/living_room_co2`. Con la tarea `Ingesta` en marcha (D-64), el 13/11 entre las 10:11:20 y las 10:13:58, mientras el hook de pre-commit ejecutaba los tests, entraron en `sri_real` 18 mensajes crudos y 42 medidas falsas: la oficina a 21,4 °C / 52 % y 30,5 °C / 40 %, y el salón virtual con 712 ppm de CO₂. Todos llevan `linkquality` 120, el valor fijo de los tests. El simulador en modo `full` tenía el mismo problema.

**Decisión.** Un segundo Mosquitto, `mosquitto-test` (`localhost:1884`, sin persistencia), solo para los tests y el simulador. Se elige frente a publicar con otro prefijo de topic porque aísla del todo: nada de lo que se pruebe puede llegar al broker que escucha la ingesta real.
- Los tests usan `MQTT_TEST_URL` (por defecto el 1884), nunca `MQTT_URL`.
- El simulador en modo `full` publica por defecto en el broker de pruebas. En `hybrid` sigue en el de la vivienda, porque solo publica instalaciones virtuales (`origin: simulated`), que sí van a `sri_real` (D-28).
- La CI levanta `mosquitto-test` en lugar del broker de la vivienda.

**Las lecturas falsas se quedan.** No se reescribe el pasado: las 42 medidas y los 18 crudos siguen en `sri_real`, identificados por su ventana (13/11/2026, 10:11:20–10:13:58) y por `linkquality` 120 en el crudo. Son anteriores a la calibración (21/11), así que ninguna entra en la campaña.

### D-67 · El punto de acceso del inversor, en uso continuo, y el TP-Link solo para él

**Contexto.** El 11/11 el punto de acceso `SUN2000-…` desapareció de 12:08 a 17:51 y volvió al anochecer, con el inversor ya en reposo. Se sospechó que el inversor apaga su Wi-Fi a las pocas horas sin uso. Esa noche, consultándolo por Modbus cada minuto durante 8 h, respondió siempre. Tras el reinicio del 12/11, el TP-Link se conectó a la Wi-Fi de casa y el inversor dejó de leerse.

**Datos del 13/11** (ingesta en `sri_real` cada 30 s, D-64): de 01:51 a 13:32 el inversor respondió en el 98,1 % de los intervalos. El único hueco (09:52–10:06) fue la parada de la ingesta para el cambio de D-65. El punto de acceso aguantó el amanecer y la producción, de 0 a más de 3 kW, sin cortes. El corte del 11/11 coincidió con días sin nadie que lo consultara; desde que la ingesta lo lee sin parar no se ha repetido. Se sigue vigilando con el informe de huecos.

**Decisión.** El adaptador TP-Link queda dedicado al inversor y el portátil sigue en la Wi-Fi de casa con su tarjeta interna. Son ajustes de Windows que no se versionan (como D-63), así que se apuntan aquí:
- perfil `SUN2000-…` en el TP-Link: **conexión automática** y **primero en prioridad**;
- el TP-Link **sin perfil de la Wi-Fi de casa** (cambio del 15/11, abajo).

Para comprobarlo: `netsh wlan show interfaces` debe mostrar el TP-Link en `SUN2000-…` con IP `192.168.200.2`, y `netsh wlan show profiles interface="<TP-Link>"` no debe listar la Wi-Fi de casa.

**Cambio (15/11/2026): el TP-Link sin el perfil de casa.** Dejarlo en manual no bastaba. El inversor dejó de leerse dos veces: el 14/11 de 07:33 a 14:44, y desde las 18:48 del 14/11 hasta las 16:00 del 15/11. Las dos veces el punto de acceso se cortó unos segundos al cambiar de modo el inversor (al amanecer y al anochecer). El TP-Link se pasó a la Wi-Fi de casa y se quedó ahí, porque Windows no vuelve a una red preferida mientras sigue conectado a otra. El perfil de casa de ese adaptador había vuelto a la conexión automática sin que nadie lo cambiara a propósito. En las 48 h de prueba de #7, el inversor cubrió así solo un 44 %.
- Se quitó el perfil de casa del TP-Link. Así, tras un corte, solo puede volver a `SUN2000-…`.
- **Cuidado:** en este Windows, borrar el perfil en el TP-Link (`netsh wlan delete profile … interface=…`) lo borró también del adaptador interno, y hubo que volver a poner la contraseña de la Wi-Fi normal. Los perfiles con el mismo nombre de red parecen compartirse entre adaptadores, y eso explicaría que el «manual» se deshiciera. Si el perfil de casa vuelve a aparecer en el TP-Link, se quita teniendo la contraseña a mano, y después se comprueba que el adaptador interno sigue conectado.
- No hay que conectarse a la Wi-Fi de casa desde la lista del TP-Link, porque crearía de nuevo el perfil.
- La prueba de 48 h del inversor se repite del 15/11 16:10 al 17/11 16:10.

**`read-inverter.ts` no se colgaba.** El 13/11 termina solo: en 4 s contra el inversor, 6 s a través de `pnpm` y 22 s con error si el host no responde. Los cuelgues del 11/11 coincidieron con el punto de acceso yendo y viniendo, así que no se cambia el código.

**Consecuencia.** La validación de los convenios contra FusionSolar ya se hizo el 09/11 (D-60). Las exportaciones de FusionSolar (#6) quedan para rellenar los huecos que pueda haber durante la campaña, no como fuente principal.

### D-68 · La planta baja virtual, en marcha con Windows (modo híbrido)

**Contexto.** H-1a, V-1a y L-2 solo se pueden evaluar en la vivienda con las instalaciones virtuales de la planta baja (PLAN §3.3, D-28). Hasta ahora el simulador en modo `hybrid` solo corría si se lanzaba a mano. Además, en ese modo comparte broker con el Zigbee2MQTT real, y publicaba su propio `zigbee2mqtt/bridge/state`: al cerrarse dejaba `offline` retenido encima del puente real.

**Decisión.**
- **Cada topic tiene un único dueño.** En `hybrid` el estado del puente es del Zigbee2MQTT real y el simulador no lo publica. En `full` lo sigue anunciando, porque ahí hace de Zigbee2MQTT (y va al broker de pruebas, D-66).
- **Una tarea programada `Simulador`** (`infra/simulador/instalar-tarea.ps1`) lo arranca con Windows en modo `hybrid`, con el mismo lanzador que las otras tres: como SYSTEM, esperando a Mosquitto y relanzándolo a los 30 s si se cae. La salida va a `%ProgramData%\tfm-sri\simulador.log`.
- Solo publica las instalaciones `origin: simulated` (CO₂ y presencia del salón, temperatura de la cocina) con el tiempo exterior real de Open-Meteo. La ingesta las guarda en `sri_real` como `simulated`, y nunca entran en la validación real.

**Consecuencias.**
- Cada arranque empieza la simulación de cero (temperaturas, ocupación). Es aceptable para instalaciones virtuales, que no se comparan con nada medido.
- Los dispositivos simulados llevan `linkquality` 120, igual que los de los tests. Para identificar las lecturas falsas de D-66 manda su ventana (10:11–10:13 del 13/11), no ese valor.
- Quedan dos criterios de la issue #7 que dependen de lo que viene: 48 h de datos sin huecos de más de 30 min con todo en marcha, y que el motor (fases 3 y 4) se ejecute sobre ellos.

---

## 17/11/2026 — Hoja oficial del SRI

### D-69 · El catálogo, completo con la hoja oficial v4.6

**Contexto.** El catálogo tenía los 54 servicios de la tabla 72, pero con los impactos, las ponderaciones y las clases a `null` (D-34). El soporte del SRI respondió el 17/11: el paquete v4.6 (hoja, guía práctica y registro de cambios, del 22/09/2026) se descarga de la biblioteca pública de CIRCABC.

**Decisión.**
- **Un extractor versionado**, `scripts/extraer_hoja_sri.py` (Python + openpyxl, solo herramienta de desarrollo), recibe la ruta del `.xlsx`, que sigue sin versionarse (D-36). Escribe en `config/catalogo.json` y cita hoja y rango en cada dato. Se puede ejecutar varias veces con el mismo resultado: con la v4.7 basta con volver a lanzarlo y revisar el diff.
- **El `id` de cada servicio es su código oficial** (H-1c, DHW-2b, MC-13…). Los 8 del plan ya coincidían. Se quitan `code` e `id_origin` (modifica D-35).
- **Impactos por nivel** de las hojas de dominio (H, DHW, C, V, L, DE, E, EV, MC). Dos servicios, H-1c y DHW-1b, tienen un bloque propio del método B (columnas U:AA), que es el que se lee. Los demás valen igual en los dos métodos.
- **Triaje oficial** en un campo nuevo, `counts_when_absent`, de la columna TRIAGE de `overview_of_services`: 21 servicios cuentan en el máximo aunque el edificio no los tenga.
- **Ponderaciones de Europa del Sur, residencial** (`Weightings!V33:AB41`). Los pesos de criterio se guardan como números (`Weightings!V46:AB46`) y no como la regla `equal…` de D-34, porque son datos y no código. Un test comprueba que siguen la regla del informe: 1/3 por funcionalidad clave, a partes iguales dentro.
- **Clases** de la fórmula de `Results!J8`: siete tramos (≥ 90 %, 80-90, 65-80, 50-65, 35-50, 20-35 y < 20 %), con la etiqueta de la hoja.
- **Se quita `applies_to`.** La hoja no dice por servicio si es residencial o no; solo da precondiciones en texto libre, que pasan a `notes`.
- **Nombres y textos de nivel: se quedan los de la tabla 72.** Contrastados con la hoja, solo difieren en erratas de la hoja y saltos de línea (`docs/estado-catalogo-sri.md`).

**Consecuencias.**
- **Hay impactos negativos oficiales**: EV-16 en el nivel 0 (recarga sin control, −2 en flexibilidad) y MC-29 en el nivel 1. El motor (fase 4) no puede suponer impactos ≥ 0 ni un máximo en el último nivel sin calcularlo.
- La hoja da a salud y bienestar peso en calefacción, refrigeración y monitorización, no solo en ventilación, iluminación y envolvente, como sugería el informe (p. 112). Manda la hoja.
- La #3 (cálculo) ya tiene todos los datos. El resultado sigue siendo una «estimación del SRI», nunca una puntuación oficial (D-36).
- Para ejecutar el extractor: `python -m pip install openpyxl` y `python scripts/extraer_hoja_sri.py <ruta al .xlsx>`, y después `pnpm format`.

---

## 18/11/2026 — Cortes del inversor

### D-70 · Los huecos del inversor por falta de red no cuentan contra el sistema

**Contexto.** La #7 pedía «48 h de datos reales sin huecos > 30 min» con todo en marcha. Con el inversor no se ha conseguido: el AP `SUN2000-…` deja de emitir por su cuenta (el último corte, del 16/11 06:17 al 17/11 11:28, sin intervenir nadie), y su configuración es de los titulares (D-25). La prueba de 48 h del 15/11 al 17/11 se quedó en un 39 % de cobertura. Repetirla solo sería esperar a tener suerte: el criterio medía algo que el sistema no controla.

**Decisión.**
- **Las demás fuentes conservan el criterio:** 48 h sin huecos > 30 min.
- **Para el inversor, lo que se exige es lo que depende del sistema:**
  - **Cada corte, con su causa.** En cada sondeo, el adaptador Modbus mira si el PC tiene una interfaz en la subred del equipo. Guarda en `source_states` (migración 002) cada cambio: `reading`, `network-down` (falta la red: el AP no emite), `device-down` (hay red y el equipo no responde) o `unknown-down`. Este último cubre el equipo tras un router, el host dado por nombre y la red nunca vista desde el arranque.
  - **Recuperación sola y rápida.** Sin red no se intenta la conexión TCP, y cuando la interfaz vuelve se lee en el siguiente sondeo (30 s), sin esperar al reintento con espera creciente (hasta 300 s).
  - **`pnpm gaps` separa los huecos.** Un hueco con la red caída es ajeno si el resto del hueco (detectar el corte y volver a leer) no pasa de `maxRecoverySeconds` (300 s, `config/ingesta.yaml`). Se lista aparte, con su tiempo de recuperación, y no cuenta como fallo. Los demás huecos siguen contando.
- **La energía no se pierde.** Los contadores del inversor son acumulados: el total de un día con cortes sale bien en cuanto se vuelve a leer, aunque se arrastre al día siguiente si el corte cruza la medianoche.

**Consecuencias.**
- La comprobación del criterio se hace por interfaces de red, sin comandos de Windows ni nombres de adaptador. Vale para cualquier edificio con equipos en una red local propia.
- El análisis calcula los KPI sobre los minutos con dato. Un día con poca cobertura del inversor se marca en la web, no se oculta. El bootstrap de `confidence` ya amplía la incertidumbre cuando faltan datos. Las exportaciones de FusionSolar (#6, D-67) siguen siendo el relleno previsto.
- Los huecos anteriores a esta decisión no tienen estados guardados y siguen contando como inesperados. La prueba nueva empieza cuando la ingesta se reinicie con la migración 002.
- Open-Meteo (`http-poll`) también es una fuente ajena con huecos (cuatro el 17/11). Queda fuera de esta decisión: si molesta, se trata igual en su adaptador. *01/12/2026:* el adaptador repite la consulta fallida hasta que sale bien (D-81).

## 22/11/2026 — Inversor lento

### D-71 · El adaptador Modbus lee por bloques y repite las peticiones sin respuesta

**Contexto.** El 20/11, entre las 11:00 y las 11:13 UTC, el inversor empezó a responder mucho peor sin que cambiara nada del sistema. La cobertura de `pv_power` pasó del 100 % (18/11) y el 99,7 % (19/11) al 16,9 % (21/11) y el 14,5 % (22/11). En `source_states` aparecen cortes `device-down` continuos, con la red presente. Desde #51 el log da la causa: `TransactionTimedOutError` (`ETIMEDOUT`), es decir, el equipo acepta la conexión pero no contesta a tiempo. El ping al inversor ha pasado de 2 ms (D-60) a 470 ms de media, con picos de 1,4 s y un 5 % de pérdidas, aunque el adaptador Wi-Fi da un 90 % de señal: la lentitud está en el propio equipo. El adaptador hacía 12 peticiones por sondeo y cerraba la conexión al primer *timeout*. Si cada petición falla con probabilidad *p*, el sondeo sale bien con (1−*p*)¹²: con *p* = 5 %, un 54 %.

**Decisión.**
- **Lectura por bloques.** Los registros que estén separados por como mucho `maxReadGapWords` palabras sin mapear (dato del mapa, 0 por defecto) se leen en una sola petición, de 64 palabras como máximo. El mapa del Huawei usa 16 y pasa de 12 peticiones a 3 (32008–32010, 32064–32115 y 37113–37122). Los mensajes crudos mantienen el mismo formato: palabras por dirección de registro.
- **Si el equipo no reconoce una dirección del hueco**, contesta «Illegal data address» (código 2). Entonces ese bloque se lee registro a registro hasta que se reinicie la ingesta. Las demás excepciones, como «equipo ocupado», no parten el bloque: con un equipo lento, más peticiones empeoran las cosas.
- **Reintento en la misma conexión.** Una petición que no responde a tiempo se repite hasta `modbusRetries` veces (1, en `config/ingesta.yaml`) antes de cerrar la conexión y aplicar la espera creciente. Los demás errores no se repiten.
- **No se toca el inversor:** ni sus ajustes ni su AP (D-25, D-60).

**Consecuencias.**
- Con 3 peticiones y un reintento, el sondeo sale bien con mucha más probabilidad: con *p* = 5 %, cada bloque falla con probabilidad *p*² = 0,25 %, y el sondeo sale bien en torno al 99 % de las veces.
- Los cambios son del adaptador y del mapa; valen para cualquier equipo Modbus. Si un equipo no tolera los huecos y pasa algo distinto de «Illegal data address», basta con poner `maxReadGapWords: 0` en su mapa.
- La causa de fondo, el inversor lento desde el 20/11, no queda resuelta. Los cortes `device-down` siguen contando como huecos del sistema (D-70), y la prueba de 48 h de la #7 se repite cuando la cobertura se recupere. *26/11/2026:* el inversor se ha recuperado sin tocar nada del sistema ni del equipo:
  - **Lo que pasó.** Del 23/11 a las 21:06 al 24/11 a las 03:25 (hora local), la red del inversor desapareció durante 6 h (`network-down`). Desde entonces no hay huecos de más de 2 min en `pv_power`.
  - **Cómo está ahora.** El ping ha bajado de 470 ms a 3 ms y la cobertura de `pv_power` es del 99,8 % el 25/11. Del 24/11 al 26/11, `pnpm gaps` no encuentra huecos inesperados en las fuentes propias, y solo marca como ajeno (D-70) el final de ese corte.
  - **Causa probable.** Un reinicio o una actualización del inversor, sin confirmar.
  - **Calibración.** Para los umbrales de E-4 solo valen los días completos del inversor, del 23/11 al 27/11.

---

## 22/11/2026 — Medibilidad del catálogo

### D-72 · Un único criterio de medibilidad para los 54 servicios

**Contexto.** La clasificación del bloque `tfm` (8 I, 12 P, 32 D y 2 N, toda con `reviewed: false`, D-35) mezclaba dos criterios. Unas veces un servicio era P porque *alguna* instalación da las variables (H-2a, EV-16), y otras era D porque *la vivienda* no las da (DHW-1a, MC-25) o porque el TFM no tiene regla (C-1a, C-1f, MC-9). La H1 habla del catálogo en general, así que la clase también tiene que serlo.

**Criterio.**
- **I (inferible):** al menos dos niveles consecutivos se distinguen con instrumentación habitual: sensores de estancia (temperatura, humedad, CO₂, iluminancia, presencia, contacto de puertas o ventanas), potencia y estado eléctrico de cualquier equipo o circuito (enchufe o pinza con medida), inversor fotovoltaico y batería, servicio meteorológico (temperatura exterior, radiación) y precio horario de la electricidad.
- **P (parcial):** los niveles se distinguen en el funcionamiento, pero hace falta al menos una variable que solo dan algunas instalaciones: temperaturas, caudales o presiones de circuitos de agua o aire; temperatura o carga de depósitos; posición de actuadores (persianas, ventanas motorizadas, compuertas); producción de generadores de combustible o de calor; señales de la red distintas del precio (órdenes de un agregador, DSM).
- **D (declarativo):** los niveles difieren en algo que no cambia el funcionamiento medido: información al usuario, interfaces, opciones de configuración o anulación, equipamiento, conformidad con normas o indicación de fallos.
- **N (no aplica):** depende de una solución constructiva (TABS), con `n_reason: "constructivo"`.
- La clase es del catálogo, no de la vivienda: no tener regla en el TFM no cambia la clase.
- **Dos reglas, confirmadas por el autor el 22/11/2026:** (1) el precio horario cuenta como «señal de la red»; (2) basta con distinguir dos niveles consecutivos cualesquiera, no necesariamente los dos más bajos.

**Decisión.**
- Los 54 servicios tienen `class`, `max_detectable_level`, `reason` y `reviewed: true` (revisado por el autor).
- **`max_detectable_level`** es el nivel más alto que se distingue con fiabilidad con las variables de su clase, y vale `null` en D y N. El esquema lo exige. Los niveles que solo se ven en parte, y los huecos (en H-4 y DHW-1a se distingue el 3 pero no el 2), van en `reason`.
- **El número es del catálogo, no de la regla.** En L-1a (3), E-3 (4) y E-4 (2), la regla del TFM (PLAN §9.3) cubre menos niveles: el 0 y el 2, el 1 y el 3, y el 0 y el 1. Se dice en `reason`, y las reglas no cambian. En la fase 4, cada regla declarará qué niveles puede devolver. Se descartan guardar el nivel de la regla, porque volvería a mezclar criterios en 3 de los 54 servicios, y un campo aparte en el catálogo, porque sería un dato de la regla fuera de ella.
- **Método.** Los 54 servicios se clasificaron dos veces de forma independiente, con el mismo criterio y solo a partir de los textos oficiales de los niveles (hoja v4.6). Las dos coincidieron en 51 de 54 y en el total de I + P.
- **Discrepancias resueltas:**
  - **C-2b → P:** el texto cita enfriadoras de absorción y enfriamiento gratuito, que no se ven en la potencia eléctrica. Así es coherente con H-2d y DHW-2b.
  - **V-3 → I:** el enfriamiento nocturno se ve con la potencia de la ventilación y las temperaturas interior y exterior.
  - **E-8 → I:** la gestión según señales de la red se ve con el precio (regla 1).

**Resultado.** 22 I, 15 P, 15 D y 2 N: I + P = 37 de 54 (68,5 %) y solo I = 22 de 54 (40,7 %).

**Consecuencias.**
- Los 8 servicios con regla siguen siendo I. Un test fija los recuentos y que todo está revisado: si cambia una clase, hay que cambiar el test y esta decisión.
- La clase sigue sin depender del edificio. Lo que tiene cada edificio lo decide `applicability` con el perfil (fase 3).
- El anexo F de la memoria sale de este bloque.

---

## 22/11/2026 — Presencia de los servicios

### D-73 · Cada servicio dice de qué instalaciones trata, y el perfil corrige lo que el tipo no distingue

**Contexto.** Para clasificar los 54 servicios con `applicability` (fase 3) hay que saber cuáles tiene el edificio. La hoja oficial lo da de dos maneras. Una es la precondición, en texto libre (columna M de `overview_of_services`, copiada en `notes`). La otra es el triaje (`counts_when_absent`, D-69), que dice qué pasa con un servicio ausente pero no si está. El modelo canónico tiene 14 tipos de instalación, y unos 15 servicios piden algo que ningún tipo distingue:
- TABS, depósitos térmicos, calderas o redes de calor y cogeneración;
- persianas y plazas de aparcamiento;
- distribución hidrónica y varios generadores coordinados;
- si un `dhw_heater` es eléctrico, de gas o solar.

**Decisión.**
- **En el catálogo, `tfm.present_with`** es obligatorio y toma uno de estos valores:
  - **`'always'`:** la precondición es «Always to be assessed», o no tiene precondición y trata del edificio entero (MC-4, MC-9, MC-13, MC-25, MC-28 y MC-29).
  - **Una lista de tipos:** el servicio está presente si el perfil tiene una instalación de alguno de esos tipos, ya sea medida, simulada o declarativa. La lista recoge los tipos cuya *instalación típica* cumple la precondición. Un `dhw_heater` cuenta para DHW-1a porque lo típico es un termo eléctrico. Un split o unos conductos cuentan para H-2b porque, en modo calor, son bombas de calor aire-aire.
  - **`[]`:** ningún tipo cumple la precondición por sí mismo, así que el servicio está ausente salvo que el perfil diga lo contrario.
- **`presence_note`** explica qué no distingue el tipo y cuándo hay que corregirlo. Es obligatoria con `[]`.
- **En el perfil, `presence`** (código de servicio → `true` o `false`) es opcional y manda sobre `present_with`. Es un dato del edificio, igual que las respuestas declarativas.
- **Se descartan dos alternativas:**
  - *Solo tipos.* La vivienda nunca tendría DE-1, aunque tiene persianas, y DHW-1b contaría por tener un termo.
  - *Tipos nuevos* (persianas, depósito, caldera, aparcamiento...). Amplían el modelo y siguen sin resolver la distribución hidrónica ni qué clase de ACS es.
- **El triaje no cambia:** un servicio ausente con `counts_when_absent: true` cuenta con 0 en el máximo; si es `false`, no cuenta (D-46).

**Resultado.**
- 12 servicios están siempre presentes, 27 tienen una lista de tipos y 15 no tienen ningún tipo que los represente: H-1b, H-1f, H-2a, H-2d, DHW-1b, DHW-1d, DHW-2b, C-1b, C-1g, C-2b, V-2c, V-2d, DE-1, DE-4 y E-5.
- E-3 → `[battery]`.
- En la vivienda, según el autor el 22/11/2026, `presence` marca:
  - DE-1 y DE-4: persianas y toldos, todos manuales;
  - EV-15: plaza de aparcamiento sin cargador;
  - DHW-1d: captadores solares.
- DHW-1a ya está presente por `solar_dhw`, porque su acumulador tiene resistencia eléctrica.

**Consecuencias.**
- `applicability` (#59) decide la presencia con `present_with` y `presence`, e indica en cada servicio de dónde sale.
- Un test fija los recuentos. Si cambia un valor, hay que cambiar el test y esta decisión.
- El esquema valida que las claves de `presence` sean códigos oficiales. `applicability` comprueba con el catálogo que el servicio exista y que no se marque ausente uno `'always'`.
- Con persianas manuales, DE-1 y DE-4 tienen nivel 0 según el texto oficial («solo manual», «sin información»). Las respuestas declarativas se completan con la lista que dé `applicability`.

### D-74 · Estados de aplicabilidad y su relación con el triaje

**Contexto.** `sri applicability` tiene que clasificar los 54 servicios para un perfil y decir qué falta para evaluar las reglas en real (fase 3, criterio 1). Para eso cruza cuatro cosas: la clase de medibilidad (D-72), la presencia (D-73), el triaje de la hoja (`counts_when_absent`, D-69) y las capacidades de las 8 reglas.

**Decisión.**
- **Cada servicio recibe uno de estos estados, comprobados en este orden** (el primero que se cumple gana):

  | Estado | Cuándo |
  |---|---|
  | `not_applicable` | Clase N |
  | `not_present` | Ausente (D-73) y `counts_when_absent: false`: no entra en el máximo (D-46) |
  | `absent_scored_zero` | Ausente y `counts_when_absent: true`: entra en el máximo con 0 |
  | `rule` | Una de las 8 reglas, y alguna zona o equipo tiene sus capacidades |
  | `missing_data` | Una de las 8 reglas, y ninguna zona ni equipo tiene sus capacidades |
  | `declarative` | Clase D, o ninguna de sus instalaciones tiene datos (todas declarativas, o presente solo por `presence`). Lleva el nivel de `declarative:` o `null` si falta |
  | `inferable_no_rule` | Clase I sin regla |
  | `partial` | Clase P |

- **Una regla se evalúa por unidades.** Según el ámbito de sus capacidades, la unidad es el edificio, cada zona interior o cada equipo de climatización:
  - `building`: la capacidad puede estar en cualquier parte del edificio.
  - `zone`: todas las capacidades tienen que estar en la misma zona. Un equipo de climatización está en las zonas que sirve.
  - `served_zones`: las capacidades tienen que estar en las zonas que sirve un mismo equipo (`serves`, D-02). Las series de un equipo solo cuentan para él. H-1a pide temperatura en al menos 2 de esas zonas.
- **Cada unidad indica el origen de sus datos:** `measured` si basta con datos medidos, `simulated` si basta con simulados y `mixed` si hacen falta los dos. `origin` llega así hasta la aplicabilidad.
- **Qué falta instalar se calcula solo con datos medidos.** Si ninguna unidad tiene la regla con datos medidos, se dan las alternativas con menos capacidades por instalar. Si empatan, se prefieren las unidades que ya miden más capacidades opcionales; por ejemplo, la iluminancia de L-2 donde ya se mide la presencia.
- **Las series salen de los mapas** (`expectedSeries`), no de la base de datos. La aplicabilidad dice lo que el edificio *puede* dar; los huecos los mide `pnpm gaps`. Por eso el motor depende de `@sri/collector`.
- **Dos capacidades amplían la tabla del PLAN §3.2.** E-3 pide además `pv_power` o `grid_power`, porque «cargar con excedente» exige saber cuándo sobra la FV. L-2 usa la presencia si la hay (opcional), porque su KPI mira la iluminancia de la zona ocupada.
- **El perfil se contrasta con el catálogo y los problemas salen como avisos, sin detener la clasificación:**
  - claves de `presence` o `declarative:` que no son servicios del catálogo;
  - un servicio `'always'` marcado como ausente (se ignora);
  - niveles declarados por encima del máximo.

**Resultado (22/11/2026).**
- **`seville-house`:** 2 no aplican, 20 no presentes (E-3 entre ellos), 16 declarativos, 7 con regla, 7 inferibles sin regla y 2 parciales. Con datos medidos ya se evalúan L-1a (`bedroom_f3`), DE-2 y MC-3 (`bathroom_f2_heater`) y E-4.
- **En real, a la vivienda le falta:**
  - H-1a: temperatura en `living_room` y `kitchen`, servidas por `ducted_ac_f0`;
  - V-1a: CO₂ en `bedroom_f3`;
  - L-2: iluminancia en `bedroom_f3`.

  Las tres reglas se evalúan hoy solo con datos simulados (L-2, con datos mixtos).
- **`sim-building-2`:** E-3 y E-4 con regla, con datos simulados. Sin climatización, H-1a no está presente y MC-3 y DE-2 cuentan con 0.

**Consecuencias.**
- La fase 4 reutiliza las capacidades y las unidades: una regla se ejecuta en cada unidad con estado `rule`, y `usesSimulatedData` sale del origen de la unidad.
- 15 servicios declarativos de la vivienda no tienen respuesta en `declarative:`. El comando los lista, y hay que completarlos antes de calcular la estimación del SRI (fase 4).

---

## 26/11/2026 — Dataset del motor

### D-75 · Cómo se preparan las series para los KPIs

**Contexto.** Los KPIs (#62–#64) necesitan las series en una rejilla común, con los huecos marcados y en la hora local de la vivienda. El *bootstrap* de la fase 4 los vuelve a ejecutar cientos de veces, así que el dataset tiene que ser puro: no puede consultar la base de datos. Además, los sensores Zigbee solo envían cuando cambia el valor o con un latido. Por eso un intervalo sin muestras no es un hueco.

**Decisión.**
- **Rejilla de 5 min** (`dataset.stepMinutes` en `config/umbrales.yaml`), alineada en UTC. Como el paso divide la hora, también queda alineada en la hora local.
- **Entre dos muestras vale la anterior** (se mantiene la última muestra), salvo dentro de un hueco. Cada métrica se remuestrea según su tipo, `METRIC_KIND`, que es un dato del modelo canónico, como su unidad:
  - `continuous` (temperatura, potencia, CO₂, iluminancia…): media ponderada en el tiempo.
  - `step` (`state`, `occupancy`, `contact`, `mode`, `setpoint`, `brightness`, `price`): el último valor del intervalo.
  - `counter` (`energy`, `grid_import_energy`, `grid_export_energy`): el contador al final menos el del principio. Es `null` si un extremo cae en un hueco o si el contador vuelve a empezar.
- **Un hueco nunca se rellena.** El intervalo queda con `value: null` y con la causa del hueco. Un hueco es lo que supera el intervalo esperado de la serie × `gapTolerance`, igual que en `pnpm gaps`. Su causa es la primera de estas que se cumple:
  1. `network`: faltó la red del equipo y el sistema se recuperó a tiempo (D-70). Es ajeno. La regla está en `externalGap` (collector) y la comparten `pnpm gaps` y el dataset.
  2. `power_cut`: coincide con un corte de luz, que es `load_power` por debajo de 10 W durante al menos 60 s (D-13).
  3. `general`: en al menos la mitad del hueco tampoco llega nada de las demás series. Cuenta como silencio lo que supera el intervalo esperado de la más frecuente de ellas, para que un sensor que envía poco no haga pasar por caída general el fallo de otro.
  4. `device`: solo falla ese dispositivo.
- **Las muestras originales se conservan junto a los intervalos.** Los KPIs de eventos (L-1a, DE-2, MC-3) necesitan la hora exacta de cada cambio, y cinco minutos no bastan. Las muestras `suspect` marcan su intervalo (D-13).
- **Calendario:** cada intervalo lleva su fecha local, su semana ISO, el minuto del día y su franja en la zona horaria del perfil, con los cambios de hora. Por ejemplo, el 25/10/2026 tiene 25 h. También lleva el periodo del diario de escenarios (`docs/escenarios.csv`), que ahora se lee con esquema zod. Las franjas son configuración:

  | Franja | Horas |
  |---|---|
  | madrugada | 0–7 |
  | mañana | 7–14 |
  | tarde | 14–21 |
  | noche | 21–24 |

- **`config/umbrales.yaml` se crea aquí** con la sección `dataset`, y no en la #62, porque el dataset ya lo necesita. Los umbrales de los KPIs llegarán como secciones nuevas, y todo se congela con `reglas-v1` (D-21).
- **`localTime` pasa del simulador a `shared`**, para que el motor no dependa del simulador.

**Consecuencias.**
- El `origin` de cada serie llega intacto hasta los KPIs.
- Un día simulado de `seville-house` se monta sin huecos: el backfill y el dataset juntos tardan menos de 2 s.
- `seriesFromReadings` convierte lecturas canónicas en series. Así, la lectura de la base (#60) y el backfill en memoria (#67) producen la misma entrada.
- MC-3 tiene que ignorar los arranques que siguen a un corte de luz (`Dataset.powerCuts`). Y un KPI puede descartar los huecos que no cuentan contra el sistema (`network`, `power_cut`) al medir cobertura.

---

## 29/11/2026 — KPIs de climatización

### D-76 · Qué miden los KPIs de H-1a, MC-3 y DE-2

**Contexto.** Los KPIs son la entrada de las reglas de la fase 4 y del *bootstrap* (D-14). Hay que tenerlos pronto para calibrar con la semana del 21 al 27/11 (D-21). Tienen que funcionar con lo que dé cada instalación (potencia, estado o solo temperaturas) y no pueden mostrar horarios personales.

**Decisión.**
- **Funciones puras sobre el `Dataset`** (`packages/engine/src/kpi`). Reciben las series que la regla elige por sus capacidades. Los parámetros salen de la sección `kpi` de `config/umbrales.yaml`. Sin datos devuelven `null`, nunca 0.
- **Equipo en marcha:**
  - Lo está si la potencia supera 50 W o si el `state` vale 1.
  - Si hay las dos series, manda la potencia. El `state` de un enchufe es su relé, que sigue cerrado aunque el termostato del aparato lo tenga parado.
  - Una parada de menos de 120 s es un ciclo del termostato. En la calibración duraron entre 10 y 40 s.
  - Los tramos salen de las muestras originales. Un hueco corta el tramo y borra lo que se sabía del reposo.
- **H-1a.** Compara las zonas que sirve el equipo en horas de uso. Si hay serie del equipo, las horas de uso son las de marcha; si no, las franjas de mañana, tarde y noche.
  - Por pareja de zonas: el valor absoluto de la mediana de la diferencia con signo, y la correlación.
  - Por zona: la desviación y la correlación con la exterior.
  - Una subida corta de la cocina no mueve la mediana (D-17).
- **MC-3.**
  - Un arranque es una marcha tras al menos 30 min de reposo. Sale de la potencia o del estado. Si no hay serie del equipo, sale de una subida de la temperatura interior de 1 °C en 30 min por encima de lo que suba la exterior.
  - No cuentan los arranques de los 10 min que siguen a un corte de luz (D-13). Tampoco aquellos cuyo reposo previo no se vio entero, por ejemplo tras un hueco.
  - La hora habitual es el minuto del día en que más días arrancan a ± 20 min.
  - Los KPIs son la parte de los días que arrancan a esa hora y la mediana de lo que se aparta cada día.
  - **El KPI no devuelve la hora habitual.** Si el equipo se enciende a mano, esa hora sería el horario de quien lo enciende.
- **DE-2.**
  - Hay un evento por cada ventana abierta con el equipo en marcha, también si el equipo arranca con la ventana ya abierta. Mide si el equipo para con la ventana abierta y cuánto tarda.
  - Una apertura de menos de 1 min sin parada no da tiempo a reaccionar y no cuenta.
  - Una apertura con un hueco o un corte de luz en medio no se juzga.
- **Cobertura.** `pnpm test:coverage` exige el 90 % en `kpi`, y la CI lo comprueba. Al cerrar esta issue está en el 100 % de líneas y el 95,7 % de ramas.

**Consecuencias.**
- **Calibración real (21–27/11), sin automatizaciones:**
  - **MC-3.** El calefactor del baño arranca los 7 días (9 arranques), pero solo el 43 % de los días a la hora habitual.
  - **H-1a.** El salón y la cocina (simulados) se diferencian en 0,05 °C. Su correlación es de 0,99, y la de cada zona con la exterior, de 0,7.
  - **DE-2.** Hay 2 aperturas con el calefactor en marcha, y en las dos se para (mediana de 1,7 min). Pero el `state` del enchufe sigue en 1, así que no fue una automatización: lo apagó una persona o su termostato.
- **DE-2 no puede fiarse solo de la parada.** Al acabar la ducha se apaga el calefactor y se abre la ventana casi a la vez. La regla de la fase 4 tiene que mirar si la parada es sistemática y, donde lo haya, si se cortó el relé. Además, el escenario 2 necesita aperturas con el calefactor en marcha: sin ellas no hay eventos.
- **`load_power` sale a veces negativo.** En el mapa del SUN2000 es `pv_power` + `grid_power`, y los dos registros se leen en instantes distintos: 28 de unas 34 000 lecturas son negativas. Además, 2 lecturas de `grid_power` traen el valor no válido de Huawei (0x7FFFFFFF). El dataset toma una lectura negativa por un corte de luz: en la calibración hay uno falso, que no descarta ningún arranque. Se corrige aparte, en el adaptador, sin tocar lo ya guardado.

## 30/11/2026 — KPIs de iluminación y ventilación

### D-77 · Qué miden los KPIs de L-1a, L-2 y V-1a

**Contexto.** Igual que en D-76: los KPIs alimentan las reglas de la fase 4 y se calibran con la semana del 21 al 27/11 (D-21). Además, las evidencias de ocupación tienen que ser agregadas: ningún KPI puede decir cuándo hubo alguien en una zona.

**Decisión.**
- **Funciones puras sobre el `Dataset`**, por zona, con sus parámetros en la sección `kpi` de `config/umbrales.yaml`. Sin datos devuelven `null`. Solo dan medianas, cuantiles, proporciones y recuentos.
- **L-1a.**
  - La luz encendida sale, por orden, de la potencia (más de 2 W), del `state` del relé o de la iluminancia. En la calibración, el relé del dormitorio P3 estuvo cerrado con la lámpara apagada en la mitad de las lecturas con `state` 1: por eso manda la potencia.
  - Con la iluminancia, un salto de al menos 100 lux entre dos muestras enciende o apaga la luz, porque la natural cambia despacio. Por debajo de 100 lux está apagada. Al empezar y tras un hueco no se sabe hasta el siguiente salto.
  - Un evento es una ausencia que empieza con la luz encendida. Quien apaga al salir no genera evento: el sensor marca la zona vacía después.
  - Por evento se mide cuánto tarda en apagarse. Si alguien vuelve con la luz encendida, cuenta lo que se vio si pasa de 30 min (luz olvidada); si no, no es un evento.
  - Los KPIs son la mediana de lo que tarda, la parte de los eventos con la luz olvidada y el número de eventos.
  - Se descartan las ausencias con un hueco, con un corte de luz (D-13) o cuya salida no se vio.
- **L-2.**
  - La iluminancia de la zona es la natural, proporcional a la exterior (`solar_radiation` o `pv_power`), más la artificial.
  - El factor de luz natural es el cuantil 10 del cociente interior/exterior con el exterior por encima del 20 % de su máximo: los cocientes más bajos son los de sin luz artificial. Lo que sobra es la artificial.
  - Con la zona ocupada y al menos 50 lux artificiales, se mide la pendiente de la artificial frente a la natural, que no tiene unidades: cerca de −1 si se regula y de 0 con interruptor. También su correlación.
- **V-1a.**
  - Con la zona ocupada: CO₂ máximo, percentil 95, parte del tiempo por encima de 1000 ppm y horas ocupadas.
  - La pendiente se mide en la segunda mitad de cada ocupación de al menos 2 h, y el KPI es su mediana. Con una persona, el CO₂ tarda en torno a una hora en estabilizarse con ventilación por demanda: en una ocupación de 90 min, la segunda mitad todavía sube (67 ppm/h en los tests).
- **Cobertura.** Al cerrar esta issue, `kpi` está en el 100 % de líneas y el 93,5 % de ramas. Lo que falta son los `?? null` que exige `noUncheckedIndexedAccess`.

**Consecuencias.**
- **L-1a real casi no tiene eventos.** En la calibración hubo 1 en 7 días (se apagó a los 4 min), y ninguno del 28 al 30/11: la lámpara se apaga casi siempre al salir. Con solo el relé habrían salido 4 eventos y un 75 % de luz olvidada, todos falsos. Con tan pocos eventos, la regla dirá «desconocido» en la referencia y en el escenario 2, y no habrá diferencia A-B que medir. Se resuelve en D-78.
- **L-2 en `sri_real` mezcla dos tiempos distintos.** La iluminancia del salón virtual sale del tiempo del simulador, y la radiación, de Open-Meteo. No casan, y la diferencia aparece como luz artificial (160 intervalos, con pendiente de +0,12) en un salón que no tiene luz. El error tiende a «sin regulación», porque la regulación se ve como una pendiente negativa. L-2 se valida en simulación, con el tiempo del propio simulador.
- *01/12/2026:* L-2 cuenta como luz artificial desde 100 lux, y no desde 50. Con 50, un sensor que solo informa de cambios de 50 lux daba luz artificial falsa a pleno día (D-83).
- **V-1a del salón virtual (calibración):** máximo de 1286 ppm, p95 de 1252 ppm, un 35 % del tiempo ocupado por encima de 1000 ppm y una pendiente de 147 ppm/h en 11 ocupaciones largas. Es lo esperable sin control (nivel 0).

## 30/11/2026 — Protocolo de la campaña

### D-78 · Ausencias con la lámpara encendida para L-1a

**Contexto.** L-1a solo distingue el nivel 0 del 2 cuando la zona se queda vacía con la luz encendida (D-77). En la calibración pasó 1 vez en 7 días, y ninguna del 28 al 30/11: quien sale del dormitorio P3 apaga la lámpara. Con tan pocos eventos, la regla diría «desconocido» en la referencia y en el escenario 2, y la subida de nivel no se podría detectar (PLAN §3.3).

**Decisión.**
- Desde el 01/12 y hasta el final de la campaña (08/01), quien use el dormitorio P3 sale dejando la lámpara encendida **al menos 3 veces por semana**, en días distintos.
- Cada vez está fuera **al menos 30 min**, lo que L-1a considera luz olvidada. Así, en la referencia el evento cuenta como olvido, y en el escenario 2 la automatización tiene tiempo de apagarla (a los 5 min).
- Todo lo demás sigue como siempre: la lámpara se enciende como de costumbre, y al volver se apaga o no.
- Se hace igual en todos los periodos, así que lo único que cambia entre la referencia y el escenario 2 es la respuesta del sistema. Es una prueba funcional, no un sesgo a favor del escenario.
- **No se anota cuándo se sale.** Los KPIs son agregados y no necesitan las horas, que serían un horario personal.

**Consecuencias.**
- Habrá unos 6 eventos en cada periodo de dos semanas y unos 12 en las cuatro semanas en que L-1a sigue en el nivel de referencia. El mínimo de eventos de la regla de la fase 4 tiene que poder alcanzarse con eso.
- La memoria del TFM tiene que decir que los eventos de L-1a son, sobre todo, provocados.
- *04/12/2026:* la lámpara no se usó del 22/11 al 04/12 porque su enchufe se quedó en OFF tras las pruebas de las automatizaciones, no porque se apagara al salir. Las salidas empiezan el 04/12 (D-95).
- DE-2 tiene el mismo problema: el escenario 2 necesita aperturas de la ventana con el calefactor en marcha (D-76). Se decide aparte. *06/12/2026:* decidido en D-102.

## 30/11/2026 — KPIs de electricidad

### D-79 · Qué miden los KPIs de E-4 y E-3, y lavadora programada a hora fija en el escenario 1

**Contexto.** Según el PLAN (§9.3), E-4 se mide con la tasa de autoconsumo y con la parte del consumo desplazable en horas de sol frente a la referencia, y en el escenario 1 la lavadora va «en horas de sol» (§3.3). Pero en la calibración la lavadora ya gastó el 97 % de su energía en horas de sol, y del 28 al 29/11 el 98 %: la referencia ya está en el máximo, y la subida 0 → 1 no se vería. El nivel 1 del catálogo es «programación del consumo eléctrico», no «consumo con sol».

**Decisión.**
- **Escenario 1 (12/12–25/12).** Los lavados se ponen con el inicio diferido de la lavadora para que empiecen a una hora fija con sol, la misma todos los días que se lave. En la referencia y en el escenario 2, como siempre. Lo decidió el autor el 30/11/2026, frente a mantener el KPI previsto (E-4 no se detectaría en real) y a provocar lavados sin sol en la referencia (dejaría de ser el hábito de la casa). *04/12/2026:* anulado; la lavadora no puede empezar a una hora fija y E-4 se queda en 0 toda la campaña real (D-95).
- **E-4.**
  - Tasa de autoconsumo: la parte de la producción FV que no se exporta, intervalo a intervalo, con `pv_power` y `grid_power`. Se acota entre 0 y la producción, porque la FV y la red se leen en instantes distintos (D-71).
  - Parte del consumo de las cargas desplazables (`power` de los `circuit_meter`) en horas de sol.
  - Ciclos de cada carga: en marcha por encima de 2 W, con las pausas de menos de 60 min dentro del mismo ciclo. Un ciclo cuenta si empieza tras un reposo completo de al menos 60 min; si sigue a un hueco, se descarta.
  - Regularidad de la hora de inicio, como en MC-3 (D-76): la parte de los días con un ciclo a ± 20 min de la hora habitual y la dispersión mediana. Cada carga tiene su propia hora habitual. El cálculo pasa de MC-3 a `kpi/schedule.ts`, que comparten los dos.
- **Horas de sol (E-4 y E-3).** La FV pasa del 20 % del pico **del día**. Así un día nublado también tiene sus horas de sol; con el pico del periodo, un día nublado entero quedaría «sin sol» aunque se lavara a mediodía.
- **Potencia, no contadores ni `load_power`.**
  - D-60 preveía usar los contadores de energía de la red. Pero en `sri_real` hay 2 lecturas del 26/11 con el valor no válido de Huawei (0x7FFFFFFF), en las potencias y en los contadores. En un contador, una lectura así estropea la energía hasta la siguiente; con la potencia acotada, solo su intervalo de 5 min.
  - `load_power`, que es derivada, tampoco se usa: sale negativa en 28 lecturas.
  - Qué hace el adaptador con esos valores se decide aparte. Las mediciones guardadas no se tocan.
- **E-3.**
  - Energía cargada y descargada.
  - Parte de la carga que sale del excedente de la FV: con la red conocida, lo que se importa mientras carga sale de la red, porque el consumo se cubre antes con la FV.
  - Parte de la descarga fuera de las horas de sol, con la FV conocida.
  - Cada parte necesita su serie: sin `grid_power`, la primera es `null`, y sin `pv_power`, la segunda. Cuadra con las capacidades de E-3, que piden una de las dos (D-74). Estos KPIs no usan el estado de carga.
  - Sin parámetros propios: con la energía como peso, el ruido de una batería parada apenas cuenta.

**Consecuencias.**
- **E-4 en la calibración** (23–27/11, los días completos del inversor, D-71): 88,7 kWh de FV con un 67 % de autoconsumo. La lavadora gastó 3,4 kWh, un 97 % en horas de sol, en 4 ciclos en 4 días: solo uno a la hora habitual (25 %) y 100 min de dispersión. Del 28 al 29/11: 70 % de autoconsumo, 98 % en horas de sol y 2 ciclos.
- **La regla de la fase 4 decide con la regularidad.** En la calibración hubo un lavado casi cada día, así que cada periodo de dos semanas tendrá del orden de 10. El mínimo de días de la regla tiene que poder alcanzarse con eso. El autoconsumo y la parte en horas de sol se mantienen porque describen el edificio, pero en esta vivienda no distinguen la referencia del escenario 1.
- **Antes del 12/12 hay que comprobar el programador de la lavadora.** Si solo fija la hora de fin, la de inicio cambia con el programa, y el KPI tendría que medir la regularidad de la hora de fin.
- MC-3 no cambia: sus tests pasan igual tras el refactor.
- **Cobertura.** `kpi` está al 100 % de líneas y al 94,1 % de ramas.

## 01/12/2026 — Lectura de series

### D-80 · Qué devuelve el `DataSource`

**Contexto.** El motor lee las series de la base de datos del collector a través de `DataSource`, que tiene una única implementación, `CollectorSource` (D-44). Hasta ahora, las pruebas manuales de los KPIs leían con SQL escrito a mano. Las reglas de la fase 4 piden los puntos por capacidad (PLAN §9.2), y el `dataset` necesita algo más que las muestras de la ventana (D-75).

**Decisión.**
- **`findPoints(building, capability, scope?)`.** Devuelve los puntos que cumplen el tipo y la métrica, con sus alternativas, y de los dos orígenes: cada punto lleva el suyo, y quien lo usa decide.
  - Con ámbito `zone` o `served_zones`, recibe la unidad de la aplicabilidad: sus zonas y, si la hay, el equipo. `serves` está en el perfil, no en `points`, así que la base de datos no puede saber qué zonas sirve un equipo.
  - Las series de un equipo de climatización solo cuentan para él (D-02), aunque otro equipo esté en una zona servida.
  - Sin ámbito, o con ámbito `building`, vale cualquier zona del edificio.
- **`getSeries(point, from, to)`.** Devuelve las muestras de `[from, to)` y la última anterior a `from`. Sin ella, el remuestreo no conocería el valor inicial de un estado (una ventana que sigue abierta) ni el de un contador. No inventa nada: si esa muestra es antigua, el hueco hasta la primera de la ventana se detecta igual, porque los huecos se miden desde `from`.
- **`getSourceStates(building, from, to)`.** Devuelve, por instalación, los cambios hasta `to` desde el que estaba vigente en `from`. Antes del primer cambio, el estado no se conoce (D-70).
- **Cada fila pasa por zod.** Para el motor, la base de datos es un dato externo.
- **Una base de pruebas por paquete.** Vitest ejecuta los ficheros en paralelo, y `openTestDatabase` borra las tablas. El motor usa `sri_test_engine` y el collector, `sri_test`. El ayudante solo acepta nombres `sri_test*`.

**Consecuencias.**
- **Prueba manual.** Los KPIs de E-4 de la calibración (D-79) salen idénticos con `CollectorSource` y con el SQL a mano: 4 puntos y 48 834 muestras, 4 más que antes (la anterior a la ventana de cada serie). El dataset se construye en unos 0,4 s.
- **Del punto a la serie del `dataset`.** El intervalo máximo de cada serie sale de `expectedSeries`, es decir, de los mapas, no de la base de datos. Lo une quien construye el `dataset`, que en la fase 4 será la ejecución de las reglas.
- El motor depende ahora de `zod` y de `@sri/connectors`, que define los estados de las fuentes.

## 01/12/2026 — Huecos de Open-Meteo

### D-81 · El adaptador HTTP repite la consulta fallida hasta que sale bien

**Contexto.** Open-Meteo (`weather`) se consulta cada 15 min, y el bloque `current` solo da el tramo de 15 min en curso. El adaptador dejaba una consulta fallida para el sondeo siguiente, que ya traía el tramo siguiente, así que cada fallo era un tramo perdido. Del 22/11 al 29/11 faltan 20 tramos en `sri_real`:
- Del 22/11 a las 15:45 al 23/11 a las 08:15 (hora local) falló 16 veces la consulta de las :07, casi una vez por hora, sin llegar a guardarse el mensaje crudo. La causa no se conoce.
- Hay otros tres tramos sueltos, el 26/11, el 27/11 y el 29/11.
- El 26/11 se perdieron 4 h 15 min, de 19:00 a 23:15 (hora local). El inversor y Zigbee siguieron leyendo: lo más probable es que se cayera Internet.

D-70 dejaba previsto tratar estos huecos en el propio adaptador.

**Decisión.**
- **Reintento dentro del tramo.** Tras una consulta fallida, el adaptador la repite cada `httpRetrySeconds` (60 s, en `config/ingesta.yaml`) hasta que sale bien. Así se recupera el tramo mientras siga en curso.
- **Lo demás no cambia.** El sondeo periódico sigue igual. Hay un único reintento pendiente por proveedor, nunca dos consultas a la vez, y `stop()` lo cancela. Un tramo que llega dos veces no se reescribe, porque la escritura ignora las muestras repetidas (`ON CONFLICT DO NOTHING`).
- **Alternativa descartada por ahora: recuperar tramos pasados.** La API los da con `minutely_15` y `past_minutely_15`, y así se cubrirían también las caídas largas. Pero el mapa tendría que aceptar listas y el simulador tendría que servir esa respuesta. Además, los valores recuperados vendrían de una pasada del modelo posterior a la de `current`, y la serie mezclaría dos procedencias.

**Consecuencias.**
- Durante una caída larga se hacen 60 consultas por hora, frente a las 4 habituales. Siguen muy por debajo del límite gratuito de Open-Meteo (10 000 al día).
- Vale para cualquier proveedor HTTP, sin tocar los mapas.
- No recupera un tramo si el fallo dura más que el propio tramo, como el 26/11. `pnpm gaps` lo seguirá contando, y la comprobación se hace unos días después de reiniciar la ingesta.

## 01/12/2026 — Escenario `smart_house` (climatización y aire)

### D-82 · Cómo simula `smart_house` H-1a, MC-3, DE-2 y V-1a, y ventilación del baño

**Contexto.** El criterio 3 de la fase 3 pide que los KPIs distingan `basic_house` de `smart_house` (D-20, D-38). Los niveles salen del catálogo (D-69): H-1a 2 (control individual por estancia), MC-3 1 (horario predefinido), DE-2 1 (detección de apertura para apagar el clima) y V-1a 3 (control central según la demanda con sensores de calidad del aire). Se probaron con los KPIs del motor sobre 14 días de `seville-house`, con tres semillas. Salieron dos problemas:
- **H-1a.** El aire de la planta baja no da datos propios, así que el KPI mira las franjas de uso (7:00–24:00). Con un programa de tres tramos (mañana, mediodía y noche), casi la mitad de esas horas son sin calefacción, y el salón y la cocina solo se separaban 0,21 °C.
- **DE-2.** Las ventanas solo se abrían al azar con la zona ocupada. En 14 días había de 0 a 2 aperturas con el calefactor en marcha. Además, el equipo paraba en el mismo paso de simulación en que se abría la ventana, y el KPI no veía ningún solape.

**Decisión.**
- **H-1a 2.** Cada zona que sirve el equipo tiene un termostato con la consigna de su uso: salón y despacho a 21 °C, cocina y dormitorios a 18, baño a 22, con ± 0,5 °C de histéresis. El equipo solo calienta las zonas que piden calor, con la potencia en proporción, y para si no lo pide ninguna.
- **MC-3 1.** El mismo programa todos los días, de **un solo tramo**: desde 30 min antes del primer uso habitual de las zonas que sirve (en un día laborable) hasta el último. Salón y cocina, de 7:00 a 23:30; baño, de 6:45 a 22:00. Dentro del tramo regula el termostato. Sin él (H-1a 0), alguien lo apaga a mano si hace calor, como en el nivel 0, y no vuelve a encenderse hasta el siguiente tramo. Lo decidió el autor el 01/12/2026, frente a un tramo por cada uso.
- **DE-2 1.** Una ventana abierta en cualquier zona servida para el equipo al cabo de 1 min, que es lo que tarda la automatización.
- **V-1a 3.** Un solo caudal para todas las zonas: 0,5 renovaciones por hora más una por cada 100 ppm que el CO₂ de la peor zona pasa de 700, con un máximo de 3.
- **Ventilar el baño al salir.** En los dos escenarios, al salir de una zona de uso `bathroom`, la mitad de las veces se abre la ventana entre 5 y 15 min. Lo decidió el autor el 01/12/2026, aunque cambia los datos de `basic_house` con la misma semilla, frente a dejar DE-2 sin eventos.
- **`basic_house` no cambia con los niveles.** Una huella de una semana de todas las series, con dos semillas, es idéntica antes y después del commit de los niveles. Solo cambia con el de la ventilación, y solo en los edificios con baño (`sim-building-2` sigue igual).

**Consecuencias.**
- **KPIs en 14 días** (7–21/12, semillas 42, 7 y 1234):

  | Servicio | KPI | `basic_house` | `smart_house` |
  |---|---|---|---|
  | H-1a | Diferencia entre salón y cocina | 0,01–0,07 °C | 1,52–1,85 °C |
  | MC-3 | Días a la hora habitual | 55–60 % | 100 % |
  | MC-3 | Dispersión | 18–19,5 min | 0 min |
  | DE-2 | Eventos | 8–12 | 8–14 |
  | DE-2 | Parte que para | 17–25 % | 100 %, en 1 min |
  | V-1a | p95 del CO₂ con ocupación | 1165–1278 ppm | 776 ppm |
  | V-1a | Pendiente | 84–142 ppm/h | menos de 1 ppm/h |

- **El umbral de H-1a de la fase 4 no puede ser 1,5 °C.** Con una semilla, `smart_house` queda en 1,52 °C: en las horas frías el equipo no llega a las consignas y las dos zonas van a la par. Con `basic_house` por debajo de 0,1 °C, un umbral de 1 °C separa con margen.
- **MC-3 en `basic_house` va del 55 al 75 % de días a la hora habitual**, según la semilla (un 75 % con una semilla anterior a la ventilación), porque los hábitos son diarios. El umbral del 70 % del PLAN puede tomar el manual por programado. La dispersión los separa mejor.
- **El programa en real.** Si el calefactor del baño se programa a horas distintas entre semana y el fin de semana, el escenario 1 solo llegaría al 71 % de días a la hora habitual (5 de 7). Conviene que el programa arranque a la misma hora todos los días.

## 01/12/2026 — Escenario `smart_house` (iluminación y electricidad)

### D-83 · Cómo simula `smart_house` L-1a, L-2 y E-4, luz del salón y mínimo de luz artificial de L-2

**Contexto.** Es la segunda parte de `smart_house` (D-82). Los niveles salen del catálogo (D-69):
- L-1a 2: detección automática, con encendido automático o atenuado, o apagado automático.
- L-2 3: regulación automática.
- E-4 1: programación del consumo eléctrico.

Se probaron igual que en D-82: 14 días de `seville-house` con tres semillas. Salieron dos problemas con L-2:
- **El salón no tenía luz.** L-2 solo puede medirse allí, porque es la única zona con iluminancia, y el simulador lo dejaba a oscuras con gente dentro. La pendiente salía ≈ 0 en los dos escenarios.
- **Luz artificial falsa a pleno día.** El sensor virtual del salón (RTCGQ14LM) solo informa cuando la iluminancia cambia 50 lux. Además, el factor de luz natural se estima en 0,72, porque es el cuantil 10, y el del simulador es 0,8. Con la natural bajando, el último valor guardado queda hasta unos 70 lux por encima, y el KPI lo tomaba como luz artificial. Esos puntos, con mucha luz natural y poca artificial, daban a `basic_house` una pendiente de −0,6, casi la misma que con regulación.

**Decisión.**
- **Bombilla regulable virtual en el salón.** Es `living_room_light` (`lighting_circuit`, `origin: simulated`, mapa `hue-white`), como el resto del salón (D-28). Es solo configuración.
  - Lo decidió el autor el 01/12/2026.
  - Se descartó que el simulador encendiera luces sin medir en todas las estancias, porque añadía una pieza al simulador.
  - También se descartó dejar L-2 en «desconocido» en `seville-house`.
- **L-1a 2.**
  - Al entrar con menos de 80 lux naturales, el detector enciende la luz al momento. En el nivel 0, alguien la enciende al cabo de un minuto de media.
  - Al salir, los hábitos no cambian: casi siempre se apaga enseguida y a veces se olvida. Pero el detector la apaga a los 5 min como mucho, como la automatización real (D-78).
- **L-2 3.** Con la luz encendida, el brillo es lo que le falta a la natural para llegar a los 250 lux que da la lámpara a oscuras, con un mínimo del 10 %. La iluminancia de la zona sigue al brillo.
- **E-4 1.** Se lava los mismos días que en el nivel 0, pero la lavadora empieza siempre a las 12:00, con sol (D-79).
- **L-2 cuenta como luz artificial desde 100 lux** (`artificialMinLux`, antes 50). Así queda por encima del umbral de información del sensor y del error del factor.
- **`basic_house` no cambia con los niveles.**
  - La huella de una semana con dos semillas es idéntica antes y después del commit de los niveles.
  - Sí cambia con la bombilla, que consume números aleatorios de la misma secuencia. `sim-building-2` sigue igual.
  - Con la secuencia nueva, el test de H-1a 2 (D-82) cayó en una semana templada con la semilla 7, y la cocina quedaba por encima de su consigna, porque el termostato solo calienta. El test ahora comprueba que no baja de ella y que la diferencia con el salón pasa de 1 °C.

**Consecuencias.**
- **KPIs en 14 días** (7–21/12, semillas 42, 7 y 1234):

  | Servicio | KPI | `basic_house` | `smart_house` |
  |---|---|---|---|
  | L-1a | Luz olvidada (dormitorio P3 y salón) | 13–33 % | 0 % |
  | L-1a | Mediana hasta apagarse | 1–3 min | 2–3 min |
  | L-1a | Eventos por zona | 12–24 | 11–26 |
  | L-2 | Pendiente de la artificial frente a la natural | −0,06 a 0,18 | −0,99 |
  | L-2 | Correlación | −0,10 a 0,20 | −0,85 a −0,96 |
  | E-4 | Días a la hora habitual | 29–60 % | 100 % |
  | E-4 | Dispersión | 10–223 min | 0 min |
  | E-4 | Consumo de la lavadora con sol | 50–80 % | 98 % |

- **E-4 en `basic_house` puede parecer programada por azar.** Con la semilla 7 solo hubo 5 ciclos, y 3 cayeron cerca de la misma hora: un 60 % de días a la hora habitual y 10 min de dispersión. La regla de la fase 4 necesita un mínimo de ciclos y tiene que usar las dos medidas.
- **El autoconsumo sube del 49–59 % al 75–79 %**, sobre todo porque el programa de MC-3 calienta de día (D-82). La lavadora gasta unos 5 kWh en 14 días, frente a unos 130 kWh de FV. No sirve para distinguir E-4 (D-79).
- **L-1a no cambia la mediana.** Quien sale apaga igual que antes, y el detector solo recorta las luces olvidadas. Lo que distingue el nivel es la parte de luz olvidada.
- **En `sri_real`, el salón sigue sin luz hasta que se reinicie la ingesta.** A partir de entonces aparece un punto simulado nuevo. Con 100 lux, en la calibración, los intervalos falsos con luz en el salón bajan de 160 a 65, con una pendiente de −0,07 (D-77). L-2 se sigue validando solo en simulación.
- **Las pruebas con `runBackfill` necesitan pasos de 30 s o menos.** El inversor espera una lectura cada 30 s, y con pasos de 60 s todas sus series salen como huecos. La CLI del backfill usa 5 s.

## 01/12/2026 — Prueba de que los KPIs distinguen los escenarios

### D-84 · Qué KPI separa cada servicio entre `basic_house` y `smart_house`

**Contexto.** El criterio 3 de la fase 3 pide que los KPIs distingan `basic_house` de `smart_house` (D-20, D-38). Con D-82 y D-83, `smart_house` simula el nivel superior de los 7 servicios con regla de la vivienda. Faltaba una prueba automática que lo comprobara y que la fase 4 pudiera reutilizar.

**Decisión.**
- **El test es `packages/engine/src/scenarios.test.ts`.**
  - Simula 14 días de `seville-house` (7–21/12) con cada escenario y la misma semilla (42), con `runBackfill` y un sink en memoria.
  - Las lecturas pasan por el `dataset` y los KPIs, como en la fase 4.
  - No usa base de datos: el backfill no guarda el escenario, y dos escenarios en `sri_sim` se pisarían.
- **El paso de la simulación es el intervalo más corto de las series**, que se saca de los mapas: el del inversor, de 30 s. Con un paso mayor, esas series serían todo huecos.
- **Un KPI clave por servicio, con un rango para cada escenario.** Los rangos no se solapan: si `smart_house` se comportara como `basic_house`, fallarían los 7 casos.
- **Los KPIs de eventos necesitan al menos 5 en cada escenario.** Con un par de eventos, una proporción no dice nada.
- **Una sola semilla.**
  - Con una, el test tarda unos 8 s: unos 3,5 s por escenario, la mitad simulando y la mitad construyendo el `dataset`. Con tres, tardaría unos 25 s.
  - Los márgenes con otras semillas se comprobaron a mano (tabla).
- **La cobertura se mide sin esta prueba.**
  - Con la cobertura de V8, el test tarda unos 47 s en lugar de 8, porque se instrumenta también el simulador.
  - No aporta cobertura a los KPIs, que ya cubren los tests unitarios.
  - `pnpm test:coverage`, que es lo que ejecuta la CI, la pasa aparte y sin medir: tarda unos 18 s en lugar de 52, con la misma cobertura.

**Consecuencias.**
- **KPI clave, rangos y valores.** El test usa la semilla 42; entre paréntesis, el intervalo con las semillas 42, 7 y 1234:

  | Servicio | KPI clave | Rango `basic_house` | Rango `smart_house` | `basic_house` | `smart_house` |
  |---|---|---|---|---|---|
  | H-1a | Diferencia mediana entre el salón y la cocina | 0–0,5 °C | ≥ 1 °C | 0,06 (0–0,07) | 2,16 (1,82–2,38) |
  | MC-3 | Dispersión de la hora de encendido | ≥ 10 min | 0–5 min | 24 (18,5–25) | 0 (0) |
  | DE-2 | Parte de las aperturas en que el calefactor para | 0–50 % | 90–100 % | 14 % (14–50 %) | 100 % (100 %) |
  | V-1a | p95 del CO₂ con ocupación | ≥ 1000 ppm | 0–900 ppm | 1221 (1221–1273) | 776 (776) |
  | L-1a | Luz olvidada en el dormitorio P3 | 10–100 % | 0–5 % | 27 % (13–33 %) | 0 % (0 %) |
  | L-2 | Pendiente de la artificial frente a la natural | −0,5 a 0,5 | ≤ −0,8 | −0,06 (−0,06 a 0,18) | −0,99 (−0,99) |
  | E-4 | Días con lavado a la hora habitual | 0–80 % | 95–100 % | 29 % (29–60 %) | 100 % (100 %) |

- **Eventos con la semilla 42**, en `basic_house` y `smart_house`:
  - MC-3: 15 y 71 arranques. Con el termostato, el calefactor arranca varias veces al día.
  - DE-2: 7 y 9 aperturas.
  - L-1a: 22 y 21 ausencias.
  - E-4: 7 y 6 ciclos.
- **DE-2 es el más justo.** Con la semilla 1234, `basic_house` solo tiene 2 aperturas con el calefactor en marcha, y para en 1 (50 %): no llegaría al mínimo de eventos. La regla de la fase 4 también necesitará un mínimo de eventos.
- **La suite pasa de unos 5 s a unos 14 s**, también en el pre-commit.
- La fase 4 puede reutilizar la simulación y los `dataset` para probar las reglas.


## 02/12/2026 — Fase 4: dataset de cada unidad y remuestreo de días

### D-85 · La confianza se calcula con submuestras de días, sin reposición, y los días que no entran son huecos

**Contexto.** D-14 calcula la confianza con un *bootstrap* de días: se remuestrean los días de la ventana unas 200 veces, se vuelve a ejecutar la regla y la confianza es la parte de remuestreos con el mismo nivel. Un *bootstrap* clásico sortea los días con reposición, y eso choca con cómo funcionan los KPIs:
- Un día repetido tendría las mismas marcas de tiempo dos veces.
- Los KPIs de eventos (MC-3, DE-2, L-1a, E-4) recorren las muestras originales, y unirían el final de un día con el principio de otro que no le sigue.
- V-1a y MC-3 miran el intervalo anterior o siguiente de la rejilla, y suponen que es continua.

**Decisión.**
- **Submuestras sin reposición.** En cada uno de los unos 200 sorteos entra una parte fija de los días de la ventana (el 80 %, en `umbrales.yaml`), sin repetir. La pregunta es la misma de D-14: «¿sale el mismo nivel con otros días?».
- **Un día que no entra se convierte en un hueco de causa `excluded`** (`selectDays`), en lugar de quitarlo de la rejilla:
  - la rejilla y el calendario no cambian, así que los KPIs que miran el intervalo vecino siguen funcionando;
  - un tramo que entra en un día quitado se corta como en cualquier otro hueco, así que nunca se unen dos días que no son seguidos;
  - los KPIs cuentan los días a partir de sus eventos o de sus datos, así que un día quitado no cuenta.
- **El dataset se carga una vez por edificio y ventana**, y cada unidad de una regla es una vista pura sobre él (`unitSeries`):
  - la causa de un hueco (`general`, corte de luz) depende de las demás series del edificio, que no estarían si se cargaran solo las de la unidad;
  - la confianza solo trabaja en memoria, sin volver a leer la base de datos.
- **Una unidad con datos medidos solo usa series medidas.** Si el perfil tiene además series simuladas en las mismas zonas, no se mezclan (D-28).

**Consecuencias.**
- Con pocos días, las submuestras se parecen mucho entre sí: con 5 días y el 80 %, solo hay 5 distintas. La confianza de una ventana corta dice poco, y la regla ya da `desconocido` por debajo de su mínimo de días o de eventos.
- `RuleUnit` guarda el equipo de climatización de las unidades `served_zones`, para que la unidad sirva tal cual como ámbito de búsqueda de sus series.


## 02/12/2026 — Reglas de climatización

### D-86 · Reglas de H-1a, MC-3 y DE-2: niveles que devuelven y umbrales de partida

**Contexto.** La fase 4 convierte los KPIs en niveles (PLAN §9.2 y §9.3). Con 14 días de `seville-house` y tres semillas (42, 7 y 1234), los KPIs de climatización dan:

| KPI | `basic_house` | `smart_house` |
|---|---|---|
| H-1a: diferencia mediana entre salón y cocina | 0–0,07 °C | 1,82–2,38 °C |
| H-1a: correlación de cada zona con el exterior | 0,58–0,74 | 0,77–0,79 |
| MC-3 (calefactor del baño): dispersión del arranque | 18,5–25 min | 0 min |
| MC-3 (conductos, por temperatura): dispersión | 10–20 min | 20–40 min |
| DE-2: aperturas con el equipo en marcha | 2–12 | 9–12 |
| DE-2: parte en que el equipo para | 14–50 % | 100 % |

Salieron dos problemas:
- **H-1a no separa el 0 del 1.** Ningún KPI distingue la falta de control (0) de un termostato central (1). La correlación con el exterior es incluso más alta con un termostato por estancia. Además, el simulador no tiene el nivel 1 (D-82), así que ningún umbral se podría comprobar.
- **MC-3 por temperatura no funciona.** Sin serie del equipo, el KPI busca arranques en las subidas de temperatura. En los conductos de la planta baja, `smart_house`, que arranca a la misma hora cada día, da más dispersión que `basic_house`.

**Decisión** (el autor eligió las dos opciones el 02/12/2026):
- **Contrato** (`engine/src/rules/rule.ts`):
  - `ServiceRule { serviceId, requires, levels, evaluate(dataset, inputs, thresholds) }`;
  - `inputs` son las series de la unidad para cada capacidad, en el orden de `requires` (`unitSeries`, D-85);
  - `evaluate` devuelve un nivel o `desconocido` y evidencias agregadas (KPI, valor y explicación en castellano, sin horas);
  - la unidad, la ventana, el origen de los datos y la confianza los añade quien ejecuta la regla.
- **H-1a solo devuelve el 0 y el 2.** Con una diferencia mediana entre zonas de 1 °C o más, 2; si no, 0. Un termostato central real saldría como 0. Igual que L-1a y E-4, la regla cubre menos niveles que el catálogo (D-72). Se descartan devolver el 1 con un umbral que nada puede comprobar, y dar `desconocido` sin diferencia, que dejaría `basic_house` sin nivel.
- **MC-3 solo decide con la potencia o el estado del equipo.** Con solo temperaturas, `desconocido`. Se descartan evaluar igual, que daría 0 a los conductos de `smart_house`, y arreglar el KPI antes del tag.
- **Umbrales de partida** (`rules` en `umbrales.yaml`):
  - **H-1a:** 1 °C, entre los 0,07 de `basic_house` y los 1,82 de `smart_house`. El 1,5 del PLAN deja `smart_house` en el límite (D-82). Mínimo de 24 h de uso con dos zonas medidas.
  - **MC-3:** dispersión de 10 min o menos → 1. Separa mejor que la parte de días a la hora habitual, que en `basic_house` llega al 75 % (D-82). Mínimo de 5 días con arranques.
  - **DE-2:** el equipo para en el 80 % de las aperturas o más → 1. Mínimo de 5 aperturas con el equipo en marcha (D-84).
- **Registro** (`RULES`, `ruleFor`). Un test comprueba que cada regla pide las capacidades de `RULE_CAPABILITIES` y que sus niveles existen en el catálogo, sin pasar del máximo detectable.

**Consecuencias.**
- **`scenarios.test.ts` comprueba también las reglas**, con las unidades que da `classifyServices`:
  - H-1a en los conductos: 0 y 2;
  - MC-3 en el calefactor del baño: 0 y 1; en los conductos, `desconocido` con los dos escenarios;
  - DE-2 en el calefactor del baño: 0 y 1.
- **Con la semilla 1234, DE-2 da `desconocido` en `basic_house`**: solo hay 2 aperturas con el calefactor en marcha. La regla se abstiene, como debe. La calibración con tres semillas (#88) tendrá que aceptarlo o alargar la ventana.
- **H-1a de la vivienda real.** Los conductos de la planta baja tienen un termostato por planta (D-01), es decir, nivel 1. Si algún día se miden, la regla les daría 0. Hoy son simulados.
- **Los umbrales se ajustan solo con la semana de calibración** y se congelan con `reglas-v1` (D-21, #88).


## 02/12/2026 — Reglas de luz y aire

### D-87 · Reglas de L-1a, L-2 y V-1a: niveles que devuelven y umbrales de partida

**Contexto.** Igual que en D-86, los KPIs se midieron en las unidades de `seville-house` con 14 días y tres semillas (42, 7 y 1234):

| KPI | `basic_house` | `smart_house` |
|---|---|---|
| L-1a: luz olvidada (dormitorio P3 y salón) | 13–33 % | 0 % |
| L-1a: mediana del apagado tras quedarse vacía | 1–3 min | 2–3 min |
| L-1a: ausencias con la luz encendida | 12–24 | 11–26 |
| L-2: lux artificiales por lux natural (salón) | −0,06 a 0,18 | −0,99 |
| L-2: horas con luz artificial y ocupación | 49–61 h | 41–67 h |
| V-1a: p95 del CO₂ con ocupación (salón) | 1220–1273 ppm | 776 ppm |
| V-1a: pendiente en ocupaciones largas | 100–123 ppm/h | menos de 2 ppm/h |
| V-1a: ocupaciones largas | 16–20 | 15–19 |

**La mediana del apagado no separa L-1a.** El PLAN (§9.3) proponía «mediana < 10 min → automático», pero con `basic_house` la luz también se apaga casi siempre en 1–3 min: se apaga a mano al salir. Lo que delata el control manual son los olvidos.

**Decisión.**
- **Cada regla devuelve los dos niveles que el simulador sabe hacer**, como H-1a (D-86): L-1a 0 y 2 (ya lo decía D-72), L-2 0 y 3, y V-1a 0 y 3. Los niveles intermedios (conmutación por luz natural en L-2; horario o presencia en V-1a) no tienen escenario con el que comprobar un umbral.
- **L-1a:** automático (2) si la luz se olvida encendida en el 5 % de las ausencias o menos; si no, 0. La mediana del apagado queda como evidencia. Mínimo de 5 ausencias con la luz encendida: con las ausencias provocadas de la campaña hay unas 6 por periodo (D-78).
- **L-2:** regulación (3) si la luz artificial baja 0,5 lux o más por cada lux natural; si no, 0. Mínimo de 12 h con luz artificial y la zona ocupada. La luz natural es la radiación y, si no hay, la producción fotovoltaica.
- **V-1a:** por demanda (3) si el p95 del CO₂ con ocupación no pasa del límite (1000 ppm, `kpi.V-1a.limitPpm`) y en las ocupaciones largas sube 20 ppm/h o menos; si no, 0. Hacen falta las dos cosas: una zona poco ocupada puede quedar bajo el límite sin ningún control, pero su CO₂ seguiría subiendo. Mínimo de 5 ocupaciones largas.

**Consecuencias.**
- `scenarios.test.ts` comprueba las 6 reglas en las 8 unidades de `seville-house`. Con las semillas 42 y 7 aciertan todas; con la 1234 solo falla DE-2 en `basic_house` (D-86).
- En la campaña real, L-1a se mide en el dormitorio P3, con la lámpara (medida); la del salón es simulada. L-2 en el salón es mixta: la iluminancia es real y la bombilla, virtual (D-83).
- Los umbrales se ajustan solo con la semana de calibración y se congelan con `reglas-v1` (D-21, #88).


## 02/12/2026 — Reglas de electricidad

### D-88 · Reglas de E-4 y E-3: niveles que devuelven y umbrales de partida

**Contexto.** Con las 6 reglas de D-86 y D-87, faltaban las dos de electricidad. E-4 se midió con 14 días de `seville-house` y tres semillas (42, 7 y 1234):

| KPI de E-4 | `basic_house` | `smart_house` |
|---|---|---|
| Días con lavado | 5–8 | 6–8 |
| Parte de los días a la hora habitual | 29–60 % | 100 % |
| Dispersión de la hora de inicio | 10–223 min | 0 min |
| Autoconsumo | 49–59 % | 75–79 % |

Con la semilla 7, `basic_house` solo lava 5 días, 3 a la misma hora, y la dispersión mediana sale de 10 min: con la dispersión sola, la regla la daría por programada. E-3 no tiene escenario: la vivienda no tiene batería, y el edificio simulado 2 llega con la fase 4b (D-46).

**Decisión.**
- **E-4 devuelve 0 o 1** (D-72). Programado (1) si **a la vez** el 80 % de los días con ciclos, o más, empieza a ± 20 min de la hora habitual y la dispersión mediana es de 10 min o menos; si no, 0. Mínimo de 5 días con ciclos: en la calibración hubo un lavado casi cada día (D-79).
  - Sin cargas desplazables medidas (`circuit_meter` con `power`, capacidad opcional), `desconocido`: la regla decide solo con su regularidad.
  - El autoconsumo es una evidencia más, pero no decide: en esta vivienda la lavadora ya va con sol en la referencia (D-79).
- **E-3 devuelve 1 o 3** (D-72). Gestionada (3) si el 80 % de la carga, o más, sale del excedente de la FV y el 70 % de la descarga, o más, es sin sol; si no, 1.
  - Decide con las partes que se puedan medir: sin la red no se sabe de dónde sale la carga, y sin la FV no se sabe cuándo hay sol (D-79). Sin ninguna de las dos, `desconocido`.
  - Mínimo de 5 kWh cargados: con menos, una batería casi parada da proporciones sin sentido.
  - Se prueba con series sintéticas. Los umbrales se revisarán con el edificio simulado 2.

**Consecuencias.**
- `RULES` tiene ya las 8 reglas. `scenarios.test.ts` comprueba 7 servicios en 9 unidades de `seville-house`; E-3 no tiene unidades.
- **La semana de calibración real tendrá E-4 desconocido.** Del 23 al 27/11 hubo 4 ciclos en 4 días, por debajo del mínimo. La referencia (28/11–11/12) sí debería llegar.
- Los umbrales se ajustan solo con la semana de calibración y se congelan con `reglas-v1` (D-21, #88).


## 02/12/2026 — Confianza y `sri infer`

### D-89 · Cómo se calcula la confianza y qué da `sri infer`

**Contexto.** Con las 8 reglas (D-86 a D-88) y las submuestras de días (D-85) faltaba juntarlo todo: calcular la confianza de cada nivel y sacar los niveles de un edificio con un comando.

**Decisión.**
- **Confianza** (`confidence`, sección `confidence` de `umbrales.yaml`):
  - 200 submuestras, cada una con el 80 % de los días de la ventana (redondeado, al menos 1), sin repetir y en orden.
  - El sorteo usa una semilla fija (`seed`), la misma para todas las unidades: con los mismos datos sale la misma confianza.
  - La confianza es la parte de las submuestras que da **el mismo nivel que la ventana entera**: alta desde el 90 %, media desde el 70 % y baja por debajo (D-14).
  - **Un nivel `desconocido` también tiene confianza:** la de que siga sin poder decidirse con otros días. Un nivel justo en el mínimo de eventos de su regla pierde confianza, porque en muchas submuestras baja del mínimo. Así la confianza mide también si hay datos suficientes, no solo si el KPI es estable.
  - Cada submuestra enmascara solo las series de la unidad: el resto del dataset no cambia el nivel, y copiarlo 200 veces era lo más caro.
- **El generador con semilla pasa a `@sri/shared`.** Lo usaban el simulador y el backfill, y ahora también el motor, que no depende del simulador. Los datos simulados no cambian.
- **`inferLevels`** es pura: con el dataset ya cargado y la aplicabilidad, ejecuta cada regla en cada unidad. El resultado de cada una lleva la unidad, el nivel, la confianza y la parte de acuerdo, las series que usó (con su origen), si alguna es simulada y las evidencias. Respecto a PLAN §9.2, `zone` pasa a ser la unidad (zona, equipo o edificio, D-85) y `bootstrapAgreement` se llama `agreement`.
- **`pnpm sri infer`** (`--building`, `--from`, `--to`, `--database`, `--json`):
  - La ventana va **en días locales enteros** del perfil: `--to` es el día siguiente al último, y una ventana que acaba después de ahora se rechaza, porque sus días a medias no se sortearían enteros. Por eso `shared` tiene `localMidnight`.
  - Lee de `sri_real` o `sri_sim` (D-28), nunca de un broker (D-44).
  - Muestra una tabla (servicio, unidad, origen de los datos, nivel y confianza) con las evidencias debajo, y aparte los servicios no evaluables por falta de datos. Los niveles que usan datos simulados llevan un asterisco.
- Las evidencias dicen «1 vez» y «2 veces» (`formatCount`).

**Consecuencias.**
- **Semana de calibración real** (21–27/11, `sri_real`, unos 8 s):
  - MC-3 en el calefactor del baño: 0, con un 43 % de días a la hora habitual y 25 min de dispersión;
  - E-4: 0, con 6 días con lavado y 61 min de dispersión;
  - DE-2 y L-1a en el dormitorio P3: `desconocido`, con 2 aperturas y 1 ausencia con la luz encendida (las provocadas empiezan el 01/12, D-78);
  - todo con confianza alta.

  Las unidades simuladas (H-1a, V-1a y L-1a en el salón, MC-3 en los conductos) y L-2, que es mixta, salen marcadas. La calibración (#88) parte de aquí.
- **`smart_house` en `sri_sim`** (una semana de septiembre): H-1a 2, MC-3 1 en el calefactor, V-1a 3, L-1a 2 en las dos zonas y L-2 3, con confianza alta. DE-2 y E-4 no llegan al mínimo de eventos en 7 días.

## 02/12/2026 — Calibración de las reglas

### D-90 · Calibración con tres semillas y la semana real: los umbrales no cambian

**Contexto.** Antes de congelar las reglas con `reglas-v1` (D-21), hay que comprobar dos cosas. La primera, que dan el nivel correcto con `basic_house` y `smart_house` con varias semillas, no solo con la 42 de D-86 a D-88. La segunda, que con los datos reales de la semana de calibración dan el nivel de referencia (MC-3, L-1a, E-4 y DE-2 a 0).

**Calibración simulada** (seville-house, 14 días, del 07 al 20/12, semillas 42, 7 y 1234; nivel y confianza):

| Servicio | Unidad | `basic_house` | `smart_house` |
|---|---|---|---|
| H-1a | conductos P0 | 0 (alta en las tres) | 2 (alta en las tres) |
| MC-3 | conductos P0 | `desconocido` (sin potencia ni estado, D-86) | `desconocido` |
| MC-3 | calefactor del baño | 0 (alta) | 1 (alta) |
| DE-2 | calefactor del baño | 0 (alta) con la 42 y la 7; **`desconocido`** con la 1234 | 1 (alta) |
| V-1a | salón | 0 (alta) | 3 (alta) |
| L-1a | salón | 0 (alta; media, 88 %, con la 1234) | 2 (alta) |
| L-1a | dormitorio P3 | 0 (alta) | 2 (alta) |
| L-2 | salón | 0 (alta) | 3 (alta) |
| E-4 | edificio | 0 (alta con la 42 y la 1234; **baja, 29 %, con la 7**) | 1 (alta con la 7 y la 1234; **baja, 62 %, con la 42**) |

- **Ninguna regla da un nivel equivocado.** El único fallo es una abstención: con la semilla 1234, en `basic_house` solo se abre la ventana del baño 2 veces con el calefactor en marcha, por debajo del mínimo de 5.
- **La confianza baja de E-4 se debe a los pocos días de lavado.** Solo hay 5 o 6 días con lavado en 14, justo en el mínimo de 5 días de la regla. En muchas submuestras del 80 % no se llega a ese mínimo y el nivel pasa a `desconocido`. Es lo que la confianza tiene que avisar (D-89).

**Datos reales** (`sri_real`; del 21 al 27/11, y ampliado al 01/12):

| Servicio | Unidad | 21–27/11 | 21/11–01/12 |
|---|---|---|---|
| MC-3 | calefactor del baño (medido) | 0 (alta) | 0 (alta) |
| E-4 | edificio (medido) | 0 (alta) | 0 (alta) |
| DE-2 | calefactor del baño (medido) | `desconocido`: 2 aperturas | `desconocido`: 3 aperturas |
| L-1a | dormitorio P3 (medido) | `desconocido`: 1 ausencia con luz | `desconocido`: 1 ausencia con luz |
| L-1a | salón (simulado) | `desconocido`: 0 ausencias (falta reiniciar la ingesta para la luz virtual, D-83) | igual |
| H-1a y V-1a | (simulados) | 0 | 0 |
| L-2 | salón (mixto) | `desconocido`: 5 h con luz | `desconocido`: 8 h |

MC-3 y E-4, los dos servicios reales con eventos suficientes, dan la referencia esperada. Los demás se abstienen: ninguno da un nivel distinto de 0.

**Decisión.**
- **Los umbrales de `config/umbrales.yaml` no cambian** y se congelan como están con el tag `reglas-v1`. Ningún dato de la calibración pide moverlos: no hay ningún nivel equivocado, y bajar un mínimo solo cambiaría abstenciones por niveles juzgados con menos eventos.
- **El mínimo de eventos sigue en 5** (DE-2, L-1a y V-1a). Con 3 aperturas, DE-2 daría un nivel con los datos reales, pero juzgado con muy pocos casos. La campaña tiene periodos de dos semanas y las ausencias provocadas de L-1a (D-78) añaden eventos.
- **El mínimo de días de E-4 sigue en 5.** La confianza baja con 5 o 6 días de lavado es el aviso correcto. En la calibración real hubo un lavado casi cada día (D-79), así que cada periodo de dos semanas debería pasar de sobra.
- **El test de aceptación pasa a las tres semillas** (`scenarios.test.ts`). Las abstenciones conocidas quedan escritas como excepciones (DE-2 en `basic_house` con la 1234), no como un «nivel o `desconocido`» genérico que aceptaría cualquier abstención. Los KPIs se siguen midiendo con la semilla 42 (D-84).

**Consecuencias.**
- Con `reglas-v1`, cualquier cambio de un umbral o de la lógica de una regla es una versión nueva de las reglas, no un ajuste (D-21).
- Si en la referencia (28/11–11/12) DE-2 o L-1a del dormitorio siguen sin llegar a 5 eventos, la comparación A-B de ese servicio sale como «no evaluable», no como un acierto ni como un fallo. Las curvas de sensibilidad (#92) dirán cuántos días hacen falta.

## 03/12/2026 — Estimación del SRI

### D-91 · Cómo se calcula la estimación del SRI con servicios sin nivel

**Contexto.** El método oficial (ec. 2 a 6 de Verbeke et al., 2020, en `catalog.calculation`) supone que cada servicio relevante tiene un nivel. En la vivienda, de 32 servicios relevantes, solo 7 tienen regla y 16 son declarativos. Los inferibles sin regla, los parciales, los declarativos sin respuesta y las reglas que dan `desconocido` no tienen nivel.

**Decisión** (`engine/src/scoring/estimate.ts`, pura; comando `pnpm sri estimate`):
- **Triaje** (D-46): «no aplica» y «no presente» quedan fuera, también del máximo. Un ausente que la hoja cuenta en el máximo (`counts_when_absent`) puntúa con el nivel 0, aunque su impacto sea negativo.
- **Los servicios relevantes sin nivel quedan fuera del cálculo:** no suman ni en la puntuación ni en el máximo. La estimación se da siempre con su **cobertura**, que dice cuántos y cuáles puntúan (inferidos, declarados, ausentes con nivel 0), cuáles no son evaluables y, aparte, cuáles usan datos simulados.
  - **Por qué:** contarlos con nivel 0 bajaría la estimación por lo que el sistema no sabe medir, no por lo que le falta al edificio.
  - **Lo que cuesta:** la estimación de la vivienda se calcula sobre pocos servicios y no es comparable con una evaluación completa sin mirar la cobertura.
- **Varias unidades de un servicio pesan igual.** Los impactos del servicio son la media de los impactos de las unidades con nivel conocido (p. 129). Una unidad en `desconocido` no cuenta. El perfil no tiene superficies, y la media simple no pide ningún dato nuevo.
- **El máximo de cada servicio es el mayor impacto de cualquiera de sus niveles en cada criterio,** no el del último nivel. Hay impactos negativos (EV-16 y MC-29) y criterios en que un nivel intermedio puntúa más.
- **Un criterio sin máximo no cuenta como 0.** Es el caso de un criterio en que ningún servicio que puntúa tiene impacto posible (en la vivienda, información a los ocupantes). Su peso se reparte entre los demás criterios de su funcionalidad clave, y lo mismo pasa con una funcionalidad clave sin ningún criterio. Sin nada que puntúe, no hay total ni clase.
- La clase sale de `sri_classes` del catálogo. El resultado se llama «estimación del SRI» (D-47).

**Consecuencias.**
- **Referencia real** (`sri_real`, 21/11–01/12): 0 %, clase «Lower than 20%». Puntúan 5 de 32: MC-3, E-4, H-1a (simulado), V-1a (simulado) y DHW-1a (declarado), todos con nivel 0.
- **`smart_house`** (`sri_sim`, 01–08/09): 42,4 %, clase «Between 35% and 50%». Puntúan 7 de 32.
- **Respuestas declarativas** (cuestionario del 30/11, en el perfil): los 16 declarativos ya tienen nivel, y DHW-1a pasa de 0 a 1. Con ellas, la referencia real da **7 %**, clase «Lower than 20%», con 20 de 32 servicios: 4 inferidos y 16 declarados. Los que puntúan por encima de 0 son E-2 (2), E-12 (2), MC-13 (1) y DHW-1a (1). La cobertura llega a 23 de 32 cuando las 7 reglas dan nivel. Los 7 inferibles sin regla y los 2 parciales siguen fuera.
- La versión «vivienda tal como estaba» frente a «con la plataforma instalada» (PLAN §9.4) es la misma estimación con dos ventanas distintas: la referencia y un escenario.

## 03/12/2026 — Modo journal del simulador

### D-92 · El escenario `journal` sigue el diario por fecha y zona

**Contexto.** D-38 dejó pendiente un modo del simulador que lea `docs/escenarios.csv` y cambie los niveles por fecha. El diario da cada nivel para una zona (el calefactor del baño, la luz del dormitorio de la planta 3) o para todo el edificio (la lavadora), y solo anotaba lo que cambia en cada escenario: el nivel de referencia de los demás servicios de la campaña quedaba implícito en la fila «base».

**Decisión.**
- **Un escenario con `diary: true`** (`config/escenarios/journal.yaml`) toma en cada fecha local el nivel del diario. `levels` da el de fuera del diario: otras fechas, zonas o servicios. En `journal`, la vivienda sin automatizar, como `basic_house`.
- **El nivel va por zona.** Cada unidad del simulador busca el nivel con sus zonas: un equipo, las que sirve; una luz o un medidor, la suya; la ventilación central, todas. La fila de una de esas zonas manda sobre la de todo el edificio («*»). Así, MC-3 en `bathroom_f2` no cambia el equipo de conductos virtual de la planta baja.
  - **Por qué:** con un nivel por servicio para todo el edificio, la simulación de la campaña no sería la del diario, y `sri compare` (#91) vería cambiar unidades que no cambian.
- **`diaryLevel`** (`shared/src/diary.ts`, pura) resuelve el nivel del diario para una fecha y unas zonas. Lo usan el simulador y lo usará la comparación.
- **Cada periodo de la campaña lleva el nivel de los cuatro servicios** (MC-3, E-4, L-1a y DE-2), también el de referencia (0). Un test lo comprueba. La semana de calibración no lleva niveles porque no se evalúa.
- Los niveles del diario pasan la misma comprobación que los del escenario: un nivel que el simulador no sabe simular se rechaza al arrancar.
- `pnpm sim` y `pnpm backfill` leen el diario solo si el escenario lo pide. `basic_house` y `smart_house` no cambian.

**Consecuencias.**
- `pnpm backfill -- --scenario journal --from 2026-11-28 --days 42` simula en `sri_sim` las seis semanas de la campaña. Es la prueba del criterio 3 de la fase 4 con `sri compare`.
- `pnpm sim -- --mode hybrid --scenario journal` daría a las instalaciones virtuales los niveles del diario. Ninguna fila del diario es de una zona virtual, así que se quedan en la referencia.

## 03/12/2026 — Comparación con el diario

### D-93 · `sri compare`: semanas con ventana acumulada por periodo

**Contexto.** PLAN §9.5 pide comparar por servicio, unidad y semana el nivel inferido con el del diario. Los umbrales están congelados en `reglas-v1` (D-21) y piden un mínimo de eventos: 5 días con arranques en MC-3 y E-4, y 5 aperturas de ventana con el equipo en marcha en DE-2. Con el backfill `journal`, una semana suelta de 7 días no llega a esos mínimos: E-4 da «desconocido» en 5 de 6 semanas, y DE-2 en 4.

**Decisión** (`engine/src/compare.ts`, pura; comando `pnpm sri compare`):
- **Semanas:** cada periodo de referencia o escenario del diario (fila «base») se parte en semanas de 7 días. La calibración no se compara.
- **Ventana acumulada:** la semana k se infiere con los días desde que empieza su periodo hasta el final de esa semana. La semana 1 usa 7 días y la 2, 14. Así, la «semana de detección» dice cuántos datos hacen falta después del cambio, y los umbrales no se tocan.
  - **Por qué:** los mínimos de eventos se fijaron para un periodo de dos semanas (D-78, D-83). Bajarlos para que bastara una semana habría roto `reglas-v1`.
- **Solo se comparan las unidades con nivel en el diario** (`diaryLevel` con las zonas de la unidad, D-92). Las demás no tienen verdad conocida.
- **Resultados:** acierto por fila; «desconocido» cuenta como fallo. Por servicio, aciertos y matriz de confusión (esperado → inferido). Por cada cambio de nivel entre periodos seguidos de una unidad: si es subida o bajada, la primera semana con el nivel nuevo (detección) y la semana desde la que aciertan todas las siguientes (estabilización, el contraste de H3).
- **Datos simulados aparte (D-28):** en `sri_sim` todo es simulación. En `sri_real`, las unidades con alguna serie simulada van a un resumen aparte y nunca entran en la validación real. En `sri_real` solo se comparan las semanas que han acabado.
- `sri infer` y `sri compare` aceptan ventanas futuras en `sri_sim`, porque un backfill escribe los días enteros. En `sri_real` las siguen rechazando.

**Consecuencias.**
- **Backfill `journal` de la campaña** (`pnpm backfill -- --scenario journal --from 2026-11-27 --days 44`, semilla 42; empieza el 27 a las 00:00 UTC para cubrir entero el 28/11 local):

  | Cambio | Servicio | Detección | Estabilización |
  |---|---|---|---|
  | Subida en el escenario 1 | MC-3 | semana 1 | semana 1 |
  | Subida en el escenario 1 | E-4 | semana 2 | semana 2 |
  | Bajada en el escenario 2 | MC-3 | semana 1 | semana 1 |
  | Bajada en el escenario 2 | E-4 | semana 2 | semana 2 |
  | Subida en el escenario 2 | DE-2 | semana 1 | semana 1 |
  | Subida en el escenario 2 | L-1a | semana 1 | semana 1 |

  Los seis cambios se detectan dentro de su periodo y se estabilizan antes de dos semanas: se cumple el criterio 3 de la fase 4. Las tablas están en `docs/resultados/campana-simulada/` (`sri compare --export`). L-1a acierta las 6 semanas. Las «desconocido» son siempre de la semana 1 (E-4 y DE-2 con 7 días).
- **Falso positivo de MC-3 en la referencia** (semana 2, confianza baja): los arranques a mano simulados se apartan una mediana de 9 min de la hora habitual, y el límite es 10 min. Ni los umbrales ni el simulador se ajustan para que salga: es un resultado y se estudia en las curvas de sensibilidad (#92). La subida de MC-3 del escenario 1 se ve en la semana 1, pero la referencia ya decía 1 la semana anterior, así que esa detección no es informativa en esta semilla.

## 04/12/2026 — Escenarios difíciles y curvas de sensibilidad

### D-94 · `sri sensitivity`: escenarios difíciles y curvas en memoria

**Contexto.** D-20 pide, como criterio 2 de la fase 4, escenarios difíciles (ocupación irregular, huecos, días nublados seguidos y programa desactivado a mitad de semana) y curvas de acierto frente a días de datos, % de huecos y ruido. De ahí salen los días que necesita cada servicio.

**Decisión.**
- **Escenarios con condiciones y cambios por día** (`shared/src/scenario.ts`). Un escenario puede llevar:
  - `conditions`: la dispersión de la hora de cada franja de ocupación (por defecto, 20 min) y la probabilidad de saltarse una franja (por defecto, 0,1);
  - `changes`: desde el día N de la simulación, otros niveles u otro cielo.

  Sin ellos, el simulador hace lo mismo que antes y con los mismos números aleatorios: `basic_house` y `smart_house` no cambian.
- **Tres escenarios difíciles** (`config/escenarios/`), sobre los niveles de `smart_house`:

  | Escenario | Qué cambia |
  |---|---|
  | `irregular_occupancy` | Franjas que se mueven 60 min y se saltan un día de cada tres |
  | `overcast_days` | Cinco días cubiertos seguidos (del 4 al 8) |
  | `program_off_midweek` | MC-3 = 0 desde el día 10, el miércoles de la segunda semana |

  Su nivel esperado es el del último día.
- **Huecos y ruido se aplican a las series**, no al simulador (`engine/src/sensitivity/perturb.ts`, puras y con semilla):
  - **Huecos:** cada instalación calla en tramos de 3 h sorteados, todas sus métricas a la vez, hasta la parte pedida de la ventana.
  - **Ruido:** cada lectura continua se multiplica por (1 + N(0, r)), un error proporcional a lo medido, como la precisión de los sensores. Las de estado y los contadores no cambian.
  - **Por qué proporcional:** un ruido proporcional a la dispersión de la serie sumaba ±75 W a un calefactor apagado, cosa que ningún medidor da, e inventaba arranques. Con ese modelo, MC-3 bajaba al 0 % de acierto con r = 0,25.
- **El experimento es configuración** (`config/sensibilidad.yaml`):
  - 14 días desde un lunes, con las semillas 42, 7 y 1234;
  - curvas con `basic_house` y `smart_house`;
  - 1 a 14 días, de 0 a 50 % de huecos y de 0 a 50 % de error;
  - objetivo de acierto, 90 %.
- **`pnpm sri sensitivity`** simula en memoria con el backfill, sin escribir en `sri_sim`.
  - Las curvas evalúan solo la regla.
  - Los escenarios difíciles se infieren con su confianza.
  - Un ensayo cuyo nivel esperado no puede dar la regla no cuenta (D-72).
  - `--export` escribe `curvas.csv`, `dias-necesarios.csv` y `escenarios-dificiles.csv`.
  - Todo es simulación y nunca entra en la validación real (D-28).
- **`sri compare --export`** escribe las tablas de la campaña: semanas, servicios y cambios, con una columna que dice si son datos reales o simulados.
  - **Por qué dos comandos:** las curvas no leen la base de datos, y repetirlas en cada comparación tardaría minutos.

**Consecuencias** (`docs/resultados/sensibilidad/`, 6 ensayos por punto):
- **Días que necesita cada unidad para acertar el 90 %:**

  | Días | Unidades |
  |---|---|
  | 2 | H-1a |
  | 7 | L-2 y V-1a |
  | 10 | MC-3 (calefactor), L-1a (dormitorio P3 y salón) |
  | 14 | E-4 |
  | No se llega | DE-2 (83 % con 14 días: con la semilla 1234, en `basic_house` solo hay 2 aperturas, D-90). MC-3 en los conductos de la planta baja da siempre «desconocido», porque no tienen potencia ni estado (D-86) |

  Con menos días, el fallo es «desconocido», no un nivel equivocado: las reglas no juzgan sin el mínimo de eventos. Es lo que la ventana acumulada de `sri compare` deja ver (D-93).
- **El falso positivo de MC-3 en la campaña simulada (D-93) no se repite:** con 10 y con 14 días, MC-3 del calefactor acierta en los 6 ensayos.
- **Huecos:**
  - H-1a, V-1a y MC-3 aguantan hasta el 30 %.
  - L-1a baja desde el 20 %; DE-2 y E-4 caen con el 30 % porque se quedan sin eventos.
- **Ruido:**
  - E-4, MC-3, L-1a y H-1a no cambian ni con un 50 % de error, porque usan potencias y estados.
  - L-2 y V-1a bajan desde el 10 % (al 67 % y al 83 %), porque dependen de la pendiente de la iluminancia y del CO₂.
- **Escenarios difíciles:**
  - `irregular_occupancy` no hace fallar ninguna unidad juzgable salvo DE-2 con una semilla, que da «desconocido» por falta de aperturas.
  - Con `overcast_days`, E-4 da «desconocido» con una semilla, y DE-2 con otra.
  - `program_off_midweek`:
    - MC-3 del calefactor tarda en ver la bajada: con 9 días con programa y 5 sin él, da 1 con una semilla, y 0 con confianza media con las otras dos.
    - Desactivar el programa también hace fallar H-1a con dos semillas (da 0, con confianza baja). Queda por comprobar si es porque, encendido a mano, el equipo funciona menos rato y las zonas que sirve se igualan.

## 04/12/2026 — Ajustes de la campaña

### D-95 · E-4 fuera del escenario 1 real y referencia corta de L-1a

**Contexto.** Dos problemas aparecieron el 04/12, a una semana del escenario 1.
- **La lavadora no puede empezar a una hora fija.** El escenario 1 pedía usar su inicio diferido para que empezara siempre a la misma hora con sol (D-79). Pero la hora de lavar depende de cada día. Del 20/11 al 04/12 lavó 11 días, siempre entre las 11:07 y las 15:53, nunca a una hora fija.
- **La lámpara del dormitorio P3 no pudo encenderse del 21/11 al 04/12.** Su enchufe se quedó en OFF el 21/11 a las 13:23, tras la última prueba de las automatizaciones, que se desactivaron ese día (D-62). Con el enchufe apagado, el interruptor del cable de la lámpara no hace nada. No hubo ningún evento de L-1a en la calibración ni en la primera semana de la referencia.

**Decisión.**
- **E-4 se queda en el nivel 0 toda la campaña real.** El diario lo pone en 0 también en el escenario 1, y la lavadora se usa como siempre. Lo decidió el autor el 04/12/2026, frente a usar el inicio diferido solo los días que se pudiera y a buscar otra hora fija.
  - El cambio de nivel de E-4 queda probado solo en simulación: la campaña `journal` (D-93) y las curvas (D-94).
  - La regla de E-4 se sigue evaluando en real, y debería dar 0 todas las semanas.
- **El escenario 1 real solo cambia MC-3.** El A-B-A real (subida y bajada) queda solo para MC-3; L-1a y DE-2 suben en el escenario 2.
- **El enchufe de la lámpara se encendió el 04/12 a las 11:40** por Zigbee2MQTT. Las reglas siguen desactivadas hasta el escenario 2.
- **Las salidas con la lámpara encendida (D-78) empiezan el 04/12**: 4 la primera semana y al menos 3 por semana después. Si la referencia no llega a los 5 eventos de L-1a, dará «desconocido». El escenario 1, en que L-1a sigue en 0, sirve de nivel de partida para la subida del escenario 2.

**Consecuencias.**
- Los resultados de la campaña simulada (`docs/resultados/campana-simulada/`, D-93) se hicieron con el diario anterior, con E-4 en 1 en el escenario 1. Se quedan como prueba simulada del cambio de E-4. Si se vuelve a lanzar `journal`, E-4 ya no cambia.
- PLAN §3.3: E-4 pasa de la validación real a solo simulación.

## 04/12/2026 — API y web

### D-96 · API con contrato zod, cálculo al pedirlo y gráficas por días

**Contexto.** La fase 5 pone el motor detrás de una API (Fastify) y una web React de una sola página (PLAN §11). La web es otro programa: lo que recibe son datos externos y hay que validarlos (CLAUDE.md). Además, las evidencias de ocupación tienen que ser agregadas y nunca horarios personales.

**Decisión.** La aprobó el autor el 04/12/2026, con el plan de la fase 5.
- **Contrato en `@sri/shared/api`** (`shared/src/api.ts`).
  - Es un esquema zod por respuesta. Solo depende de zod y del modelo, así que el navegador no arrastra nada de Node.
  - La API pasa cada respuesta por su esquema antes de enviarla, y la web la vuelve a validar al recibirla.
  - Los enumerados del motor se repiten en el contrato, y un test comprueba que coinciden.
- **La API devuelve datos, no textos.** Da estados y orígenes como enumerados; los textos en castellano los pone la web.
- **Se calcula al pedirlo y se guarda en memoria.** La clave es el edificio, la base y la ventana. Un botón «Recalcular» vacía la caché. No hay tablas de resultados ni procesos aparte.
- **Las gráficas de evidencia son por días, nunca por horas.** Dan un valor al día por serie: la media, la energía, las horas en marcha o las horas ocupadas.
- **Solo en la propia máquina.** La API escucha en `127.0.0.1:3001` y la web la usa por el proxy de Vite. No hay login (PLAN §11).

- **Privacidad en la sección de datos.** El último dato de cada serie se da a la hora, no al minuto. Basta para saber si un sensor está vivo; los huecos se cuentan aparte. Al minuto delataría cuándo hay alguien en una zona, a través del sensor de presencia, la luz o la ventana.
- **Días parciales.** Cada punto de las gráficas por días lleva la parte del día con datos. Con huecos, una suma (horas en marcha, energía) sale más baja que la real, y la web dibuja esos días más claros.

**Consecuencias.**
- Un cambio de forma en una respuesta rompe primero los tests de la API, no la web.
- La comparación de la campaña tarda un par de minutos la primera vez. La web lo dice mientras calcula.

---

## 05/12/2026 — Importación de FusionSolar

### D-97 · Las exportaciones de FusionSolar rellenan los huecos de Modbus, en las mismas series

**Contexto.** Desde el 02/12 el punto de acceso del inversor no emite y el recolector no recibe sus datos, aunque FusionSolar sigue en línea y sin alarmas. D-39 y D-60 dejaron las exportaciones de 5 minutos como el camino que siempre funciona: el inversor es una instalación con dos fuentes que escriben en las mismas series. Pero el motor da por hueco cualquier silencio de más de 45 s en una serie que se sondea cada 30 s, así que unos datos cada 5 min saldrían como huecos. Y si las dos fuentes escriben en los mismos minutos, los contadores de energía de una y otra no tienen por qué coincidir al decimal.

**Decisión.** La aprobó el autor el 05/12/2026, al pedir que se adelantara la importación (#6).
- **Mapa de ficheros** (`config/mapas/file/fusionsolar.json`). Como los de Modbus y HTTP: hoja, fila de cabecera, columnas de hora y de equipo, columnas por equipo con su factor (kW → W) y signo, textos sin dato («N/A», «-») y métricas derivadas (`load_power`). Las celdas en cursiva son complementarias, solo de referencia, y se descartan. La hora es la local del edificio.
- **Respaldo por ficheros en el perfil:** `fileBackup: { map: fusionsolar }` en la instalación. No es otra instalación: escribe en las mismas series, con el `origin` de la instalación.
- **Solo rellena huecos.** `pnpm import-exports` escribe una lectura importada solo si no hay ningún dato guardado a menos de su intervalo × la tolerancia (45 s en el inversor). Donde Modbus leía no se toca nada, y reimportar el mismo fichero no escribe nada. Guarda el mensaje crudo de cada fila que aporta algo (D-12).
- **El motor acepta el paso de la exportación** en las series con respaldo: 5 min sin datos no son un hueco. Es el paso al que ya remuestrea (`stepMinutes: 5`). El informe de huecos (`pnpm gaps`) sigue midiendo la fuente en directo, porque lo que vigila es el sistema de ingesta.
- **Lo medido va a `sri_real`.** El comando escribe ahí si no se indica otra base, y nunca escribe datos medidos en `sri_sim` (D-11).

**Consecuencias.**
- Para recuperar un corte basta con exportar esos días de FusionSolar (*Device Management → Export Performance Data*) e importarlos. E-4 se calcula igual, a 5 min.
- Con el respaldo, un corte de Modbus de menos de 7,5 min ya no es un hueco para el motor: se mantiene el último valor. Es menos que un paso de 5 min de diferencia.
- Un corte de luz (D-13) necesita ahora dos datos bajos seguidos de `load_power`: a 5 min, una sola lectura baja ya duraba más que el mínimo de 60 s.
- La hora que se repite al atrasar el reloj llega dos veces en la exportación; la segunda vez de un mismo equipo se lee con el desfase de invierno.
- El nombre del script no puede ser `pnpm import`: es un comando propio de pnpm y borra el lockfile.

*10/12/2026 (#182):* la API dice qué instalaciones tienen respaldo (`fileBackup` en la vista de instalación del edificio). Si la única instalación caída lo tiene, el aviso de Datos añade «Los huecos se pueden rellenar importando sus exportaciones: `pnpm import-exports`». El texto no nombra FusionSolar: la web no conoce marcas, y el respaldo lo decide el perfil.

---

## 05/12/2026 — Herramientas de resultados de la fase 7

### D-98 · Cobertura de datos de cada nivel y gráfica de estabilidad

**Contexto.** La fase 7 pide, además de las tablas de aciertos y cambios que ya da `sri compare --export` (D-93), una tabla de cobertura y una gráfica de estabilidad (PLAN §12). Un «desconocido» o un fallo puede salir de la regla o de que faltaran datos (el inversor sin red desde el 02/12, por ejemplo), y la tabla de aciertos sola no lo distingue.

**Decisión.** La tomó Claude el 05/12/2026, con la autorización del autor para adelantar la fase 7.
- **Cobertura de datos de un nivel:** la parte de la ventana con la que se infiere, sin huecos de cualquier causa. En la campaña es la ventana acumulada desde el principio del periodo (D-93): la misma con la que sale el nivel que se compara, no solo la última semana. Se mide en las series que pesan en el nivel (`seriesUsedBy`: las reglas que eligen entre alternativas o descartan series lo dicen con `chosenSeries`). Se toma la de la serie que menos tiene, porque la regla las necesita todas. Va en `RuleResult.dataCoverage` y en cada fila de la comparación.
- **Tabla de cobertura** (`cobertura.csv`, con `--export`): por servicio, separando lo real de lo simulado, la media, la mínima y las semanas por debajo del 90 %. El umbral es de presentación, como el de los días parciales de la web (D-96), y no toca ninguna regla.

- **Gráfica de estabilidad** (`estabilidad-<servicio>.svg`, con `--export`): por unidad, los escalones del nivel esperado del diario y un punto por semana con el inferido; «desconocido» va en su propia franja, con el punto hueco, y lo simulado lleva la etiqueta en el título. Es un SVG estático para la memoria, sin dependencias, con la paleta categórica validada para daltonismo: el azul del esperado y el naranja del inferido se distinguen también por la forma (línea y punto), y la tabla con los mismos datos es `comparacion-semanas.csv`.

**Consecuencias.**
- La tabla de aciertos se lee junto a la de cobertura: un fallo en una semana con poca cobertura no es un fallo de la regla.
- Las tablas de `docs/resultados/campana-simulada/` no se regeneran hasta repetir la campaña `journal` con el diario de D-95: con los datos de ahora, E-4 compararía el nivel esperado nuevo con datos simulados con el viejo. *05/12/2026:* regeneradas con su propio diario, sin repetir la campaña (D-101).

---

## 05/12/2026 — Edificio 2: prueba de generalidad

### D-99 · El edificio 2 entra con configuración, mapas y simulador, sin tocar el motor

**Contexto.** La fase 4b pide un segundo edificio con lo que la vivienda no tiene (PLAN §10.3): bomba de calor por HTTP, termo de ACS, cargador de vehículo eléctrico y batería. El criterio es que se incorpore sin cambiar el motor, que `sri applicability` lo clasifique y que las reglas compatibles se ejecuten.

**Decisión.** La tomó Claude el 05/12/2026, con la autorización del autor para adelantar la fase 4b.
- **Simulador, por tipo de instalación y sin nombres fijos:**
  - **Batería:** con E-3 3, carga con el excedente de la FV y descarga lo que falta; con E-3 0 o 1, carga de madrugada desde la red y descarga por la tarde. Tiene 10 kWh útiles entre el 10 y el 100 % y entra en el balance de la red.
  - **Termo:** calienta lo que dejan las duchas y las pérdidas del depósito.
  - **Cargador:** carga entre 6 y 14 kWh al llegar el vehículo, hacia las 19:00 los laborables.
  - Solo sortean si existen, así que la vivienda sigue dando los mismos números.
- **Mapas ficticios, marcados sin verificar:** una API local de bomba de calor (`heat-pump-local`, HTTP) y un cargador por Modbus (`ev-charger-generic`). No imitan a ningún fabricante. La bomba de calor solo tiene datos en el backfill: el simulador en tiempo real no sirve su API, así que el edificio 2 se valida por backfill.
- **El inversor del edificio 2 no deriva `load_power`** (`huawei-sun2000-l1-ac-battery`): con la batería acoplada en alterna, el medidor de red ve también lo que carga o da, y FV + red deja de ser el consumo. De noche daría 0 y parecería un corte de luz (D-13).
- **Las instalaciones declarativas no se simulan** (el termo solar de la vivienda): la vivienda da los mismos números que antes de la fase 4b, y un test los fija.
- **Perfil `sim-building-2`:**
  - tres zonas servidas por la bomba, con sensores, ventanas y presencia;
  - el termo, con un enchufe medido;
  - el cargador, el inversor, la batería y el tiempo exterior.
  - Su escenario es `building2`.

**Resultado (14 días en `sri_sim`).**
- `sri applicability` clasifica los 54 servicios: 4 con regla (H-1a, MC-3, DE-2 y E-3), 14 declarativos, 12 inferibles sin regla y 3 parciales. A E-4 le faltan datos: sin `load_power` no se puede evaluar.
- `sri infer` da los niveles del escenario, todos con confianza alta: H-1a 2, MC-3 1, DE-2 1 y E-3 3.
- **El motor no cambia.** Lo único nuevo en `packages/engine` son tests.

**Consecuencias.**
- **Un hallazgo para la memoria.** Con la calefacción a mano y el coche cargando a mediodía el fin de semana, una batería gestionada según la FV también descarga con sol cuando la FV no basta. En una semana de diciembre, solo el 58 % de la descarga fue sin sol (la regla pide el 70 %), y E-3 salió 1.
  - Los umbrales están congelados con `reglas-v1` y no se tocan.
  - Es un límite de la regla que conviene contar: el «descarga cuando no hay sol» de E-3 supone que las cargas grandes no coinciden con las horas de sol.
- La fase 4b queda cumplida. E-4 no se evalúa en el edificio 2: haría falta medir el consumo de la casa, o que la batería estuviera detrás del inversor (acoplada en continua).

---

## 05/12/2026 — Exportación NGSI-LD

### D-100 · El exportador NGSI-LD envía el último estado y la estimación, y nada del núcleo lo usa

**Contexto.** La fase 5b (D-48, D-49) pide un exportador opcional que publique en Orion-LD el último estado de cada instalación y la última estimación del SRI. La correspondencia con NGSI-LD ya estaba hecha en `docs/interoperabilidad-ngsi-ld.md`.

**Decisión.** La tomó Claude el 05/12/2026, con la autorización del autor para adelantar la fase 5b.
- **Paquete `ngsi-ld-export`** (`pnpm ngsi-ld`). Ningún paquete del núcleo lo importa, y un test lo comprueba.
- **Configuración** en `config/ngsi-ld/exportador.yaml`, validada con zod y desactivada por defecto. Con `enabled: false`, el exportador no hace nada.
- **Entidades puras:**
  - Building, con la ubicación aproximada del perfil, nunca la dirección.
  - Zone y Device, con `origin`.
  - El último valor de cada métrica, con su `unitCode` UN/CEFACT.
  - La estimación como `KeyPerformanceIndicator`, sin `kpiValue` si nada puntúa (D-47).
- **Privacidad (D-25):** la ocupación no sale nunca (`excludedMetrics`), y solo se envía el último estado, nunca series.
- **Envío:**
  - Upsert por lotes con `options=update`, que conserva los atributos que no llegan.
  - Un `207` con errores parciales cuenta como fallo.
  - Los topics canónicos se leen por MQTT y la estimación sale de la API del motor. El motor y el almacenamiento no leen nunca del broker.
- **El `@context` propio cambia.** Las relaciones (`refBuilding`, `refZone`, `servedZones`) ya no llevan `"@type": "@id"`: Orion-LD las rechazaba.

**Consecuencias.**
- Con `pnpm fiware:up`, `pnpm ingest` y `pnpm api` en marcha, el broker tiene los 14 `Device` de la vivienda, sus zonas, el edificio y la estimación. La consulta real está en el apartado 5 del documento.
- La prueba de integración se salta sin el perfil `fiware`: `pnpm test` y la CI no dependen de él.

---

## 05/12/2026 — Resultados de la campaña simulada

### D-101 · La campaña simulada se compara con el diario con que se generó

**Contexto.** Las tablas de la campaña simulada (D-93) no tenían la cobertura ni las gráficas de estabilidad (D-98). Para regenerarlas, D-98 preveía repetir la campaña `journal` con el diario de D-95. Pero ese diario deja E-4 en 0 todo el escenario 1: repetirla borraría la única prueba simulada del cambio de nivel de E-4, que D-95 decidió conservar. Además, la campaña tarda en generarse y en `sri_sim` no se borra nada sin permiso.

**Decisión.**
- `sri compare` admite `--diary <ruta>` para comparar con otro diario. Sin la opción, sigue siendo `docs/escenarios.csv`.
- El diario con que se generó la campaña (`docs/escenarios.csv` en `7cd88ff`, antes de D-95) se guarda en `docs/resultados/campana-simulada/diario.csv`. Datos, diario y tablas van juntos, y se puede reproducir con:
  `pnpm sri compare -- --database sri_sim --diary docs/resultados/campana-simulada/diario.csv --export docs/resultados/campana-simulada`
- La campaña `journal` de `sri_sim` no se borra ni se repite.

**Consecuencias.**
- Los niveles y los aciertos son los mismos que en D-93, sin una sola diferencia. Lo nuevo es la columna `cobertura` (1 en todas las semanas, porque la simulación no tiene huecos), `cobertura.csv` y una gráfica de estabilidad por servicio.
- La comparación tarda menos de un minuto: no hace falta generar datos.
- E-4 cambia de nivel en la simulación (D-95) y se queda en 0 en la campaña real, que se compara con `docs/escenarios.csv`.

---

## 06/12/2026 — Aperturas de la ventana del baño

### D-102 · Aperturas de la ventana del baño con el calefactor en marcha para DE-2

**Contexto.** DE-2 solo se puede juzgar cuando la ventana del baño P2 se abre con el calefactor en marcha: la regla pide al menos 5 aperturas así por periodo (D-84). D-78 dejó este caso «para decidir aparte». Al comprobar la primera semana de la referencia real (28/11–04/12), DE-2 sale «desconocido»: del 28/11 al 05/12 la ventana se abrió con el calefactor en marcha **una sola vez**. Con el uso normal de la casa no se llegaría al mínimo en ningún periodo, y la subida 0 → 1 del escenario 2 no se podría detectar.

**Decisión.**
- **Desde el 06/12 y hasta el final de la campaña (08/01)**, la ventana del baño P2 se abre **con el calefactor encendido y calentando** al menos **3 veces por semana**, en días distintos.
- **Cada apertura dura al menos 2 min** y luego se cierra. La regla solo cuenta las de 60 s o más (`minOpenSeconds`), y la automatización del escenario 2 corta el calefactor a los 30 s de abrir.
- **En la referencia, al menos 4 aperturas más antes del 11/12**, para llegar a 5 en sus dos semanas. Si no se llega, DE-2 dará «desconocido» en la referencia y el punto de partida será el escenario 1, en que DE-2 sigue en 0.
- **Igual en todos los periodos.** Lo único que cambia entre la referencia y el escenario 2 es la respuesta del sistema. Es una prueba funcional, como las ausencias de D-78, no un sesgo a favor del escenario.
- **Todo lo demás sigue como siempre**, y no se anota cuándo se abre: los KPIs son agregados (D-78).
- Los umbrales no cambian (`reglas-v1`).

**Consecuencias.**
- Habrá unas 6 aperturas válidas en cada periodo de dos semanas.
- La memoria del TFM tiene que decir que los eventos de DE-2, como los de L-1a, son sobre todo provocados.
- **Recordatorio de L-1a con la misma comprobación:** de las salidas con la lámpara encendida, la del 04/12 duró 11 min y no cuenta, porque se volvió con la luz encendida antes de los 30 min. D-78 pide al menos 30 min fuera. Para que la referencia llegue a 5 eventos hacen falta unas 5 salidas así antes del 11/12.

---

## 06/12/2026 — Rediseño de la web

### D-103 · La web usa shadcn/ui sobre Tailwind CSS v4

**Contexto.** La web de la fase 5 funciona, pero es muy precaria: CSS mínimo y sin componentes, cargas que son un texto suelto, errores sin explicar y un 502 crudo con la API parada. Se encargó un rediseño a una sesión de diseño, con el repositorio delante. El resultado es el lienzo «Rediseño web SRI»: sistema de diseño, las cinco secciones con todos sus estados, móvil y una página de implementación con los cambios fichero a fichero. Para montarlo se comparó shadcn/ui con Tailwind, Radix con CSS propio y Mantine.

**Decisión.**
- **Componentes:** shadcn/ui con base Base UI y estilo Vega, en `components/ui`, sobre Tailwind CSS v4. El código queda en el repositorio y se tematiza con los tokens del lienzo: los nombres de shadcn y los propios del SRI (`canvas`, `simulated`, `success`, `warning`, `info`, ordinales y mapa de calor). Encima, `components/sri` compone las piezas del dominio, y las secciones solo maquetan. Lo elige el autor el 06/12/2026.
  - Frente a Radix con CSS propio: con shadcn, la barra lateral plegable, el panel lateral, las tablas, los estados vacíos, los esqueletos y los avisos vienen hechos y accesibles; con Radix habría que dibujar a mano el aspecto de cada pieza.
  - Frente a Mantine: trae otro sistema de temas y más paquetes.
  - El precio son más dependencias (Tailwind, Base UI, `cn`, `class-variance-authority`, `tw-animate-css`, lucide, sonner). Se acepta porque sustituye a una hoja de estilos escrita a mano que tendría que cubrir lo mismo.
- **Datos de la API:** TanStack Query sustituye a `use-resource.ts`. Da la caché por edificio, base y ventana, enseña el resultado anterior mientras recalcula y cancela.
- **Gráficas:** el Chart de shadcn sobre Recharts sustituye a ECharts. chart-1 (#257de0) es el nivel esperado y chart-2 (#f47230) el inferido (D-98), y cada gráfica tiene su tabla.
- **Navegación:** por el hash, sin router.
- **Ajustes de accesibilidad en `components/ui`:** foco con anillo sólido y separación, que llega a 3:1, y pista del Switch apagado visible. Todo par de texto del tema pasa AA en claro y en oscuro. Fuera de eso, los componentes quedan como los deja la CLI, para poder compararlos con `shadcn add --diff`.
  - *09/12/2026 (#170):* `prefers-reduced-motion` se respeta con una regla global en `styles.css` (tw-animate-css, Sheet, barra lateral, Switch, chevrones), para no tocar los componentes de la CLI. Solo Skeleton, Spinner y el icono de carga de sonner llevan además `motion-safe`/`motion-reduce`, porque su animación es infinita, y el Toaster de sonner se anuncia en castellano (`containerAriaLabel`).
  - *12/12/2026 (#188):* `SidebarMenuButton` desactiva su tooltip (`disabled` en `Tooltip.Root`) cuando la barra está desplegada o en el móvil, en vez de ocultarlo con `hidden`: oculto se abría igual con el foco y se quedaba el primer Escape, el que en el móvil tenía que cerrar la barra.
  - *12/12/2026 (#190), enmienda:* **los campos de texto llevan un solo contorno de foco pegado, sin hueco**: borde iluminado más `ring-1` (2 px en `--ring`), en `Input`, `Textarea`, `NativeSelect` e `InputGroup`, y también en `InputGroupButton`, el botón de borrar que va dentro del buscador. Botones, pestañas, toggles y segmentados siguen con el anillo separado. Motivo: en un campo el anillo separado sumaba dos líneas claras con un hueco entre ellas (borde, hueco y anillo), y en el buscador de Datos el desplazamiento del `Input`, que `InputGroupInput` no anulaba, pintaba además un halo del color del fondo que tapaba el borde del grupo. `InputGroupInput` e `InputGroupTextarea` anulan el desplazamiento como guarda ante un `shadcn add --diff`. El contorno llega a 3:1 frente a las superficies y, en oscuro, frente al relleno `input/20` del campo (`theme-contrast.test.ts`). Dentro de un popover y del panel lateral (Sheet), `--background` es su color, para que el hueco del foco de sus botones no pinte un marco del color del lienzo; la barra lateral del móvil, que va en un Sheet, lo devuelve a `--sidebar`.
  - *12/12/2026 (#193), enmienda:* **las filas entran solo con un fundido (`animate-row-in`, opacidad), sin desplazamiento.** Vale para todas las que la usan: tablas de la evidencia por días, de las instalaciones y de la Clasificación de Edificio, bloques de la evidencia de una instalación (también en el panel lateral de Edificio, que tiene su propio scroll), lista de servicios y zonas del edificio. Motivo: entraban con `translateY(6px)`, y un transform cuenta en el desbordamiento desplazable. Mientras duraba la entrada (unos 440 ms con la cascada), las últimas filas sobresalían 6 px de su contenedor. Ese contenedor tiene scroll (`overflow-x-auto` de `Table`, que hace `auto` también el eje vertical, o el `overflow-auto` propio de la Clasificación), así que salía una barra vertical pasajera de 15 px que además le quitaba ancho a la tabla. Se arregla en el keyframe común de `styles.css` y no con `overflow-y-hidden` en `Table`, porque así se cubren también los contenedores que no son de `Table`. Con reducción de movimiento sigue sin haber animación (`motion-reduce:animate-none` y la regla global).
- **Transición sin romper la web:** cada issue de la fase 5c deja la web funcionando. Los estilos anteriores pasan a `legacy.css`, dentro de `.legacy` y con variables `--legacy-*`, y devuelven lo que el preflight de Tailwind pone a cero. La última issue los borra.
  - *09/12/2026:* borrados en #170 `legacy.css`, `LegacyCard` y el `SimulatedBadge` antiguo. Ningún selector alcanzaba ya a las cinco secciones, y el `color-scheme` que definía lo pone next-themes en línea en `<html>`, en claro y en oscuro.

**Consecuencias.**
- PLAN §6 cambia y se añade la fase 5c, con diez issues (#139–#148).
- Las funciones puras de `sections/*-view.ts` y `format.ts`, con sus tests, se conservan. La API no cambia.
- `next-themes` llega con el Toaster de sonner, y se usará para el selector de tema (#140).
- **Pendiente para #148:** el borde de los campos (`--input`) tiene 1,45:1 sobre blanco, por debajo del 3:1 que pide WCAG 1.4.11 para el contorno de un control.

---

## 08/12/2026 — Evidencia por días

### D-104 · La evidencia por días de la ventana cuenta las horas abierta

**Contexto.** D-96 resume cada métrica de estado en horas al día (en marcha, ocupada), y el código contaba las horas con valor 1. En `contact`, el 1 es la ventana **cerrada** (el convenio de Zigbee2MQTT que sigue el modelo canónico), así que la gráfica de la ventana enseñaba las horas cerrada: casi 24 cada día, una cifra que no dice nada. DE-2 va de aperturas, y lo que interesa ver es cuánto tiempo estuvo abierta. La confusión salió al revisar el lienzo del rediseño, que rotulaba «abierta» la serie de horas cerrada. Se comprobó de punta a punta, y el simulador, el conector, el motor y la web eran coherentes entre sí.

**Decisión.**
- En la evidencia por días, cada métrica de estado cuenta las horas en que está **activa**. Activa es el valor 1, salvo en `contact`, donde es el 0: la ventana abierta.
- El dato vive en `shared` (`isStepActive`), junto a los convenios del modelo, y el motor no tiene casos por métrica.
- **No cambia el convenio canónico**: `contact` 1 = cerrada sigue igual en el modelo, los mapas, el simulador, los KPIs y las reglas. Solo cambia qué cuenta la gráfica.
- La web rotula la serie «horas al día con la ventana abierta (h)».

**Consecuencias.**
- La API sigue con la misma forma (`hours_active`, en horas); cambia el significado del valor para `contact`.
- Ninguna regla ni umbral cambia (`reglas-v1`).

---

## 08/12/2026 — Tema de la web

### D-105 · Tema oscuro estilo Linear; el lima, solo para la acción principal

**Contexto.** El tema oscuro de D-103 era el claro con los colores invertidos: grises azulados y el teal aclarado como color de marca, que teñía filtros, pestañas, enlaces e iconos. El lienzo del rediseño se revisó con la escala de Linear, que en oscuro separa las superficies con grises casi negros y deja un solo acento muy saturado. En el SRI compiten además los colores de los datos (series esperada e inferida, estados, lo simulado), y un acento repartido por toda la interfaz les quita protagonismo.

**Decisión.**
- **El claro conserva el teal** #0f6e6a. El lienzo de la página pasa a #f7f8fa, y las tarjetas llevan borde fino y sombra mínima.
- **El oscuro toma la escala de Linear:** lienzo #08090a; tarjetas y barra lateral #0f1011; popovers #161718; rellenos y bordes neutros #23252a; campos #383b3f; texto #f7f8f8 y #8a8f98, y foco #d0d6e0, como un borde iluminado. heat-1 sube a #264872 para separarse del fondo. chart-*, ordinal-*, el resto del mapa de calor, simulated y los estados no cambian.
- **El lima #e4f222 (primary) solo marca la acción principal de cada vista y la navegación activa.** La sección activa de la barra lleva fondo neutro y una raya lima de 2 px. Los seleccionados de filtros, pestañas y segmentados, los enlaces, los iconos, las insignias primary, el interruptor encendido y las cajas de icono van en neutros: relleno #23252a, borde que llega a 3:1 y texto #f7f8f8. Los tooltips van en popover con anillo, no en el color del texto.
- **«Recalcular» es la acción principal** (variant default) salvo cuando la sección enseña la suya: la API caída, un error de la sección, un cálculo cancelado, Escenarios con la base real a la espera de la campaña o el Resumen de un periodo sin mediciones. La regla es una función pura con tests (`recalcVariant`). En pantallas estrechas queda solo el icono, en un botón ghost.
- **En los dos temas:** Inter con los rasgos cv01 y ss03 (solo en la sans, no en la mono); pesos 400, 510 y 590, nada en 700; tracking -0,022em en cifras grandes y títulos de página, y -0,011em en títulos de tarjeta; radios 4 (insignias), 6 (botones e inputs) y 12 (tarjetas).

**Motivo.** Un acento tan saturado sobre negro solo funciona si escasea: el ojo va a la única acción, y los datos conservan sus colores sin competir con la interfaz.

**Consecuencias.**
- Los tokens cambian solo en `styles.css`, y los componentes llevan los seleccionados a neutros con variantes `dark:`. En claro, el único cambio de componentes es que Recalcular pasa a ser la acción principal (teal); el lienzo de la página, los radios y los pesos cambian en los dos temas. Las secciones antiguas conservan sus pesos en 700 hasta que se borre `legacy.css` (#148).
  - *09/12/2026:* `legacy.css` ya está borrado (#170); no queda nada en 700.
- Un test (`theme-contrast.test.ts`) lee `styles.css` y comprueba en los dos temas que cada par de texto pasa AA y que el foco, el carril apagado del interruptor y el borde de los seleccionados oscuros (mezclados con su opacidad) llegan a 3:1.
- Los estados de una sección que llevan su propia acción principal lo dicen con `situation` en `StateView`. Las secciones que se rediseñen con los estados de la campaña pendiente o del periodo sin mediciones tienen que pasarlo para que Recalcular ceda.
- *12/12/2026 (#191):* **revisada por la D-118.** La escala de superficies sube un escalón, y lo seleccionado, los enlaces, los iconos, las insignias primary, los controles encendidos y la navegación activa dejan los neutros por el teal `--brand`. El lima sigue solo en la acción principal, ahora también fuera de la raya de la navegación.

---

## 08/12/2026 — Sección Edificio

### D-106 · El detalle del edificio dice qué mide cada instalación y qué reglas tiene el motor; «Para medir más» sale de `toInstall`

**Contexto.** La sección Edificio del rediseño (#144) enseña qué mide cada instalación, cuántas de las reglas del motor aplican en el edificio y qué sensor falta, y dónde, para evaluar cada servicio con datos medidos. La web no tenía de dónde sacarlo: el detalle del edificio no decía las métricas de cada instalación, y las reglas que no aplican salen con otro estado (E-3 sin batería es «no presente»), así que no se pueden contar desde los servicios. Fijarlo en la web iría contra el principio de que el motor y la web no conocen nombres de dispositivo ni de zona.

**Decisión.**
- `InstallationView` lleva `metrics`: lo que mide cada instalación según las series que produce el perfil con sus mapas, igual que la aplicabilidad. Un equipo virtual sin adaptador no mide nada.
- `BuildingDetail` lleva `ruleServices`: los servicios que el motor sabe inferir con una regla, se apliquen o no en este edificio. La web cuenta «N de 8 reglas aplican aquí» con ellos.
- «Para medir más» sale del `toInstall` de cada servicio, que el motor calcula con las capacidades del perfil, sin datos de la web. De cada servicio se toma la primera alternativa, la de menos cosas que instalar.
- El punto rojo de «faltan datos» del mosaico sale también en una regla si alguna de sus instalaciones lleva 24 h sin datos (como el inversor). La API no dice qué series usa cada regla, así que se toman las instalaciones de las zonas de sus unidades, las que las sirven, su equipo y, en una unidad sin zonas, las de todo el edificio.
- En un edificio con todas sus instalaciones simuladas (el edificio 2) no hay card de «Para medir más»: es un edificio de prueba y no hay nada que comprar. En su lugar va un aviso, con el tag «simulado».

**Motivo.** Así la sección vale para cualquier edificio sin código específico: todo sale del perfil y de la API, y añadir una instalación o una regla no toca la web.

**Consecuencias.**
- El contrato de la API cambia (`metrics` y `ruleServices`, obligatorios en el esquema zod de `shared`).
- Las reglas, los umbrales y `reglas-v1` no cambian.

---

## 08/12/2026 — Evidencia de un servicio en la web

### D-107 · La evidencia dice cómo se lee y cuánto falta; un día con menos de la mitad de los datos es un hueco

**Contexto.** La página de Servicios y el panel del Resumen (#145) dibujan la evidencia de cada unidad: la cifra de cada KPI, cuánto falta cuando la regla aún no juzga, el corte de la confianza alta en el acuerdo y las gráficas por días. La web sacaba el formato de cada cifra del nombre en castellano del KPI («(min)» al final, «parte de…»), y el mínimo que falta, del texto de la explicación. Una gráfica por días con un día de dos horas de datos enseñaba una media de esas dos horas o una suma que parecía un cero.

**Decisión.**
- **Cada evidencia lleva `kind`** (`share`, `count` o `quantity`) y, si es una cantidad, su **`unit`** (h, min, ppm, °C, kWh). La web formatea con eso, no con el nombre del KPI.
- **`required`**, en la evidencia que deja una unidad en «desconocido», es el mínimo del KPI (días, eventos, horas, kWh), y **solo va cuando el KPI no llega**. Si llega y la regla no juzga por otro motivo (sin pendiente, sin la red ni la FV), la evidencia lo explica sin `required`: ampliar la ventana no lo arreglaría. La web dibuja el medidor y «Ampliar a 14 días» solo si falta una cantidad.
- **`confidenceThresholds.high`**, de `config/umbrales.yaml`, viaja con la evidencia para marcar el corte en la barra del acuerdo. El de la media no se expone: la web no lo usa.
- **En las gráficas por días, un día con menos del 50 % de los datos es un hueco** (`EMPTY_DAY_COVERAGE`): no se dibuja, la tabla dice «sin datos» y la unidad lleva el punto rojo de «faltan datos». Entre el 50 % y el 90 % sigue siendo un día incompleto (`PARTIAL_DAY_COVERAGE`): se dibuja claro o hueco.
- **El 50 % es solo un umbral de dibujo.** La regla usa todos los intervalos que hay, también los de los días que no se dibujan, y la nota de datos lo dice así: cuántos días tienen al menos la mitad de los datos, no «con cuántos se evalúa».

**Motivo.** Con el formato en el nombre, reescribir un KPI cambiaba la cifra en la web sin que fallara ningún test del motor. Con el mínimo siempre puesto, una regla que no juzga por otro motivo pintaba «20 de 12 horas» y ofrecía ampliar la ventana. Una media de dos horas o una suma corta parecen un dato y no lo son.

**Consecuencias.**
- La API cambia de forma: `kind`, `unit` y `required` en las evidencias, y `confidenceThresholds` en la evidencia de un servicio. Lo valida `ServiceEvidenceSchema`.
- **No cambian los niveles, los KPIs ni los umbrales de `reglas-v1`.** Solo cambia la explicación de un «desconocido» cuando el KPI ya llega al mínimo, que ahora da el motivo real.
- Las reglas nuevas tienen que dar `kind` (y `unit` si es una cantidad) en cada evidencia, y usar `unjudgedEvidence` para su «desconocido».

---

## 09/12/2026 — Nombres cortos de servicio e instalación

### D-108 · Los nombres cortos de servicio y los nombres legibles de instalación viven en `config/`

**Contexto.** Los tableros del rediseño enseñan los servicios con un nombre corto («Horario de la climatización» para MC-3, «Ventanas y climatización» para DE-2, «Autoconsumo solar» para E-4) y algunas instalaciones con un nombre propio («Calefactor del baño» en lugar de «Emisor de calor»). El catálogo solo tenía el nombre oficial, largo, y el perfil solo el tipo. Las secciones Escenarios (#146) y Datos (#147) también los necesitan. Un mapa en la web fijaría nombres de servicio y de dispositivo en el código, y otro edificio no podría cambiarlos sin tocarla.

**Decisión.**
- **`short_es` en cada uno de los 54 servicios de `config/catalogo.json`**: obligatorio, de 2 a 5 palabras y sin repetir, porque la web lo enseña sin el código. Los de los 8 servicios con regla son los de los tableros; el resto son propios. El script de la hoja oficial lo conserva.
- **`name` opcional por instalación en `config/edificios/*.yaml`**, en castellano, solo donde el nombre del tipo no basta para reconocerla (el calefactor del baño, la lavadora, la lámpara de la mesita, el sensor de presencia del dormitorio, el contacto de la ventana, el acumulador solar, el termo del edificio 2).
- **La API los expone**: `shortName` en la aplicabilidad del detalle del edificio, en la estimación y en la evidencia de un servicio (`name` sigue siendo el oficial), y `name` (o null) en cada `InstallationView`.
- **La web los toma de la API**: `placeNames` llama a una instalación por su `name` si lo tiene («Calefactor del baño · Baño, planta 2») y, si no, por su tipo. Las listas de unidades (tabla del resumen, lista de servicios, detalle destacado) enseñan el nombre corto; el título de la evidencia, el oficial. La búsqueda encuentra los dos.

**Motivo.** El catálogo y los nombres son datos, no código: así un edificio nuevo o un nombre mejor es configuración, y la web no conoce ningún servicio ni dispositivo.

**Consecuencias.**
- El contrato de la API cambia (`shortName` y `name`, obligatorios en los esquemas zod de `shared`).
- La sección Edificio sigue nombrando las instalaciones por su tipo, como en los tableros.
- Los nombres cortos son una traducción propia, no oficial, como los demás textos en castellano del catálogo. No cambian las reglas, los umbrales ni `reglas-v1`.

*10/12/2026 (#180):* el edificio también tiene nombre. `name` es opcional en el perfil («Vivienda de Sevilla», «Edificio simulado 2», los del lienzo) y `/api/buildings` lo da siempre, con el id si el perfil no lo tiene. La web lo usa en el selector de edificio, la miga de pan, el título de la pestaña y el aviso de recálculo; el id queda para las URL y la API.

---

## 09/12/2026 — Escenarios: diario por base y contrato de la comparación

### D-109 · Cada base de datos se compara con su diario, según `config/diarios.yaml`

**Contexto.** La API comparaba las dos bases con `docs/escenarios.csv`. Pero la campaña simulada de `sri_sim` se generó con el diario de antes de D-95, y D-101 decidió compararla con ese diario, guardado en `docs/resultados/campana-simulada/diario.csv`. Con el diario vivo, la sección Escenarios enseñaba otra campaña: 66,7 % y 4 cambios, y E-4 con un nivel equivocado que no es de la regla: los datos se generaron con E-4 en 1 en el escenario 1 y el diario vivo dice 0. `sri compare --diary` ya lo resolvía en la CLI, pero la API no tenía forma de saberlo.

**Decisión.**
- **`config/diarios.yaml`** da la ruta, desde la raíz del repositorio, del diario de cada base: `sri_real` → `docs/escenarios.csv`; `sri_sim` → `docs/resultados/campana-simulada/diario.csv`. Lo valida `DiaryPathsSchema` (zod, solo esas dos claves) y lo lee `loadDiaries()` de `shared`.
- **La API usa el diario de la base que se pide** (`ResultSources.diary(database)`), en la comparación y en las ventanas de esa base. Los diarios se leen al arrancar.
- `sri compare` no cambia: `docs/escenarios.csv` o el de `--diary`.

**Motivo.** El diario con que se generan unos datos es parte de esos datos: si no van juntos, la validación compara con una verdad que no es la suya. En configuración y no en el código, como el resto de rutas y datos.

**Consecuencias.**
- La campaña simulada sale en la web igual que en `docs/resultados/campana-simulada/`: 70,8 % (17 de 24) y 6 de 6 cambios detectados. Comprobado contra `sri_sim` el 09/12/2026.
- **No cambian las reglas, los umbrales ni el cálculo del acierto:** «desconocido» sigue contando como no acierto (D-93).
- Cambiar el diario de la vivienda ya no toca la simulación.

### D-110 · `/comparison` da la cobertura de cada fila y las semanas pendientes con su fecha

**Contexto.** El rediseño de Escenarios (#146) enseña cuántas comparaciones tienen huecos, la cobertura de cada semana, la tira de semanas de la campaña real con el día en que se compara cada una y el eje de niveles de cada servicio. La API solo daba el número de semanas pendientes (`pendingWeeks`), no enviaba la cobertura que `compare.ts` ya calculaba (D-98), y el nivel máximo solo llegaba con una ventana calculada.

**Decisión.**
- **Cada fila** de `/comparison` lleva `dataCoverage` (0 a 1, la de la regla en esa ventana) y `first`, el primer día de su semana.
- **`pending`** sustituye a `pendingWeeks`: la lista de semanas que aún no han acabado en la base real, en orden, con `period`, `periodFrom`, `week`, `first`, `last` y `comparedOn`, el día en que se compara (el siguiente al último). `pendingWeeks` desaparece del contrato; `sri compare --json` lo sigue dando.
- **El detalle del edificio** lleva `maxLevel` (el `max_level` del catálogo) en la aplicabilidad de cada servicio: la gráfica de estabilidad dibuja su eje sin pedir una ventana.
- Una comparación tiene huecos por debajo del 90 % de los datos, la misma frontera que `sri compare`: una sola constante, `LOW_DATA_COVERAGE` en `@sri/shared/api`, que importan el motor y la web para que no se separen.

**Motivo.** Son datos que el motor ya tiene y que la web no debe deducir: cuándo se compara una semana lo decide el motor (la semana se compara cuando ha acabado), y la cobertura sale de las series de la regla. Pedir una ventana entera para saber el máximo de un servicio tardaría segundos solo para dibujar un eje.

**Consecuencias.**
- El contrato cambia (`ComparisonResponseSchema`, `ServiceApplicabilityViewSchema`); lo validan sus esquemas zod.
- La web de Escenarios ya no usa nombres ni fechas fijos: todo sale de la respuesta y del perfil (D-108).
- El servicio elegido en Escenarios sale solo de la ruta, con su unidad (`#escenarios/L-1a/bedroom_f3`), como en Servicios: «Atrás» y un enlace compartido cambian también la gráfica.
- Las cifras de cobertura de la vivienda son las reales: hoy, el 100 % en la semana 1 de la referencia.

---

## 09/12/2026 — Sección Datos

### D-111 · La fuente caída manda sobre los huecos ajenos; «señal débil» es el único término para el `linkquality` bajo

**Contexto.** La sección Datos del rediseño (#147) pinta la salud de cada serie de las últimas 24 h. `seriesHealth` miraba solo los datos: con la red del inversor caída ahora, el corte en curso contaba como hueco por corte de red y la serie salía «huecos ajenos», como si ya se hubiera recuperado. Además, la web llamaba «dudosas» a las muestras Zigbee con `linkquality` bajo (D-13) y el lienzo las llamaba «sospechosas».

**Decisión.**
- **La fuente caída manda.** Si `sourceState` no es `reading` ni null, la serie sale `down` con su causa: sin red, no responde o causa desconocida. Va por delante de «sin datos», «con huecos» y «huecos ajenos». Sin registro de la fuente (null) o leyendo, deciden los datos, como antes.
- **«Señal débil»** es el único término en toda la web para las muestras Zigbee con `linkquality` bajo. Sale del recuento `suspectSamples`, que la API ya da, sin un campo nuevo con el valor de `linkquality`. Fuera de Zigbee no aplica y se dice así.
- **El aviso de fuente caída no ofrece importar las exportaciones del inversor** (`pnpm import-exports`, D-97): la API no dice qué instalaciones tienen `fileBackup`, y no se añade ese dato en esta issue.
- **«Recalcular» sigue en lima en Datos**: la sección no tiene acción principal propia.

**Motivo.** Un equipo sin red ahora no es un hueco del que el sistema ya se recuperó: llamarlo «huecos ajenos» escondía justo el problema que la sección tiene que enseñar. Un solo término evita que la misma cifra se lea como tres cosas distintas.

**Consecuencias.**
- `seriesHealth` (`data-view.ts`) tiene un quinto estado, `down`, con su test. Cambia la lógica de la web, no el contrato de la API.
- La señal débil no cuenta como problema en el filtro «Con problemas»: es calidad del dato y no impide el cálculo.
- No cambian las reglas, los umbrales ni `reglas-v1`.

### D-112 · TimescaleDB con límite de 1 GB y `shared_buffers` de 256 MB

**Contexto.** 09/12/2026: el portátil (16 GB) iba justo de memoria. El contenedor de TimescaleDB usaba ~960 MiB y arrancaba con el ajuste automático de la imagen, calculado con los 7,4 GB que veía la VM de WSL: `shared_buffers` de 2,4 GB y `maintenance_work_mem` de 976 MB. Los datos son pequeños: `sri_real` 730 MB y `sri_sim` 532 MB.

**Decisión.**
- `mem_limit: 1g` en el servicio `timescaledb` del compose de desarrollo.
- `shared_buffers=256MB`, `maintenance_work_mem=128MB` y `effective_cache_size=768MB`, por línea de comandos (`command: postgres -c ...`).

**Motivo.** 1 GB deja margen para cinco conexiones, el autovacuum y los backfills de `sri_sim`; 512 MB sería justo. Se usa `command` y no `TS_TUNE_MEMORY` porque el autoajuste solo se ejecuta al inicializar un volumen vacío: con el volumen ya creado, cambiar el entorno no haría nada. Bajar `maintenance_work_mem` evita que un índice o un vacuum supere el límite del contenedor.

**Consecuencias.**
- Afecta solo a la configuración del servidor: no cambia ningún dato ni esquema, y no se reescribe nada de lo medido.
- Aplicarlo exige recrear el contenedor (`docker compose up -d timescaledb`): unos segundos sin ingesta. El volumen `timescaledb-data` se conserva.
- No cambian las reglas, los umbrales ni `reglas-v1`.

---

## 09/12/2026 — Teclado y foco en la web

### D-113 · El foco nunca cae en el body y los cambios de estado se anuncian en una sola región viva

**Contexto.** 09/12/2026, issue #171 (parte de #148). La revisión de accesibilidad encontró que el foco se perdía al cambiar de sección o de estado (el botón pulsado desaparecía con lo que lo contenía), que cada estado de una sección era su propia región viva y que varios indicadores de foco no se veían (1,00:1 en el menú en oscuro) o desaparecían en el modo de contraste alto de Windows.

**Decisión.**
- **Adónde va el foco.** Al cambiar de sección, al `h1` (no al cargar la página). Al cambiar de estado una consulta, al título del estado nuevo (`h2`) o al contenido, pero solo si el elemento enfocado se ha desmontado (`lib/focus.ts`). Al abrir el panel de evidencia, a su título; al elegir una unidad en una columna o «Ver instalaciones con problemas», al título de lo mostrado. Los destinos llevan `tabIndex={-1}`: con el teclado se ve el contorno del navegador, con el ratón no. Hay un enlace «Saltar al contenido» y `document.title` da la sección y el edificio.
- **Una región viva** persistente (`live-region.tsx`) para los cambios de estado. Los estados ya no llevan `role="status"`/`alert` propios y el indicador del motor solo anuncia la caída y la vuelta, no cada consulta.
- **Botones que trabajan** («Recalcular», «Reintentar», «Probar ahora») siguen enfocables (`focusableWhenDisabled` de Base UI); «Recalcular» desactivado dice por qué.
- **Contraste alto:** `outline-hidden` y no `outline-none`, siempre con `focus-visible:` (`focus:` en los ítems de menú). Sin prefijo, el contorno transparente se pintaría en todos los elementos a la vez en ese modo.
- **Explicaciones de términos** (la «i») como Popover y no Tooltip: se abren al pulsar, también en táctil.
- **El periodo** se aplica con «Aplicar» o Intro, no en cada cambio de un campo de fecha.
  - *12/12/2026 (#197), enmienda:* con el calendario de rango (D-122), el borrador es el rango marcado y solo «Aplicar» navega; Intro sobre un día lo marca. Los periodos rápidos se aplican al pulsarlos, porque cada uno es una sola elección. Se anuncia el rango al cerrarlo y el cambio de mes con `useAnnounce`; la cabecera del mes de DayPicker deja de ser una región viva propia.

**Motivo.** WCAG 2.4.3 (orden del foco), 2.4.7 (foco visible), 2.4.2 (título de página) y 4.1.3 (mensajes de estado). Una región que aparece ya llena no se anuncia en muchos lectores; una persistente sí. Mover el foco solo cuando se ha perdido evita quitárselo a quien está en otra parte de la página.

**Consecuencias.**
- Lo hace la web; la API y el motor no cambian.
- No cambian las reglas, los umbrales ni `reglas-v1`.

---

## 09/12/2026 — Contraste AA en la web

### D-114 · El borde de los campos sube a 3:1, `--border` no cambia y chart-2 se queda con contorno

**Contexto.** 09/12/2026, issue #172 (parte de #148). `theme-contrast.test.ts` solo medía pares de tokens sueltos, y la revisión de contraste encontró fallos en lo que no cubría: opacidades y mezclas (pestaña inactiva en `foreground/60`, 4,49:1; etiquetas de Escenarios en `muted-foreground/70`, 2,96:1; hover de la acción principal en claro, 3,99:1), el borde de los campos (`--input`, 1,45:1 en claro y 1,69:1 en oscuro), lo seleccionado en claro, que solo se veía por un tinte (1,12–1,16:1), el punto ámbar del motor en claro (1,82:1), el segmento de semana pendiente (1,28:1) y los puntos chart-2 de la gráfica de estabilidad en claro (2,88:1 sobre la card y 2,56:1 sobre la franja muted).

**Decisión.**
- **`--input` a 3:1** frente al fondo en los dos temas (#7d8a9c en claro, #686c73 en oscuro), porque es lo único que identifica un campo vacío. En oscuro, el relleno de los campos baja de `input/30` a `input/20` para que el placeholder siga en AA. **`--border` no cambia:** bordes de tarjetas, separadores y botones outline siguen suaves, como pide D-105; un botón se identifica por su texto.
- **Lo seleccionado lleva borde también en claro:** la pestaña activa en `muted-foreground`; los toggles y chips pulsados en `foreground/70` (teal o violeta donde el estado ya era de ese color), para que se distingan del `--input` de los sueltos; y el ítem activo de la barra lateral, la raya de 2 px que ya tenía en oscuro, en teal. El lima sigue solo en la acción principal (D-105).
- **chart-2 se queda en #f47230 en claro** (D-98, D-103): no se oscurece el token. Los puntos del nivel inferido, su leyenda y su tooltip llevan en claro un contorno de 1 px en `foreground`; en oscuro chart-2 ya pasa y no lo llevan.
- **Sin opacidad en el texto:** la pestaña inactiva y las etiquetas de semanas pendientes pasan a `muted-foreground`. El hover de la acción principal mezcla primary con foreground en OKLCH en los dos temas (oscurece el teal, aclara el lima). En claro, `--warning-mark` pasa a #b98400. La semana pendiente es un contorno discontinuo. El hueco del foco de las gráficas es del color de la card.
- El test de contraste mide también las mezclas (sRGB para las opacidades, OKLCH para los `color-mix`) y los pares que solo existen en un tema.

**Motivo.** WCAG 1.4.3 (texto, 4,5:1) y 1.4.11 (elementos no textuales y estados, 3:1). Subir `--border` habría bastado para los campos, pero cambiaría todas las tarjetas y rompería la estética de D-105; el borde solo es imprescindible donde identifica el control. Para chart-2, el contorno cumple sin tocar el color que fija D-98 para el nivel inferido.

**Consecuencias.**
- Todo lo que usa `--input` tiene un borde algo más visible: en oscuro, los botones outline y el tooltip; en los dos temas, el peldaño actual de la escalera de niveles.
- Lo hace la web; la API y el motor no cambian.
- No cambian las reglas, los umbrales ni `reglas-v1`.

*10/12/2026 (#178):* el selector gráfica/tabla y el de base pasan al segmentado del lienzo, una variante de `ToggleGroup` con los estilos de `TabsList`. Su pulsado ya no lleva el borde `foreground/70` ni el teal: lleva el de la pestaña activa (`muted-foreground`), con el mismo contraste. «Simulación» pulsado conserva el violeta en el texto.

*12/12/2026 (#191), revisada por la D-118:* `--border` sube en oscuro (#2e3036) y es el borde que separa la card del lienzo; deja de valer que «un botón se identifica por su texto»: el secundario lleva borde. Los chips pulsados van en teal `--brand` también en oscuro, en lugar del borde `foreground/70` sobre muted. La pestaña activa y el segmento pulsado conservan el borde `muted-foreground` y llevan el texto en `--brand`. El recuento del chip pulsado no cambia aquí: lo trata la #192.

---

## 09/12/2026 — Semántica, color no único y móvil en la web

### D-115 · Ningún estado va solo por el color, cada gráfica tiene su tabla y a 390 px todo se usa

**Contexto.** 09/12/2026, issue #173 (parte de #148). La revisión de accesibilidad encontró estados que solo se distinguían por el color (el punto de «simulado» y el de «faltan datos» en Servicios y en el mosaico de los 54 servicios, los tres puntos del motor con la barra plegada, «acierta» y «falla» en el acierto por servicio), dos gráficas sin tabla (el medidor del SRI y el acierto por servicio), un Resumen sin `h2` y la cabecera dentro de `<main>`. A 390 px el periodo no se podía cambiar, la barra lateral no tenía botón de cerrar visible y había textos cortados y tablas que no se podían recorrer con el teclado.

**Decisión.**
- **Un solo término: «sin datos»**, como el lienzo y la sección Datos, en lugar de «faltan datos» (estado de la clasificación, leyendas y etiquetas para lectores).
- **Forma además de color.** Lo simulado lleva el matraz (D-28) y lo que está sin datos el círculo con aspa de Datos, en un componente común (`OriginMark`); en el mosaico van sobre un disco del color de la card. El motor: círculo con marca, rueda y círculo con aspa. «Falla» es un rayado con contorno frente a «acierta», sólido. La tarjeta del edificio simulado usa `SimulatedBadge`.
- **Cada gráfica tiene su tabla:** el medidor (clase · intervalo · actual) y el acierto (servicio × semana), con el mismo conmutador Gráfica/Tabla que las demás.
- **Semántica en las primitivas:** `CardTitle` es un `h2` y `SidebarInset` un `div`, y App pone el `<main>` solo alrededor del contenido. `Table` pide un nombre y, solo si no cabe, su contenedor es una región enfocable con él; si cabe, no añade una parada del teclado.
- **Móvil:** el periodo y «Copiar el enlace» quedan como iconos; la barra lateral tiene su botón de cerrar en una fila propia y se cierra también al cambiar de base; la leyenda de la cobertura va en una columna; nombres de unidad y miga de pan saltan de línea (la miga usa el nombre del lugar del perfil, no el id); la estabilidad pide 440 px en vez de 560 y, como las tablas, su contenedor es una región enfocable solo cuando se desplaza.

**Motivo.** WCAG 1.4.1 (uso del color), 1.3.1 (información y relaciones), 2.1.1 (teclado) y 1.4.10 (reflow), y el criterio de la fase 5c de que cada gráfica tenga su tabla (PLAN §12). Arreglarlo en las primitivas (`CardTitle`, `SidebarInset`, `Table`) lo deja bien también para lo que se añada después.

**Consecuencias.**
- La CLI del motor sigue diciendo «faltan datos» en su listado de aplicabilidad: es otra superficie y no la cambia esta issue.
  - *12/12/2026 (#186):* la CLI también dice «sin datos».
- Lo hace la web; la API y el motor no cambian.
- No cambian las reglas, los umbrales ni `reglas-v1`.

---

### D-116 · El cuestionario declarativo se responde sin el sistema del TFM

**Contexto.** 11/12/2026, issue #184. Los servicios declarativos puntúan con las respuestas del cuestionario guardadas en `declarative:` del perfil (D-91). Las de la vivienda se dieron el 30/11/2026, y el perfil dice que describen la vivienda «tal como está, sin la plataforma», pero ninguna decisión lo recogía. Al contrastar el capítulo 6 de la memoria con el código, la regla no tenía una entrada que citar.

**Decisión.**
- **Cada respuesta del cuestionario describe el edificio sin el sistema del TFM:** ni sus sensores, ni sus automatizaciones, ni su web cuentan para subir un nivel declarado. Se responde con lo que el edificio ya tiene y hace por sí mismo.
- **Las respuestas no se toman de lo que infiere el motor.** Un servicio declarativo se responde mirando el edificio, no la estimación ni sus evidencias.
- Las respuestas van en `declarative:` del perfil, con la fecha del cuestionario en un comentario.

**Motivo.** La estimación de referencia es la de la vivienda tal como estaba (D-91). Si el cuestionario contara la plataforma instalada para el TFM o se respondiera con los resultados del sistema, la estimación se apoyaría en sí misma y la referencia saldría inflada.

**Consecuencias.**
- No cambian las respuestas de la vivienda del 30/11/2026: ya se dieron así.
- La memoria puede citar esta regla al describir los servicios declarativos.
- No cambian el código, las reglas, los umbrales ni `reglas-v1`.

---

### D-117 · El sistema se despliega de forma reproducible con Docker Compose

**Contexto.** 12/12/2026, issue #199. El TFM exige un manual de despliegue, y el sistema se plantea como un modelo general: quien haga un fork debe poder reproducirlo, con datos simulados o con los de su edificio. Hasta ahora todo corría en el portátil del autor (D-08) y solo ahí:
- El arranque 24/7 depende de Windows: tareas programadas, inicio de sesión automático y bloqueo (D-61 a D-64), y Zigbee2MQTT nativo (D-07).
- La ingesta, la API y las automatizaciones corren con el Node del sistema; en Docker solo están Mosquitto y TimescaleDB.
- La web solo existe en el servidor de desarrollo de Vite, que pasa `/api` a la API (D-96).
- Las imágenes no tienen versión fija (`timescaledb:latest-pg17`, `mosquitto:2`).
- El repositorio es privado y no tiene licencia.

En cambio, la arquitectura ya sirve: los edificios se descubren en `config/edificios/`, el esquema lo crea el collector y el simulador es determinista con semilla (D-38).

**Decisión.** Se añade una capa de despliegue, sin cambiar la arquitectura. Es la fase 8 (`PLAN.md` §12).
- **Un `docker-compose.yml` de despliegue**, aparte de `docker-compose.dev.yml`, que no cambia. Usa otro nombre de proyecto, para que nunca pueda reutilizar ni borrar el volumen de la campaña.
- **Una sola imagen del proyecto, en dos etapas.** La primera compila la web con `vite build`; la segunda ejecuta los `.ts` con Node, sin compilar. Cada servicio (`api`, `ingest`, `automations`, `demo-seed`) es la misma imagen con otro comando.
- **La API sirve la web compilada** en su mismo puerto. La web ya llama a `/api` en su mismo origen, así que no hace falta CORS.
- **`config/` y `.env` se montan como volumen:** cambiar de edificio es editar configuración, no reconstruir la imagen.
- **Perfiles de Compose:**
  - el núcleo (`mosquitto`, `timescaledb`, `api`) siempre;
  - `demo`: rellena `sri_sim` con la campaña simulada (`journal`) y una semilla fija, y termina;
  - `edificio`: `ingest` y `automations`, con reinicio automático;
  - `zigbee`: Zigbee2MQTT con el receptor USB, solo en Linux;
  - `fiware`: como hasta ahora (D-49).
- **Versiones fijadas** en todas las imágenes, y la CI construye la imagen en cada PR.
- **Puertos en `127.0.0.1` por defecto.** Abrirlos a la red local es una variable explícita. No hay autenticación: el manual recomienda una VPN para el acceso remoto.
- **Sistemas:** Windows, macOS y Linux con Docker. La única excepción es el receptor Zigbee: Docker solo puede usar un USB en Linux, así que en Windows y macOS Zigbee2MQTT se instala aparte, como en la vivienda.
- **Equipo de referencia para medir un edificio:** Linux siempre encendido, como un mini PC o una Raspberry Pi de 64 bits. Ahí Docker es un servicio del sistema y no necesita sesión abierta. El portátil Windows del autor queda como variante documentada, con sus tareas programadas.
- **Dos manuales:** `docs/despliegue.md` y `docs/arquitectura.md`. Los diagramas se generan con la skill archify de Claude Code como HTML autónomos en `docs/arquitectura/`, y se contrastan con el código antes de darlos por buenos.

Se descartan alojar el sistema en la nube con datos en vivo (expondría la base de datos y la red de la vivienda, en contra de D-33, y los datos de ocupación), Kubernetes, Ansible o un instalador propio (demasiadas piezas para un solo equipo) y añadir usuarios a la web (no lo exige el TFM). Una demo pública con una instantánea estática queda, como mucho, para después y es opcional.

**Motivo.** El modo demo hace que cualquiera, el tribunal incluido, vea el sistema funcionando sin hardware, y con la misma semilla obtenga las mismas cifras simuladas que la memoria. Docker hace que el sistema arranque igual en los tres sistemas, con las mismas versiones. Montar la configuración como volumen lleva al despliegue el principio del proyecto: un edificio nuevo es configuración, no código.

**Consecuencias.**
- **El portátil de la campaña no cambia hasta el 09/01/2027.** Nada de la fase 8 se prueba en él mientras dure el escenario 2, y los dos Compose no se levantan a la vez porque comparten puertos.
- Matiza tres decisiones:
  - D-29: la web se compila para el despliegue; Node sigue sin paso de compilación.
  - D-33: los puertos siguen en `127.0.0.1` salvo que se pida lo contrario.
  - D-96: en el despliegue no hay proxy de Vite; la API sirve la web.
- **Lo que se reproduce es el sistema y el método, no la campaña real:** sus datos son de la vivienda. Publicar un volcado de `sri_real` sería una decisión aparte, por la privacidad.
- **Hacer público el repositorio lo decide el autor** (#206). Antes hay que consultar a soporte del SRI por los valores de la hoja v4.6 en `config/catalogo.json`, poner una licencia y citar la hoja como fuente. Si no se publica, el manual vale igual con la copia que se entrega.
- *13/12/2026 (#201), concreción:* la API sirve la web si `WEB_DIST` apunta a la carpeta de `vite build`, con `@fastify/static` (tipos, caché y rutas con `../` resueltos, en vez de escribirlo a mano). Los recursos de `assets/` llevan el hash en el nombre y se cachean un año (`immutable`); `index.html`, sin caché, porque cambia con cada versión. Cualquier GET que no sea de `/api` devuelve `index.html`, porque la navegación va en el hash; `/api` y el resto de métodos siguen con el 404 del contrato. Sin `WEB_DIST`, la API se comporta como en desarrollo; con una carpeta sin `index.html` no arranca, porque suele faltar compilar la web.
- *13/12/2026 (#200), concreción:*
  - Versiones fijadas, las mismas que corren en la campaña: TimescaleDB `2.31.0-pg17`, Mosquitto `2.1.2-alpine` (la 2.1.2 solo se publica en Alpine) y Node `22.18.0-bookworm-slim`, que es el mínimo de `engines`. En el perfil `fiware`, MongoDB `6.0.28`.
  - La imagen se instala con `--ignore-scripts`, porque el `prepare` de la raíz es husky y ahí no hace falta. La segunda etapa solo lleva las dependencias de producción, sin la web, que llega ya compilada a `/app/web`.
  - `config/` va en la imagen como valor por defecto y el Compose monta encima la del usuario, de solo lectura.
  - La base no publica ningún puerto: las copias se hacen con `docker compose exec timescaledb pg_dump`. La web y la API salen en `SRI_PORT` (8080). El broker sale en `MQTT_PORT`, para el Zigbee2MQTT que corre fuera de Docker. Todo en `SRI_BIND` (127.0.0.1).
  - `PGPASSWORD` es obligatoria: sin ella, el Compose no arranca y dice qué hacer.
  - `.env` no se monta en los contenedores, como decía la decisión: el Compose lo lee solo para sustituir las variables del fichero, y a cada servicio le pasa las suyas.
  - Un job de la CI construye la imagen, valida el Compose con todos los perfiles y levanta el núcleo en el runner de GitHub, comprobando que la API responde y sirve la web. Es la máquina que nunca ha visto el proyecto, nunca el portátil de la campaña.
- La importación de ficheros solo tiene mapa para las exportaciones de FusionSolar. Otro formato necesita su mapa y, si es muy distinto, código: el manual lo dice como límite.
- Entregables: #200 (imagen y Compose), #201 (la API sirve la web), #202 (perfil `demo`), #203 (perfil `zigbee`), #204 (manual de despliegue), #205 (manual de arquitectura) y #206 (licencia y publicación).
- No cambian el motor, las reglas, los umbrales ni `reglas-v1`.
- *13/12/2026 (#202), concreción:*
  - La demo son datos: `config/demo.yaml` (edificio, escenario, primer día, días, semilla, paso y diario). Es la campaña simulada de la memoria (D-93): `journal`, semilla 42, 44 días desde el 27/11 y el diario con que se generó (D-101), así que da sus mismas cifras.
  - El backfill gana `--diary` para generar un escenario con otro diario que `docs/escenarios.csv`, y su montaje pasa a `backfillIntoDatabase`, que usan la CLI y la demo.
  - `demo-seed` genera la campaña una vez. Si ya está entera (la última medida llega al último día), no hace nada; si se cortó a medias, la completa sin duplicar medidas.
  - La web abre en la base real, que en la demo está vacía: el enlace de la demo lleva `base=sri_sim` y una semana de la campaña. Los datos se ven con la etiqueta «simulado» (D-28).
  - Un job de la CI genera la demo dos veces desde cero y compara la estimación de una semana del escenario 1: es el criterio de reproducibilidad de la fase 8.
- *14/12/2026 (#203), concreción:*
  - El perfil `zigbee` corre la imagen oficial de Zigbee2MQTT, `koenkk/zigbee2mqtt:2.14.3`. Es la versión de la campaña, así que reconoce los mismos dispositivos, y se publica para amd64 y arm64, la de una Raspberry Pi de 64 bits.
  - El receptor se pasa con `ZIGBEE_SERIAL`, mejor su ruta de `/dev/serial/by-id/`, que no cambia al reconectarlo. Por defecto es `/dev/ttyUSB0`: con una variable obligatoria, el Compose podría negarse a arrancar sin el perfil.
  - La configuración va en `infra/zigbee2mqtt/data/`, que no se versiona ni entra en la imagen, porque al primer arranque Zigbee2MQTT escribe ahí la clave de la red. Se parte de `configuration.example.yaml`.
  - El Compose fija, con las variables `ZIGBEE2MQTT_CONFIG_*`, lo que depende de Docker: el broker (`mosquitto:1883`), el puerto serie (`/dev/zigbee`) y la interfaz web. Esa interfaz sale en `ZIGBEE_FRONTEND_PORT` (8081) sobre `SRI_BIND`. El adaptador y el canal se ajustan en el fichero.
  - La CI comprueba que el perfil solo arranca si se pide. También comprueba, con una configuración inventada, que Git la ignora y que la imagen no la lleva. Que los mensajes lleguen del receptor solo se puede probar con uno conectado a un Linux. El de la vivienda está en la campaña hasta el 09/01, así que esa prueba queda para el manual de despliegue (#204).
- *14/12/2026 (#204), concreción:*
  - El manual de despliegue (`docs/despliegue.md`) se escribe para quien no conoce el proyecto. Cubre los tres usos (demo, edificio con sensores y datos ya medidos) y da los comandos dentro de los contenedores (`docker compose run` o `exec`), así que no hace falta instalar Node ni pnpm.
  - **Copias con `pg_dump` y restauración con `timescaledb_pre_restore()` y `timescaledb_post_restore()`,** como pide TimescaleDB. La CI la ensaya en cada PR con la base de la demo: restaurada, da la misma estimación del SRI.
  - El README sigue siendo para desarrollar el proyecto y enlaza los dos manuales.
  - **Una guía paso a paso** (`docs/despliegue-guia.html`), página Explainer de archify, para quien despliega por primera vez. Lleva el camino dibujado como flujo y, en cada paso, los comandos de cada sistema con botón de copiar, los enlaces oficiales, lo que debe verse y los avisos. Su fuente está en `docs/arquitectura/fuentes/`. El diagrama de arquitectura del despliegue dice qué corre en cada contenedor; sirve para entender el sistema, no para desplegarlo. El manual sigue siendo la referencia completa.
  - **`import-exports` crea el esquema,** como la ingesta y `demo-seed`. En un despliegue que solo trae datos ya medidos no había corrido la ingesta, y la importación fallaba.
  - Lo que falta para cerrar #204 no es escribir, sino probar: una persona sin contexto, en una máquina limpia con Windows y otra con Linux, llega a la demo siguiendo solo el manual. Se hace a partir del 09/01, fuera del portátil de la campaña.
- *14/12/2026 (#206), decisión del autor: el repositorio es público, con licencia MIT.*
  - **Sin consultar antes a soporte del SRI.** El paquete v4.6 (hoja, guía y registro de cambios) se descarga sin registro de la biblioteca pública de CIRCABC (D-69), así que sus valores ya son públicos. `config/catalogo.json` cita la hoja como fuente y queda fuera de la licencia MIT, que cubre el código. El `.xlsx` sigue sin versionarse (D-36).
  - **Revisión de datos personales,** del repositorio y de todo su historial:
    - no hay claves de Zigbee, credenciales, `.env` ni copias de la base;
    - los commits usan la dirección `noreply` de GitHub;
    - la ubicación de la vivienda va redondeada a unos 1 km y las IP son las privadas por defecto del inversor y de la red local;
    - los CSV versionados son de la campaña simulada, y los horarios de la documentación son los del simulador (D-82), no los de los convivientes (D-25).
  - El 14/12 el repositorio pasa a público, y la protección de `main` (D-59) sigue activa.
- *14/12/2026 (#244), concreción:* **GitHub Pages publica `docs/` de `main`.** La guía paso a paso y los diagramas de archify se abren en el navegador en `https://dayron-glez.github.io/tfm-sri/`, sin descargarlos; desde el repositorio, GitHub solo enseñaba su código. `docs/.nojekyll` hace que Pages sirva los ficheros tal cual. La portada (`docs/index.html`, escrita a mano y sin dependencias) enlaza la guía, los diagramas y los manuales. No publica nada nuevo, porque el repositorio ya es público, y cada fusión en `main` la actualiza.

---

## 12/12/2026 — Ajustes de uso de la web

### D-118 · El oscuro sube sus capas y marca lo seleccionado con el teal de la marca (`--brand`)

**Contexto.** 12/12/2026, issue #191. En la revisión de uso en un monitor de 1920 px, el Resumen y Escenarios en oscuro no tenían jerarquía. Las capas se quedaban en dos grises casi iguales: card frente al lienzo 1,05:1, el anillo de la card 1,24:1 (se pinta sobre el lienzo), botón secundario frente a la card 1,24:1, carril del segmentado 1,06:1. Además, la D-105 había llevado a neutros todo lo que en claro marca el teal (selección, navegación, enlaces, iconos), sin poner nada en su lugar. En Escenarios, con la campaña real en marcha, Recalcular cedía la acción principal a «Ver la campaña simulada», que también era secondary, así que la vista no tenía acción principal. Además, la situación `campaign-pending` dura toda la campaña, no solo antes de empezar, como decía su comentario. Y las barras «acierta» iban en blanco puro, lo más brillante de la vista.

**Decisión.** Capas más acento teal, elegidas por el usuario.
- **Capas del oscuro:** card #141517 (por encima del lienzo #08090a y de la cabecera y la barra #0f1011), popover, accent y sidebar-accent #1c1d20, muted #26282d, secondary #2a2c31, border y sidebar-border #2e3036. `muted-foreground` sube a #93989f para seguir en AA sobre secondary y sobre el relleno de un campo en el popover. `--input` no cambia.
- **La card se separa del lienzo con un borde `--border`** (`dark:ring-border`), no con `foreground/12`. El botón secundario lleva borde `--border` en los dos temas, y el ghost en oscuro pasa por encima a `bg-muted`.
- **El hueco del foco dentro de una card va en el color de la card:** `Card` y la tarjeta de `StateView` redefinen `--background` a `--card`, como el popover y el panel lateral (D-103).
- **Token `--brand`:** #0f6e6a en claro (el mismo teal que primary) y #45c2b6 en oscuro, con `--brand-foreground` (#ffffff y #08090a). Va en lo seleccionado (chips pulsados, texto de la pestaña activa y del segmento pulsado, ítem activo de la barra con su raya de 2 px, raya de la fila elegida en Escenarios y Servicios), los enlaces, los iconos (caja del icono de la página, avisos, ilustraciones de estado), el badge primary y default, la caja del edificio, los controles encendidos (checkbox, radio, switch), la barra de progreso y la selección de texto del select nativo.
- **El lima (primary) queda solo para la acción principal de cada vista,** también fuera de la navegación.
- **Escenarios tiene siempre una acción principal:** mientras la campaña real tiene semanas pendientes (`campaignInProgress`, función pura con tests), «Ver la campaña simulada» es la acción principal (variant default) y Recalcular le cede el sitio. Se corrige el comentario de `campaign-pending`: la situación dura mientras la campaña sigue.
- **Datos de Escenarios:** las barras «acierta» van en `success`, como su badge en la tabla; «falla» se sigue distinguiendo por la trama. La tira de semanas va en `--brand` (`brand/70` la semana en curso). La rejilla y la franja «desconocido» de Estabilidad siguen en `--border` y `--muted`, que ahora se ven más.
- **Cambios visibles en claro** (el resto no cambia, porque allí `--brand` es el teal de siempre): el texto de la pestaña activa y del segmento pulsado pasa a teal; la raya de la fila elegida y la tira de semanas pasan del azul marino al teal; las barras «acierta», del azul marino al verde `success`; «Ver la campaña simulada» es el botón teal sólido mientras sigue la campaña; y el botón secundario lleva un borde suave.
- `theme-contrast.test.ts` mide `--brand` como texto sobre las superficies y sobre su tinte, `success` frente a la card y la fila elegida, y la separación entre capas en oscuro: escalón OKLCH de la card sobre el lienzo (≥ 0,05) y del popover sobre la card (≥ 0,03), y contraste del borde y del secundario (≥ 1,5 frente al lienzo y ≥ 1,3 frente a la card y la cabecera). No es un criterio WCAG, pero sin él el colapso pasaba la CI.

**Motivo.** En claro la jerarquía la dan la sombra y el teal; en oscuro la sombra no se ve, y la D-105 quitó el teal sin sustituirlo. El mismo tono de marca en los dos temas hace que la web se lea igual al cambiar de tema. El lima conserva lo que pedía la D-105: escasea, y por eso el ojo va a la única acción. Esta decisión revierte en un punto el contexto de la D-105, que rechazaba el teal aclarado en filtros, pestañas, enlaces e iconos. Ese teal lo repartía por toda la interfaz; este se limita a lo seleccionado y a lo que en claro ya era teal.

**Consecuencias.**
- Revisa la D-105 (escala de superficies, neutros de la selección, lima en la navegación) y la D-114 (`--border` suave, chips pulsados en `foreground/70` en oscuro). Las dos llevan una nota.
- El recuento del chip pulsado no cambia aquí: lo resuelve la #192 sobre `--brand`.
  - *12/12/2026 (#192), enmienda:* **el recuento de un chip es una insignia con relleno propio y el número legible.** Sin pulsar, píldora `foreground/10` con el número en `foreground`; pulsado, píldora `--brand` con el número en `--brand-foreground`. Vale para todos los controles con recuento, que son los `FilterChip` (Resumen, Edificio y Datos). Motivo: el número iba en `muted-foreground` a 12 px sobre una píldora `muted` que casi no se distinguía del chip (de 1,03 a 1,12:1), junto a una etiqueta en `foreground`. Pasaba AA por poco, pero no se leía. Ahora el número sin pulsar llega a 14,5:1 en claro y a 10,5:1 en oscuro, y la píldora se separa del chip (1,23 y 1,35:1). Como el relleno es translúcido, se sigue separando sobre el hover del chip, donde el número queda en 12,8 y 9,4:1. El pulsado llega a 6,07:1 en claro y a 9,15:1 en oscuro. `theme-contrast.test.ts` sustituye el par `foreground` sobre `input` del antiguo recuento pulsado en oscuro (ahora lo cubre `brand-foreground` sobre `brand`) y mide el número sin pulsar sobre el chip en reposo y con hover, en los dos temas.
- El kit de Figma (tokens DTCG) queda desfasado en el oscuro y en el token nuevo.
- Lo hace la web; la API y el motor no cambian. No cambian las reglas, los umbrales ni `reglas-v1`.

### D-119 · En Servicios, la evidencia por días va a todo el ancho, debajo de «Por qué» y la escalera

**Contexto.** 12/12/2026, issue #194 (punto 5b de la revisión de uso). La página de Servicios repartía la card de la unidad en dos columnas (5fr/7fr) desde `@2xl`, con «Por qué» y la escalera a la izquierda y la evidencia por días a la derecha. Como el `main` está limitado a `max-w-6xl`, de 1440 a 1920 px la evidencia se quedaba en unos 407 px, y sus tablas pedían de 488 a 880 px. Hacía falta desplazarla hacia el lado. Había dos causas. La cabecera de cada serie era el nombre entero en una línea (`whitespace-nowrap`), por ejemplo «Contacto de la ventana · Baño, planta 2 (h)». Y «Datos del día» se partía en dos líneas en los días incompletos, así que las filas no medían lo mismo (41 y 61 px). Con varias series, además, repetía el nombre largo de cada una.

**Decisión.** Evidencia debajo (opción A), elegida por el usuario.
- **En la página,** «Por qué» y la escalera van lado a lado arriba (dos columnas iguales desde `@2xl`; en una por debajo), y la evidencia por días ocupa todo el ancho de la card debajo. El panel del resumen sigue en una columna.
- **La cabecera de cada serie se parte en dos líneas:** la instalación arriba y el lugar con la unidad debajo, en pequeño. Se parte por el último « · » del nombre (`seriesHeading`, función pura con tests). El nombre entero queda en el `title` y, para el lector de pantalla, en un texto oculto; las dos líneas visibles van con `aria-hidden`.
- **«Datos del día» es corto y no se parte:** con una serie, «86 % · incompleto», como antes; con varias, una cifra por serie en el orden de las columnas y el % una sola vez («100 · 98 %»), sin los nombres. La cabecera se lo dice al lector de pantalla.
- **Las celdas de la tabla por días llevan `px-3`** en lugar del `px-4` de las demás tablas: es la que tiene más columnas y la que más ancho necesita.
- **El esqueleto de carga tiene la forma de la vista cargada:** la franja de cifras, «Por qué» y la escalera (lado a lado en la página) y la gráfica a todo el ancho. `EvidenceSkeleton` recibe la variante (`page` o `panel`).

**Motivo.** Es la opción de menos piezas: no toca el ancho del `main` ni las demás secciones, y gana unos 300 px. Medido con todas las unidades de los dos edificios (la vivienda en las dos bases y el edificio simulado 2), sin scroll horizontal en ninguna tabla. A 1280 px, la evidencia mide 579 px. De 1440 a 1920 px, mide 722 px. La tabla más ancha es la de H-1a del edificio simulado 2, con tres temperaturas: con el % repetido y `px-4` pedía 615 px y desbordaba a 1280; con el % una vez y `px-3` pide 540. Todas las filas miden 41 px. En el panel del resumen (500 px de tabla) caben todas menos esa, que se desplaza de lado dentro de su región enfocable (D-115). En el móvil la página sigue apilando, y una tabla de varias series puede desplazarse de lado dentro de su región enfocable (D-115). Se descartó ensanchar el `main` y mantener las tres columnas (opción B): a 1440 px la evidencia seguía en unos 426 px, y cambiaba el ancho de lectura de todas las secciones. También se descartó trasponer la tabla: con 14 días medía más del doble.

**Consecuencias.**
- La página es algo más larga, porque la evidencia baja. A cambio, la gráfica se ve más grande.
- Lo hace la web; la API y el motor no cambian. No cambian las reglas, los umbrales ni `reglas-v1`.

### D-120 · La página se desplaza en un ScrollArea bajo la cabecera fija, con la barra visible solo al usarla

**Contexto.** 12/12/2026, issue #195 (punto 3 de la revisión de uso). Lo que se desplazaba era el documento entero. El envoltorio de la barra lateral solo tenía altura mínima (`min-h-svh`), así que el contenido lo estiraba. La barra nativa de Windows iba del borde superior de la ventana al inferior, por delante de la cabecera, que era `sticky` con desenfoque. Los destinos del foco (`scroll-mt-20`) y la lista pegajosa de Servicios (`top-20`, `100svh-6rem`) se medían contra la ventana.

**Decisión.**
- **El documento no se desplaza.** El envoltorio ocupa justo la pantalla (`h-dvh overflow-hidden`) y `SidebarInset` no desborda (`min-h-0 overflow-hidden`). La cabecera queda fija arriba, fuera del scroll, y deja de ser `sticky` y de llevar desenfoque, porque ya no pasa nada por debajo. Debajo, un `ScrollArea` envuelve la banda de simulación y el `<main>`.
- **Componente `ui/scroll-area.tsx`:** la plantilla base-vega de shadcn sobre Base UI, revisada contra su diff (D-103), con tres ajustes del SRI:
  - `ScrollArea.Content` envuelve a los hijos. Es quien observa su alto: sin él, el tamaño del thumb y el `tabIndex` del viewport se quedan como al montar (el esqueleto, corto) hasta el primer scroll. Su `min-width: fit-content` se anula con `minWidth: 0` en línea, porque si no una tabla ancha ensancharía todo el contenido.
  - El viewport es enfocable con el teclado cuando desborda (Base UI le da `tabIndex=0`) y lleva el anillo de foco sólido hacia dentro (`ring-inset`), como las tablas, porque llega al borde de la pantalla.
  - **La barra solo se ve al pasar el ratón por el contenido o mientras se desplaza** (`data-hovering` y `data-scrolling`, con un fundido de opacidad), como en Linear. El thumb va en `--input`, que llega a 3:1 sobre el lienzo en los dos temas (3,30:1 en claro y 3,78:1 en oscuro, D-114); `bg-border`, el de la plantilla, se quedaba en 1,15 y 1,3:1. El par `input` sobre `canvas` de `theme-contrast.test.ts` lo cubre.
- **El scroll desde el código va contra el viewport:** al cambiar de sección, App vuelve arriba con una ref al viewport (antes `window.scrollTo`), y el foco sigue yendo al `h1` con `preventScroll`. `revealAndFocus` no cambia: `scrollIntoView` desplaza el ancestro con scroll, que ahora es el viewport. Como la cabecera ya no tapa nada, los destinos pasan de `scroll-mt-20` a `scroll-mt-6` (24 px de aire), y la lista pegajosa de Servicios se pega a 24 px del borde del viewport, con un tope de `100dvh` menos la cabecera y 3 rem.
- **La banda de simulación se va con el scroll.** Va al principio del contenido, como antes, y sigue diciendo siempre que la página es simulada al llegar a ella (D-28); cada dato lleva además su etiqueta. Fija bajo la cabecera, en el móvil robaría unos 100 px de alto.

**Motivo.** Lo pidió el usuario, y la barra visible solo al usarla también es decisión suya. La barra ya no pasa por delante de la cabecera, y la cabecera no necesita fondo translúcido ni desenfoque. Se descartó la barra siempre visible y también el contenedor con la barra nativa (`overflow-y-auto` con `scrollbar-color`), que no se puede ocultar hasta pasar el ratón y en Windows resta unos 15 px de ancho.

**Consecuencias.**
- Con el teclado, AvPág, las flechas y Espacio desplazan la página cuando el foco está en el viewport o dentro del contenido, como tras un clic, un cambio de sección o «Saltar al contenido».
- Con el foco en el body (al cargar la página o tras un clic en la cabecera), el navegador no tendría a quién mandar esas teclas, porque el documento ya no tiene scroll. App escucha entonces AvPág, RePág, las flechas, Espacio, Inicio y Fin: la primera desplaza el viewport con los pasos de Chrome (40 px por flecha, el 87,5 % de lo visible por página; función pura `scrollTopForKey`, con tests) y le pasa el foco, y las siguientes ya las atiende el navegador. Al cargar no se enfoca nada, para no mover el foco (D-113).
- Al imprimir, el envoltorio recupera su alto y el viewport se desborda (`print:overflow-visible!`, porque Base UI pone `overflow: scroll` en línea). Sin eso solo salía la primera pantalla.
- Un clic en una zona no enfocable del contenido deja el foco en el viewport (sin anillo, porque es `focus-visible`).
- El navegador ya no restaura la posición al ir atrás o adelante dentro de una sección; al cambiar de sección ya se volvía arriba a propósito.
- En claro, la parte del thumb que pasa por encima de la banda de simulación (tinte `simulated/10`) se queda en 2,83:1. Solo ocurre con la base de simulación y con el scroll arriba; el resto del thumb va sobre el lienzo.
- `h-dvh` necesita Chrome 108 o Safari 15.4 en adelante. En WebKit, Base UI no registra sus variables de desbordamiento con `inherits: false`, y cada scroll recalcula estilos del contenido.
- Lo hace la web; la API y el motor no cambian. No cambian las reglas, los umbrales ni `reglas-v1`.

### D-121 · Los estados de una sección ocupan el hueco bajo su título y centran su contenido

**Contexto.** 12/12/2026, issue #196 (punto 6 de la revisión de uso). En Escenarios, «Calculando la comparación de la campaña» medía lo que su contenido y dejaba unos 240 px vacíos debajo. `Empty` ya traía `flex-1` y `justify-center`, pero la cadena flex se rompía antes de llegar a él: en el `ScrollArea.Content` (D-120), en el envoltorio con la clave de la sección y en las dos cajas del resultado de `QueryView`, que se anidan en Escenarios y en Datos. Además, la ayuda del cálculo largo («La primera vez puede tardar…») iba alineada a la izquierda y «Detalle técnico» quedaba a la izquierda bajo un título y un texto centrados.

**Decisión.**
- **La cadena flex llega hasta el estado, sin alturas en vh:** `ScrollArea.Content` es `flex min-h-full flex-col` (el `ScrollArea` acepta `contentClassName`), y el `<main>`, el envoltorio de la sección y las dos cajas del resultado de `QueryView` son `flex flex-1 flex-col`. El estado (`StateView`, sobre `Empty`) ocupa el hueco bajo el título hasta el padding inferior del `<main>`, con su contenido centrado. El esqueleto de carga no crece.
- **Lo mismo en el panel lateral de evidencia:** su zona con scroll pasa a `flex flex-col`.
- **Los vacíos que no usaban `StateView` pasan a usarlo** (revisión del 12/12/2026): «Ningún servicio con regla tiene unidades en este periodo», en Servicios, era una `Card` propia que medía lo que su contenido y dejaba media página vacía, y «No hay ningún edificio» era un párrafo suelto. Ahora ocupan el hueco y centran su contenido como los demás.
- **El texto de ayuda del cálculo largo va centrado.** La fila «Tiempo transcurrido / 0:03» sigue con los extremos de la barra.
- **En el error, «Detalle técnico» va centrado,** y el detalle desplegado ocupa todo el ancho del contenido del estado (`CollapsibleContent` con `w-full self-stretch`), alineado a la izquierda para leerlo.

**Motivo.** La tarjeta a todo el alto es lo que ya hacía `Empty` por diseño; bastaba con no romper la cadena. Se descartó un alto mínimo calculado con `100svh` y las alturas de la cabecera y la banda, que se rompe con el `ScrollArea` y con la banda de simulación, y centrar con `:has()` desde el `<main>`, que depende de la estructura. Medido a 1600×900, en claro y en oscuro: el estado llega a 24 px del borde inferior (el `p-6` del `<main>`), su contenido queda centrado (±1 px) y no aparece scroll. En el móvil, si el estado es más alto que el hueco, mide lo que su contenido y se desplaza. Los resultados de las cinco secciones, en las dos bases, miden lo mismo que antes.

**Consecuencias.**
- El contorno de foco del contenido de `QueryView` (cuando recibe el foco desde el código) ocupa todo el hueco y no solo el resultado.
- En Resumen, «Este periodo no tiene estimación» sigue compacto, porque va seguido de la barra de cobertura.
- Lo hace la web; la API y el motor no cambian. No cambian las reglas, los umbrales ni `reglas-v1`.

### D-122 · La ventana de cálculo se elige con periodos rápidos genéricos y un calendario de rango

**Contexto.** 12/12/2026, issue #197 (punto 1 de la revisión de uso). El selector «Ventana de cálculo» solo ofrecía «Últimos 7 días» y dos campos de fecha nativos («dd/mm/aaaa», con el icono del sistema y mal en oscuro). Además dejaba elegir ventanas que la API rechaza: hoy o días futuros en `sri_real` y más de 62 días (`resolveWindow`, error 400).

**Decisión.**
- **Solo periodos rápidos genéricos**, relativos a hoy en la zona del edificio y sin tocar la API: «Últimos 7 días» (el de por defecto, sin fechas en el enlace), «Últimos 14 días», «Últimos 30 días», «Semana pasada» (de lunes a domingo) y «Mes pasado». Todos son de días completos ya cerrados. Nada de periodos de la campaña (calibración, referencia, escenarios): lo descartó el usuario.
- **El enlace guarda fechas fijas** (`desde`/`hasta`, con `hasta` sin incluir), salvo el de por defecto. Un enlace compartido enseña siempre lo mismo.
- **«Hoy» sale de la zona del edificio actual de la lista** (`current.timezone`), que ya está antes de cargar el detalle; mientras carga, la del navegador. `localDay` pasa a `format.ts` junto a `addDays`.
- **Fechas personalizadas con el Calendar de shadcn** (react-day-picker v9 y date-fns), en modo rango, en castellano (`es` de `react-day-picker/locale`, con sus etiquetas traducidas), con la semana desde el lunes y la cabecera «diciembre de 2026», que es también como se anuncia la cuadrícula del mes (Intl; el formato de date-fns dice «diciembre 2026»). El primer clic marca el principio y el segundo el final; un día anterior al principio, o un clic con el rango completo, empieza otro (`nextRange`).
- **Los días que la API rechazaría no se pueden marcar:** en `sri_real`, de hoy en adelante; mientras se elige el final, los que pasarían de 62 días. En `sri_sim` no hay tope, porque el backfill escribe también días futuros (D-93). Las reglas se repiten en funciones puras con tests (`period-presets.ts`) y «Aplicar» se desactiva con el motivo a la vista si el rango no vale.
- **Al cambiar de base** (el selector de la barra o la banda de simulación), la ventana se conserva si la API la acepta en la nueva y, si no, vuelve a la de por defecto. En la simulada se pueden marcar días futuros, y con ellos la real respondía con el error 400 (`periodForDatabase`). Un enlace pegado con una ventana que la API rechaza sigue enseñando el error: no se corrige en silencio.
- **El disparador dice el nombre del periodo rápido** cuando las fechas coinciden con uno; si no, las fechas. Así queda coherente con las otras entradas que cambian el periodo: «Ver los últimos 7 días» vuelve al de por defecto y «Ampliar a 14 días» desde la ventana por defecto se ve como «Últimos 14 días».
- **Estilo.** Los extremos del rango y el periodo rápido vigente van en el teal `--brand` (D-118), nunca en lima. El tramo intermedio es una banda `muted` con un filo `--brand` arriba y abajo, y el periodo vigente lleva una marca de verificación: ninguno va solo por el color (D-115). Hoy va subrayado y los días que no se pueden marcar, tachados y sin opacidad sobre el texto (D-114). El foco del día es un solo contorno pegado (enmienda de la D-103), por dentro, y sobre un extremo del color de su texto. El panel se ensancha (presets a la izquierda, dos meses a la derecha) y en el móvil apila los presets en dos columnas sobre un solo mes.
- **El Calendar de shadcn se instala sin sobrescribir el `button.tsx` propio**, y se corrige que no pasaba la ref al botón del día: las flechas cambiaban el día enfocado de DayPicker, pero no el foco.

**Motivo.** Los periodos de la campaña exigían un endpoint nuevo o depender de la consulta de comparación, y el usuario prefirió no tocar la API. Desactivar en el calendario lo que la API rechaza es mejor que dejarlo elegir y enseñar un error. Fechas fijas en el enlace es lo más simple y lo que promete «Copiar el enlace». Se descartaron los inputs nativos con límites (siguen viéndose distintos en cada navegador) y un calendario propio sobre Base UI (D-103: usar lo que shadcn ya trae accesible).

**Consecuencias.**
- La web suma dos dependencias, react-day-picker (v9) y date-fns, que ya admitía Base UI como opcional.
- Un periodo rápido con fechas fijas cuenta como periodo elegido: si no tiene mediciones, la vista ofrece «Ver los últimos 7 días» (D-105).
- Un periodo rápido puede caer en días sin datos (p. ej. «Mes pasado» antes de la calibración): sale la estimación solo con lo declarado, como cualquier otra ventana.
- Lo hace la web; la API y el motor no cambian. No cambian las reglas, los umbrales ni `reglas-v1`.

### D-123 · La tabla de servicios del Resumen tiene siempre el alto de 5 filas, con desplazamiento dentro y paginación

**Contexto.** 13/12/2026, issue #215 (punto 1 de la segunda revisión de uso). La tabla «Servicios evaluados con regla» enseñaba tantas filas como unidades tuviera la pestaña, así que la página cambiaba de alto al pasar de un chip a otro, y con muchas unidades crecía sin tope.

**Decisión.**
- **Alto fijo de 5 filas** para todas las pestañas (Todas, Con nivel, Desconocidas, Con datos simulados), también con la búsqueda sin resultados: el aviso «Ninguna unidad coincide» ocupa el mismo marco. Son 5 filas de 3,75 rem más la cabecera de 2,5 rem: 21,25 rem.
- **Filas de alto fijo.** Lo que no cabe en la fila se recorta (el servicio, a una línea; el lugar, a dos) y el texto entero va en el `title`. El filo entre filas es una sombra interior y no un borde: con bordes colapsados cada fila suma décimas de píxel y las 5 ya no cabían sin scroll.
- **Hasta 20 unidades por pestaña dentro del área de desplazamiento** (el `ScrollArea` de la D-120, ahora con barra horizontal opcional para pantallas estrechas), con la cabecera fija. **Con más de 20, el componente Pagination de shadcn**, con páginas de 20; el contador dice «Mostrando 21–25 de 25 unidades».
- **Pagination con botones, no con enlaces:** la web enruta por el hash y un `<a href="#">` cambiaría de sección. Anterior y Siguiente se desactivan en los extremos sin perder el foco (`focusableWhenDisabled`).
- **La página vuelve a la primera** al filtrar, buscar u ordenar. Se guarda junto con lo que la dejó, sin un efecto que la reinicie. La tabla vuelve arriba al cambiar de página, sin remontar el área, para no quitarle el foco al botón de orden.

**Motivo.** Una tabla de alto estable evita los saltos de la página al cambiar de pestaña (la queja de la revisión) y deja ver de un vistazo qué hay debajo. Con 9 unidades hoy la paginación no sale, pero un edificio con más servicios la necesitará: es configuración, no código (la tabla no sabe cuántas unidades hay).

**Consecuencias.**
- Con menos de 5 unidades la tabla deja espacio vacío debajo: es el precio de que no cambie de alto.
- La paginación mueve el alto de la tarjeta unas decenas de píxeles cuando aparece (solo con más de 20 unidades); la tabla no.
- Lo hace la web; la API y el motor no cambian.

### D-124 · La ventana de cálculo enseña el calendario solo con «Personalizado», con la cabecera del selector de cauce

**Contexto.** 13/12/2026, issue #216 (punto 2 de la segunda revisión de uso). La D-122 enseñaba siempre el calendario junto a la lista, y se veía raro: cada mes con su título y las flechas a los lados. Además desbordaba texto: «Últimos 14 días 29 nov – 12 dic» no cabía en una fila de 224 px.

**Decisión.**
- **«Personalizado» entra en la lista de periodos rápidos** y el calendario solo sale al pulsarlo. También sale al abrir la ventana si el periodo vigente no es uno de los rápidos, para verlo y corregirlo. Con el calendario abierto, la opción marcada es «Personalizado» y los periodos rápidos dejan de llevar la marca. «Personalizado» no se desmarca: para volver a la lista se elige un periodo rápido o se cierra la ventana.
- **La cabecera del calendario es la del selector de fechas de cauce:** en una sola fila, el mes anterior, los selectores de mes y año sobre el primer mes, el nombre del segundo mes centrado sobre el suyo y el mes siguiente. Debajo van los meses sin título propio (queda oculto, para quien lee la pantalla). Los selectores son el `NativeSelect` de la web, no el Select de Base UI de cauce: dan teclado y selector del móvil sin más piezas.
- **Límites** (`calendarBounds`, con tests): hacia atrás, el año anterior al de hoy y siempre el del rango marcado; hacia delante, el mes del último día que la API acepta (ayer en la real; hasta el año que viene en la simulada). Con dos meses, el primero no puede ser el último elegible. Los meses fuera de límites salen desactivados en el selector.
- **Sin desbordes:** cada periodo lleva el nombre y, debajo, sus fechas; las celdas miden 36 px con dos meses y 40 con uno, que es lo que necesita la fila de flechas y selectores (unos 271 px). A partir de 1024 px, la lista queda a la izquierda del calendario; antes, encima, en dos columnas si caben.
- **Enmienda de la D-122:** el panel solo se ensancha con «Personalizado»; antes lo hacía siempre.

**Motivo.** Lo habitual son los periodos rápidos, y una ventana corta los deja a un vistazo; el calendario es la excepción y se pide con un clic. La cabecera de cauce junta la navegación en una fila y deja los meses limpios.

**Consecuencias.**
- Fijar fechas propias cuesta un clic más que en la D-122.
- La fila de la cabecera de cada columna mide lo mismo que su mes: si se cambia el tamaño de celda, hay que revisar que la fila de selectores siga cabiendo (en el móvil, 40 px).
- Lo hace la web; la API y el motor no cambian.

### D-125 · El selector de fechas de la ventana de cálculo copia el de cauce, y la ventana abre como un menú

**Contexto.** 13/12/2026, issue #224. Tras la D-124, el usuario comparó el calendario con el selector de fechas de cauce (su `PlanCalendar`). Los días marcados se veían mal: una banda `muted` con un filo de color arriba y abajo, los extremos montados encima y los días no elegibles tachados. Además, la primera apertura era una columna estrecha y alta, con cada periodo en dos líneas.

**Decisión.**
- **El calendario pinta los días como cauce,** con el teal `--brand` de la web en lugar de su `primary` (D-118):
  - Los extremos son un cuadrado relleno, con un margen de 2 px y bordes redondeados.
  - El tramo es una banda `brand/15` continua y sin filos. En los extremos llega solo hasta la mitad, para que la banda no se corte.
  - Hoy lleva una raya debajo y los fines de semana van en gris.
  - Los días que no se pueden marcar van atenuados (opacidad 30 %) y sin puntero.
  - Botón de día y modificadores propios (`dayMark`). Las celdas llenan el mes.
- **Vista previa:** mientras falta el último día, el tramo se dibuja hasta el día bajo el ratón o el foco, antes de pulsar (`shownRange`, con tests).
- **Selectores de mes y año con el `Select` de shadcn (base-vega),** como en cauce. Su foco sigue la enmienda de la D-103: borde y `ring-1`, sin hueco.
- **Dos vistas en la ventana** (enmienda de la D-124):
  - Al abrir, un menú de 18 rem: una línea por periodo, con el nombre y sus fechas a la derecha en gris, como el atajo de un menú; debajo, un separador y «Personalizado…».
  - «Personalizado…» lleva al calendario, con «Volver», «Cancelar» y «Aplicar» (como el pie del selector de cauce). «Volver» deja el foco en «Personalizado…».
  - Un periodo vigente que no es rápido abre directamente en el calendario.
- **Solo «Últimos 7, 14 y 30 días»** (enmienda de la D-122). «Semana pasada» (de lunes a domingo) y «Mes pasado» (el mes natural) daban fechas distintas a «Últimos 7» y «Últimos 30» para casi lo mismo, y el usuario pidió quedarse con una familia. Se queda la de los últimos días, que es la del periodo por defecto y siempre llega hasta ayer; una semana o un mes naturales se eligen con «Personalizado…».
- **Enmienda de la D-114:** los días no elegibles dejan de ir tachados. Un control desactivado está exento del contraste mínimo (WCAG 1.4.3), y además lleva `aria-disabled` y no responde al puntero.
- **Enmienda de la D-115:** la banda del tramo es un tinte de la marca y no `muted` con filo. En oscuro, `brand/15` sí se separa del popover; con `muted` era donde no se veía.
- **El `Calendar` de shadcn deja de crear sus subcomponentes en línea** (Root, DayButton, Chevron…). Una función en línea es otro tipo en cada render, y React remontaba el calendario entero. Con la vista previa, el foco del mousedown provoca un render, y el clic caía en un botón ya desmontado y no marcaba el día. Cauce lo había resuelto igual con su `PlanRoot`.
- **El foco del día es un contorno de 2 px** en los 2 px que rodean el cuadrado, no un anillo interior que el extremo taparía. En un extremo se ve como un marco.

**Motivo.** El usuario tomó el selector de cauce como referencia: su banda tintada sin filos y sus extremos rellenos se leen de un vistazo, y el tachado ensuciaba la cuadrícula. El menú de una línea por periodo es la forma habitual de un selector de periodos y deja el calendario para cuando hace falta.

**Consecuencias.**
- La web suma el `Select` de base-vega; el `NativeSelect` sigue para los formularios.
- Para elegir fechas propias hace falta un clic más que en la D-122, el de «Personalizado…».
- Lo hace la web; la API y el motor no cambian.

---

### D-126 · Estrecha, la tabla de la Clasificación lleva el dominio bajo el servicio y recorta el nombre a tres líneas

**Contexto.** 14/12/2026, issue #223 (de la revisión de uso del 12/12). A 375 px, «Dominio» y «Estado» no saltaban de línea (243 px cada una) y «Servicio» se quedaba en 163 px. Los nombres oficiales, de hasta 200 caracteres, ocupaban hasta 13 líneas (filas de 262 px) y para ver el estado había que desplazar la tabla en horizontal.

**Decisión.**
- **Con menos de 48 rem de tabla, el dominio va en una línea gris bajo el nombre** y su columna se oculta. Quedan dos columnas: «Servicio», con el 60 % del ancho, y «Estado».
- **El corte lo da el ancho de la tabla, no el de la pantalla** (una consulta de contenedor, `@container/clasificacion`). Con la barra lateral, una pantalla de 800 px deja la tabla en 431 px, y con el corte de móvil (`sm`) salían tres columnas con el servicio apretado.
- **El nombre se recorta a tres líneas,** con el texto entero en el `title`, como en la tabla del Resumen (D-123).
- **El estado puede saltar de línea, pero su muestra no se separa de la etiqueta.** La nota del nivel declarado va en su propia línea, alineada con la etiqueta y sin el «·».
- **Desde 48 rem, la tabla queda como estaba:** a 1280 y 1920 px (911 y 1039 px de tabla), mismos anchos de columna y mismos altos de fila.

**Motivo.** El estado es lo que se busca al recorrer la tabla. En móvil tiene que verse sin desplazar, y el dominio ya se ve en el mosaico agrupado por filas. Se descartó desplazar la tabla en horizontal, como en el Resumen: dejaba el estado fuera de la vista, justo lo que se quería arreglar.

**Consecuencias.**
- A 375 px la tabla no se desplaza en horizontal. Las filas miden entre 80 y 116 px, frente a los 62–262 px de antes. A 800 y 1024 px también va en dos columnas.
- Lo hace la web; la API y el motor no cambian.

---

### D-127 · Una red de demo NGSI-LD: dos edificios simulados en vivo, cada uno con su sistema, publican en el mismo broker

**Contexto.** 15/12/2026, issues #248 y #249. La exportación NGSI-LD (D-49) solo se veía con `curl` y solo corría en desarrollo: el perfil `fiware` del Compose de despliegue arrancaba Orion-LD, pero no el exportador. Se quería enseñar para qué sirve: que una red de edificios con el sistema publique en un mismo idioma y que otro sistema lo lea todo. Al revisarlo salieron dos fallos del exportador: publicaba como medido lo que salía de `sri_sim` y el edificio siempre como `house`.

**Decisión.**
- **Un perfil `red` en el Compose de despliegue,** con dos edificios simulados en vivo: `sim-building-2` (Sevilla) y un piso nuevo, `sim-building-3` (Madrid), que es solo configuración.
- **Cada edificio tiene su propio sistema:** su Mosquitto, el simulador en sus protocolos nativos, la ingesta en `sri_sim` y su exportador. Todos publican en el mismo Orion-LD, como lo haría una red real, donde cada sitio tiene el suyo. Basta con un fichero por edificio en `config/ngsi-ld/red/`; el código del exportador no cambia.
- **Una semilla** (`red-seed`) rellena antes los últimos 7 días de cada edificio en `sri_sim`, para que tengan estimación del SRI desde el principio. Después, los valores llegan en vivo.
- **La vivienda no entra.** Sus datos de ahora caerían dentro del periodo de la campaña simulada de la demo (27/11–10/01) y cambiarían sus cifras reproducibles (D-101, D-117). El piso de Madrid es residencial: el sistema solo usa las ponderaciones residenciales.
- **El exportador, con `database: sri_sim`, publica todas las instalaciones como `simulated`** (#248): en esa base lo simulado lo marca la base, no el perfil. Y el edificio sale como `residential`, que vale para cualquier perfil.
- **Sin reinicio automático,** como el broker: es una demostración.

**Motivo.** Un exportador por edificio, y no uno con una lista, es como funcionaría una red de verdad, y no pide código. Cada edificio con su Mosquitto evita que los topics nativos de uno lleguen al otro (los dos perfiles podrían repetir ids de dispositivo) y que el estado del puente de un simulador marque caído al otro. Se descartó publicar solo el último valor guardado: es más sencillo, pero el visor se quedaría quieto y no se vería el recorrido entero.

**Consecuencias.**
- `docker compose --profile red up -d` deja en Orion-LD los dos edificios, sus zonas, sus equipos con el último valor y su estimación del SRI. La CI lo comprueba como lo vería un sistema externo, y comprueba también que nada llega a `sri_real`.
- La bomba de calor del edificio 2 habla HTTP y en vivo el simulador no la sirve (principio 4 de la arquitectura): en la red sale sin valores recientes. Su historia de la semilla sí cuenta para la estimación.
- Nada del núcleo cambia: el motor y el almacenamiento siguen sin leer del broker (D-48).

**Concreción (#250, 15/12/2026): el visor de la red.** Un paquete aparte, `packages/ngsi-ld-viewer`, lee la red del broker y la enseña en <http://127.0.0.1:8090> (servicio `red-visor`).
- **Es un sistema aparte:** no declara ni importa ningún paquete `@sri/*`, y un test lo comprueba. Solo hace consultas NGSI-LD por tipo, con el contexto de cada Smart Data Model en `Link`, y lee los atributos propios por su nombre corto.
- **Usa la misma imagen del proyecto por comodidad,** pero sin la configuración ni las credenciales de la base. Otra imagen solo para él serían más piezas sin ganar independencia: lo que cuenta es lo que lee.
- **La página se hace en el servidor y se recarga sola cada 10 s,** sin JavaScript en el navegador. Los textos que llegan del broker se escapan siempre.
- El exportador publica también el nombre legible del edificio (`name` de `Building`, D-108), para que el visor no tenga que enseñar el id.

### D-128 · El histórico del broker NGSI-LD con TRoE y la API temporal del propio Orion-LD, sin Mintaka

**Contexto.** 15/12/2026, issue #254. El visor de la red (D-127) solo enseñaba el último valor, porque Orion-LD guarda solo el estado actual. Para dibujar la evolución hace falta un histórico. La D-49 lo dejaba como ampliación: «API temporal con Mintaka» (PLAN §14). Al prepararlo se vio que Mintaka está archivado desde mayo de 2026 y que su tabla de compatibilidad no da por buena con Orion-LD 1.12.0 la versión que usan los tutoriales (0.6.18). Con TRoE, la 1.12.0 guarda el histórico, pero a la API temporal NGSI-LD (`/ngsi-ld/v1/temporal/entities`) contesta 501 y remite a Mintaka (lo comprobó la CI). La 1.14.0 (07/12/2026) la implementa.

**Decisión.**
- **Orion-LD 1.14.0 en el Compose de despliegue.** El perfil `fiware` de desarrollo sigue en la 1.12.0, la probada el 08/11/2026 (D-49), y sin histórico.
- **Orion-LD de los perfiles `fiware` y `red` guarda el histórico (TRoE)** en `orion-troe`, una TimescaleDB+PostGIS propia del broker (la versión de los tutoriales de FIWARE), aparte de la del SRI y sin puerto publicado. El propio Orion-LD sirve la API temporal; no hay Mintaka.
- **El visor lee la evolución solo de la API temporal NGSI-LD:** los `Device` de las últimas horas (`HISTORY_HOURS`, 6 por defecto), por su `observedAt`. Bajo cada valor dibuja una línea en escalones, porque cada valor vale hasta que llega el siguiente, que es como informan los equipos. Es un SVG hecho en el servidor y sin librerías, con el mismo eje de tiempo en toda la página. Como mucho deja cuatro vértices por columna de píxeles, para que la página no pese y un pico breve no desaparezca.
- **Si la API temporal falla, el visor lo dice y sigue con el último valor.**

**Motivo.** La API temporal es la parte del estándar que cubre el histórico. Que el visor la use mantiene la prueba de la D-127: otro sistema obtiene también la evolución sin conocer el SRI. Se descartaron tres alternativas:
- **Grafana:** su consulta SQL a las tablas de TRoE se salta el estándar y añade un servidor de paneles.
- **Que el visor acumule los valores:** el histórico se perdería al reiniciar y no demostraría nada del estándar.
- **Mintaka:** es una pieza archivada y sin versión compatible declarada.

**Consecuencias.**
- El histórico del broker empieza cuando arranca el broker: la semilla de 7 días va a `sri_sim`, no al broker, así que las líneas crecen en vivo desde ese momento.
- `orion-troe` crece sin límite mientras la red esté en marcha. Para una red real haría falta una política de retención.
- TRoE es experimental en Orion-LD. La CI comprueba en cada cambio que la API temporal devuelve varios valores de un equipo y que el visor los dibuja.
- El SRI no lee nunca de `orion-troe` ni del broker (D-48).

### D-129 · La lámpara del dormitorio se apaga a los 16 min sin movimiento, no a los 5

**Contexto.** 21/12/2026, issue #138. Antes de activar las automatizaciones del escenario 2 se revisó el log del simulacro (#136). Cubre del 06/12 al 09/12; después dejó de escribir, seguramente desde un reinicio del portátil. La regla `bedroom-no-presence-turns-lamp-off` (D-62) cortaba la lámpara 240 s después de que el sensor marcara «sin ocupación», unos 5 min tras el último movimiento. Lo hizo 39 veces en tres tardes, hasta 17 en una. En 15 de esos cortes el sensor volvió a ver movimiento antes de 2 min, así que había alguien en el dormitorio, quieto: el PIR solo ve movimiento.

Se repitió la regla sobre los datos reales del 28/11 al 20/12, con la lámpara encendida (≥ 2 W). Sobre la ventana del simulacro da los mismos 39 cortes.

| Espera de la regla | Apagado tras el último movimiento | Cortes en 23 días | Con movimiento antes de 2 min |
|---|---|---|---|
| 240 s | 5 min | 102 (4,4 al día) | 23 |
| 600 s | 11 min | 57 | 13 |
| 900 s | 16 min | 32 (1,4 al día) | 3 |
| 1200 s | 21 min | 26 | 2 |

El comentario de la regla decía que L-1a da por automático un apagado de menos de 10 min. No es así: L-1a cuenta como luz olvidada la que pasa **30 min** encendida sin nadie (`leftOnMinutes` en `config/umbrales.yaml`, PLAN §9.3). La mediana del apagado no separa los niveles: la regla mira la parte de ausencias con la luz olvidada (D-87).

**Decisión.** La regla espera **900 s** (`forSeconds: 900`): la lámpara se apaga unos 16 min después del último movimiento. El resto de la D-62 no cambia. La regla de encendido sigue igual, también de 22:30 a 7:30.

**Motivo.**
- Cada corte con alguien dentro deja la habitación a oscuras. De 22:30 a 7:30 no hay reencendido automático, y con el enchufe cortado el interruptor del cable no sirve: hay que pulsar el del enchufe. Con 16 min, esos cortes bajan de 23 a 3.
- Con 16 min, la luz se sigue apagando mucho antes de los 30 min de L-1a, así que el escenario 2 sigue dando el nivel 2 que espera `docs/escenarios.csv`. Las ausencias provocadas duran al menos 30 min (D-78).
- No toca los umbrales de las reglas (`reglas-v1`): es configuración de la automatización.

**Consecuencias.**
- La simulación de `smart_house` sigue apagando a los 5 min, que es lo que modela un detector genérico. No se cambia, para no alterar las campañas simuladas ya guardadas en `sri_sim`. La D-78 y la D-83 describen esos 5 min tal como se decidieron entonces.
- La regla de encendido no se puede probar en simulacro: solo actúa con el enchufe cortado, y el simulacro nunca corta. Se probó en real del 13/11 al 20/11, con 90 cortes y 91 reencendidos.


### D-130 · MC-3 se queda sin fase B válida en la campaña real: su cambio de nivel solo se prueba en la simulada

**Contexto.** 31/12/2026, issue #261. En el escenario 1 (12/12–25/12, D-45) el calefactor del baño de la planta 2 tenía que arrancar con su programador semanal, en la franja de 19:00 a 20:00 (`docs/escenarios.csv`, MC-3 = 1). El programador solo actuó el 13 y el 14/12. Después dejó de funcionar por un fallo del propio equipo y el calefactor volvió a encenderse a mano el resto del escenario.

Los arranques del calefactor del 12 al 25/12, agregados con las mismas funciones que usa la regla (`heatingScheduleKpis` y `equipmentRuns` sobre la potencia, con los umbrales de `config/umbrales.yaml`):

| 12/12–25/12 (14 días) | Valor |
|---|---|
| Días con arranques tras un reposo | 10 |
| Días con algún arranque dentro de la franja del programa (19:00–20:00) | 1 (2 con la tolerancia de ± 20 min de MC-3) |
| Días con arranques solo fuera de la franja | 9 (8 con la tolerancia) |
| Dispersión mediana de la hora de arranque | 192 min (el horario exige ≤ 10 min) |

La comparación con el diario (`pnpm sri compare -- --building seville-house --database sri_real`) da MC-3 = 0 en las dos semanas del escenario 1 (confianza baja la primera y alta la segunda) y el cambio 0 → 1 sin detectar.

Además, el 26/12 se fusionó por error en `main` el commit `f645ff6` (#257), que fijaba MC-3 en el nivel 1 para cualquier ventana entre el 12 y el 25/12 sin mirar los datos. Se revirtió en `3588a92` (#258, fusionado en `353edca`). Ningún resultado de la memoria sale de una versión con ese commit.

**Decisión.**
- La fase B del A-B-A real de MC-3 **queda sin datos válidos**. Lo que falló fue el equipo, no la regla: no hubo horario que detectar.
- El cambio de nivel de MC-3 **solo queda probado en la campaña simulada** (`docs/resultados/campana-simulada`): allí se detecta la subida del escenario 1 y la bajada del escenario 2, cada una en una semana.
- No se reescribe nada: el diario sigue diciendo MC-3 = 1 en el escenario 1, porque fue lo planificado, y la comparación real se publica tal como sale del motor. La memoria marca esas dos semanas de MC-3 como fase sin datos válidos y lo explica con esta evidencia agregada.

**Motivo.**
- Quitar las semanas o cambiar el diario después de ver los resultados sería ajustar la validación a los datos. Contarlas como un fallo de la regla tampoco sería justo, porque el nivel esperado nunca llegó a darse.
- La evidencia sale agregada (días y dispersión) y nunca con la hora de cada uso: los KPIs de MC-3 no muestran horarios personales (D-76, D-25). La franja del programa es un ajuste del equipo, no un horario de nadie.

**Consecuencias.**
- La validación real queda en 9 de 16 semanas acertadas. Sin las dos semanas de MC-3 sin datos válidos, en 9 de 14. MC-3 acierta las 2 de la referencia.
- La vuelta a A del escenario 2 (26/12–08/01, MC-3 = 0) sigue siendo válida para MC-3: el calefactor se enciende a mano, como en la referencia.
- Los resultados de la campaña real se recalculan con `main` en `353edca` o posterior.


### D-131 · La estimación coincide con la hoja oficial v4.6 y se fija en un test; la única diferencia es D-91

**Contexto.** 31/12/2026, issue #263. Faltaba comprobar de principio a fin que el cálculo del motor (`scoring/estimate.ts`) da lo mismo que la hoja oficial de la Comisión, v4.6 (D-36: no se versiona). Se usaron dos casos de la campaña simulada de seville-house en `sri_sim`, con los niveles declarados e inferidos de `pnpm sri estimate --json`:

- **(a)** la referencia, del 28/11 al 11/12;
- **(b)** el escenario 2, del 26/12 al 08/01.

Se introdujeron en una copia de la hoja abierta con Excel en modo de solo lectura:

- `Building Information`: residencial, España (South Europe), ponderaciones por defecto, método B y los nueve dominios presentes.
- `Calculation!I:L`: si cada servicio es aplicable y su nivel. Las dos unidades de L-1a, con niveles 0 y 2, van como nivel 0 con una cuota del 50 % de nivel 2.

Antes de comparar se comprobó que los 63 pesos de dominio, los 7 de criterio y los impactos de los 54 servicios de la hoja coinciden con `config/catalogo.json`. No hubo ninguna discrepancia.

| Caso | Motor | Hoja, no evaluables desactivados | Hoja sin tocar |
|---|---|---|---|
| (a) referencia | 11,12 % | 11,12 % | 7,97 % |
| (b) escenario 2 | 8,55 % | 8,55 % | 6,58 % |

Con los no evaluables desactivados, el total, las tres funcionalidades clave y los siete criterios coinciden: la diferencia máxima es de 2·10⁻¹⁵ puntos. La clase es «Lower than 20%» en todas las columnas.

La única diferencia es la regla de D-91: el motor deja fuera del cálculo los servicios relevantes que no tienen nivel. La hoja no tiene el estado «desconocido». Un servicio con triaje 1 (`counts_when_absent`) cuenta en su máximo aunque se marque como no aplicable, y puntúa 0. En estos casos son H-4, C-1f, C-2a, C-4, MC-9 y MC-25. Para que la hoja haga lo mismo que el motor hay que desactivarlos en `overview_of_services!K`, que equivale a usar un método propio.

**Decisión.**
- Se mantiene D-91.
- El test `packages/engine/src/scoring/estimate.sheet.test.ts` fija el caso (b) con los valores de la hoja, en dos variantes:
  - con los no evaluables fuera del cálculo, que es lo que hace el motor;
  - como en la hoja sin tocar, pasando esos seis servicios a «ausente con nivel 0». Así el motor reproduce también la cifra de la hoja oficial tal como viene.
- El test lleva las cifras de la hoja, pero no la hoja.

**Motivo.**
- Contar como 0 un servicio que el sistema no puede evaluar castigaría la estimación por una limitación de la medida, no del edificio (D-91).
- Fijar las dos variantes deja comprobado que el resto del método (impactos, ponderaciones, cuotas por unidad y ecuaciones 4 a 6) es el oficial, y deja medida la diferencia.

**Consecuencias.**
- La memoria puede decir que la estimación coincide con la hoja oficial v4.6 salvo por D-91. Debe dar las dos cifras de cada caso.
- No se ha probado el caso en que un criterio se queda sin máximo: la hoja da #DIV/0! y el motor reparte su peso entre los demás criterios. En estos dos casos los siete criterios tienen máximo.

---

## Pendiente de verificar

- **Tutor:** confirmar que el escalón «núcleo» (5 de 8 servicios reales, 3 con A-B-A, y la simulación completa) es suficiente (D-27).
- ~~**Casquillo de la lámpara del dormitorio P3** (E27 o E14) antes de comprar la bombilla Hue.~~ *08/11/2026:* resuelto. El plafón es LED integrado; se usa una lámpara de mesita con enchufe (D-51).
- ~~**Firmware del SNZB-02D:** Zigbee2MQTT avisa de que a veces deja de informar; actualizar por OTA a ≥ v2.3.0 antes de la calibración.~~ *11/11/2026:* resuelto. El sensor ya trae la v2.3.0 (8960); no hace falta OTA.
- ~~**Canal Wi-Fi de casa**, para elegir el canal Zigbee antes de emparejar.~~ *09/11/2026:* resuelto. La Wi-Fi de casa emite en el canal 11 de 2,4 GHz.
- **Cobertura de la Wi-Fi del inversor en la planta 3**, si se elige la opción del punto de acceso (D-23). *08/11/2026:* el portátil ve el AP `SUN2000-…` desde la planta 3, pero con señal débil (18 %, 2,4 GHz, canal 11, 802.11n). Falta comprobar que una conexión se mantiene estable y que Modbus responde en el puerto 6607; con esa señal, el segundo adaptador Wi-Fi debería tener antena externa. FusionSolar sigue siendo la alternativa. *09/11/2026:* resuelto (D-60). Con el portátil en la planta 3, la señal es del 77 % y Modbus responde.
- **Canal Zigbee:** en la planta 3 hay Wi-Fi de 2,4 GHz en los canales 6, 8 y 11 (este último, el del inversor). Falta ver en el router en qué canal de 2,4 GHz emite la Wi-Fi de casa. Si nada ocupa los canales 1–3, el candidato es el canal Zigbee 15; si la Wi-Fi de casa está en 1–6, el 25. *09/11/2026:* la Wi-Fi de casa está en el 11, así que el candidato es el **canal Zigbee 15**. Se confirma con el mapa de red de Zigbee2MQTT. *10/11/2026:* la red se formó en el canal 15 (D-61). Falta revisar el `linkquality` con los dispositivos emparejados.
- **Acceso a FusionSolar** de los titulares de la vivienda (D-25). *08/11/2026:* concedido, **solo para leer y exportar datos**.
  - Las credenciales nunca van al repositorio (si algún script las necesitara, irían en `.env`, que no se versiona).
  - No se cambia ningún ajuste de la planta ni del inversor.
  - Esto afecta a la opción 1 (D-23): si Modbus TCP no responde en el puerto 6607 tal como viene, activarlo sería cambiar un ajuste del inversor y habría que pedir permiso expreso a los titulares. Si no, se usan las exportaciones.
- **Equipos de la vivienda:** *08/11/2026:* confirmado que **no hay aerotermia** (D-01 sigue igual). Los conductos y el split, en modo calor, son bombas de calor aire-aire, lo que importará en el triaje de la fase 3 (generador con bomba de calor frente a otros generadores). *22/11/2026:* recogido en D-73. El `present_with` de H-2b incluye `split_ac` y `ducted_ac`, y el de H-2a es `[]`.
- **Consentimiento** de los convivientes (D-25).
- **Instalador:** buscar la empresa en la factura o la resolución de la subvención FEDER (Junta de Andalucía), o en los datos de la planta en FusionSolar.
- ~~**Números de nivel** de cada servicio contra el catálogo de Verbeke et al. (2020).~~ *17/11/2026:* resuelto. Los 54 servicios tienen en la hoja v4.6 el mismo número de niveles que en la tabla 72 (D-69).
- **Nuevas partes de la v2 sin revisar a fondo:** capa `connectors`, `applicability` y edificio simulado 2.

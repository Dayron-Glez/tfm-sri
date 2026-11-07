# Lista de compra del hardware — TFM SRI (núcleo)

Consultada el **07/11/2026**; actualizada el **08/11/2026** con el escalón «núcleo» (D-27).
Los precios son orientativos y cambian a menudo: compruébalos al comprar.

**Total aproximado: unos 100 €** (+8 € si hace falta el adaptador Wi-Fi). Objetivo: que llegue antes del **21/11/2026** (inicio de la calibración).

**Todo el montaje real está en la planta 3**, junto al receptor: oficina (split) y dormitorio con la lavadora. Por eso no hacen falta repetidores; los dos enchufes ya hacen de repetidores dentro de la planta.

---

## Resumen por tienda

| Tienda | Qué comprar ahí |
|---|---|
| **Sonoff España (oficial)** o **PcComponentes** | Todo lo de Sonoff: receptor, pack de 2 enchufes, SNZB-02D, SNZB-03P, SNZB-04P |
| **PcComponentes** | Bombilla Hue, alargador USB y adaptador Wi-Fi (si hace falta) |
| Alternativas | Domadoo, MediaMarkt, Amazon.es |

Juntar las piezas en una o dos tiendas ahorra gastos de envío.

---

## Detalle por pieza

### 1. Receptor Zigbee — Sonoff ZBDongle-E · 1 ud · ~19 €
- **Uso:** coordinador de Zigbee2MQTT, conectado al portátil de la oficina.
- **Comprar:** [Sonoff España (oficial)](https://sonoff.tech/es-es/products/sonoff-zigbee-3-0-usb-dongle-plus-zbdongle-e) · [Domadoo](https://www.domadoo.fr/en/zigbee-dongle/6315-sonoff-zbdongle-e-zigbee-30-usb-dongle-external-antenna-20dbm-v2-6920075777659.html)
- **Ojo:** es la versión **E** (chip Silicon Labs EFR32MG21). No confundir con el ZBDongle-**P** ni con el «Dongle Plus MG24». Con la E, Zigbee2MQTT usa el adaptador `ember`.

### 2. Alargador USB 2.0 macho-hembra de 1 m · 1 ud · ~2 €
- **Uso:** alejar el receptor del portátil (los puertos USB 3 generan interferencias en 2,4 GHz).
- **Comprar:** [Nanocable USB 2.0 1 m (PcComponentes)](https://www.pccomponentes.com/opiniones/nanocable-cable-prolongador-usb-2-0-tipo-a-macho-hembra-1m-negro)
- **Ojo:** que sea **USB 2.0**, no 3.0.

### 3. Enchufes con medición — Sonoff S60ZBTPF · **pack de 2** · ~28 €
- **Uso:** **split de la oficina** (MC-3 y DE-2: cada arranque y parada se ve en la potencia) y **lavadora** del dormitorio P3 (E-4: su consumo se separa del total de la casa).
- **Comprar:** [PcComponentes (packs de 2)](https://www.pccomponentes.com/brands/sonoff/enchufes-inteligentes) · [Sonoff España](https://sonoff.tech/es-es/products/sonoff-iplug-zigbee-smart-plug-s60-series) · [MediaMarkt](https://www.mediamarkt.es/es/product/_enchufe-inteligente-sonoff-s60zbtpf-iplug-zigbee-monitoreo-de-energia-control-por-voz-blanco-1624138.html)
- **Compatibilidad:** [página en Zigbee2MQTT](https://www.zigbee2mqtt.io/devices/S60ZBTPF.html): potencia, energía, tensión, corriente y protección de sobrecarga.
- **Ojo:** modelo exacto **S60ZBTPF** (TPF = enchufe tipo F, el de España). 16 A y 4000 W máx., suficiente para el split.

### 4. Movimiento — Sonoff SNZB-03P · 1 ud · ~10 €
- **Uso:** dormitorio P3 (L-1a: presencia + estado de la bombilla).
- **Comprar:** buscar «SNZB-03P» en Sonoff España, PcComponentes o Amazon.es.
- **Compatibilidad:** [página en Zigbee2MQTT](https://www.zigbee2mqtt.io/devices/SNZB-03P.html): `occupancy`, `motion_timeout` configurable (5–60 s) y `no_occupancy_since`.
- **Ojo:** es el **SNZB-03P**, no el SNZB-03 antiguo.

### 5. Bombilla Zigbee regulable — Philips Hue White · 1 ud · ~20 €
- **Uso:** dormitorio P3. Actuador de L-1a: en el escenario B, una automatización la apaga sola tras la ausencia.
- **Comprar:** [Hue White A60 E27 (PcComponentes)](https://www.pccomponentes.com/philips-hue-white-bombilla-led-inteligente-a60-e27-95w-luz-blanca-calida) · [Philips Hue España](https://www.philips-hue.com/es-es/p/hue-white-bombilla-inteligente-a60-e27-810/8720169363700)
- **Ojo, casquillo:** mira antes la lámpara. Si es **E14** (rosca fina), compra la Hue White E14 (vela).
- **No hace falta el Hue Bridge:** Zigbee2MQTT controla las bombillas Hue directamente.
- **No compres IKEA:** IKEA ha sustituido TRÅDFRI (Zigbee) por **KAJPLATS** (Matter/Thread). Su modo Zigbee no es oficial y puede desaparecer con una actualización ([IKEA](https://www.ikea.com/se/en/customer-service/knowledge/articles/4f0c43e1-f6ba-47e2-9001-f7b384b88a85.html), [Zigbee2MQTT](https://www.zigbee2mqtt.io/devices/KAJPLATS_WS.html)).
- El interruptor de la pared debe quedar **siempre encendido**.

### 6. Contacto de ventana — Sonoff SNZB-04P · 1 ud · ~10 €
- **Uso:** ventana de la oficina (DE-2: ventana + potencia del split en la misma estancia).
- **Comprar:** [Sonoff España](https://sonoff.tech/es-es/products/sonoff-zigbee-door-window-sensor-snzb-04p) · [Domadoo](https://www.domadoo.fr/es/productos-de-domotica/7058-sonoff-sensor-zigbee-30-para-puertas-y-ventanas-snzb-04p.html) · [MediaMarkt](https://www.mediamarkt.es/eu/product/_sensor-de-puerta-sonoff-snzb-04p-sensor-de-ventana-alerta-de-manipulacion-blanco-1624135.html)
- **Compatibilidad:** [página en Zigbee2MQTT](https://www.zigbee2mqtt.io/devices/SNZB-04P.html). `contact: true` = cerrada.
- **Ojo:** es el **SNZB-04P**, no el SNZB-04PR1 ni el SNZB-04PR2. El imán debe quedar a menos de 20 mm con la ventana cerrada.

### 7. Temperatura y humedad — Sonoff SNZB-02D · 1 ud · ~13 €
- **Uso:** oficina. Contexto térmico de MC-3 (qué hace la temperatura cuando arranca el split) y de DE-2.
- **Comprar:** [Sonoff España](https://sonoff.tech/es-es/products/sonoff-snzb-02d-zigbee-lcd-smart-temperature-humidity-sensor) · [Domadoo](https://www.domadoo.fr/es/productos-de-domotica/6614-sonoff-sensor-zigbee-30-de-temperatura-y-humedad-con-pantalla-snzb-02d-compatible-con-zigbee2mqtt-6920075740004.html) · [MediaMarkt](https://www.mediamarkt.es/eu/product/_sensor-de-temperatura-sonoff-snzb-02d-sensor-de-humedad-pantalla-lcd-cobertura-de-hasta-120-m-blanco-1624132.html)
- **Compatibilidad:** [página en Zigbee2MQTT](https://www.zigbee2mqtt.io/devices/SNZB-02D.html). Pila CR2450.
- **Ojo:** Zigbee2MQTT avisa de que a veces **deja de informar** y de que el firmware **v2.3.0** lo mejora. Hay que actualizarlo por OTA antes de la calibración.

### 8. Adaptador Wi-Fi USB — TP-Link TL-WN725N · 1 ud · ~8 € · *condicional*
- **Uso:** segunda conexión Wi-Fi del portátil para leer el inversor por su propio punto de acceso (D-23).
- **Comprar:** PcComponentes o Amazon.es («TL-WN725N») · [ficha del fabricante](https://www.tp-link.com/mx/products/details/tl-wn725n.html) (compatible con Windows 11).
- **Antes de comprarlo:** comprueba con el móvil en la oficina si aparece la red `SUN2000-…` con buena señal. Si no llega, no sirve y se usan las exportaciones de FusionSolar.

### 9. Exterior y luz natural — Open-Meteo · sin compra · 0 €
- **Uso:** temperatura exterior y radiación solar con el adaptador `http-poll`.
- **Fuente:** [Open-Meteo](https://open-meteo.com/), API gratuita y sin clave.

---

## Resumen de cantidades

| Pieza | Cant. | Aprox. |
|---|---|---|
| Sonoff ZBDongle-E | 1 | 19 € |
| Alargador USB 2.0 1 m | 1 | 2 € |
| Sonoff S60ZBTPF (pack de 2) | 2 | 28 € |
| Sonoff SNZB-03P | 1 | 10 € |
| Philips Hue White (E27 o E14) | 1 | 20 € |
| Sonoff SNZB-04P | 1 | 10 € |
| Sonoff SNZB-02D | 1 | 13 € |
| **Total** | | **~102 €** |
| TP-Link TL-WN725N (condicional) | 1 | 8 € |

## Al recibirlo (fase 6)

1. Elegir el canal Zigbee lejos del canal Wi-Fi de casa **antes** de emparejar nada.
2. Emparejar primero los 2 enchufes y la bombilla, ya colocados en su sitio; después, los sensores de pilas **en su ubicación final**.
3. Actualizar por OTA el SNZB-02D (firmware ≥ v2.3.0).
4. Revisar el mapa de red y el `linkquality` en Zigbee2MQTT.

---

## Ampliación futura: planta baja (no se compra ahora)

Si sobra presupuesto o el tutor lo pide, esto añade V-1a y H-1a reales y L-2 con iluminancia (unos 120 € más):

| Pieza | Cant. | Uso |
|---|---|---|
| HEIMAN **HS3AQ-EFA** ([Domadoo](https://www.domadoo.fr/es/dispositivos/5882-heiman-sensor-zigbee-de-calidad-del-aire-co2-temperatura-humedad.html), [Z2M](https://www.zigbee2mqtt.io/devices/HS3AQ.html)) | 1 | CO₂, temperatura y humedad del salón (V-1a). **No** el HS3AQ a secas ni el HS3AQ-M. Calibrar su temperatura contra otro sensor. |
| Aqara P1 RTCGQ14LM ([Domadoo](https://www.domadoo.fr/es/dispositivos/6138-aqara-sensor-de-movimiento-y-luz-zigbee-30-p1-rtcgq14lm-6970504215979.html), [Z2M](https://www.zigbee2mqtt.io/devices/RTCGQ14LM.html)) | 1 | Presencia e iluminancia del salón (V-1a, L-2) |
| Sonoff SNZB-02D | 1 | Cocina (H-1a: mismo equipo de conductos que el salón) |
| Sonoff S60ZBTPF | 2 | Repetidores en P2 y PB |

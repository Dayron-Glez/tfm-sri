# Hardware del TFM SRI (escalón «núcleo»)

**Comprado el 08/11/2026 en Amazon.es: 120,95 €**, en dos pedidos, con entrega entre el 9 y el 13/11 (antes de la calibración del 21/11). Escalón «núcleo» de D-27 con el cambio de la luz del dormitorio de D-51.

**Todo el montaje real está en la planta 3**, junto al receptor: oficina (split, ventana, temperatura) y dormitorio (lavadora, lámpara, presencia). No hacen falta repetidores: los tres enchufes ya lo son dentro de la planta.

---

## Lo comprado

| # | Pieza | Cant. | Precio | Llega | Uso |
|---|---|---|---|---|---|
| 1 | Sonoff **ZBDongle-E** (EFR32MG21, vendido y enviado por Amazon) | 1 | 21,99 € | 09/11 | Coordinador de Zigbee2MQTT (`adapter: ember`) |
| 2 | Alargador RAVIAD **USB 2.0**, macho-hembra, 1 m | 1 | 5,99 € | 10/11 | Alejar el receptor del portátil (los puertos USB 3 interfieren en 2,4 GHz) |
| 3 | Sonoff **S60ZBTPF** (Zigbee, tipo F/E, con medición) | 3 | 35,97 € | 09/11 | Split de la oficina (MC-3, DE-2), lavadora (E-4) y lámpara del dormitorio (L-1a) |
| 4 | Sonoff **SNZB-03P** (presencia) | 1 | 9,45 € | 09/11 | Dormitorio P3 (L-1a) |
| 5 | Sonoff **SNZB-04P** (contacto de ventana) | 1 | 9,99 € | 09/11 | Ventana de la oficina (DE-2) |
| 6 | Sonoff **SNZB-02D** (temperatura y humedad) | 1 | 12,09 € | 13/11 | Oficina (MC-3, DE-2) |
| 7 | Lámpara de mesita BRILONER (E27, máx. 10 W, interruptor en el cable) | 1 | 14,69 € | 09/11 | La luz que evalúa L-1a (D-51) |
| 8 | Bombillas BRILONER LED de filamento E27 A60, **5 W**, 1055 lm (pack de 2) | 1 | 10,78 € | 09/11 | Para la lámpara; la otra, de repuesto |
| | **Total** | | **120,95 €** | | |

Exterior y radiación solar: [Open-Meteo](https://open-meteo.com/), sin compra (adaptador `http-poll`).

### Por qué estas variantes

- **ZBDongle-E**, no el ZBDongle-P (otro chip y otro adaptador en Zigbee2MQTT) ni el Dongle Plus MG24.
- **Alargador USB 2.0**, no 3.0.
- **S60ZBTPF**: «ZB» = Zigbee (el S60TPF es Wi-Fi) y «TPF» = enchufe tipo F, el de España. Hasta 16 A, suficiente para el split y la lavadora.
- **SNZB-03P** y **SNZB-04P**, no el SNZB-03PR2 ni los SNZB-04PR1/PR2: son los modelos con mapa en `config/mapas/z2m/`.
- **Lámpara con enchufe en vez de bombilla Hue** (D-51): el plafón del dormitorio es LED integrado y se enciende desde dos interruptores; no se toca la instalación eléctrica.
- **Bombilla de 5 W**: con menos, el enchufe distingue mal encendido y apagado; con más de 10 W se supera el máximo de la lámpara (ojo: «100 W» en una LED es el equivalente en luz, no el consumo).

## Pendiente de comprar

**Adaptador Wi-Fi USB** (D-60). El 09/11/2026 se hizo la prueba con la tarjeta del propio portátil: desde la planta 3, la señal del inversor es del 77 % y Modbus responde en el puerto 6607 tal como viene.
- **Para qué hace falta:** para que el portátil siga en la Wi-Fi de casa (internet y Open-Meteo) mientras su tarjeta está conectada al inversor. No hay forma de llevar un cable de red al router.
- **Modelo:** **TP-Link TL-WN722N** (antena externa de 4 dBi). Con estas señales también vale uno sin antena, como el TL-WN725N. Basta con que sea de 2,4 GHz.
- **Controlador:** en Windows 11, el de Windows 10 x64 de TP-Link para su versión de hardware (V3 o V4, en la etiqueta).

## Al recibirlo (fase 6)

1. Comprobar en casa que la clavija del split llega al enchufe y que el S60ZBTPF cabe detrás de la lavadora.
2. Elegir el canal Zigbee lejos del canal Wi-Fi de casa **antes** de emparejar nada. La Wi-Fi de casa está en el canal 11, así que el candidato es el **15** (D-60).
3. Emparejar primero los **3 enchufes**, ya colocados en su sitio; después, los sensores de pilas **en su ubicación final**. Usar los `friendly_name` del perfil (`oficina_split`, `lavadora`, `dormitorio_p3_luz`, `oficina_temp`, `oficina_ventana`, `dormitorio_p3_presencia`).
4. Actualizar por OTA el SNZB-02D (firmware ≥ v2.3.0): Zigbee2MQTT avisa de que a veces deja de informar.
5. Revisar el mapa de red y el `linkquality` en Zigbee2MQTT.
6. **Los enchufes del split y de la lavadora no se apagan nunca**: solo miden. El único que apaga una automatización, y solo en el escenario 2, es el de la lámpara.

---

## Ampliación futura: planta baja (no se compra)

La planta baja sigue **virtual** (D-27, D-28). Precios revisados el 08/11/2026:

| Pieza | Cant. | Uso | Precio |
|---|---|---|---|
| HEIMAN **HS3AQ-EFA** ([Domadoo](https://www.domadoo.fr/es/dispositivos/5882-heiman-sensor-zigbee-de-calidad-del-aire-co2-temperatura-humedad.html), [Z2M](https://www.zigbee2mqtt.io/devices/HS3AQ.html)) | 1 | CO₂, temperatura y humedad del salón (V-1a, H-1a). **No** el HS3AQ a secas (sin Zigbee) ni el HS3AQ-M (partículas). **No está en Amazon.es**: allí solo hay detectores de humo y de CO (monóxido), que no sirven | 45–51 € + envío |
| Aqara P1 RTCGQ14LM (Amazon.es; [Z2M](https://www.zigbee2mqtt.io/devices/RTCGQ14LM.html)) | 1 | Presencia e iluminancia del salón (V-1a, L-2) | 22,99 € |
| Sonoff SNZB-02D | 1 | Cocina (H-1a: mismo equipo de conductos que el salón) | 12,09 € |
| Sonoff S60ZBTPF | 2 | Repetidores en P2 y PB | 23,98 € |
| **Total** | | | **~105–110 € + envío** |

Pasar de virtual a real es solo configuración (D-28), pero cada sensor necesita su semana de calibración y la temperatura del HEIMAN hay que ajustarla contra la del SNZB-02D de la cocina (24 h juntos).

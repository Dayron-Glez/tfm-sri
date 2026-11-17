# Catálogo SRI método B: estado de la extracción (08/11/2026, completado el 17/11/2026)

Nota de traspaso para Claude Code. Léela antes de tocar `config/catalogo.json`, `scoring` o cualquier ponderación.

> **[Repositorio] 17/11/2026: catálogo completo.** Con la hoja oficial v4.6 se cargan los códigos, los impactos, el triaje, las ponderaciones de Europa del Sur residencial y las clases (D-69, `scripts/extraer_hoja_sri.py`). Lo que sigue en las secciones 1 a 6 es la nota original; el estado actual está en la sección 7.

> Copia versionada de la nota del autor (`catalogo-sri-estado.md`, 08/11/2026), con dos precisiones del repositorio marcadas como **[Repositorio]**: el plazo del 13/11 para los dominios que faltan (D-34) y los campos propios del TFM en la estructura (D-35).

## 1. Regla principal

**Ningún número del SRI se inventa ni se deduce.** Los códigos de servicio, las puntuaciones de impacto por nivel, las ponderaciones y la escala de clases salen solo de la fuente oficial. Si un dato no está en la fuente, el valor es `null` y en `notes` va "NO ENCONTRADO". El motor tiene que funcionar con esos `null` (servicio "sin puntuación oficial") y no rellenarlos con valores por defecto.

## 2. Fuentes

| Fuente | Estado | Ubicación |
|---|---|---|
| Verbeke, S. et al. (2020). *Final report on the technical support to the development of a smart readiness indicator for buildings*. Comisión Europea, DG ENER. DOI 10.2833/41100 | Disponible y leído | `OneDrive\TFM carpeta compartida\Normativas\2_Europa\2.2_SRI_documentacion_oficial\MJ0320335ENN.en__2_.pdf` (487 pp.; página impresa = página del PDF − 54) |
| Hoja de cálculo oficial (paquete de evaluación del SRI de la UE: hoja + guía práctica) | **Solicitada el 08/11/2026** mediante el formulario EUSurvey de la Comisión (https://ec.europa.eu/eusurvey/runner/SRI-assessment-package). Pendiente de recibir | Cuando llegue: misma carpeta `2.2_SRI_documentacion_oficial` |

Prioridad: si el informe y la hoja no coinciden, manda la hoja y se documenta la diferencia.

**Licencia:** antes de publicar en GitHub un `catalogo.json` con datos de la hoja (repo `tfm-sri`), revisar los *Terms and Conditions for using the SRI assessment package*. Pueden limitar la redistribución.

## 3. Qué da el informe de 2020 y qué no

| Dato | ¿En el informe? | Dónde |
|---|---|---|
| Nombres de los servicios y textos de los niveles (en inglés) | Sí | Anexo F, tabla 72, pp. 399-409. Columnas de nivel 0 a 4 |
| Códigos de servicio (H-1a, MC-3…) | **No** | La tabla 72 no los incluye. El apdo. 1.3.4.1 (p. 122) cita códigos antiguos (Heating-1a…) solo como registro de cambios, sin decir a qué servicio corresponde cada uno |
| Puntuaciones de impacto por nivel (7 criterios) | **No** | El informe dice que existen, pero no las publica |
| Ámbito residencial / no residencial por servicio | **No** | — |
| Ponderaciones de dominio por zona climática | **No** (solo el método) | Método en pp. 108-113. La única matriz que aparece es un ejemplo en imagen (tabla 7, no residencial, Europa occidental) |
| Escala de clases del SRI | **No encontrada** | — |
| Procedimiento de cálculo y fórmulas | Sí, completo | Apdo. 1.3.6, pp. 128-131 |
| Triaje (servicios no aplicables) | Sí | Apdos. 1.3.5 y 5.4, pp. 125-127 |

~~**Discrepancia que hay que verificar:** el informe habla de 54 servicios, pero la tabla 72 tiene 53 filas.~~ **[Repositorio]** *13/11/2026:* resuelta. La tabla 72 tiene 54 filas: «Storage of (locally generated) electricity» es una fila propia en la p. 406, con la celda de dominio vacía.

**Códigos del PLAN.md:** los códigos que usa el plan (H-1a, MC-3, V-1a, L-1a, L-2, DE-2, E-3, E-4) están **pendientes de confirmar con la hoja oficial**. Mientras tanto, las reglas pueden seguir usándolos como identificadores internos, pero el catálogo no los da por oficiales.

## 4. Lo extraído hasta ahora

- `sri_metodoB_01_calefaccion.json`: dominio de calefacción, 10 servicios. Tabla 72, pp. 399-401, revisada contra las páginas del PDF. Textos oficiales en inglés y traducción propia al castellano. `code`, `impacts` y `applies_to` van a `null` con "NO ENCONTRADO".
- Resto de dominios: **en espera de la hoja**, para no extraerlos dos veces.
- **[Repositorio]** *13/11/2026:* cumplido el plazo de D-34 sin la hoja, los 8 dominios restantes (44 servicios) se extraen de la tabla 72, pp. 401-409, directamente a `config/catalogo.json`, con el mismo criterio: textos de nivel en inglés tal como vienen (corrigiendo solo erratas evidentes, anotadas en `notes`), traducción propia y `code`, `impacts` y `applies_to` a `null` con «NO ENCONTRADO». El bloque `tfm` de cada servicio es un borrador (`reviewed: false`). Total: 54 servicios.
- **[Repositorio]** Plazo (D-34, confirmado por el autor el 08/11/2026): si la hoja no ha llegado el **13/11/2026**, los 8 dominios se extraen de la tabla 72 y se contrastan con la hoja cuando llegue. La fase 1 sigue abierta hasta tener el catálogo completo (D-50).
- **[Repositorio]** El dominio de calefacción de `config/catalogo.json` coincide con `sri_metodoB_01_calefaccion.json` (comprobado el 08/11/2026: nombres, niveles, textos e impactos idénticos).

Recuento de filas de la tabla 72 por dominio, **verificado el 13/11/2026**: calefacción 10, ACS 5, refrigeración 10, ventilación 6, iluminación 2, envolvente dinámica 3, electricidad 7, recarga de VE 3, monitorización y control 8. Total, 54.

Estructura JSON acordada para el catálogo:

```
{ source{documents,version,notes}, criteria[], domains[],
  services[{code,domain,name_en,name_es,max_level,applies_to,
            levels[{level,description_en,description_es,impacts{7 criterios}}],source,notes}],
  weightings{climate_zone:"south_europe",building_type:"residential",domain_weights,criterion_weights,key_functionality_weights,source},
  sri_classes[], calculation{steps,triage,source} }
```

**[Repositorio]** El repositorio añade a cada servicio tres campos propios del TFM, que no son de la fuente oficial (D-35, D-16): `id` (identificador interno estable, el que usan reglas, perfiles y escenarios), `id_origin` (`plan` para los códigos del PLAN sin verificar, como H-1a; `orden_tabla72` para el resto, como `heating-03`) y el bloque `tfm` (clase I/P/D/N, nivel máximo detectable por datos y `reviewed`). Mientras no estén cargadas, `domain_weights` y `sri_classes` valen `null`.

Identificadores de los criterios: `energy_efficiency`, `maintenance_fault_prediction`, `comfort`, `convenience`, `health_wellbeing_accessibility`, `information_to_occupants`, `energy_flexibility_storage`.

## 5. Cálculo oficial según el informe (apdo. 1.3.6, pp. 128-131)

Notación: d = dominio, ic = criterio de impacto, S_i,d = servicio i del dominio d, FL = nivel de funcionalidad.

1. **Triaje:** se omiten los servicios no relevantes para el edificio (p. 128).
2. **Nivel de cada servicio relevante:** por inspección o documentación. En el TFM, por inferencia.
3. **Puntuación del dominio por criterio**, ec. (2): `I(d,ic) = Σ_i I_ic(FL(S_i,d))`. Si un servicio tiene niveles distintos en distintas partes del edificio, se puede usar una media ponderada (p. 129).
4. **Máximo del dominio**, ec. (3): `Imax(d,ic) = Σ_i I_ic(FLmax(S_i,d))`, donde FLmax es el nivel más alto del catálogo. Solo cuentan los servicios que han pasado el triaje.
5. **Puntuación por criterio**, ec. (4): `SR_ic = Σ_d W_d,ic·I(d,ic) / Σ_d W_d,ic·Imax(d,ic) × 100`, donde W_d,ic es el peso del dominio d en el criterio ic. Para cada criterio, los pesos suman 100 %.
6. **Puntuación por funcionalidad clave**, ec. (5): `SR_c = Σ_ic W_c(ic)·SR_ic`. Cada criterio pertenece a una sola funcionalidad clave, y dentro de ella todos pesan igual (p. 130):
   - Rendimiento energético y funcionamiento: energy_efficiency, maintenance_fault_prediction.
   - Respuesta a las necesidades de los ocupantes: comfort, convenience, information_to_occupants, health_wellbeing_accessibility.
   - Flexibilidad energética: energy_flexibility_storage.
7. **SRI total**, ec. (6): `SR = Σ_c (1/3)·SR_c`, la media de las tres funcionalidades clave.
8. **Opcional, puntuación de un dominio en un criterio**, ec. (7): `SR_d,ic = I(d,ic)/Imax(d,ic) × 100`.

Dentro de cada dominio, todos los servicios pesan igual (p. 108).

**Triaje frente a nivel 0** (pp. 125-127 y recuadro de la p. 24 del resumen):
- Servicio no presente y no relevante: no se puntúa y su máximo sale de Imax. Así no penaliza.
- Servicios mutuamente excluyentes (ejemplo de la fuente: calefacción urbana, por combustión y bomba de calor): se excluye el que no está.
- Servicios ausentes pero deseables desde el punto de vista político («smart possible»): **se incluyen** en la evaluación. Las directrices las define cada organismo de aplicación según la zona climática, el tipo de edificio y la normativa local.
- El nivel 0 es el «as non-smart default» (cabecera de la tabla 72): un servicio presente sin funciones inteligentes se puntúa con el nivel 0 y su máximo sí cuenta.

**Ponderación de dominios: método híbrido** (pp. 110-113):
- Para energy_efficiency, maintenance_fault_prediction y energy_flexibility_storage, los pesos salen del balance energético de la zona climática (calefacción, refrigeración, ACS, ventilación, iluminación y electricidad). Monitorización y control y envolvente dinámica llevan un peso fijo; el informe da como ejemplo 20 % y 5 %, y el 75 % restante se reparte según el balance.
- Para comfort, convenience, information_to_occupants y health_wellbeing_accessibility se usa peso igual entre los dominios que influyen en cada criterio. Los que no influyen pesan 0; por ejemplo, salud y bienestar solo depende de ventilación, iluminación y envolvente dinámica.
- Hay 5 zonas climáticas. **España pertenece a Europa del Sur** (p. 111). Las ponderaciones distinguen entre edificio residencial y no residencial.
- Los **valores numéricos** para Europa del Sur residencial **no están en el informe**: hay que tomarlos de la hoja.

## 6. Próximos pasos

1. Recibir la hoja y guardarla en `2.2_SRI_documentacion_oficial`.
2. Extraerla celda a celda con código (openpyxl), citando hoja y rango para cada dato: códigos, impactos por nivel, ponderaciones de Europa del Sur residencial y clases.
3. Contrastar los textos de nivel con la tabla 72 y documentar las diferencias.
4. Contrastar con la hoja los 54 servicios ya extraídos de la tabla 72 (nombres y textos de nivel) y documentar las diferencias.
5. Revisar la licencia antes de subir `catalogo.json` al repositorio.
6. Hasta entonces, `scoring` debe aceptar impactos y pesos a `null` y documentar la versión simplificada (nivel / nivel máximo, §9.4 del PLAN) como provisional.

## 7. [Repositorio] Contraste con la hoja v4.6 (17/11/2026)

Fuente: `SRI3_calculation-sheet_v4.6.xlsx` (22/09/2026), biblioteca pública del grupo Smart Readiness Indicator en CIRCABC. El `.xlsx` no se versiona (D-36). Se carga con `scripts/extraer_hoja_sri.py`, que cita hoja y rango en cada servicio.

| Dato | Dónde está en la hoja | En el catálogo |
|---|---|---|
| Códigos de los 54 servicios del método B | `overview_of_services`, columna B (filas 4-57, columna K = 1) | `id` de cada servicio (sustituye a `code` e `id_origin`) |
| Impactos por nivel y criterio | Hojas de dominio, columnas E:K; U:AA en H-1c y DHW-1b, que tienen bloque propio del método B | `levels[].impacts` |
| Triaje | `overview_of_services`, columna N | `counts_when_absent` (21 servicios) |
| Precondiciones | `overview_of_services`, columna M | Al final de `notes` |
| Ponderaciones de dominio, Europa del Sur, residencial | `Weightings!V33:AB41` | `weightings.domain_weights` |
| Ponderaciones de criterio | `Weightings!V46:AB46` | `weightings.criterion_weights` |
| Clases del SRI | Fórmula de `Results!J8` | `sri_classes` |
| Residencial o no residencial por servicio | No está | Se quita `applies_to` |

**Orden y correspondencia.** La tabla 72 y `overview_of_services` siguen el mismo orden. El extractor comprueba en cada pareja el dominio, el nombre y el número de niveles: coinciden los 54. Los 8 códigos del plan (H-1a, MC-3, V-1a, L-1a, L-2, DE-2, E-3, E-4) son los oficiales.

**Diferencias de texto** (se conservan los textos de la tabla 72):
- Erratas de la hoja, que ya estaban en la tabla 72 y se habían corregido: «supplymentary» (DHW-1d), «simultanieus» (C-1f nivel 1), «authorizition» (EV-17 nivel 2) y «currenthistorical» (MC-28 nivel 2).
- Errata solo de la hoja: «10-50% **or** parking spaces» (EV-15 nivel 3); la tabla 72 dice «of».
- Formato: saltos de línea dentro de V-2d, V-3 y L-2, y mayúsculas iniciales distintas en H-3 y E-12. Sin cambio de contenido.

**Lo que cambia respecto al informe:**
- Hay impactos **negativos**: EV-16 nivel 0 (−2 en flexibilidad) y MC-29 nivel 1 (−1 mantenimiento, −2 confort, −2 información).
- Salud y bienestar tiene peso en calefacción, refrigeración y monitorización y control, además de ventilación, iluminación y envolvente (sección 5). Manda la hoja.
- Los pesos de criterio de la hoja (1/6, 1/3 y 1/12) confirman la regla del informe: 1/3 por funcionalidad clave, a partes iguales dentro.

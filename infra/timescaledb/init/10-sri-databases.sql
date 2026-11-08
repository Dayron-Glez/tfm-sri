-- Bases de datos del SRI (D-11): sri_real (vivienda, con sus instalaciones
-- virtuales) y sri_sim (backfills y edificios simulados). Mismo servidor,
-- datos separados, para que un backfill nunca pueda mezclarse con la campaña.
--
-- Lo ejecuta el entrypoint de Postgres una sola vez, cuando el volumen
-- timescaledb-data está vacío, conectado a la base `postgres` como
-- POSTGRES_USER. Antes se ejecuta 000_install_timescaledb.sh de la imagen, que
-- crea la extensión timescaledb en `postgres` y en `template1`.
--
-- El esquema (points, measurements, raw_messages) no va aquí: llega en la
-- fase 2 con el collector.

-- La extensión se crea explícitamente en cada base en vez de confiar en que
-- se herede de template1: así no dependemos de un detalle interno de la imagen.
-- Sin protección IF NOT EXISTS para las bases: el script nunca se repite.
-- \connect es una orden de psql (quien ejecuta este fichero), no SQL estándar.

CREATE DATABASE sri_real;
CREATE DATABASE sri_sim;

\connect sri_real
CREATE EXTENSION IF NOT EXISTS timescaledb;

\connect sri_sim
CREATE EXTENSION IF NOT EXISTS timescaledb;

-- Esquema de las series (PLAN.md §8.5, D-11, D-12, D-28). Se aplica igual en
-- sri_real y en sri_sim. Nunca se edita una migración ya aplicada: los
-- cambios van en una migración nueva.

-- Un punto es una serie: instalación + métrica + origen. `origin` forma parte
-- de la clave, así que pasar una instalación de virtual a real crea un punto
-- nuevo y el histórico no se mezcla (D-28).
CREATE TABLE points (
  id                serial PRIMARY KEY,
  building          text NOT NULL,
  zone              text NOT NULL,
  installation      text NOT NULL,
  installation_type text NOT NULL,
  metric            text NOT NULL,
  unit              text NOT NULL,
  origin            text NOT NULL CHECK (origin IN ('measured', 'simulated')),
  created_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (building, zone, installation, metric, origin)
);

-- Una medida por punto e instante: si llega repetida, se ignora y la primera
-- no se sobrescribe nunca (no se reescribe el pasado).
CREATE TABLE measurements (
  ts       timestamptz NOT NULL,
  point_id integer NOT NULL REFERENCES points (id),
  value    double precision NOT NULL,
  quality  text NOT NULL DEFAULT 'ok' CHECK (quality IN ('ok', 'suspect')),
  PRIMARY KEY (point_id, ts)
);
SELECT create_hypertable('measurements', by_range('ts', INTERVAL '7 days'));

-- Mensajes tal como llegaron, para reprocesarlos si un mapa estaba mal (D-12).
CREATE TABLE raw_messages (
  received_at timestamptz NOT NULL,
  connector   text NOT NULL,
  source      text NOT NULL,
  payload     jsonb NOT NULL
);
SELECT create_hypertable('raw_messages', by_range('received_at', INTERVAL '1 day'));
CREATE INDEX raw_messages_source_idx ON raw_messages (source, received_at DESC);

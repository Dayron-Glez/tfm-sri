-- Cambios de estado de las fuentes sondeadas (D-70): cuándo una instalación
-- deja de leerse y por qué (falta su red, no responde el equipo o no se sabe),
-- y cuándo vuelve a leerse. El informe de huecos lo usa para separar los
-- cortes ajenos al sistema de los propios. Solo se guardan los cambios.
CREATE TABLE source_states (
  ts           timestamptz NOT NULL,
  building     text NOT NULL,
  installation text NOT NULL,
  connector    text NOT NULL,
  state        text NOT NULL CHECK (state IN ('reading', 'network-down', 'device-down', 'unknown-down'))
);
CREATE INDEX source_states_installation_idx ON source_states (building, installation, ts);

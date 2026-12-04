-- database/migraciones/migracion_fase14.sql
-- Fase 14: cierre de mes.
-- Se ejecuta UNA sola vez sobre una base que ya tiene la fase 13. Dos formas (las dos son atómicas:
-- si algo falla no queda ningún cambio a medias):
--   npm run migrar -- database/migraciones/migracion_fase14.sql
--   DBeaver: abrir este archivo y ejecutarlo como script (Alt+X)
-- (las instalaciones nuevas no la necesitan: schema.sql ya incluye estos cambios)
--
-- Qué cambia:
--   Un mes ya rendido a los propietarios se cierra desde el Reporte mensual. Cerrar un mes cierra también
--   los anteriores. En un mes cerrado no se registran, editan ni anulan pagos, gastos, depósitos o retiros,
--   ni se crean o cambian cargos de ese mes: su reporte ya no cambia. Solo el administrador puede reabrir
--   el último mes cerrado, con motivo (queda en el historial).
-- No se borra ni se modifica ningún dato.

BEGIN;

SET search_path TO final;

CREATE TABLE cierre_mes (
    id_cierre_mes     INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_condominio     INT NOT NULL REFERENCES condominio(id_condominio) ON DELETE CASCADE,
    periodo           DATE NOT NULL CHECK (EXTRACT(DAY FROM periodo) = 1),   -- primer día del mes cerrado
    cerrado_por       INT NOT NULL REFERENCES usuario(id_usuario),
    fecha_cierre      TIMESTAMP NOT NULL DEFAULT now(),
    reabierto_por     INT REFERENCES usuario(id_usuario),                    -- administrador que lo reabrió
    fecha_reapertura  TIMESTAMP,
    motivo_reapertura VARCHAR(200),
    CHECK (reabierto_por IS NULL OR (fecha_reapertura IS NOT NULL AND motivo_reapertura IS NOT NULL))
);
-- Un mismo mes no puede estar cerrado dos veces a la vez (sí volver a cerrarse después de reabierto)
CREATE UNIQUE INDEX cierre_mes_vigente ON cierre_mes (id_condominio, periodo) WHERE reabierto_por IS NULL;

COMMIT;

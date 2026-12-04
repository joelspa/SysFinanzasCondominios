-- database/migracion_fase13.sql
-- Fase 13: cierre de un plan de pagos (anulado o incumplido), integridad entre condominios, controles e índices.
-- Se ejecuta UNA sola vez sobre una base que ya tiene la fase 12. Dos formas (las dos son atómicas:
-- si algo falla no queda ningún cambio a medias):
--   npm run migrar -- database/migraciones/migracion_fase13.sql
--   DBeaver: abrir este archivo y ejecutarlo como script (Alt+X)
-- (las instalaciones nuevas no la necesitan: schema.sql ya incluye estos cambios)
--
-- Qué cambia:
--   1. Un plan de pagos se puede cerrar antes de terminar:
--      - anulado: se aprobó por error y nadie pagó sus cuotas. La deuda vuelve como estaba.
--      - incumplido: el propietario dejó de pagar. Las cuotas sin ningún pago se anulan y lo que falta
--        vuelve a los cargos originales como deuda vencida (lo pagado se respeta).
--   2. La base impide que un registro mezcle datos de dos condominios (por ejemplo, un pago de un condominio
--      a un departamento de otro).
--   3. Controles: método de pago válido, datos completos de una anulación, propietario vigente sin fecha de fin.
--   4. Índices para las búsquedas más frecuentes.
--   5. Limpieza: se borra la columna residente.tipo_relacion, en desuso desde la fase 9 (siempre valía 'propietario').
-- No se borra ni se modifica ningún otro dato.

BEGIN;

SET search_path TO final;

-- ===== 1. Cierre de un plan de pagos =====
-- v_plan_pago usa p.*: se vuelve a crear después de agregar las columnas
DROP VIEW v_plan_pago;

-- estado_cierre: NULL = vigente (activo o pagado, se calcula); 'anulado' o 'incumplido' = se cerró antes de terminar
ALTER TABLE plan_pago ADD COLUMN estado_cierre VARCHAR(15)
    CONSTRAINT plan_pago_estado_cierre_check CHECK (estado_cierre IN ('anulado', 'incumplido'));
ALTER TABLE plan_pago ADD COLUMN fecha_cierre TIMESTAMP;
ALTER TABLE plan_pago ADD COLUMN cerrado_por INT CONSTRAINT plan_pago_cerrado_por_fkey REFERENCES usuario(id_usuario);
ALTER TABLE plan_pago ADD COLUMN motivo_cierre VARCHAR(200);
ALTER TABLE plan_pago ADD CONSTRAINT plan_pago_cierre_check
    CHECK (estado_cierre IS NULL OR (fecha_cierre IS NOT NULL AND cerrado_por IS NOT NULL AND motivo_cierre IS NOT NULL));

-- devuelto: parte de lo que pasó al plan que volvió al cargo original al cerrar el plan (vuelve a ser deuda del cargo)
ALTER TABLE plan_pago_cargo ADD COLUMN devuelto DECIMAL(18,2) NOT NULL DEFAULT 0
    CONSTRAINT plan_pago_cargo_devuelto_check CHECK (devuelto >= 0 AND devuelto <= monto);

-- Ahora también se anulan las cuotas de un plan (al cerrarlo), siempre con su fecha
ALTER TABLE cargo DROP CONSTRAINT cargo_cierre_check;
ALTER TABLE cargo ADD CONSTRAINT cargo_cierre_check
    CHECK (estado_cierre IS NULL OR (tipo IN ('cuota_extraordinaria', 'cuota_plan_pago') AND fecha_cierre IS NOT NULL));

-- Cargo con lo pagado, su saldo y su estado.
--   en_plan: lo que está en un plan de pagos (lo que pasó al plan menos lo que volvió al cerrarlo)
CREATE OR REPLACE VIEW v_cargo AS
SELECT c.*,
       COALESCE(a.pagado, 0) AS pagado,
       CASE WHEN c.estado_cierre = 'anulado' THEN 0
            ELSE c.monto - COALESCE(a.pagado, 0) - COALESCE(p.en_plan, 0) END AS saldo,
       CASE WHEN c.estado_cierre = 'anulado' THEN 'anulado'
            WHEN COALESCE(p.en_plan, 0) > 0 AND c.monto - COALESCE(a.pagado, 0) - COALESCE(p.en_plan, 0) <= 0 THEN 'en_plan_pago'
            WHEN c.monto - COALESCE(a.pagado, 0) - COALESCE(p.en_plan, 0) <= 0 THEN 'pagado'
            WHEN c.vencimiento < CURRENT_DATE THEN 'vencido'
            WHEN COALESCE(a.pagado, 0) > 0 THEN 'parcial'
            ELSE 'pendiente' END AS estado,
       COALESCE(p.en_plan, 0) AS en_plan
FROM cargo c
LEFT JOIN (SELECT id_cargo, SUM(monto) AS pagado FROM ingreso_cargo GROUP BY id_cargo) a ON a.id_cargo = c.id_cargo
LEFT JOIN (SELECT id_cargo, SUM(monto - devuelto) AS en_plan FROM plan_pago_cargo GROUP BY id_cargo) p ON p.id_cargo = c.id_cargo;

-- Plan de pagos con lo pagado, lo devuelto, el saldo y el estado.
--   pagado:   lo pagado de las cuotas del plan
--   devuelto: lo que volvió a los cargos originales al cerrarlo (0 si sigue vigente)
--   saldo:    lo que falta cobrar de sus cuotas
--   estado:   anulado o incumplido si se cerró; si no, pagado cuando el saldo llega a 0, o activo
--   cuotas_vencidas: cuotas del plan que vencieron sin pagarse (el plan está atrasado)
CREATE VIEW v_plan_pago AS
SELECT p.*,
       s.numero_acta,
       COALESCE(d.pagado, 0) AS pagado,
       COALESCE(r.devuelto, 0) AS devuelto,
       p.monto - COALESCE(d.pagado, 0) - COALESCE(r.devuelto, 0) AS saldo,
       CASE WHEN p.estado_cierre IS NOT NULL THEN p.estado_cierre
            WHEN p.monto - COALESCE(d.pagado, 0) - COALESCE(r.devuelto, 0) <= 0 THEN 'pagado'
            ELSE 'activo' END AS estado,
       COALESCE(d.cuotas_pagadas, 0)::int AS cuotas_pagadas,
       COALESCE(d.cuotas_vencidas, 0)::int AS cuotas_vencidas
FROM plan_pago p
JOIN solicitud_plan_pago s ON s.id_solicitud = p.id_solicitud
LEFT JOIN (SELECT id_plan_pago, SUM(pagado) AS pagado, COUNT(*) FILTER (WHERE saldo <= 0 AND estado <> 'anulado') AS cuotas_pagadas,
                  COUNT(*) FILTER (WHERE estado = 'vencido') AS cuotas_vencidas
           FROM v_cargo WHERE tipo = 'cuota_plan_pago' GROUP BY id_plan_pago) d ON d.id_plan_pago = p.id_plan_pago
LEFT JOIN (SELECT id_plan_pago, SUM(devuelto) AS devuelto FROM plan_pago_cargo GROUP BY id_plan_pago) r ON r.id_plan_pago = p.id_plan_pago;

-- ===== 2. Integridad entre condominios =====
-- Con estas claves la base comprueba que el tipo de un departamento, y el departamento de un pago, de una
-- solicitud o de un plan y de un aporte voluntario, sean del mismo condominio que el registro.
ALTER TABLE tipo_departamento ADD CONSTRAINT tipo_departamento_condominio_key UNIQUE (id_tipo_departamento, id_condominio);
ALTER TABLE departamento ADD CONSTRAINT departamento_condominio_key UNIQUE (id_departamento, id_condominio);
ALTER TABLE departamento ADD CONSTRAINT departamento_tipo_condominio_fkey
    FOREIGN KEY (id_tipo_departamento, id_condominio) REFERENCES tipo_departamento (id_tipo_departamento, id_condominio);
ALTER TABLE ingreso ADD CONSTRAINT ingreso_departamento_condominio_fkey
    FOREIGN KEY (id_departamento, id_condominio) REFERENCES departamento (id_departamento, id_condominio);
ALTER TABLE solicitud_plan_pago ADD CONSTRAINT solicitud_plan_pago_departamento_condominio_fkey
    FOREIGN KEY (id_departamento, id_condominio) REFERENCES departamento (id_departamento, id_condominio);
ALTER TABLE plan_pago ADD CONSTRAINT plan_pago_departamento_condominio_fkey
    FOREIGN KEY (id_departamento, id_condominio) REFERENCES departamento (id_departamento, id_condominio);
ALTER TABLE aporte_voluntario ADD CONSTRAINT aporte_voluntario_departamento_condominio_fkey
    FOREIGN KEY (id_departamento, id_condominio) REFERENCES departamento (id_departamento, id_condominio);

-- ===== 3. Controles =====
-- NOT VALID: se exigen en los registros nuevos y en los que se modifiquen; los de antes no se revisan
-- (los pagos anulados antes de la fase 7 no guardaban quién los anuló)
ALTER TABLE ingreso ADD CONSTRAINT ingreso_metodo_pago_check
    CHECK (metodo_pago IN ('efectivo', 'transferencia', 'QR', 'tarjeta')) NOT VALID;
ALTER TABLE egreso ADD CONSTRAINT egreso_metodo_pago_check
    CHECK (metodo_pago IN ('efectivo', 'transferencia', 'QR', 'tarjeta')) NOT VALID;
ALTER TABLE ingreso ADD CONSTRAINT ingreso_anulacion_check
    CHECK (estado <> 'anulado' OR (anulado_por IS NOT NULL AND fecha_anulacion IS NOT NULL AND motivo_anulacion IS NOT NULL)) NOT VALID;
ALTER TABLE egreso ADD CONSTRAINT egreso_anulacion_check
    CHECK (estado <> 'anulado' OR (anulado_por IS NOT NULL AND fecha_anulacion IS NOT NULL AND motivo_anulacion IS NOT NULL)) NOT VALID;
ALTER TABLE movimiento_caja ADD CONSTRAINT movimiento_caja_anulacion_check
    CHECK (estado <> 'anulado' OR (anulado_por IS NOT NULL AND fecha_anulacion IS NOT NULL AND motivo_anulacion IS NOT NULL)) NOT VALID;
-- Un propietario vigente todavía no tiene fecha de salida
ALTER TABLE residente ADD CONSTRAINT residente_vigente_check
    CHECK (estado <> 'activo' OR fecha_fin IS NULL) NOT VALID;
-- Un usuario nuevo es tesorero salvo que se diga lo contrario (el que tiene todos los permisos se elige a propósito)
ALTER TABLE usuario ALTER COLUMN rol SET DEFAULT 'tesorero';

-- ===== 4. Índices =====
CREATE INDEX idx_ingreso_departamento ON ingreso (id_departamento) WHERE id_departamento IS NOT NULL;
CREATE INDEX idx_ingreso_cargo_cargo ON ingreso_cargo (id_cargo);
CREATE INDEX idx_ingreso_condominio_fecha ON ingreso (id_condominio, fecha);
CREATE INDEX idx_egreso_condominio_fecha ON egreso (id_condominio, fecha);
CREATE INDEX idx_movimiento_caja_condominio_fecha ON movimiento_caja (id_condominio, fecha);
CREATE INDEX idx_aporte_voluntario_cuota ON aporte_voluntario (id_cuota_extraordinaria);
CREATE INDEX idx_cargo_responsable ON cargo (id_responsable);

-- ===== 5. Limpieza =====
-- Desde la fase 9 solo se registran propietarios: la columna siempre valía 'propietario' y ya no se usa
ALTER TABLE residente DROP COLUMN tipo_relacion;

COMMIT;

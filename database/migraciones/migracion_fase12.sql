-- database/migracion_fase12.sql
-- Fase 12: el préstamo de la comunidad se reemplaza por el plan de pagos.
-- Antes, si un propietario no podía pagar su parte de una cuota, los demás la cubrían y él la devolvía.
-- Ahora nadie paga la parte de otro: un propietario con deuda atrasada (expensas, multas o cuotas vencidas)
-- la paga en cuotas, sumando cada mes una cuota fija del plan a su expensa (ej. Bs 200 + Bs 100 = Bs 300).
-- Se ejecuta UNA sola vez sobre una base que ya tiene la fase 11. Dos formas (las dos son atómicas:
-- si algo falla no queda ningún cambio a medias):
--   npm run migrar -- database/migraciones/migracion_fase12.sql
--   DBeaver: abrir este archivo y ejecutarlo como script (Alt+X)
-- (las instalaciones nuevas no la necesitan: schema.sql ya incluye estos cambios)
--
-- Se borran las tablas del préstamo (préstamos, aportantes, devoluciones y su saldo a favor). Si hay algún
-- préstamo o solicitud registrada, la migración se detiene sin cambiar nada. Revíselo antes (debe dar 0 y 0):
--   SELECT (SELECT COUNT(*) FROM final.solicitud_prestamo), (SELECT COUNT(*) FROM final.prestamo_comunitario);
-- Todo lo demás (condominios, departamentos, pagos, gastos, cuotas extraordinarias) queda igual.

BEGIN;

SET search_path TO final;

-- Las bases creadas con el schema.sql de los commits af33dd4 y 69ccea9 (plan de pagos por cuota, solo con
-- datos de prueba) no tienen las tablas del préstamo: esas se vuelven a crear con schema.sql.
DO $$
BEGIN
    IF to_regclass('final.solicitud_prestamo') IS NULL THEN
        RAISE EXCEPTION 'Esta base no tiene la fase 10 original (préstamo de la comunidad): vuelva a crearla con schema.sql';
    END IF;
    IF EXISTS (SELECT 1 FROM solicitud_prestamo) OR EXISTS (SELECT 1 FROM prestamo_comunitario) THEN
        RAISE EXCEPTION 'Hay préstamos de la comunidad registrados: la migración no se aplicó';
    END IF;
END $$;

-- ===== Se quitan las vistas (dependen de las tablas que cambian) y las tablas del préstamo =====
DROP VIEW v_prestamo_aportante, v_prestamo, v_saldo_favor, v_cuota_extraordinaria, v_departamento, v_cargo, v_ingreso;
DROP TABLE saldo_favor_aplicacion, saldo_favor, prestamo_devolucion, prestamo_aportante;

-- Las restricciones de cargo que nombraban al préstamo se reemplazan más abajo
ALTER TABLE cargo DROP CONSTRAINT cargo_tipo_check;
ALTER TABLE cargo DROP CONSTRAINT cargo_estado_cierre_check;
ALTER TABLE cargo DROP CONSTRAINT cargo_tipo_cuota_check;
ALTER TABLE cargo DROP CONSTRAINT cargo_tipo_prestamo_check;
ALTER TABLE cargo DROP CONSTRAINT cargo_cierre_check;
ALTER TABLE cargo DROP COLUMN id_prestamo;          -- también se va su índice idx_cargo_prestamo
DROP TABLE prestamo_comunitario, solicitud_prestamo;

-- ===== Plan de pagos =====
-- Un propietario con una deuda atrasada grande (expensas, multas o cuotas vencidas) la paga en cuotas:
-- cada mes paga su expensa como siempre y, además, una cuota fija del plan, sin intereses
-- (ej. expensa Bs 200 + cuota del plan Bs 100 = Bs 300 al mes, hasta cancelar la deuda).
-- Primero se registra la solicitud (pendiente) y después el administrador la aprueba o la rechaza.
CREATE TABLE solicitud_plan_pago (
    id_solicitud     INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_condominio    INT NOT NULL REFERENCES condominio(id_condominio),
    id_departamento  INT NOT NULL REFERENCES departamento(id_departamento),
    id_persona       INT NOT NULL REFERENCES persona(id_persona),       -- propietario que lo pide
    deuda            DECIMAL(18,2) NOT NULL CHECK (deuda > 0),          -- deuda atrasada al pedirlo
    motivo           VARCHAR(300) NOT NULL,
    estado           VARCHAR(15) NOT NULL DEFAULT 'pendiente'
                     CHECK (estado IN ('pendiente', 'aprobada', 'rechazada')),
    fecha_solicitud  DATE NOT NULL DEFAULT CURRENT_DATE,
    id_usuario       INT NOT NULL REFERENCES usuario(id_usuario),       -- quién la registró
    fecha_registro   TIMESTAMP NOT NULL DEFAULT now(),
    resuelta_por     INT REFERENCES usuario(id_usuario),                -- administrador que aprobó o rechazó
    fecha_resolucion TIMESTAMP,
    numero_acta      VARCHAR(50),                                       -- opcional: acta de la asamblea o del acuerdo
    motivo_rechazo   VARCHAR(200),
    CHECK (estado = 'pendiente' OR (resuelta_por IS NOT NULL AND fecha_resolucion IS NOT NULL)),
    CHECK (estado <> 'rechazada' OR motivo_rechazo IS NOT NULL)
);
-- Un departamento no puede tener dos solicitudes pendientes a la vez
CREATE UNIQUE INDEX solicitud_plan_pago_pendiente ON solicitud_plan_pago (id_departamento) WHERE estado = 'pendiente';

-- Se crea al aprobar una solicitud, en la misma transacción que sus cuotas. El saldo y el estado
-- (activo/pagado) no se guardan: se calculan en v_plan_pago, igual que en los cargos.
CREATE TABLE plan_pago (
    id_plan_pago        INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_condominio       INT NOT NULL REFERENCES condominio(id_condominio),
    id_solicitud        INT NOT NULL UNIQUE REFERENCES solicitud_plan_pago(id_solicitud),
    id_departamento     INT NOT NULL REFERENCES departamento(id_departamento),
    id_persona          INT NOT NULL REFERENCES persona(id_persona),          -- propietario al aprobarlo
    monto               DECIMAL(18,2) NOT NULL CHECK (monto > 0),             -- deuda atrasada que pasó al plan
    cuota_mensual       DECIMAL(18,2) NOT NULL CHECK (cuota_mensual > 0),     -- lo que paga de más cada mes
    cuotas              INT NOT NULL CHECK (cuotas BETWEEN 1 AND 60),
    fecha_primera_cuota DATE NOT NULL,
    fecha_registro      TIMESTAMP NOT NULL DEFAULT now(),
    CHECK (cuota_mensual <= monto)
);

-- Cargos atrasados que pasaron al plan, con lo que le faltaba pagar de cada uno al aprobarlo
CREATE TABLE plan_pago_cargo (
    id_plan_pago_cargo INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_plan_pago       INT NOT NULL REFERENCES plan_pago(id_plan_pago),
    id_cargo           INT NOT NULL REFERENCES cargo(id_cargo),
    monto              DECIMAL(18,2) NOT NULL CHECK (monto > 0),
    UNIQUE (id_plan_pago, id_cargo)
);
CREATE INDEX idx_plan_pago_cargo_cargo ON plan_pago_cargo (id_cargo);

-- ===== Cargo: tipos y restricciones nuevas =====
--   tipo:          NULL = cargo ordinario (expensa, multa...); 'cuota_extraordinaria': su parte de una cuota;
--                  'cuota_plan_pago': una cuota de su plan de pagos
--   estado_cierre: NULL = normal; 'anulado' = se anuló su cuota extraordinaria
ALTER TABLE cargo ADD COLUMN id_plan_pago INT
    CONSTRAINT cargo_id_plan_pago_fkey REFERENCES plan_pago(id_plan_pago);
ALTER TABLE cargo ADD CONSTRAINT cargo_tipo_check CHECK (tipo IN ('cuota_extraordinaria', 'cuota_plan_pago'));
ALTER TABLE cargo ADD CONSTRAINT cargo_estado_cierre_check CHECK (estado_cierre IN ('anulado'));
-- El cargo de una cuota va ligado a su cuota y la cuota de un plan, a su plan (los demás cargos, a ninguno)
ALTER TABLE cargo ADD CONSTRAINT cargo_tipo_cuota_check
    CHECK (CASE WHEN tipo = 'cuota_extraordinaria' THEN id_cuota_extraordinaria IS NOT NULL ELSE id_cuota_extraordinaria IS NULL END);
ALTER TABLE cargo ADD CONSTRAINT cargo_tipo_plan_check
    CHECK (CASE WHEN tipo = 'cuota_plan_pago' THEN id_plan_pago IS NOT NULL ELSE id_plan_pago IS NULL END);
-- Solo se anulan los cargos de una cuota extraordinaria (al anular la cuota), y con su fecha
ALTER TABLE cargo ADD CONSTRAINT cargo_cierre_check
    CHECK (estado_cierre IS NULL OR (tipo IS NOT NULL AND tipo = 'cuota_extraordinaria' AND fecha_cierre IS NOT NULL));
CREATE INDEX idx_cargo_plan_pago ON cargo (id_plan_pago) WHERE id_plan_pago IS NOT NULL;

-- ===== Vistas =====
-- Cargo con lo pagado, su saldo y su estado.
--   en_plan: lo que pasó a un plan de pagos (0 en los cargos sin plan); se cobra con las cuotas del plan
--   Un cargo anulado queda con saldo 0. Para un cargo ordinario sin plan todo da igual que antes.
CREATE VIEW v_cargo AS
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
LEFT JOIN (SELECT id_cargo, SUM(monto) AS en_plan FROM plan_pago_cargo GROUP BY id_cargo) p ON p.id_cargo = c.id_cargo;

-- Ingreso con lo aplicado y su saldo a favor.
--   a_favor: parte del pago que no se aplicó a ningún cargo ni se donó como aporte voluntario
--   aporte_voluntario: parte del pago donada a una cuota (0 en los pagos sin aporte)
CREATE VIEW v_ingreso AS
SELECT i.*,
       COALESCE(a.aplicado, 0) AS aplicado,
       CASE WHEN i.estado = 'registrado' AND i.aplica_deuda
            THEN i.monto - COALESCE(a.aplicado, 0) - COALESCE(v.aporte, 0) ELSE 0 END AS a_favor,
       CASE WHEN i.estado = 'registrado' THEN COALESCE(v.aporte, 0) ELSE 0 END AS aporte_voluntario
FROM ingreso i
LEFT JOIN (SELECT id_ingreso, SUM(monto) AS aplicado FROM ingreso_cargo GROUP BY id_ingreso) a ON a.id_ingreso = i.id_ingreso
LEFT JOIN (SELECT id_ingreso, SUM(monto) AS aporte FROM aporte_voluntario GROUP BY id_ingreso) v ON v.id_ingreso = i.id_ingreso;

-- Departamento con su tipo, propietario actual, cantidad de propietarios vigentes, deuda y saldo a favor.
--   deuda: todo lo que debe, incluidas las cuotas de su plan de pagos que todavía no vencieron
CREATE VIEW v_departamento AS
SELECT d.*,
       t.nombre AS tipo_departamento,
       t.cuota_mensual,
       prop.id_persona AS id_propietario,
       prop.nombre AS propietario,
       (SELECT COUNT(*) FROM residente r WHERE r.id_departamento = d.id_departamento AND r.estado = 'activo')::int AS propietarios_activos,
       (SELECT COALESCE(SUM(c.saldo), 0) FROM v_cargo c WHERE c.id_departamento = d.id_departamento) AS deuda,
       (SELECT COALESCE(SUM(i.a_favor), 0) FROM v_ingreso i WHERE i.id_departamento = d.id_departamento) AS saldo_favor
FROM departamento d
JOIN tipo_departamento t ON t.id_tipo_departamento = d.id_tipo_departamento
LEFT JOIN LATERAL (
    SELECT r.id_persona, p.nombre
    FROM residente r
    JOIN persona p ON p.id_persona = r.id_persona
    WHERE r.id_departamento = d.id_departamento AND r.estado = 'activo'
    ORDER BY r.fecha_inicio DESC, r.id_residente DESC
    LIMIT 1
) prop ON TRUE;

-- Avance de cada cuota (para las tarjetas y el detalle). Lo emitido se divide en tres partes que suman el total:
--   cobrado:  lo pagado de sus cargos
--   en_plan:  lo que pasó a planes de pago de los propietarios (se cobra con las cuotas de cada plan)
--   faltante: lo que todavía se debe
--   cargos_pendientes: cargos con saldo (mientras haya, no se puede cerrar; los que están en un plan no cuentan)
--   aportes_voluntarios: donaciones para la obra (aparte de lo emitido)
CREATE VIEW v_cuota_extraordinaria AS
SELECT q.*,
       COALESCE(c.cargos, 0)::int AS cargos,
       COALESCE(c.emitido, 0) AS emitido,
       COALESCE(c.cobrado, 0) AS cobrado,
       COALESCE(c.en_plan, 0) AS en_plan,
       COALESCE(c.faltante, 0) AS faltante,
       COALESCE(c.pendientes, 0)::int AS cargos_pendientes,
       COALESCE(av.aportes, 0) AS aportes_voluntarios
FROM cuota_extraordinaria q
LEFT JOIN (SELECT id_cuota_extraordinaria, COUNT(*) AS cargos, SUM(monto) AS emitido, SUM(pagado) AS cobrado,
                  SUM(en_plan) AS en_plan, SUM(saldo) AS faltante, COUNT(*) FILTER (WHERE saldo > 0) AS pendientes
           FROM v_cargo WHERE tipo = 'cuota_extraordinaria' AND estado <> 'anulado'
           GROUP BY id_cuota_extraordinaria) c ON c.id_cuota_extraordinaria = q.id_cuota_extraordinaria
LEFT JOIN (SELECT a.id_cuota_extraordinaria, SUM(a.monto) AS aportes
           FROM aporte_voluntario a JOIN ingreso i ON i.id_ingreso = a.id_ingreso AND i.estado = 'registrado'
           GROUP BY a.id_cuota_extraordinaria) av ON av.id_cuota_extraordinaria = q.id_cuota_extraordinaria;

-- Plan de pagos con lo pagado, el saldo y el estado (pagado cuando el saldo llega a 0).
--   pagado: lo pagado de las cuotas del plan
--   cuotas_vencidas: cuotas del plan que vencieron sin pagarse (el plan está atrasado)
CREATE VIEW v_plan_pago AS
SELECT p.*,
       s.numero_acta,
       COALESCE(d.pagado, 0) AS pagado,
       p.monto - COALESCE(d.pagado, 0) AS saldo,
       CASE WHEN p.monto - COALESCE(d.pagado, 0) <= 0 THEN 'pagado' ELSE 'activo' END AS estado,
       COALESCE(d.cuotas_pagadas, 0)::int AS cuotas_pagadas,
       COALESCE(d.cuotas_vencidas, 0)::int AS cuotas_vencidas
FROM plan_pago p
JOIN solicitud_plan_pago s ON s.id_solicitud = p.id_solicitud
LEFT JOIN (SELECT id_plan_pago, SUM(pagado) AS pagado, COUNT(*) FILTER (WHERE saldo <= 0) AS cuotas_pagadas,
                  COUNT(*) FILTER (WHERE estado = 'vencido') AS cuotas_vencidas
           FROM v_cargo WHERE tipo = 'cuota_plan_pago' GROUP BY id_plan_pago) d ON d.id_plan_pago = p.id_plan_pago;

COMMIT;

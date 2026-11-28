-- database/migracion_fase10.sql
-- Fase 10: cuota extraordinaria, aportes voluntarios y plan de pagos.
-- Se ejecuta UNA sola vez sobre una base que ya tiene la fase 9. Dos formas (las dos son atómicas:
-- si algo falla no queda ningún cambio a medias):
--   npm run migrar -- database/migracion_fase10.sql
--   DBeaver: abrir este archivo y ejecutarlo como script (Alt+X)
-- (las instalaciones nuevas no la necesitan: schema.sql ya incluye estos cambios)
--
-- Reglas de esta migración: solo tablas nuevas y columnas nuevas que aceptan NULL (no se cambia ninguna
-- columna existente). Las vistas v_cargo, v_ingreso y v_departamento se vuelven a crear con cambios
-- ADITIVOS: para los cargos e ingresos que ya existen (sin cuota extraordinaria) dan exactamente lo mismo.
-- Todas las tablas nuevas pertenecen a un condominio: las principales llevan id_condominio y las de
-- detalle se filtran por su tabla principal.

BEGIN;

SET search_path TO final;

-- ===== Cuota extraordinaria =====
-- Cobro puntual a los propietarios para una necesidad de la comunidad (reparación, mejora, daño).
-- Al emitirla se crea un cargo por departamento (cargo.tipo = 'cuota_extraordinaria').
-- El estado se cambia a mano: en_curso -> cerrada (cuando no quedan cargos pendientes) o anulada
-- (solo si ningún cargo tiene pagos; sus cargos quedan como anulados, no se borran).
CREATE TABLE cuota_extraordinaria (
    id_cuota_extraordinaria INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_condominio    INT NOT NULL REFERENCES condominio(id_condominio),
    motivo           VARCHAR(150) NOT NULL,
    descripcion      VARCHAR(500),
    monto_total      DECIMAL(18,2) NOT NULL CHECK (monto_total > 0),
    forma_reparto    VARCHAR(10) NOT NULL
                     CHECK (forma_reparto IN ('iguales', 'm2', 'fijo')),   -- partes iguales, por m², monto fijo
    fecha_emision    DATE NOT NULL DEFAULT CURRENT_DATE,
    fecha_limite     DATE NOT NULL,
    estado           VARCHAR(15) NOT NULL DEFAULT 'en_curso'
                     CHECK (estado IN ('en_curso', 'cerrada', 'anulada')),
    id_usuario       INT NOT NULL REFERENCES usuario(id_usuario),          -- quién la emitió
    fecha_registro   TIMESTAMP NOT NULL DEFAULT now(),
    cerrada_por      INT REFERENCES usuario(id_usuario),
    fecha_cierre     TIMESTAMP,
    motivo_anulacion VARCHAR(200),
    anulado_por      INT REFERENCES usuario(id_usuario),
    fecha_anulacion  TIMESTAMP,
    CHECK (fecha_limite >= fecha_emision),
    CHECK (estado <> 'cerrada' OR (cerrada_por IS NOT NULL AND fecha_cierre IS NOT NULL)),
    CHECK (estado <> 'anulada' OR (anulado_por IS NOT NULL AND fecha_anulacion IS NOT NULL AND motivo_anulacion IS NOT NULL))
);

-- ===== Solicitud de plan de pagos =====
-- Un propietario no puede pagar de una vez su cargo de una cuota extraordinaria. Primero se registra
-- (estado pendiente) y después el administrador la aprueba (con las cuotas acordadas) o la rechaza.
CREATE TABLE solicitud_plan_pago (
    id_solicitud            INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_condominio           INT NOT NULL REFERENCES condominio(id_condominio),
    id_cuota_extraordinaria INT NOT NULL REFERENCES cuota_extraordinaria(id_cuota_extraordinaria),
    id_cargo                INT NOT NULL REFERENCES cargo(id_cargo),        -- el cargo que no puede pagar de una vez
    id_departamento         INT NOT NULL REFERENCES departamento(id_departamento),
    id_persona              INT NOT NULL REFERENCES persona(id_persona),    -- propietario que lo pide
    motivo                  VARCHAR(300) NOT NULL,
    estado                  VARCHAR(15) NOT NULL DEFAULT 'pendiente'
                            CHECK (estado IN ('pendiente', 'aprobada', 'rechazada')),
    fecha_solicitud         DATE NOT NULL DEFAULT CURRENT_DATE,
    id_usuario              INT NOT NULL REFERENCES usuario(id_usuario),    -- quién la registró
    fecha_registro          TIMESTAMP NOT NULL DEFAULT now(),
    resuelta_por            INT REFERENCES usuario(id_usuario),             -- administrador que aprobó o rechazó
    fecha_resolucion        TIMESTAMP,
    numero_acta             VARCHAR(50),                                    -- opcional: acta de la asamblea o del acuerdo
    cuotas                  INT CHECK (cuotas BETWEEN 1 AND 60),            -- cuotas acordadas (sin intereses)
    fecha_primera_cuota     DATE,
    motivo_rechazo          VARCHAR(200),
    CHECK (estado <> 'aprobada' OR (resuelta_por IS NOT NULL AND fecha_resolucion IS NOT NULL
                                    AND cuotas IS NOT NULL AND fecha_primera_cuota IS NOT NULL)),
    CHECK (estado <> 'rechazada' OR (resuelta_por IS NOT NULL AND fecha_resolucion IS NOT NULL AND motivo_rechazo IS NOT NULL))
);
-- Un cargo no puede tener dos solicitudes abiertas o aprobadas a la vez
CREATE UNIQUE INDEX solicitud_plan_pago_vigente ON solicitud_plan_pago (id_cargo) WHERE estado IN ('pendiente', 'aprobada');

-- ===== Plan de pagos =====
-- Se crea al aprobar una solicitud. Lo que al propietario le faltaba pagar de su cargo se divide en
-- cuotas mensuales sin intereses, a su nombre. Nadie más paga su parte.
-- El saldo y el estado (activo/pagado) no se guardan: se calculan en v_plan_pago, igual que en los cargos.
CREATE TABLE plan_pago (
    id_plan_pago            INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_condominio           INT NOT NULL REFERENCES condominio(id_condominio),
    id_solicitud            INT NOT NULL UNIQUE REFERENCES solicitud_plan_pago(id_solicitud),
    id_cuota_extraordinaria INT NOT NULL REFERENCES cuota_extraordinaria(id_cuota_extraordinaria),
    id_cargo_original       INT NOT NULL REFERENCES cargo(id_cargo),        -- queda en_plan_pago
    id_departamento         INT NOT NULL REFERENCES departamento(id_departamento),
    id_persona              INT NOT NULL REFERENCES persona(id_persona),    -- propietario que paga el plan
    monto                   DECIMAL(18,2) NOT NULL CHECK (monto > 0),       -- lo que faltaba pagar
    fecha_registro          TIMESTAMP NOT NULL DEFAULT now()
);

-- ===== Columnas nuevas de cargo (todas aceptan NULL: los cargos que ya existen no cambian) =====
--   tipo:          NULL = cargo ordinario (expensa, multa...); los demás son de una cuota extraordinaria
--                  ('cuota_extraordinaria': su parte de la cuota; 'cuota_plan_pago': una cuota de su plan de pagos)
--   estado_cierre: NULL = normal; 'anulado' (se anuló su cuota) o 'en_plan_pago' (lo que faltaba pasó a un plan)
ALTER TABLE cargo ADD COLUMN tipo VARCHAR(25)
    CONSTRAINT cargo_tipo_check CHECK (tipo IN ('cuota_extraordinaria', 'cuota_plan_pago'));
ALTER TABLE cargo ADD COLUMN id_cuota_extraordinaria INT
    CONSTRAINT cargo_id_cuota_extraordinaria_fkey REFERENCES cuota_extraordinaria(id_cuota_extraordinaria);
ALTER TABLE cargo ADD COLUMN id_plan_pago INT
    CONSTRAINT cargo_id_plan_pago_fkey REFERENCES plan_pago(id_plan_pago);
ALTER TABLE cargo ADD COLUMN estado_cierre VARCHAR(25)
    CONSTRAINT cargo_estado_cierre_check CHECK (estado_cierre IN ('anulado', 'en_plan_pago'));
ALTER TABLE cargo ADD COLUMN fecha_cierre TIMESTAMP;
-- Todo cargo de cuota va ligado a su cuota; las cuotas de un plan, además, a su plan
ALTER TABLE cargo ADD CONSTRAINT cargo_tipo_cuota_check CHECK (tipo IS NULL OR id_cuota_extraordinaria IS NOT NULL);
ALTER TABLE cargo ADD CONSTRAINT cargo_tipo_plan_check
    CHECK (CASE WHEN tipo = 'cuota_plan_pago' THEN id_plan_pago IS NOT NULL ELSE id_plan_pago IS NULL END);
-- Solo un cargo de cuota se puede cerrar (los ordinarios siguen como siempre), y con su fecha
ALTER TABLE cargo ADD CONSTRAINT cargo_cierre_check
    CHECK (estado_cierre IS NULL OR (tipo IS NOT NULL AND fecha_cierre IS NOT NULL));
CREATE INDEX idx_cargo_cuota ON cargo (id_cuota_extraordinaria) WHERE id_cuota_extraordinaria IS NOT NULL;
CREATE INDEX idx_cargo_plan_pago ON cargo (id_plan_pago) WHERE id_plan_pago IS NOT NULL;

-- ===== Ingresos: qué hacer con lo que sobra de un pago =====
-- NULL = como siempre (lo que sobra queda como saldo a favor del departamento)
ALTER TABLE ingreso ADD COLUMN destino_excedente VARCHAR(20)
    CONSTRAINT ingreso_destino_excedente_check CHECK (destino_excedente IN ('saldo_favor', 'aporte_voluntario'));

-- Aporte voluntario: el propietario eligió donar a una cuota lo que sobró de su pago. Es una donación
-- para la obra: no reduce la cuota de nadie ni paga la parte de otro propietario. Vale mientras el
-- pago no esté anulado.
CREATE TABLE aporte_voluntario (
    id_aporte               INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_condominio           INT NOT NULL REFERENCES condominio(id_condominio),
    id_cuota_extraordinaria INT NOT NULL REFERENCES cuota_extraordinaria(id_cuota_extraordinaria),
    id_ingreso              INT NOT NULL UNIQUE REFERENCES ingreso(id_ingreso),
    id_departamento         INT NOT NULL REFERENCES departamento(id_departamento),
    monto                   DECIMAL(18,2) NOT NULL CHECK (monto > 0),
    fecha_registro          TIMESTAMP NOT NULL DEFAULT now()
);

-- ===== Vistas =====
-- Se vuelven a crear (v_departamento depende de v_cargo y v_ingreso). Los cambios son aditivos.
DROP VIEW v_departamento;
DROP VIEW v_cargo;
DROP VIEW v_ingreso;

-- Cargo con lo pagado, su saldo y su estado.
--   en_plan: lo que pasó a un plan de pagos (0 en los cargos sin plan); se cobra en las cuotas del plan
--   Un cargo anulado queda con saldo 0. Para un cargo ordinario todo da igual que antes.
CREATE VIEW v_cargo AS
SELECT c.*,
       COALESCE(a.pagado, 0) AS pagado,
       CASE WHEN c.estado_cierre = 'anulado' THEN 0
            ELSE c.monto - COALESCE(a.pagado, 0) - COALESCE(p.en_plan, 0) END AS saldo,
       CASE WHEN c.estado_cierre = 'anulado' THEN 'anulado'
            WHEN c.estado_cierre = 'en_plan_pago'
                 AND c.monto - COALESCE(a.pagado, 0) - COALESCE(p.en_plan, 0) <= 0
                 THEN 'en_plan_pago'
            WHEN c.monto - COALESCE(a.pagado, 0) <= 0 THEN 'pagado'
            WHEN c.vencimiento < CURRENT_DATE THEN 'vencido'
            WHEN COALESCE(a.pagado, 0) > 0 THEN 'parcial'
            ELSE 'pendiente' END AS estado,
       COALESCE(p.en_plan, 0) AS en_plan
FROM cargo c
LEFT JOIN (SELECT id_cargo, SUM(monto) AS pagado FROM ingreso_cargo GROUP BY id_cargo) a ON a.id_cargo = c.id_cargo
LEFT JOIN (SELECT id_cargo_original, SUM(monto) AS en_plan FROM plan_pago GROUP BY id_cargo_original) p
       ON p.id_cargo_original = c.id_cargo;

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

-- Departamento con su tipo, propietario actual, cantidad de propietarios vigentes, deuda y saldo a favor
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
--   cobrado:  lo pagado de sus cargos de cuota y de las cuotas de sus planes de pago
--   en_plan:  lo que todavía se debe en planes de pago (se cobra mes a mes)
--   faltante: lo que todavía se debe en cargos de cuota (sin plan)
--   cargos_pendientes: cargos de cuota con saldo (mientras haya, no se puede cerrar; los planes no lo impiden)
--   aportes_voluntarios: donaciones para la obra (aparte de lo emitido)
CREATE VIEW v_cuota_extraordinaria AS
SELECT q.*,
       COALESCE(c.cargos, 0)::int AS cargos,
       COALESCE(c.emitido, 0) AS emitido,
       COALESCE(c.cobrado, 0) + COALESCE(pl.cobrado, 0) AS cobrado,
       COALESCE(pl.pendiente, 0) AS en_plan,
       COALESCE(c.faltante, 0) AS faltante,
       COALESCE(c.pendientes, 0)::int AS cargos_pendientes,
       COALESCE(av.aportes, 0) AS aportes_voluntarios
FROM cuota_extraordinaria q
LEFT JOIN (SELECT id_cuota_extraordinaria, COUNT(*) AS cargos, SUM(monto) AS emitido, SUM(pagado) AS cobrado,
                  SUM(saldo) AS faltante, COUNT(*) FILTER (WHERE saldo > 0) AS pendientes
           FROM v_cargo WHERE tipo = 'cuota_extraordinaria' AND estado <> 'anulado'
           GROUP BY id_cuota_extraordinaria) c ON c.id_cuota_extraordinaria = q.id_cuota_extraordinaria
LEFT JOIN (SELECT id_cuota_extraordinaria, SUM(pagado) AS cobrado, SUM(saldo) AS pendiente
           FROM v_cargo WHERE tipo = 'cuota_plan_pago'
           GROUP BY id_cuota_extraordinaria) pl ON pl.id_cuota_extraordinaria = q.id_cuota_extraordinaria
LEFT JOIN (SELECT a.id_cuota_extraordinaria, SUM(a.monto) AS aportes
           FROM aporte_voluntario a JOIN ingreso i ON i.id_ingreso = a.id_ingreso AND i.estado = 'registrado'
           GROUP BY a.id_cuota_extraordinaria) av ON av.id_cuota_extraordinaria = q.id_cuota_extraordinaria;

-- Plan de pagos con sus cuotas, lo pagado, el saldo y el estado (pagado cuando el saldo llega a 0).
--   pagado: lo pagado de las cuotas del plan
CREATE VIEW v_plan_pago AS
SELECT p.*,
       s.cuotas, s.fecha_primera_cuota, s.numero_acta,
       COALESCE(d.pagado, 0) AS pagado,
       p.monto - COALESCE(d.pagado, 0) AS saldo,
       CASE WHEN p.monto - COALESCE(d.pagado, 0) <= 0 THEN 'pagado' ELSE 'activo' END AS estado,
       COALESCE(d.cuotas_pagadas, 0)::int AS cuotas_pagadas
FROM plan_pago p
JOIN solicitud_plan_pago s ON s.id_solicitud = p.id_solicitud
LEFT JOIN (SELECT id_plan_pago, SUM(pagado) AS pagado, COUNT(*) FILTER (WHERE saldo <= 0) AS cuotas_pagadas
           FROM v_cargo WHERE tipo = 'cuota_plan_pago' GROUP BY id_plan_pago) d ON d.id_plan_pago = p.id_plan_pago;

COMMIT;

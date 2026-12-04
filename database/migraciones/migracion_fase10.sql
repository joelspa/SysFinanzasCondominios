-- database/migracion_fase10.sql
-- Fase 10: cuota extraordinaria, aportes voluntarios, préstamo de la comunidad y saldo a favor por devolución.
-- Se ejecuta UNA sola vez sobre una base que ya tiene la fase 9. Dos formas (las dos son atómicas:
-- si algo falla no queda ningún cambio a medias):
--   npm run migrar -- database/migraciones/migracion_fase10.sql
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

-- ===== Solicitud de préstamo de la comunidad =====
-- Un propietario no puede pagar un cargo de la cuota (o de una redistribución). Primero se registra
-- (estado pendiente) y después el administrador la aprueba (con el plan de devolución) o la rechaza.
CREATE TABLE solicitud_prestamo (
    id_solicitud            INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_condominio           INT NOT NULL REFERENCES condominio(id_condominio),
    id_cuota_extraordinaria INT NOT NULL REFERENCES cuota_extraordinaria(id_cuota_extraordinaria),
    id_cargo                INT NOT NULL REFERENCES cargo(id_cargo),        -- el cargo que no puede pagar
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
    numero_acta             VARCHAR(50),                                    -- opcional: acta de la asamblea
    cuotas_devolucion       INT CHECK (cuotas_devolucion BETWEEN 1 AND 60), -- plan acordado (sin intereses)
    fecha_inicio_devolucion DATE,
    motivo_rechazo          VARCHAR(200),
    CHECK (estado <> 'aprobada' OR (resuelta_por IS NOT NULL AND fecha_resolucion IS NOT NULL
                                    AND cuotas_devolucion IS NOT NULL AND fecha_inicio_devolucion IS NOT NULL)),
    CHECK (estado <> 'rechazada' OR (resuelta_por IS NOT NULL AND fecha_resolucion IS NOT NULL AND motivo_rechazo IS NOT NULL))
);
-- Un cargo no puede tener dos solicitudes abiertas o aprobadas a la vez
CREATE UNIQUE INDEX solicitud_prestamo_vigente ON solicitud_prestamo (id_cargo) WHERE estado IN ('pendiente', 'aprobada');

-- ===== Préstamo de la comunidad =====
-- Se crea al aprobar una solicitud. Cubre lo que le faltaba pagar al deudor: primero con los aportes
-- voluntarios disponibles de la cuota y el resto redistribuido entre los demás propietarios.
-- El saldo y el estado (activo/pagado) no se guardan: se calculan en v_prestamo, igual que en los cargos.
CREATE TABLE prestamo_comunitario (
    id_prestamo             INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_condominio           INT NOT NULL REFERENCES condominio(id_condominio),
    id_solicitud            INT NOT NULL UNIQUE REFERENCES solicitud_prestamo(id_solicitud),
    id_cuota_extraordinaria INT NOT NULL REFERENCES cuota_extraordinaria(id_cuota_extraordinaria),
    id_cargo_original       INT NOT NULL REFERENCES cargo(id_cargo),        -- queda cubierto_por_prestamo
    id_departamento         INT NOT NULL REFERENCES departamento(id_departamento),
    id_persona              INT NOT NULL REFERENCES persona(id_persona),    -- deudor
    monto                   DECIMAL(18,2) NOT NULL CHECK (monto > 0),       -- lo que faltaba pagar
    monto_aportes           DECIMAL(18,2) NOT NULL DEFAULT 0 CHECK (monto_aportes >= 0),        -- cubierto con aportes voluntarios
    monto_redistribuido     DECIMAL(18,2) NOT NULL DEFAULT 0 CHECK (monto_redistribuido >= 0),  -- cargado a los demás propietarios
    fecha_registro          TIMESTAMP NOT NULL DEFAULT now(),
    CHECK (monto_aportes + monto_redistribuido = monto)
);

-- ===== Columnas nuevas de cargo (todas aceptan NULL: los cargos que ya existen no cambian) =====
--   tipo:          NULL = cargo ordinario (expensa, multa...); los demás son de una cuota extraordinaria
--   estado_cierre: NULL = normal; 'anulado' (se anuló su cuota) o 'cubierto_por_prestamo'
ALTER TABLE cargo ADD COLUMN tipo VARCHAR(25)
    CONSTRAINT cargo_tipo_check CHECK (tipo IN ('cuota_extraordinaria', 'redistribucion', 'devolucion_prestamo'));
ALTER TABLE cargo ADD COLUMN id_cuota_extraordinaria INT
    CONSTRAINT cargo_id_cuota_extraordinaria_fkey REFERENCES cuota_extraordinaria(id_cuota_extraordinaria);
ALTER TABLE cargo ADD COLUMN id_prestamo INT
    CONSTRAINT cargo_id_prestamo_fkey REFERENCES prestamo_comunitario(id_prestamo);
ALTER TABLE cargo ADD COLUMN estado_cierre VARCHAR(25)
    CONSTRAINT cargo_estado_cierre_check CHECK (estado_cierre IN ('anulado', 'cubierto_por_prestamo'));
ALTER TABLE cargo ADD COLUMN fecha_cierre TIMESTAMP;
-- Todo cargo de cuota va ligado a su cuota; los de redistribución y devolución, además, a su préstamo
ALTER TABLE cargo ADD CONSTRAINT cargo_tipo_cuota_check CHECK (tipo IS NULL OR id_cuota_extraordinaria IS NOT NULL);
ALTER TABLE cargo ADD CONSTRAINT cargo_tipo_prestamo_check
    CHECK (CASE WHEN tipo IN ('redistribucion', 'devolucion_prestamo') THEN id_prestamo IS NOT NULL ELSE id_prestamo IS NULL END);
-- Solo un cargo de cuota se puede cerrar (los ordinarios siguen como siempre), y con su fecha
ALTER TABLE cargo ADD CONSTRAINT cargo_cierre_check
    CHECK (estado_cierre IS NULL OR (tipo IS NOT NULL AND fecha_cierre IS NOT NULL));
CREATE INDEX idx_cargo_cuota ON cargo (id_cuota_extraordinaria) WHERE id_cuota_extraordinaria IS NOT NULL;
CREATE INDEX idx_cargo_prestamo ON cargo (id_prestamo) WHERE id_prestamo IS NOT NULL;

-- Quién aportó al préstamo: un registro por departamento que recibió un cargo de redistribución.
-- Lo que realmente pagó y lo que ya se le devolvió se calculan en v_prestamo_aportante.
CREATE TABLE prestamo_aportante (
    id_prestamo_aportante INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_prestamo           INT NOT NULL REFERENCES prestamo_comunitario(id_prestamo),
    id_departamento       INT NOT NULL REFERENCES departamento(id_departamento),
    id_persona            INT REFERENCES persona(id_persona),       -- propietario responsable al aplicar el préstamo
    id_cargo              INT NOT NULL UNIQUE REFERENCES cargo(id_cargo),   -- su cargo de redistribución
    monto_aportado        DECIMAL(18,2) NOT NULL CHECK (monto_aportado > 0),
    UNIQUE (id_prestamo, id_departamento)
);

-- ===== Ingresos: qué hacer con lo que sobra de un pago =====
-- NULL = como siempre (lo que sobra queda como saldo a favor del departamento)
ALTER TABLE ingreso ADD COLUMN destino_excedente VARCHAR(20)
    CONSTRAINT ingreso_destino_excedente_check CHECK (destino_excedente IN ('saldo_favor', 'aporte_voluntario'));

-- Aporte voluntario: el propietario eligió donar a una cuota lo que sobró de su pago. No reduce la cuota
-- de los demás; se usa primero cuando hay que cubrir un préstamo de esa cuota. Vale mientras el pago
-- no esté anulado.
CREATE TABLE aporte_voluntario (
    id_aporte               INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_condominio           INT NOT NULL REFERENCES condominio(id_condominio),
    id_cuota_extraordinaria INT NOT NULL REFERENCES cuota_extraordinaria(id_cuota_extraordinaria),
    id_ingreso              INT NOT NULL UNIQUE REFERENCES ingreso(id_ingreso),
    id_departamento         INT NOT NULL REFERENCES departamento(id_departamento),
    monto                   DECIMAL(18,2) NOT NULL CHECK (monto > 0),
    fecha_registro          TIMESTAMP NOT NULL DEFAULT now()
);

-- ===== Devoluciones del préstamo =====
-- Cada vez que el deudor paga un cargo de devolución, ese dinero se reparte entre los aportantes según
-- lo que cada uno realmente pagó (se les acredita como saldo a favor). La parte que cubrieron los
-- aportes voluntarios vuelve a la comunidad (no genera saldo a favor). Se anula, no se borra.
CREATE TABLE prestamo_devolucion (
    id_prestamo_devolucion INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_prestamo            INT NOT NULL REFERENCES prestamo_comunitario(id_prestamo),
    id_cargo               INT NOT NULL REFERENCES cargo(id_cargo),      -- cargo de devolución que se pagó
    id_ingreso             INT REFERENCES ingreso(id_ingreso),           -- pago del deudor que lo cubrió...
    id_saldo_favor         INT,                                          -- ...o crédito suyo (FK más abajo)
    monto                  DECIMAL(18,2) NOT NULL CHECK (monto > 0),     -- lo devuelto con ese pago
    monto_aportantes       DECIMAL(18,2) NOT NULL CHECK (monto_aportantes >= 0),  -- acreditado a los aportantes
    monto_comunidad        DECIMAL(18,2) NOT NULL CHECK (monto_comunidad >= 0),   -- vuelve a la comunidad
    estado                 VARCHAR(15) NOT NULL DEFAULT 'vigente' CHECK (estado IN ('vigente', 'anulado')),
    fecha_registro         TIMESTAMP NOT NULL DEFAULT now(),
    fecha_anulacion        TIMESTAMP,
    CHECK (monto_aportantes + monto_comunidad = monto),
    CHECK (num_nonnulls(id_ingreso, id_saldo_favor) = 1),
    CHECK ((estado = 'anulado') = (fecha_anulacion IS NOT NULL))
);

-- ===== Saldo a favor por devolución de préstamo =====
-- Crédito de un departamento SIN dinero nuevo en caja (por eso no es un ingreso). El saldo a favor por
-- excedente de un pago sigue funcionando como siempre (parte no aplicada del ingreso, v_ingreso.a_favor).
-- v_saldo_favor muestra los dos juntos, cada uno con su origen. Se anula, no se borra.
CREATE TABLE saldo_favor (
    id_saldo_favor         INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_condominio          INT NOT NULL REFERENCES condominio(id_condominio),
    id_departamento        INT NOT NULL REFERENCES departamento(id_departamento),
    id_persona             INT REFERENCES persona(id_persona),           -- aportante que recibe la devolución
    origen                 VARCHAR(25) NOT NULL DEFAULT 'devolucion_prestamo'
                           CHECK (origen IN ('devolucion_prestamo')),   -- excedente_pago vive en el ingreso
    monto                  DECIMAL(18,2) NOT NULL CHECK (monto > 0),
    id_prestamo_devolucion INT NOT NULL REFERENCES prestamo_devolucion(id_prestamo_devolucion),
    id_prestamo_aportante  INT NOT NULL REFERENCES prestamo_aportante(id_prestamo_aportante),
    estado                 VARCHAR(15) NOT NULL DEFAULT 'vigente' CHECK (estado IN ('vigente', 'anulado')),
    fecha                  DATE NOT NULL DEFAULT CURRENT_DATE,
    fecha_registro         TIMESTAMP NOT NULL DEFAULT now(),
    fecha_anulacion        TIMESTAMP,
    CHECK ((estado = 'anulado') = (fecha_anulacion IS NOT NULL))
);
ALTER TABLE prestamo_devolucion ADD CONSTRAINT prestamo_devolucion_id_saldo_favor_fkey
    FOREIGN KEY (id_saldo_favor) REFERENCES saldo_favor(id_saldo_favor);

-- A qué cargos se aplicó cada crédito (igual que ingreso_cargo para los pagos)
CREATE TABLE saldo_favor_aplicacion (
    id_saldo_favor_aplicacion INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_saldo_favor            INT NOT NULL REFERENCES saldo_favor(id_saldo_favor),
    id_cargo                  INT NOT NULL REFERENCES cargo(id_cargo),
    monto                     DECIMAL(18,2) NOT NULL CHECK (monto > 0),
    UNIQUE (id_saldo_favor, id_cargo)
);

-- ===== Vistas =====
-- Se vuelven a crear (v_departamento depende de v_cargo y v_ingreso). Los cambios son aditivos.
DROP VIEW v_departamento;
DROP VIEW v_cargo;
DROP VIEW v_ingreso;

-- Cargo con lo pagado, su saldo y su estado.
--   pagado: pagos (ingreso_cargo) + créditos de saldo a favor aplicados (saldo_favor_aplicacion)
--   cubierto: lo que cubrió un préstamo de la comunidad (0 en los cargos sin préstamo)
--   Un cargo anulado queda con saldo 0. Para un cargo ordinario todo da igual que antes.
CREATE VIEW v_cargo AS
SELECT c.*,
       COALESCE(a.pagado, 0) + COALESCE(f.acreditado, 0) AS pagado,
       CASE WHEN c.estado_cierre = 'anulado' THEN 0
            ELSE c.monto - COALESCE(a.pagado, 0) - COALESCE(f.acreditado, 0) - COALESCE(p.cubierto, 0) END AS saldo,
       CASE WHEN c.estado_cierre = 'anulado' THEN 'anulado'
            WHEN c.estado_cierre = 'cubierto_por_prestamo'
                 AND c.monto - COALESCE(a.pagado, 0) - COALESCE(f.acreditado, 0) - COALESCE(p.cubierto, 0) <= 0
                 THEN 'cubierto_por_prestamo'
            WHEN c.monto - COALESCE(a.pagado, 0) - COALESCE(f.acreditado, 0) <= 0 THEN 'pagado'
            WHEN c.vencimiento < CURRENT_DATE THEN 'vencido'
            WHEN COALESCE(a.pagado, 0) + COALESCE(f.acreditado, 0) > 0 THEN 'parcial'
            ELSE 'pendiente' END AS estado,
       COALESCE(p.cubierto, 0) AS cubierto
FROM cargo c
LEFT JOIN (SELECT id_cargo, SUM(monto) AS pagado FROM ingreso_cargo GROUP BY id_cargo) a ON a.id_cargo = c.id_cargo
LEFT JOIN (SELECT id_cargo, SUM(monto) AS acreditado FROM saldo_favor_aplicacion GROUP BY id_cargo) f ON f.id_cargo = c.id_cargo
LEFT JOIN (SELECT id_cargo_original, SUM(monto) AS cubierto FROM prestamo_comunitario GROUP BY id_cargo_original) p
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

-- Saldo a favor DISPONIBLE de cada departamento, una fila por crédito y con su origen:
--   excedente_pago:      lo que sobró de un pago (no se aplicó a ningún cargo)
--   devolucion_prestamo: devolución de un préstamo de la comunidad a un aportante
CREATE VIEW v_saldo_favor AS
SELECT 'excedente_pago'::varchar(25) AS origen, i.id_condominio, i.id_departamento, NULL::int AS id_persona,
       i.id_ingreso, NULL::int AS id_saldo_favor, NULL::int AS id_prestamo, i.fecha, i.a_favor AS disponible
FROM v_ingreso i
WHERE i.a_favor > 0
UNION ALL
SELECT s.origen, s.id_condominio, s.id_departamento, s.id_persona,
       NULL::int, s.id_saldo_favor, pa.id_prestamo, s.fecha, s.monto - COALESCE(u.usado, 0)
FROM saldo_favor s
JOIN prestamo_aportante pa ON pa.id_prestamo_aportante = s.id_prestamo_aportante
LEFT JOIN (SELECT id_saldo_favor, SUM(monto) AS usado FROM saldo_favor_aplicacion GROUP BY id_saldo_favor) u
       ON u.id_saldo_favor = s.id_saldo_favor
WHERE s.estado = 'vigente' AND s.monto - COALESCE(u.usado, 0) > 0;

-- Departamento con su tipo, propietario actual, cantidad de propietarios vigentes, deuda y saldo a favor.
--   saldo_favor:   excedente de pagos (igual que antes)
--   credito_favor: saldo a favor por devolución de préstamos (columna nueva, 0 si no hay)
CREATE VIEW v_departamento AS
SELECT d.*,
       t.nombre AS tipo_departamento,
       t.cuota_mensual,
       prop.id_persona AS id_propietario,
       prop.nombre AS propietario,
       (SELECT COUNT(*) FROM residente r WHERE r.id_departamento = d.id_departamento AND r.estado = 'activo')::int AS propietarios_activos,
       (SELECT COALESCE(SUM(c.saldo), 0) FROM v_cargo c WHERE c.id_departamento = d.id_departamento) AS deuda,
       (SELECT COALESCE(SUM(i.a_favor), 0) FROM v_ingreso i WHERE i.id_departamento = d.id_departamento) AS saldo_favor,
       (SELECT COALESCE(SUM(s.disponible), 0) FROM v_saldo_favor s
        WHERE s.id_departamento = d.id_departamento AND s.origen = 'devolucion_prestamo') AS credito_favor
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

-- Avance de cada cuota (para las tarjetas y el detalle):
--   emitido / cobrado / cubierto_prestamo / faltante: de sus cargos de cuota no anulados
--   cargos_pendientes: cargos de cuota o de redistribución con saldo (mientras haya, no se puede cerrar)
--   aportes_voluntarios y aportes_disponibles (los no usados todavía para cubrir un préstamo)
CREATE VIEW v_cuota_extraordinaria AS
SELECT q.*,
       COALESCE(c.cargos, 0)::int AS cargos,
       COALESCE(c.emitido, 0) AS emitido,
       COALESCE(c.cobrado, 0) AS cobrado,
       COALESCE(c.cubierto, 0) AS cubierto_prestamo,
       COALESCE(c.faltante, 0) AS faltante,
       COALESCE(pe.pendientes, 0)::int AS cargos_pendientes,
       COALESCE(av.aportes, 0) AS aportes_voluntarios,
       COALESCE(av.aportes, 0) - COALESCE(pr.usado, 0) AS aportes_disponibles
FROM cuota_extraordinaria q
LEFT JOIN (SELECT id_cuota_extraordinaria, COUNT(*) AS cargos, SUM(monto) AS emitido, SUM(pagado) AS cobrado,
                  SUM(cubierto) AS cubierto, SUM(saldo) AS faltante
           FROM v_cargo WHERE tipo = 'cuota_extraordinaria' AND estado <> 'anulado'
           GROUP BY id_cuota_extraordinaria) c ON c.id_cuota_extraordinaria = q.id_cuota_extraordinaria
LEFT JOIN (SELECT id_cuota_extraordinaria, COUNT(*) AS pendientes
           FROM v_cargo WHERE tipo IN ('cuota_extraordinaria', 'redistribucion') AND saldo > 0
           GROUP BY id_cuota_extraordinaria) pe ON pe.id_cuota_extraordinaria = q.id_cuota_extraordinaria
LEFT JOIN (SELECT a.id_cuota_extraordinaria, SUM(a.monto) AS aportes
           FROM aporte_voluntario a JOIN ingreso i ON i.id_ingreso = a.id_ingreso AND i.estado = 'registrado'
           GROUP BY a.id_cuota_extraordinaria) av ON av.id_cuota_extraordinaria = q.id_cuota_extraordinaria
LEFT JOIN (SELECT id_cuota_extraordinaria, SUM(monto_aportes) AS usado
           FROM prestamo_comunitario GROUP BY id_cuota_extraordinaria) pr ON pr.id_cuota_extraordinaria = q.id_cuota_extraordinaria;

-- Préstamo con su plan, lo devuelto, el saldo y el estado (pagado cuando el saldo llega a 0).
--   devuelto: lo pagado de sus cargos de devolución
CREATE VIEW v_prestamo AS
SELECT p.*,
       s.cuotas_devolucion, s.fecha_inicio_devolucion, s.numero_acta,
       COALESCE(d.devuelto, 0) AS devuelto,
       p.monto - COALESCE(d.devuelto, 0) AS saldo,
       CASE WHEN p.monto - COALESCE(d.devuelto, 0) <= 0 THEN 'pagado' ELSE 'activo' END AS estado,
       COALESCE(d.cuotas_pagadas, 0)::int AS cuotas_pagadas
FROM prestamo_comunitario p
JOIN solicitud_prestamo s ON s.id_solicitud = p.id_solicitud
LEFT JOIN (SELECT id_prestamo, SUM(pagado) AS devuelto, COUNT(*) FILTER (WHERE saldo <= 0) AS cuotas_pagadas
           FROM v_cargo WHERE tipo = 'devolucion_prestamo' GROUP BY id_prestamo) d ON d.id_prestamo = p.id_prestamo;

-- Aportante de un préstamo: lo que se le cargó, lo que realmente pagó, lo que ya se le devolvió y lo
-- que le falta recuperar (solo recupera lo que pagó)
CREATE VIEW v_prestamo_aportante AS
SELECT pa.*,
       c.pagado AS monto_pagado,
       COALESCE(sf.devuelto, 0) AS monto_devuelto,
       c.pagado - COALESCE(sf.devuelto, 0) AS por_recuperar
FROM prestamo_aportante pa
JOIN v_cargo c ON c.id_cargo = pa.id_cargo
LEFT JOIN (SELECT id_prestamo_aportante, SUM(monto) AS devuelto FROM saldo_favor WHERE estado = 'vigente'
           GROUP BY id_prestamo_aportante) sf ON sf.id_prestamo_aportante = pa.id_prestamo_aportante;

COMMIT;

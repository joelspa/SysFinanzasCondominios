-- database/schema.sql
-- Sistema de Gestión de Finanzas para Condominios (varios condominios, cada uno con sus departamentos)
-- Ejecutar en la base de datos desaweb2: todas las tablas se crean en el esquema final

CREATE SCHEMA IF NOT EXISTS final;
SET search_path TO final;

CREATE TABLE condominio (
    id_condominio INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre          VARCHAR(120) NOT NULL,
    direccion       VARCHAR(200) NOT NULL,
    nit             VARCHAR(30),
    telefono        VARCHAR(30),
    correo          VARCHAR(120),
    dia_vencimiento INT NOT NULL DEFAULT 10
                    CHECK (dia_vencimiento BETWEEN 1 AND 28)   -- día del mes en que vencen las expensas
);

-- Cada condominio define sus tipos de departamento y la cuota mensual (expensa) de cada uno
CREATE TABLE tipo_departamento (
    id_tipo_departamento INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_condominio        INT NOT NULL REFERENCES condominio(id_condominio),
    nombre               VARCHAR(60) NOT NULL,
    descripcion          VARCHAR(200),
    cuota_mensual        DECIMAL(18,2) NOT NULL CHECK (cuota_mensual >= 0),
    UNIQUE (id_condominio, nombre)                 -- el nombre se puede repetir en otro condominio
);

CREATE TABLE departamento (
    id_departamento      INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_condominio        INT NOT NULL REFERENCES condominio(id_condominio),
    numero               VARCHAR(15) NOT NULL,
    piso                 INT NOT NULL,
    estado               VARCHAR(15) NOT NULL DEFAULT 'activo'
                         CHECK (estado IN ('activo', 'inactivo')),
    id_tipo_departamento INT NOT NULL REFERENCES tipo_departamento(id_tipo_departamento),
    metros_cuadrados     DECIMAL(8,2) NOT NULL CHECK (metros_cuadrados > 0),
    UNIQUE (id_condominio, numero)
);

CREATE TABLE persona (
    id_persona INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre     VARCHAR(120) NOT NULL,
    documento  VARCHAR(20),                        -- CI o NIT (sale en los recibos)
    telefono   VARCHAR(25),
    correo     VARCHAR(120)
);

-- Propietarios: tabla intermedia que resuelve la relación N:M entre departamento y persona.
-- Un departamento puede tener copropietarios y una persona puede ser dueña de varios departamentos.
-- No se borran: al vender, el traspaso deja inactivo al anterior con su fecha de salida (historial).
-- Solo se registran propietarios (no inquilinos ni familiares): quien paga puede ser cualquier persona.
CREATE TABLE residente (
    id_residente    INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_departamento INT NOT NULL REFERENCES departamento(id_departamento),
    id_persona      INT NOT NULL REFERENCES persona(id_persona),
    tipo_relacion   VARCHAR(50) NOT NULL,          -- EN DESUSO (fase 9): siempre 'propietario'
    fecha_inicio    DATE NOT NULL,                 -- propietario desde
    fecha_fin       DATE,                          -- hasta (la registra el traspaso)
    estado          VARCHAR(15) NOT NULL DEFAULT 'activo'
                    CHECK (estado IN ('activo', 'inactivo')),
    CHECK (fecha_fin IS NULL OR fecha_fin >= fecha_inicio)
);
-- Una persona no puede figurar dos veces como propietaria vigente del mismo departamento
CREATE UNIQUE INDEX residente_activo_unico ON residente (id_departamento, id_persona) WHERE estado = 'activo';
COMMENT ON COLUMN residente.tipo_relacion IS 'En desuso desde la fase 9: solo se registran propietarios (siempre vale ''propietario'')';

CREATE TABLE tipo_ingreso (
    id_tipo_ingreso INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre          VARCHAR(100) NOT NULL UNIQUE,
    descripcion     VARCHAR(200)
);

CREATE TABLE usuario (
    id_usuario    INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre        VARCHAR(120) NOT NULL,
    correo        VARCHAR(120) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    rol           VARCHAR(30) NOT NULL DEFAULT 'admin'
                  CHECK (rol IN ('admin', 'tesorero')),
    activo        BOOLEAN NOT NULL DEFAULT TRUE   -- false: no puede iniciar sesión
);
-- El correo no distingue mayúsculas: Ana@x.com y ana@x.com no pueden ser de dos usuarios
-- (la aplicación lo guarda siempre en minúsculas)
CREATE UNIQUE INDEX usuario_correo_minusculas ON usuario (LOWER(correo));

-- Sesiones abiertas. Se guardan en la base para que no se pierdan al reiniciar el servidor.
-- Los nombres de las columnas los define la librería connect-pg-simple.
CREATE TABLE sesion (
    sid    VARCHAR PRIMARY KEY,
    sess   JSON NOT NULL,
    expire TIMESTAMP(6) NOT NULL
);
CREATE INDEX idx_sesion_expire ON sesion (expire);

-- Condominios que puede ver cada tesorero (el administrador ve todos y no necesita filas aquí)
CREATE TABLE usuario_condominio (
    id_usuario    INT NOT NULL REFERENCES usuario(id_usuario) ON DELETE CASCADE,
    id_condominio INT NOT NULL REFERENCES condominio(id_condominio) ON DELETE CASCADE,
    PRIMARY KEY (id_usuario, id_condominio)
);

-- Cargos: lo que debe cada departamento (expensas, multas, cuotas extraordinarias).
-- El estado (pendiente, parcial, pagado, vencido) no se guarda: se calcula en v_cargo.
CREATE TABLE cargo (
    id_cargo        INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_departamento INT NOT NULL REFERENCES departamento(id_departamento),
    id_responsable  INT REFERENCES persona(id_persona),   -- propietario al emitirlo; si queda impago, un traspaso lo pasa al nuevo propietario
    concepto        VARCHAR(180) NOT NULL,
    periodo         DATE NOT NULL,                 -- poner el día 1 del mes (ej. 2026-10-01)
    monto           DECIMAL(18,2) NOT NULL CHECK (monto > 0),
    vencimiento     DATE NOT NULL,
    UNIQUE (id_departamento, periodo, concepto)    -- evita cargos duplicados
);

-- Ingresos: el dinero que entra. Si aplica_deuda, se reparte entre los cargos del departamento
-- (del más antiguo al más nuevo) y lo que sobra queda como saldo a favor.
-- Sin departamento es un ingreso del condominio (alquiler del salón a un tercero, intereses del banco).
-- Cada ingreso es un recibo: una vez emitido no cambia de monto, fecha ni departamento; si hubo
-- un error se anula (queda quién y cuándo) y se registra otro.
CREATE TABLE ingreso (
    id_ingreso       INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_condominio    INT NOT NULL REFERENCES condominio(id_condominio),
    numero           INT NOT NULL,                    -- número de recibo, correlativo por condominio
    id_departamento  INT REFERENCES departamento(id_departamento),
    id_tipo_ingreso  INT NOT NULL REFERENCES tipo_ingreso(id_tipo_ingreso),
    id_usuario       INT NOT NULL REFERENCES usuario(id_usuario),
    concepto         VARCHAR(180) NOT NULL,
    monto            DECIMAL(18,2) NOT NULL CHECK (monto > 0),
    fecha            DATE NOT NULL DEFAULT CURRENT_DATE,
    metodo_pago      VARCHAR(50) NOT NULL,
    estado           VARCHAR(15) NOT NULL DEFAULT 'registrado'
                     CHECK (estado IN ('registrado', 'anulado')),
    aplica_deuda     BOOLEAN NOT NULL DEFAULT TRUE,   -- false: no paga deudas (ej. alquiler del salón)
    pagador           VARCHAR(120),                   -- «Recibí de» (puede ser otra persona)
    pagador_documento VARCHAR(20),                    -- CI o NIT de quien pagó
    referencia        VARCHAR(60),                    -- número de la transferencia o del QR
    fecha_registro    TIMESTAMP NOT NULL DEFAULT now(),   -- cuándo se cargó al sistema
    motivo_anulacion  VARCHAR(200),
    anulado_por       INT REFERENCES usuario(id_usuario),
    fecha_anulacion   TIMESTAMP,
    UNIQUE (id_condominio, numero),
    CONSTRAINT ingreso_sin_departamento_check CHECK (id_departamento IS NOT NULL OR aplica_deuda = FALSE)
);

-- Aplicación de pagos: un pago puede cubrir varios cargos y un cargo puede pagarse en varias partes
CREATE TABLE ingreso_cargo (
    id_ingreso_cargo INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_ingreso       INT NOT NULL REFERENCES ingreso(id_ingreso) ON DELETE CASCADE,
    id_cargo         INT NOT NULL REFERENCES cargo(id_cargo),
    monto            DECIMAL(18,2) NOT NULL CHECK (monto > 0),
    UNIQUE (id_ingreso, id_cargo)
);

-- Historial de traspasos de propiedad. La deuda es del departamento: al traspasarlo,
-- los cargos con saldo pendiente pasan a nombre del nuevo propietario.
CREATE TABLE traspaso (
    id_traspaso             INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_departamento         INT NOT NULL REFERENCES departamento(id_departamento),
    id_propietario_anterior INT REFERENCES persona(id_persona),       -- NULL si no tenía propietario
    id_propietario_nuevo    INT NOT NULL REFERENCES persona(id_persona),
    fecha                   DATE NOT NULL DEFAULT CURRENT_DATE,
    deuda_pendiente         DECIMAL(18,2) NOT NULL DEFAULT 0,        -- deuda que asumió el nuevo propietario
    observacion             VARCHAR(250),
    id_usuario              INT REFERENCES usuario(id_usuario),      -- quién lo registró
    CHECK (id_propietario_anterior IS NULL OR id_propietario_anterior <> id_propietario_nuevo)
);

CREATE TABLE tipo_egreso (
    id_tipo_egreso INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre         VARCHAR(100) NOT NULL UNIQUE,
    descripcion    VARCHAR(200)
);

-- Gastos del condominio. Igual que los recibos de pago: numerados por condominio y, una vez
-- emitidos, no cambian de monto ni de fecha (se anulan).
CREATE TABLE egreso (
    id_egreso      INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_condominio  INT NOT NULL REFERENCES condominio(id_condominio),
    numero         INT NOT NULL,                   -- número de comprobante, correlativo por condominio
    id_usuario     INT NOT NULL REFERENCES usuario(id_usuario),
    concepto       VARCHAR(180) NOT NULL,
    monto          DECIMAL(18,2) NOT NULL CHECK (monto > 0),
    fecha          DATE NOT NULL DEFAULT CURRENT_DATE,
    estado         VARCHAR(15) NOT NULL DEFAULT 'registrado'
                   CHECK (estado IN ('registrado', 'anulado')),
    id_tipo_egreso INT NOT NULL REFERENCES tipo_egreso(id_tipo_egreso),
    metodo_pago    VARCHAR(50) NOT NULL DEFAULT 'efectivo',
    proveedor        VARCHAR(150),                 -- a quién se le pagó
    numero_documento VARCHAR(50),                  -- factura o recibo del proveedor
    observacion      VARCHAR(250),
    fecha_registro   TIMESTAMP NOT NULL DEFAULT now(),   -- cuándo se cargó al sistema
    motivo_anulacion VARCHAR(200),
    anulado_por      INT REFERENCES usuario(id_usuario),
    fecha_anulacion  TIMESTAMP,
    UNIQUE (id_condominio, numero)
);

-- Depósitos (de la caja al banco) y retiros (del banco a la caja). No son ingresos ni gastos:
-- el dinero del condominio es el mismo, solo cambia de lugar. Sirven para que el saldo de la caja
-- y el del banco coincidan con la realidad. Igual que los recibos, no se editan: se anulan.
CREATE TABLE movimiento_caja (
    id_movimiento_caja INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_condominio      INT NOT NULL REFERENCES condominio(id_condominio),
    id_usuario         INT NOT NULL REFERENCES usuario(id_usuario),
    sentido            VARCHAR(15) NOT NULL CHECK (sentido IN ('caja_a_banco', 'banco_a_caja')),
    monto              DECIMAL(18,2) NOT NULL CHECK (monto > 0),
    fecha              DATE NOT NULL DEFAULT CURRENT_DATE,
    observacion        VARCHAR(250),                  -- ej. número de la boleta de depósito
    estado             VARCHAR(15) NOT NULL DEFAULT 'registrado'
                       CHECK (estado IN ('registrado', 'anulado')),
    fecha_registro     TIMESTAMP NOT NULL DEFAULT now(),
    motivo_anulacion   VARCHAR(200),
    anulado_por        INT REFERENCES usuario(id_usuario),
    fecha_anulacion    TIMESTAMP
);

-- ===== Fase 10: cuota extraordinaria y préstamo de la comunidad (mismo contenido que migracion_fase10.sql) =====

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

-- Vistas con los saldos calculados (los cambios de la fase 10 son aditivos: para los cargos e ingresos
-- ordinarios dan lo mismo que antes)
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

-- Datos iniciales
INSERT INTO condominio (nombre, direccion)
VALUES ('Mi Condominio', 'Santa Cruz de la Sierra');   -- cambiar por el real

INSERT INTO tipo_ingreso (nombre, descripcion) VALUES
    ('Expensas', 'Pago mensual de expensas'),
    ('Multa', 'Multas por incumplimiento de reglas'),
    ('Extraordinario', 'Cuotas o aportes extraordinarios'),
    ('Alquiler de área común', 'Salón de eventos, churrasquera, piscina, cancha'),
    ('Alquiler de parqueo', 'Parqueo o depósito adicional');

INSERT INTO tipo_departamento (id_condominio, nombre, descripcion, cuota_mensual) VALUES
    (1, 'Básico', '1 dormitorio', 350.00),
    (1, 'Clásico', '2 dormitorios', 500.00),
    (1, 'Suite', '1 suite con baño privado', 700.00),
    (1, 'Suite doble', '2 suites con baño privado', 950.00);

INSERT INTO tipo_egreso (nombre, descripcion) VALUES
    ('Servicios', 'Luz, agua e internet de áreas comunes'),
    ('Sueldos', 'Portero, seguridad, limpieza, jardinería'),
    ('Mantenimiento', 'Ascensor, piscina, bombas, jardín'),
    ('Reparaciones', 'Arreglos y daños'),
    ('Administrativos', 'Papelería, comisiones bancarias y otros');

-- Datos de ejemplo para los CRUD de persona, departamento y propietario
INSERT INTO persona (nombre, telefono, correo) VALUES
    ('Ana Pérez', '70000001', 'ana.perez@example.com'),
    ('Luis Gómez', '70000002', 'luis.gomez@example.com'),
    ('María Rojas', '70000003', 'maria.rojas@example.com');

INSERT INTO departamento (id_condominio, numero, piso, estado, id_tipo_departamento, metros_cuadrados) VALUES
    (1, 'A-101', 1, 'activo', 1, 55.00),
    (1, 'A-201', 2, 'activo', 2, 80.50),
    (1, 'B-301', 3, 'activo', 3, 95.00);

INSERT INTO residente (id_departamento, id_persona, tipo_relacion, fecha_inicio) VALUES
    (1, 1, 'propietario', '2025-01-15'),
    (2, 2, 'propietario', '2024-06-01');   -- B-301 queda sin propietario: así se ven los «Primeros pasos» del panel

-- Administrador inicial. Todavía no puede ingresar: después de crear la base ejecute
--   npm run demo      (usuarios de prueba del README, con contraseñas conocidas)
-- o asígnele su propia contraseña con
--   npm run admin -- admin@condominio.com SuContraseña
INSERT INTO usuario (nombre, correo, password_hash, rol) VALUES
    ('Administrador', 'admin@condominio.com', 'pendiente-login', 'admin');

-- Cargos de ejemplo: expensas de noviembre de cada departamento según la cuota de su tipo
INSERT INTO cargo (id_departamento, id_responsable, concepto, periodo, monto, vencimiento)
SELECT d.id_departamento, d.id_propietario, 'Expensas', '2026-11-01', d.cuota_mensual, '2026-11-10'
FROM v_departamento d;

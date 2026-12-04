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
    UNIQUE (id_condominio, nombre),                -- el nombre se puede repetir en otro condominio
    CONSTRAINT tipo_departamento_condominio_key UNIQUE (id_tipo_departamento, id_condominio)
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
    UNIQUE (id_condominio, numero),
    -- Las claves con el condominio impiden mezclar datos de dos condominios (fase 13): el tipo del
    -- departamento es de su mismo condominio, y lo mismo el departamento de un pago, plan o aporte
    CONSTRAINT departamento_condominio_key UNIQUE (id_departamento, id_condominio),
    CONSTRAINT departamento_tipo_condominio_fkey FOREIGN KEY (id_tipo_departamento, id_condominio)
        REFERENCES tipo_departamento (id_tipo_departamento, id_condominio)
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
    fecha_inicio    DATE NOT NULL,                 -- propietario desde
    fecha_fin       DATE,                          -- hasta (la registra el traspaso)
    estado          VARCHAR(15) NOT NULL DEFAULT 'activo'
                    CHECK (estado IN ('activo', 'inactivo')),
    CHECK (fecha_fin IS NULL OR fecha_fin >= fecha_inicio),
    CONSTRAINT residente_vigente_check CHECK (estado <> 'activo' OR fecha_fin IS NULL)   -- vigente: todavía sin fecha de salida
);
-- Una persona no puede figurar dos veces como propietaria vigente del mismo departamento
CREATE UNIQUE INDEX residente_activo_unico ON residente (id_departamento, id_persona) WHERE estado = 'activo';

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
    rol           VARCHAR(30) NOT NULL DEFAULT 'tesorero'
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
    CONSTRAINT ingreso_sin_departamento_check CHECK (id_departamento IS NOT NULL OR aplica_deuda = FALSE),
    CONSTRAINT ingreso_metodo_pago_check CHECK (metodo_pago IN ('efectivo', 'transferencia', 'QR', 'tarjeta')),
    CONSTRAINT ingreso_anulacion_check
        CHECK (estado <> 'anulado' OR (anulado_por IS NOT NULL AND fecha_anulacion IS NOT NULL AND motivo_anulacion IS NOT NULL)),
    CONSTRAINT ingreso_departamento_condominio_fkey FOREIGN KEY (id_departamento, id_condominio)
        REFERENCES departamento (id_departamento, id_condominio)
);
CREATE INDEX idx_ingreso_departamento ON ingreso (id_departamento) WHERE id_departamento IS NOT NULL;
CREATE INDEX idx_ingreso_condominio_fecha ON ingreso (id_condominio, fecha);

-- Aplicación de pagos: un pago puede cubrir varios cargos y un cargo puede pagarse en varias partes
CREATE TABLE ingreso_cargo (
    id_ingreso_cargo INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_ingreso       INT NOT NULL REFERENCES ingreso(id_ingreso) ON DELETE CASCADE,
    id_cargo         INT NOT NULL REFERENCES cargo(id_cargo),
    monto            DECIMAL(18,2) NOT NULL CHECK (monto > 0),
    UNIQUE (id_ingreso, id_cargo)
);
CREATE INDEX idx_ingreso_cargo_cargo ON ingreso_cargo (id_cargo);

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
    UNIQUE (id_condominio, numero),
    CONSTRAINT egreso_metodo_pago_check CHECK (metodo_pago IN ('efectivo', 'transferencia', 'QR', 'tarjeta')),
    CONSTRAINT egreso_anulacion_check
        CHECK (estado <> 'anulado' OR (anulado_por IS NOT NULL AND fecha_anulacion IS NOT NULL AND motivo_anulacion IS NOT NULL))
);
CREATE INDEX idx_egreso_condominio_fecha ON egreso (id_condominio, fecha);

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
    fecha_anulacion    TIMESTAMP,
    CONSTRAINT movimiento_caja_anulacion_check
        CHECK (estado <> 'anulado' OR (anulado_por IS NOT NULL AND fecha_anulacion IS NOT NULL AND motivo_anulacion IS NOT NULL))
);
CREATE INDEX idx_movimiento_caja_condominio_fecha ON movimiento_caja (id_condominio, fecha);

-- Fase 14: cierre de mes. Un mes ya rendido se cierra desde el Reporte mensual (y con él los anteriores):
-- ya no se registran, editan ni anulan pagos, gastos, depósitos o retiros, ni se crean o cambian cargos
-- de ese mes. Solo el administrador reabre el último mes cerrado, con motivo (no se borra el cierre).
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

-- ===== Fases 10, 12 y 13: cuota extraordinaria y plan de pagos (el resultado de migracion_fase10.sql, _fase12.sql y _fase13.sql) =====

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
    CHECK (estado <> 'rechazada' OR motivo_rechazo IS NOT NULL),
    CONSTRAINT solicitud_plan_pago_departamento_condominio_fkey FOREIGN KEY (id_departamento, id_condominio)
        REFERENCES departamento (id_departamento, id_condominio)
);
-- Un departamento no puede tener dos solicitudes pendientes a la vez
CREATE UNIQUE INDEX solicitud_plan_pago_pendiente ON solicitud_plan_pago (id_departamento) WHERE estado = 'pendiente';

-- Se crea al aprobar una solicitud, en la misma transacción que sus cuotas. El saldo y el estado
-- (activo/pagado) no se guardan: se calculan en v_plan_pago, igual que en los cargos.
-- Se puede cerrar antes de terminar (fase 13), con motivo, quién y cuándo:
--   anulado:    se aprobó por error y nadie pagó sus cuotas; la deuda vuelve como estaba
--   incumplido: el propietario dejó de pagar; las cuotas sin ningún pago se anulan y lo que falta
--               vuelve a los cargos originales como deuda vencida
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
    estado_cierre       VARCHAR(15) CONSTRAINT plan_pago_estado_cierre_check CHECK (estado_cierre IN ('anulado', 'incumplido')),
    fecha_cierre        TIMESTAMP,
    cerrado_por         INT CONSTRAINT plan_pago_cerrado_por_fkey REFERENCES usuario(id_usuario),
    motivo_cierre       VARCHAR(200),
    CHECK (cuota_mensual <= monto),
    CONSTRAINT plan_pago_cierre_check
        CHECK (estado_cierre IS NULL OR (fecha_cierre IS NOT NULL AND cerrado_por IS NOT NULL AND motivo_cierre IS NOT NULL)),
    CONSTRAINT plan_pago_departamento_condominio_fkey FOREIGN KEY (id_departamento, id_condominio)
        REFERENCES departamento (id_departamento, id_condominio)
);

-- Cargos atrasados que pasaron al plan, con lo que le faltaba pagar de cada uno al aprobarlo.
--   devuelto: lo que volvió al cargo al cerrar el plan antes de terminar (vuelve a ser deuda del cargo)
CREATE TABLE plan_pago_cargo (
    id_plan_pago_cargo INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_plan_pago       INT NOT NULL REFERENCES plan_pago(id_plan_pago),
    id_cargo           INT NOT NULL REFERENCES cargo(id_cargo),
    monto              DECIMAL(18,2) NOT NULL CHECK (monto > 0),
    UNIQUE (id_plan_pago, id_cargo),
    devuelto           DECIMAL(18,2) NOT NULL DEFAULT 0
                       CONSTRAINT plan_pago_cargo_devuelto_check CHECK (devuelto >= 0 AND devuelto <= monto)
);
CREATE INDEX idx_plan_pago_cargo_cargo ON plan_pago_cargo (id_cargo);

-- ===== Columnas nuevas de cargo (todas aceptan NULL: los cargos que ya existen no cambian) =====
--   tipo:          NULL = cargo ordinario (expensa, multa...); 'cuota_extraordinaria': su parte de una cuota;
--                  'cuota_plan_pago': una cuota de su plan de pagos
--   estado_cierre: NULL = normal; 'anulado' = se anuló su cuota extraordinaria o se cerró su plan de pagos
ALTER TABLE cargo ADD COLUMN tipo VARCHAR(25)
    CONSTRAINT cargo_tipo_check CHECK (tipo IN ('cuota_extraordinaria', 'cuota_plan_pago'));
ALTER TABLE cargo ADD COLUMN id_cuota_extraordinaria INT
    CONSTRAINT cargo_id_cuota_extraordinaria_fkey REFERENCES cuota_extraordinaria(id_cuota_extraordinaria);
ALTER TABLE cargo ADD COLUMN id_plan_pago INT
    CONSTRAINT cargo_id_plan_pago_fkey REFERENCES plan_pago(id_plan_pago);
ALTER TABLE cargo ADD COLUMN estado_cierre VARCHAR(25)
    CONSTRAINT cargo_estado_cierre_check CHECK (estado_cierre IN ('anulado'));
ALTER TABLE cargo ADD COLUMN fecha_cierre TIMESTAMP;
-- El cargo de una cuota va ligado a su cuota y la cuota de un plan, a su plan (los demás cargos, a ninguno)
ALTER TABLE cargo ADD CONSTRAINT cargo_tipo_cuota_check
    CHECK (CASE WHEN tipo = 'cuota_extraordinaria' THEN id_cuota_extraordinaria IS NOT NULL ELSE id_cuota_extraordinaria IS NULL END);
ALTER TABLE cargo ADD CONSTRAINT cargo_tipo_plan_check
    CHECK (CASE WHEN tipo = 'cuota_plan_pago' THEN id_plan_pago IS NOT NULL ELSE id_plan_pago IS NULL END);
-- Solo se anulan los cargos de una cuota extraordinaria (al anular la cuota) y las cuotas de un plan de pagos
-- (al cerrarlo), y con su fecha
ALTER TABLE cargo ADD CONSTRAINT cargo_cierre_check
    CHECK (estado_cierre IS NULL OR (tipo IN ('cuota_extraordinaria', 'cuota_plan_pago') AND fecha_cierre IS NOT NULL));
CREATE INDEX idx_cargo_cuota ON cargo (id_cuota_extraordinaria) WHERE id_cuota_extraordinaria IS NOT NULL;
CREATE INDEX idx_cargo_plan_pago ON cargo (id_plan_pago) WHERE id_plan_pago IS NOT NULL;
CREATE INDEX idx_cargo_responsable ON cargo (id_responsable);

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
    fecha_registro          TIMESTAMP NOT NULL DEFAULT now(),
    CONSTRAINT aporte_voluntario_departamento_condominio_fkey FOREIGN KEY (id_departamento, id_condominio)
        REFERENCES departamento (id_departamento, id_condominio)
);
CREATE INDEX idx_aporte_voluntario_cuota ON aporte_voluntario (id_cuota_extraordinaria);

-- Vistas con los saldos calculados (para los cargos e ingresos ordinarios dan lo mismo que antes de la fase 10)
-- Cargo con lo pagado, su saldo y su estado.
--   en_plan: lo que está en un plan de pagos (lo que pasó al plan menos lo que volvió al cerrarlo; 0 sin plan)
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
LEFT JOIN (SELECT id_cargo, SUM(monto - devuelto) AS en_plan FROM plan_pago_cargo GROUP BY id_cargo) p ON p.id_cargo = c.id_cargo;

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

INSERT INTO residente (id_departamento, id_persona, fecha_inicio) VALUES
    (1, 1, '2025-01-15'),
    (2, 2, '2024-06-01');   -- B-301 queda sin propietario: así se ven los «Primeros pasos» del panel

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

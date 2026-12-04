-- database/datos_iniciales.sql
-- Datos con los que arranca una base nueva. Se ejecuta UNA vez, después de database/schema.sql.
--   Catálogos:  tipos de ingreso y de gasto (los usan los formularios y los reportes)
--   Ejemplo:    un condominio con sus tipos de departamento, tres departamentos y dos propietarios
--   Acceso:     el administrador inicial (todavía sin contraseña, ver abajo)
-- Para ver el sistema con un año de movimientos: npm run demo y después npm run datos (README).

SET search_path TO final;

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

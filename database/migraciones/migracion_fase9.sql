-- database/migracion_fase9.sql
-- Fase 9: solo propietarios. El sistema deja de registrar inquilinos y familiares: a cada departamento
-- se le asignan únicamente sus propietarios (con su historial). Quien paga puede ser cualquier persona
-- («Recibí de» del recibo), así que los cobros no cambian.
-- Se ejecuta UNA sola vez sobre una base que ya tiene la fase 8:
--   npm run migrar -- database/migraciones/migracion_fase9.sql
-- (las instalaciones nuevas no la necesitan: schema.sql ya incluye estos cambios)
-- ATENCIÓN: quita los inquilinos y familiares asignados a los departamentos (las personas se conservan).

SET search_path TO final;

-- Se quitan las asignaciones que no son de propietario
DELETE FROM residente WHERE tipo_relacion <> 'propietario';

-- residente.tipo_relacion queda EN DESUSO: no se elimina (no se cambian columnas existentes), pero el
-- sistema ya no la lee ni filtra por ella. Como es NOT NULL, al insertar se guarda siempre 'propietario'.
COMMENT ON COLUMN residente.tipo_relacion IS 'En desuso desde la fase 9: solo se registran propietarios (siempre vale ''propietario'')';

-- Una persona no puede figurar dos veces como propietaria vigente del mismo departamento
CREATE UNIQUE INDEX residente_activo_unico ON residente (id_departamento, id_persona) WHERE estado = 'activo';

-- La vista cambia el nombre de una columna (residentes_activos -> propietarios_activos): se vuelve a crear
DROP VIEW v_departamento;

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

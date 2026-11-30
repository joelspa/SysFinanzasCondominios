const dao = require('./dao');
const { validarDepartamento } = require('../services/condominio');
const { personaDelCondominio, crearPersona, validarPersona } = require('../services/persona');
const objDao = new dao();

const SQL_TRASPASOS = "SELECT tr.id_traspaso, tr.id_departamento, d.numero AS departamento, TO_CHAR(tr.fecha, 'YYYY-MM-DD') AS fecha, "
    + 'tr.deuda_pendiente, tr.observacion, pa.nombre AS propietario_anterior, pn.nombre AS propietario_nuevo FROM traspaso tr '
    + 'JOIN departamento d ON d.id_departamento = tr.id_departamento '
    + 'LEFT JOIN persona pa ON pa.id_persona = tr.id_propietario_anterior '
    + 'JOIN persona pn ON pn.id_persona = tr.id_propietario_nuevo ';

class traspasoModel {
    constructor() { }

    // Devuelve el historial de traspasos del condominio y los departamentos y personas para el formulario
    //   todas: true para el administrador (ve a todas las personas; el tesorero, las de su condominio)
    ObtenerTraspasos(idCondominio, todas) {
        let sqlDepartamentos = 'SELECT id_departamento, numero, id_propietario, propietario, deuda, saldo_favor '
            + 'FROM v_departamento WHERE id_condominio = $1 ORDER BY numero';
        let sqlPersonas = 'SELECT p.id_persona, p.nombre, p.documento FROM persona p WHERE ($2 OR ' + personaDelCondominio('$1') + ') '
            + 'ORDER BY p.nombre';
        return Promise.all([
            objDao.consultar(SQL_TRASPASOS + 'WHERE d.id_condominio = $1 ORDER BY tr.fecha DESC, tr.id_traspaso DESC', [idCondominio]),
            objDao.consultar(sqlDepartamentos, [idCondominio]),
            objDao.consultar(sqlPersonas, [idCondominio, todas])
        ]).then(function (data) {
            return { Traspasos: data[0], Departamentos: data[1], Personas: data[2] };
        });
    }

    // Lo usa la ficha del departamento, que ya comprobó que es del condominio activo
    ObtenerPorDepartamento(idDepartamento) {
        return objDao.consultar(SQL_TRASPASOS + 'WHERE tr.id_departamento = $1 ORDER BY tr.fecha DESC, tr.id_traspaso DESC',
            [idDepartamento]);
    }

    // Transacción: cierra a los propietarios actuales (quedan en el historial con su fecha de salida),
    // registra al nuevo como único propietario vigente, le pasa la deuda pendiente y guarda el traspaso
    // con el monto transferido.
    // Regla del negocio: la deuda es del departamento, así que quien lo compra la asume. Los cargos
    // ya pagados quedan a nombre de quien era responsable (historial).
    // Las cuotas pendientes de un plan de pagos también son deuda del departamento: pasan al nuevo
    // propietario como cualquier cargo. Una solicitud de plan pendiente la pidió el dueño anterior:
    // se rechaza (el nuevo propietario puede pedir la suya).
    async RealizarTraspaso(idCondominio, data) {
        await validarDepartamento(idCondominio, data.id_departamento);
        return objDao.transaccion(async function (t) {
            // Bloqueos: el departamento (aunque todavía no tenga dueño, dos traspasos o un traspaso y una
            // asignación de propietario no se hacen a la vez) y sus propietarios vigentes. El segundo espera
            // a que termine el primero y ve al propietario ya cambiado. Primero la solicitud de plan pendiente, si
            // hay, en el mismo orden que la aprobación de un plan (solicitud y después departamento).
            await t.any("SELECT 1 FROM solicitud_plan_pago WHERE id_departamento = $1 AND id_condominio = $2 AND estado = 'pendiente' FOR UPDATE",
                [data.id_departamento, idCondominio]);
            await t.one('SELECT id_departamento FROM departamento WHERE id_departamento = $1 AND id_condominio = $2 FOR NO KEY UPDATE',
                [data.id_departamento, idCondominio]);
            let anteriores = await t.any("SELECT id_residente, id_persona, TO_CHAR(fecha_inicio, 'YYYY-MM-DD') AS fecha_inicio "
                + "FROM residente WHERE id_departamento = $1 AND estado = 'activo' "
                + 'ORDER BY fecha_inicio DESC, id_residente DESC FOR UPDATE', [data.id_departamento]);
            // El nuevo propietario puede registrarse en el mismo paso
            if (data.persona_nueva) {
                data = { ...data, id_propietario_nuevo: await crearPersona(t, data.persona_nueva) };
            } else {
                await validarPersona(t, idCondominio, data.id_propietario_nuevo, data.todas);
            }

            if (anteriores.some((a) => a.id_persona == data.id_propietario_nuevo)) {
                throw new Error('Esa persona ya es propietaria del departamento');
            }
            if (anteriores.some((a) => a.fecha_inicio > data.fecha)) {
                throw new Error('La fecha del traspaso no puede ser anterior al inicio del propietario actual');
            }

            let { deuda } = await t.one('SELECT COALESCE(SUM(saldo), 0) AS deuda FROM v_cargo WHERE id_departamento = $1',
                [data.id_departamento]);
            if (Number(deuda) > 0 && !data.confirmar_deuda) {
                throw new Error('El departamento tiene una deuda pendiente. Confirme que el nuevo propietario la asume para continuar');
            }

            if (anteriores.length > 0) {
                await t.none("UPDATE residente SET estado = 'inactivo', fecha_fin = $2 WHERE id_residente = ANY($1::int[])",
                    [anteriores.map((a) => a.id_residente), data.fecha]);
            }
            // tipo_relacion está en desuso (fase 9): se guarda 'propietario' porque la columna es NOT NULL
            await t.none("INSERT INTO residente (id_departamento, id_persona, fecha_inicio, estado, tipo_relacion) "
                + "VALUES ($1, $2, $3, 'activo', 'propietario')", [data.id_departamento, data.id_propietario_nuevo, data.fecha]);

            // También los que están en un plan de pagos: si el plan se cierra, su deuda vuelve a nombre del nuevo dueño
            await t.none('UPDATE cargo SET id_responsable = $2 WHERE id_cargo IN '
                + '(SELECT id_cargo FROM v_cargo WHERE id_departamento = $1 AND (saldo > 0 OR en_plan > 0))',
                [data.id_departamento, data.id_propietario_nuevo]);

            await t.none("UPDATE solicitud_plan_pago SET estado = 'rechazada', resuelta_por = $2, fecha_resolucion = now(), "
                + "motivo_rechazo = 'Se traspasó el departamento: el nuevo propietario puede pedir su propio plan' "
                + "WHERE id_departamento = $1 AND estado = 'pendiente'", [data.id_departamento, data.id_usuario]);

            let sql = 'INSERT INTO traspaso (id_departamento, id_propietario_anterior, id_propietario_nuevo, fecha, deuda_pendiente, '
                + 'observacion, id_usuario) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id_traspaso';
            return t.one(sql, [data.id_departamento, anteriores.length > 0 ? anteriores[0].id_persona : null,
                data.id_propietario_nuevo, data.fecha, deuda, data.observacion, data.id_usuario]);
        });
    }
}

module.exports = traspasoModel;

const dao = require('./dao');
const { validarDepartamento } = require('../services/condominio');
const objDao = new dao();

const SQL_TRASPASOS = "SELECT tr.id_traspaso, tr.id_departamento, d.numero AS departamento, TO_CHAR(tr.fecha, 'YYYY-MM-DD') AS fecha, "
    + 'tr.deuda_pendiente, tr.observacion, pa.nombre AS propietario_anterior, pn.nombre AS propietario_nuevo FROM traspaso tr '
    + 'JOIN departamento d ON d.id_departamento = tr.id_departamento '
    + 'LEFT JOIN persona pa ON pa.id_persona = tr.id_propietario_anterior '
    + 'JOIN persona pn ON pn.id_persona = tr.id_propietario_nuevo ';

class traspasoModel {
    constructor() { }

    // Devuelve el historial de traspasos del condominio y los departamentos y personas para el formulario
    ObtenerTraspasos(idCondominio) {
        let sqlDepartamentos = 'SELECT id_departamento, numero, id_propietario, propietario, deuda, saldo_favor, credito_favor '
            + 'FROM v_departamento WHERE id_condominio = $1 ORDER BY numero';
        return Promise.all([
            objDao.consultar(SQL_TRASPASOS + 'WHERE d.id_condominio = $1 ORDER BY tr.fecha DESC, tr.id_traspaso DESC', [idCondominio]),
            objDao.consultar(sqlDepartamentos, [idCondominio]),
            objDao.consultar('SELECT id_persona, nombre FROM persona ORDER BY nombre')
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
    // PENDIENTE (fuera de alcance por ahora): qué pasa con un préstamo de la comunidad o con el saldo a favor
    // por devolución si se vende el departamento. Hoy las cuotas de devolución pendientes pasan al nuevo
    // dueño como cualquier cargo, y el saldo a favor queda en el departamento.
    async RealizarTraspaso(idCondominio, data) {
        await validarDepartamento(idCondominio, data.id_departamento);
        return objDao.transaccion(async function (t) {
            // FOR UPDATE: si dos personas registran a la vez un traspaso del mismo departamento, la segunda
            // espera a que termine la primera y ve al propietario ya cambiado
            let anteriores = await t.any("SELECT id_residente, id_persona, TO_CHAR(fecha_inicio, 'YYYY-MM-DD') AS fecha_inicio "
                + "FROM residente WHERE id_departamento = $1 AND estado = 'activo' "
                + 'ORDER BY fecha_inicio DESC, id_residente DESC FOR UPDATE', [data.id_departamento]);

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

            await t.none('UPDATE cargo SET id_responsable = $2 WHERE id_cargo IN '
                + '(SELECT id_cargo FROM v_cargo WHERE id_departamento = $1 AND saldo > 0)',
                [data.id_departamento, data.id_propietario_nuevo]);

            let sql = 'INSERT INTO traspaso (id_departamento, id_propietario_anterior, id_propietario_nuevo, fecha, deuda_pendiente, '
                + 'observacion, id_usuario) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id_traspaso';
            return t.one(sql, [data.id_departamento, anteriores.length > 0 ? anteriores[0].id_persona : null,
                data.id_propietario_nuevo, data.fecha, deuda, data.observacion, data.id_usuario]);
        });
    }
}

module.exports = traspasoModel;

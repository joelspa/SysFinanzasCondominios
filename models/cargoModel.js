const dao = require('../dao/dao');
const { aplicar } = require('../services/aplicarPagos');
const { generarExpensas } = require('../services/expensas');
const { validarDepartamento } = require('../services/condominio');
const { validarMesAbierto } = require('../services/cierreMes');
const objDao = new dao();

const SQL_CARGOS = "SELECT c.id_cargo, c.id_departamento, d.numero AS departamento, c.concepto, "
    + "TO_CHAR(c.periodo, 'YYYY-MM') AS periodo, TO_CHAR(c.vencimiento, 'YYYY-MM-DD') AS vencimiento, "
    + 'c.monto, c.pagado, c.saldo, c.estado, c.en_plan, c.tipo, c.id_cuota_extraordinaria, c.id_plan_pago, c.id_responsable, '
    + 'p.nombre AS responsable FROM v_cargo c '
    + 'JOIN departamento d ON d.id_departamento = c.id_departamento '
    + 'LEFT JOIN persona p ON p.id_persona = c.id_responsable ';

// Condición para que una consulta por id_cargo solo alcance los cargos del condominio ($N = id_condominio)
const delCondominio = (parametro) => 'id_departamento IN (SELECT id_departamento FROM departamento WHERE id_condominio = ' + parametro + ')';

// Los cargos de una cuota extraordinaria, las cuotas de un plan de pagos y los cargos que pasaron a un plan
// no se editan ni se eliminan uno por uno. Devuelve el motivo, o null si el cargo se puede cambiar.
function motivoBloqueo(cargo) {
    if (cargo.tipo === 'cuota_extraordinaria') {
        return 'Este cargo es de una cuota extraordinaria: no se edita ni se elimina. Si hubo un error, anule la cuota en Cuotas extraordinarias';
    }
    if (cargo.tipo === 'cuota_plan_pago') {
        return 'Este cargo es una cuota de un plan de pagos: no se edita ni se elimina';
    }
    if (Number(cargo.en_plan) > 0) {
        return 'Este cargo pasó a un plan de pagos: no se edita ni se elimina';
    }
    return null;
}

// Bloquea el departamento del cargo ($1) hasta el final de la transacción. Es el mismo bloqueo que la
// aprobación de un plan de pagos: así el cargo no pasa a un plan mientras se revisa y se cambia.
const SQL_BLOQUEAR_DEPARTAMENTO = 'SELECT 1 FROM departamento WHERE id_departamento = '
    + '(SELECT id_departamento FROM cargo WHERE id_cargo = $1) AND id_condominio = $2 FOR NO KEY UPDATE';

// 'YYYY-MM' del formulario -> primer día del mes para la columna periodo
const fechaPeriodo = (periodo) => periodo ? periodo + '-01' : null;

// Período del cargo ('YYYY-MM'), o null si no tiene o no es de este condominio
async function periodoDe(t, idCondominio, idCargo) {
    let fila = await t.oneOrNone("SELECT TO_CHAR(periodo, 'YYYY-MM') AS periodo FROM cargo WHERE id_cargo = $1 AND " + delCondominio('$2'),
        [idCargo, idCondominio]);
    return fila && fila.periodo;
}

// Todos los métodos reciben primero el condominio activo: cada condominio ve y cambia solo sus cargos
class cargoModel {
    constructor() { }

    // Devuelve los cargos con lo pagado y su saldo, los departamentos para el formulario
    // y el día de vencimiento configurado (para proponerlo al emitir)
    ObtenerCargos(idCondominio) {
        let sqlDepartamentos = 'SELECT id_departamento, numero, estado, cuota_mensual, propietario '
            + 'FROM v_departamento WHERE id_condominio = $1 ORDER BY numero';
        return Promise.all([
            // Los cargos de una cuota anulada no se cobran: no se listan (quedan en el historial de la cuota)
            objDao.consultar(SQL_CARGOS + "WHERE d.id_condominio = $1 AND c.estado <> 'anulado' ORDER BY c.periodo DESC, d.numero, c.id_cargo",
                [idCondominio]),
            objDao.consultar(sqlDepartamentos, [idCondominio]),
            objDao.obtenerUno('SELECT dia_vencimiento FROM condominio WHERE id_condominio = $1', [idCondominio])
        ]).then(function (data) {
            return { Cargos: data[0], Departamentos: data[1], DiaVencimiento: data[2].dia_vencimiento };
        });
    }

    // Transacción: crea el cargo a nombre del propietario actual y le aplica el saldo a favor que hubiera
    async GuardarCargo(idCondominio, data) {
        await validarDepartamento(idCondominio, data.id_departamento);
        let sql = 'INSERT INTO cargo (id_departamento, id_responsable, concepto, periodo, monto, vencimiento) '
            + 'VALUES ($1, (SELECT id_propietario FROM v_departamento WHERE id_departamento = $1), $2, $3, $4, $5) '
            + 'RETURNING id_cargo';
        let params = [data.id_departamento, data.concepto, fechaPeriodo(data.periodo), data.monto, data.vencimiento];
        return objDao.transaccion(async function (t) {
            await validarMesAbierto(t, idCondominio, data.periodo);
            let nuevo = await t.one(sql, params);
            await aplicar(t, data.id_departamento);
            return nuevo;
        });
    }

    // Transacción: actualiza el cargo (el departamento no cambia). Lo ya pagado no se toca (los recibos
    // emitidos no cambian), así que el monto no puede quedar por debajo de lo pagado. Si el monto sube
    // y el departamento tiene saldo a favor, se aplica a la diferencia.
    ActualizarCargo(idCondominio, data) {
        let sql = 'UPDATE cargo SET concepto = $1, periodo = $2, monto = $3, vencimiento = $4 WHERE id_cargo = $5';
        let params = [data.concepto, fechaPeriodo(data.periodo), data.monto, data.vencimiento, data.id_cargo];
        return objDao.transaccion(async function (t) {
            // Ni el mes que tenía ni al que se cambia pueden estar cerrados
            await validarMesAbierto(t, idCondominio, await periodoDe(t, idCondominio, data.id_cargo));
            await validarMesAbierto(t, idCondominio, data.periodo);
            await t.any(SQL_BLOQUEAR_DEPARTAMENTO, [data.id_cargo, idCondominio]);
            let cargo = await t.oneOrNone('SELECT id_departamento, pagado, tipo, en_plan FROM v_cargo WHERE id_cargo = $1 AND ' + delCondominio('$2'),
                [data.id_cargo, idCondominio]);
            if (!cargo) {
                throw new Error('El cargo no existe');
            }
            if (motivoBloqueo(cargo)) {
                throw new Error(motivoBloqueo(cargo));
            }
            if (Number(data.monto) < Number(cargo.pagado)) {
                throw new Error('Este cargo ya tiene pagos por Bs ' + cargo.pagado
                    + ': el monto no puede ser menor. Para bajarlo más, anule primero esos pagos');
            }
            await t.none(sql, params);
            await aplicar(t, cargo.id_departamento);
        });
    }

    // Un cargo con pagos no se elimina: quedaría dinero cobrado sin respaldo
    EliminarCargo(idCondominio, data) {
        let params = [data.id_cargo, idCondominio];
        return objDao.transaccion(async function (t) {
            await validarMesAbierto(t, idCondominio, await periodoDe(t, idCondominio, data.id_cargo));
            await t.any(SQL_BLOQUEAR_DEPARTAMENTO, params);
            let cargo = await t.oneOrNone('SELECT pagado, tipo, en_plan FROM v_cargo WHERE id_cargo = $1 AND ' + delCondominio('$2'), params);
            if (cargo && motivoBloqueo(cargo)) {
                throw new Error(motivoBloqueo(cargo));
            }
            if (cargo && Number(cargo.pagado) > 0) {
                throw new Error('No se puede eliminar un cargo que ya tiene pagos aplicados. Anule primero esos pagos');
            }
            await t.none('DELETE FROM cargo WHERE id_cargo = $1 AND ' + delCondominio('$2'), params);
        });
    }

    // Transacción: emite las expensas del mes y aplica el saldo a favor de cada departamento
    GenerarExpensas(idCondominio, data) {
        return objDao.transaccion(async function (t) {
            await validarMesAbierto(t, idCondominio, data.periodo);
            let creados = await generarExpensas(t, idCondominio, data.periodo, data.dia_vencimiento);
            // aplicar() bloquea cada departamento: siempre en el mismo orden (por id), como la emisión y la
            // anulación de una cuota, para que dos de estas operaciones a la vez no se esperen en círculo
            creados.sort((a, b) => a.id_departamento - b.id_departamento);
            for (let fila of creados) {
                await aplicar(t, fila.id_departamento);
            }
            return { Creados: creados.length };
        });
    }
}

module.exports = cargoModel;

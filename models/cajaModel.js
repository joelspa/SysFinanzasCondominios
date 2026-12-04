const dao = require('./dao');
const { calcularSaldos, origenDe } = require('../services/caja');
const { validarMesAbierto } = require('../services/cierreMes');
const objDao = new dao();

// Total de una tabla de movimientos del condominio ($1), contando solo los registrados (no anulados)
const total = (tabla, condicion = '') => '(SELECT COALESCE(SUM(monto), 0) FROM ' + tabla
    + " WHERE estado = 'registrado' AND id_condominio = $1" + condicion + ')';
const MES_ACTUAL = " AND fecha >= DATE_TRUNC('month', CURRENT_DATE)";
const EN_EFECTIVO = " AND metodo_pago = 'efectivo'";

// Totales con los que services/caja.js calcula el disponible, lo que hay en caja y lo que hay en el banco.
//   filtro: condición adicional para contar solo una parte de los movimientos
const totales = (filtro = '') => total('ingreso', filtro) + ' AS ingresos, ' + total('egreso', filtro) + ' AS egresos, '
    + total('ingreso', EN_EFECTIVO + filtro) + ' AS ingresos_efectivo, ' + total('egreso', EN_EFECTIVO + filtro) + ' AS egresos_efectivo, '
    + total('movimiento_caja', " AND sentido = 'caja_a_banco'" + filtro) + ' AS depositado, '
    + total('movimiento_caja', " AND sentido = 'banco_a_caja'" + filtro) + ' AS retirado';

// Saldos de hoy, más lo cobrado y gastado en el mes actual
const SQL_TOTALES = 'SELECT ' + totales() + ', '
    + total('ingreso', MES_ACTUAL) + ' AS ingresos_mes, ' + total('egreso', MES_ACTUAL) + ' AS egresos_mes';

// Saldos con los que el condominio empezó un día: solo cuenta lo anterior a esa fecha ($2)
const SQL_TOTALES_ANTES = 'SELECT ' + totales(' AND fecha < $2');

// Saldos al terminar un día: cuenta todo hasta esa fecha ($2), incluida
const SQL_TOTALES_HASTA = 'SELECT ' + totales(' AND fecha <= $2');

const SQL_MOVIMIENTOS = "SELECT m.id_movimiento_caja, m.sentido, m.monto, TO_CHAR(m.fecha, 'YYYY-MM-DD') AS fecha, m.observacion, "
    + 'm.estado, m.motivo_anulacion, u.nombre AS usuario, ua.nombre AS anulado_por, '
    + "TO_CHAR(m.fecha_anulacion, 'YYYY-MM-DD') AS fecha_anulacion FROM movimiento_caja m "
    + 'JOIN usuario u ON u.id_usuario = m.id_usuario LEFT JOIN usuario ua ON ua.id_usuario = m.anulado_por ';

// Lanza un error si la caja o el banco están en negativo. cuando: ' el YYYY-MM-DD' o '' (hoy)
function revisarSaldos(saldos, cuando) {
    if (Number(saldos.efectivo) < 0) {
        throw new Error('No se puede: la caja quedaría en Bs ' + saldos.efectivo + cuando
            + '. Revise los depósitos y retiros en Caja y banco.');
    }
    if (Number(saldos.banco) < 0) {
        throw new Error('No se puede: el banco quedaría en Bs ' + saldos.banco + cuando
            + '. Revise los depósitos y retiros en Caja y banco.');
    }
}

// Todos los métodos reciben primero el condominio activo: cada condominio tiene su caja y su banco
class cajaModel {
    constructor() { }

    // Saldos del condominio: disponible, en caja y en banco (también los usan Gastos y el panel)
    async ObtenerSaldos(idCondominio) {
        return calcularSaldos(await objDao.obtenerUno(SQL_TOTALES, [idCondominio]));
    }

    // Saldos que había al empezar una fecha ('YYYY-MM-DD'): los usa el reporte mensual como saldo
    // inicial (primer día del mes) y saldo final (primer día del mes siguiente)
    async ObtenerSaldosAntesDe(idCondominio, fecha) {
        return calcularSaldos(await objDao.obtenerUno(SQL_TOTALES_ANTES, [idCondominio, fecha]));
    }

    // Devuelve los saldos y los depósitos y retiros entre la caja y el banco
    async ObtenerCaja(idCondominio) {
        let [saldos, movimientos] = await Promise.all([
            this.ObtenerSaldos(idCondominio),
            objDao.consultar(SQL_MOVIMIENTOS + 'WHERE m.id_condominio = $1 ORDER BY m.fecha DESC, m.id_movimiento_caja DESC', [idCondominio])
        ]);
        return { Saldos: saldos, Movimientos: movimientos };
    }

    // Transacción: comprueba que el dinero esté en el lugar de donde se quiere sacar y registra el movimiento.
    // Se revisa el saldo de hoy y también el del día del movimiento (si es de una fecha pasada, ese día
    // tenía que haber dinero).
    GuardarMovimiento(idCondominio, data) {
        let sql = 'INSERT INTO movimiento_caja (id_condominio, id_usuario, sentido, monto, fecha, observacion) '
            + 'VALUES ($1, $2, $3, $4, $5, $6) RETURNING id_movimiento_caja';
        return objDao.transaccion(async function (t) {
            // Bloquea el condominio: si dos personas mueven dinero a la vez, la segunda espera y ve el saldo ya descontado
            await t.one('SELECT id_condominio FROM condominio WHERE id_condominio = $1 FOR NO KEY UPDATE', [idCondominio]);
            await validarMesAbierto(t, idCondominio, data.fecha);
            let hoy = origenDe(data.sentido, calcularSaldos(await t.one(SQL_TOTALES, [idCondominio])));
            let eseDia = origenDe(data.sentido, calcularSaldos(await t.one(SQL_TOTALES_HASTA, [idCondominio, data.fecha])));
            if (Number(data.monto) > hoy.disponible) {
                throw new Error('No se puede mover Bs ' + Number(data.monto).toFixed(2) + ': en ' + hoy.nombre
                    + ' solo hay Bs ' + hoy.disponible.toFixed(2));
            }
            if (Number(data.monto) > eseDia.disponible) {
                throw new Error('No se puede mover Bs ' + Number(data.monto).toFixed(2) + ' con fecha ' + data.fecha + ': ese día en '
                    + eseDia.nombre + ' solo había Bs ' + eseDia.disponible.toFixed(2));
            }
            return t.one(sql, [idCondominio, data.id_usuario, data.sentido, data.monto, data.fecha, data.observacion]);
        });
    }

    // Se llama dentro de una transacción, después de registrar un gasto o de anular un pago o un movimiento,
    // con el condominio ya bloqueado: ni la caja ni el banco pueden quedar en negativo, ni hoy ni el día del
    // movimiento (fecha 'YYYY-MM-DD', si se indica). Si quedan en negativo, el error deshace la transacción.
    async ComprobarSaldos(t, idCondominio, fecha) {
        let hoy = calcularSaldos(await t.one(SQL_TOTALES, [idCondominio]));
        revisarSaldos(hoy, '');
        if (fecha) {
            let eseDia = calcularSaldos(await t.one(SQL_TOTALES_HASTA, [idCondominio, fecha]));
            revisarSaldos(eseDia, ' el ' + fecha);
        }
    }

    // Los movimientos no se editan ni se eliminan, se anulan: quedan en el historial con el motivo, quién y cuándo.
    // Anular un depósito saca el dinero del banco (y un retiro, de la caja): si ya se gastó, no se puede.
    AnularMovimiento(idCondominio, data) {
        let sql = "UPDATE movimiento_caja SET estado = 'anulado', motivo_anulacion = $2, anulado_por = $3, fecha_anulacion = now() "
            + "WHERE id_movimiento_caja = $1 AND id_condominio = $4 AND estado = 'registrado' RETURNING TO_CHAR(fecha, 'YYYY-MM-DD') AS fecha";
        let modelo = this;
        return objDao.transaccion(async function (t) {
            await t.one('SELECT id_condominio FROM condominio WHERE id_condominio = $1 FOR NO KEY UPDATE', [idCondominio]);
            let anulado = await t.oneOrNone(sql, [data.id_movimiento_caja, data.motivo, data.id_usuario, idCondominio]);
            if (!anulado) {
                throw new Error('El movimiento no existe o ya estaba anulado');
            }
            await validarMesAbierto(t, idCondominio, anulado.fecha);
            await modelo.ComprobarSaldos(t, idCondominio, anulado.fecha);
        });
    }
}

module.exports = cajaModel;

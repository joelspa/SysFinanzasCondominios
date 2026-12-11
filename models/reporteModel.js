const dao = require('../dao/dao');
const cajaModel = require('./cajaModel');
const { rangoDelMes } = require('../utils/periodo');
const { hoy } = require('../utils/fecha');
const { nombreMes, ultimoMesCerrado } = require('../services/cierreMes');
const objDao = new dao();
const objCajaModel = new cajaModel();

// Movimientos registrados (no anulados) del condominio ($1) dentro del mes ($2 <= fecha < $3)
const DEL_MES = "estado = 'registrado' AND id_condominio = $1 AND fecha >= $2 AND fecha < $3";

const SQL_INGRESOS = 'SELECT t.nombre AS tipo, COUNT(*)::int AS cantidad, SUM(i.monto) AS monto FROM ingreso i '
    + 'JOIN tipo_ingreso t ON t.id_tipo_ingreso = i.id_tipo_ingreso WHERE ' + DEL_MES + ' GROUP BY t.nombre ORDER BY monto DESC';

const SQL_EGRESOS = "SELECT e.id_egreso, e.numero, TO_CHAR(e.fecha, 'YYYY-MM-DD') AS fecha, e.concepto, t.nombre AS tipo, e.proveedor, "
    + 'e.numero_documento, e.metodo_pago, e.monto FROM egreso e '
    + 'JOIN tipo_egreso t ON t.id_tipo_egreso = e.id_tipo_egreso WHERE ' + DEL_MES + ' ORDER BY e.fecha, e.numero';

// Cobranza de los cargos emitidos para ese mes ($2 = primer día del mes), medida al cierre del mes ($3 = día 1
// del mes siguiente): lo cobrado son los pagos con fecha hasta fin de mes. Así el reporte de un mes pasado da
// siempre lo mismo, aunque después se cobre lo atrasado o la deuda pase a un plan de pagos. Los cargos anulados
// (de una cuota extraordinaria o de un plan cerrado) cuentan solo si se anularon después de ese mes.
// Las cuotas de un plan de pagos no cuentan como emitido: son deuda de meses anteriores que ya se contó en el
// cargo original (si contaran, la misma deuda saldría dos veces).
const SQL_COBRANZA = 'SELECT COUNT(*)::int AS cargos, COALESCE(SUM(c.monto), 0) AS emitido, COALESCE(SUM(p.cobrado), 0) AS cobrado, '
    + 'COALESCE(SUM(c.monto), 0) - COALESCE(SUM(p.cobrado), 0) AS pendiente FROM cargo c '
    + 'JOIN departamento d ON d.id_departamento = c.id_departamento '
    + 'LEFT JOIN (SELECT ic.id_cargo, SUM(ic.monto) AS cobrado FROM ingreso_cargo ic JOIN ingreso i ON i.id_ingreso = ic.id_ingreso '
    + "WHERE i.estado = 'registrado' AND i.fecha < $3 GROUP BY ic.id_cargo) p ON p.id_cargo = c.id_cargo "
    + 'WHERE d.id_condominio = $1 AND c.periodo = $2 AND (c.estado_cierre IS NULL OR c.fecha_cierre >= $3) '
    + "AND c.tipo IS DISTINCT FROM 'cuota_plan_pago'";

// Departamentos con cargos vencidos HOY (el día en que se imprime): cuánto deben y desde qué mes
const SQL_MOROSOS = "SELECT v.id_departamento, v.numero, v.propietario, COUNT(*)::int AS cargos, SUM(c.saldo) AS deuda, "
    + "TO_CHAR(MIN(c.periodo), 'YYYY-MM') AS desde FROM v_cargo c "
    + 'JOIN v_departamento v ON v.id_departamento = c.id_departamento '
    + "WHERE v.id_condominio = $1 AND c.estado = 'vencido' "
    + 'GROUP BY v.id_departamento, v.numero, v.propietario ORDER BY deuda DESC, v.numero';

// Cierre vigente que cubre el mes ($2 = primer día): el de ese mes o, si se cerró uno posterior, el primero de ellos
const SQL_CIERRE = "SELECT TO_CHAR(c.periodo, 'YYYY-MM') AS periodo, TO_CHAR(c.fecha_cierre, 'YYYY-MM-DD') AS fecha_cierre, "
    + 'u.nombre AS cerrado_por FROM cierre_mes c JOIN usuario u ON u.id_usuario = c.cerrado_por '
    + 'WHERE c.id_condominio = $1 AND c.reabierto_por IS NULL AND c.periodo >= $2 ORDER BY c.periodo LIMIT 1';

const SQL_ULTIMO_CERRADO = "SELECT TO_CHAR(MAX(periodo), 'YYYY-MM') AS periodo FROM cierre_mes WHERE id_condominio = $1 AND reabierto_por IS NULL";

class reporteModel {
    constructor() { }

    // Rendición de cuentas de un mes ('YYYY-MM') del condominio: con cuánto empezó, qué entró,
    // qué salió, con cuánto terminó, cómo va la cobranza de ese mes y quiénes están en mora hoy.
    // También si el mes está cerrado (Cierre: null si está abierto) y cuál es el último mes cerrado.
    async ObtenerMensual(idCondominio, periodo) {
        let { desde, hasta } = rangoDelMes(periodo);
        let mes = [idCondominio, desde, hasta];
        let [condominio, saldoInicial, saldoFinal, ingresos, egresos, cobranza, morosos, cierre, ultimoCerrado] = await Promise.all([
            objDao.obtenerUno('SELECT nombre, direccion, nit, telefono, correo FROM condominio WHERE id_condominio = $1', [idCondominio]),
            objCajaModel.ObtenerSaldosAntesDe(idCondominio, desde),
            objCajaModel.ObtenerSaldosAntesDe(idCondominio, hasta),
            objDao.consultar(SQL_INGRESOS, mes),
            objDao.consultar(SQL_EGRESOS, mes),
            objDao.obtenerUno(SQL_COBRANZA, mes),
            objDao.consultar(SQL_MOROSOS, [idCondominio]),
            objDao.obtenerUno(SQL_CIERRE, [idCondominio, desde]),
            objDao.obtenerUno(SQL_ULTIMO_CERRADO, [idCondominio])
        ]);
        return {
            Condominio: condominio, Periodo: periodo, SaldoInicial: saldoInicial, SaldoFinal: saldoFinal,
            Ingresos: ingresos, Egresos: egresos, Cobranza: cobranza, Morosos: morosos,
            Cierre: cierre, UltimoCerrado: ultimoCerrado.periodo
        };
    }

    // Transacción: cierra el mes ('YYYY-MM') y con él los anteriores que seguían abiertos.
    // Solo un mes que ya terminó, y posterior al último cerrado.
    CerrarMes(idCondominio, periodo, idUsuario) {
        return objDao.transaccion(async function (t) {
            // Bloquea el condominio: espera a que termine lo que se esté registrando en ese mes
            await t.one('SELECT id_condominio FROM condominio WHERE id_condominio = $1 FOR NO KEY UPDATE', [idCondominio]);
            if (periodo >= hoy().slice(0, 7)) {
                throw new Error('Solo se puede cerrar un mes que ya terminó');
            }
            let ultimo = await ultimoMesCerrado(t, idCondominio);
            if (ultimo && periodo <= ultimo) {
                throw new Error('El mes de ' + nombreMes(periodo) + ' ya está cerrado');
            }
            await t.none('INSERT INTO cierre_mes (id_condominio, periodo, cerrado_por) VALUES ($1, $2, $3)',
                [idCondominio, periodo + '-01', idUsuario]);
        });
    }

    // Transacción: reabre el último mes cerrado (si se cerró de golpe junto con meses anteriores, esos también
    // vuelven a quedar abiertos). El cierre no se borra: queda quién lo reabrió, cuándo y por qué.
    ReabrirMes(idCondominio, periodo, motivo, idUsuario) {
        return objDao.transaccion(async function (t) {
            await t.one('SELECT id_condominio FROM condominio WHERE id_condominio = $1 FOR NO KEY UPDATE', [idCondominio]);
            let ultimo = await ultimoMesCerrado(t, idCondominio);
            if (ultimo !== periodo) {
                throw new Error(ultimo ? 'Solo se puede reabrir el último mes cerrado: ' + nombreMes(ultimo) : 'No hay meses cerrados');
            }
            await t.none('UPDATE cierre_mes SET reabierto_por = $3, fecha_reapertura = now(), motivo_reapertura = $4 '
                + 'WHERE id_condominio = $1 AND periodo = $2 AND reabierto_por IS NULL', [idCondominio, periodo + '-01', idUsuario, motivo]);
        });
    }
}

module.exports = reporteModel;

const dao = require('./dao');
const objDao = new dao();

// Rendimiento del negocio (solo el administrador): ingresos, gastos y cobranza de TODOS los condominios en
// un período, comparados con el período anterior del mismo largo. Solo lee: no cambia nada.
// Cuenta solo los movimientos registrados (los anulados no).
// Todas las consultas reciben el rango: $1 = desde, $2 = hasta (no entra), $3 = desde anterior, $4 = hasta anterior.

// Suma de los movimientos del condominio c en una tabla, entre dos fechas
const suma = (tabla, desde, hasta) => '(SELECT COALESCE(SUM(x.monto), 0) FROM ' + tabla + ' x WHERE x.id_condominio = c.id_condominio '
    + "AND x.estado = 'registrado' AND x.fecha >= " + desde + ' AND x.fecha < ' + hasta + ')';

// Un valor calculado sobre los cargos del condominio c emitidos para los meses del período (sin anulados).
// Lo que pasó a un plan de pagos no se cuenta en el cargo original: se cobra en las cuotas del plan.
const cargosDelPeriodo = (valor) => '(SELECT COALESCE(' + valor + ', 0) FROM v_cargo v JOIN departamento d ON d.id_departamento = v.id_departamento '
    + "WHERE d.id_condominio = c.id_condominio AND v.estado <> 'anulado' AND v.periodo >= $1 AND v.periodo < $2)";

// Una fila por condominio
//   emitido / cobrado: cobranza de los cargos de los meses del período (cobranza efectiva = cobrado / emitido)
//   departamentos_en_mora: los activos que hoy tienen alguna deuda vencida (de los mismos que cuenta departamentos)
const SQL_CONDOMINIOS = 'SELECT c.id_condominio, c.nombre, '
    + "(SELECT COUNT(*) FROM departamento d WHERE d.id_condominio = c.id_condominio AND d.estado = 'activo')::int AS departamentos, "
    + suma('ingreso', '$1', '$2') + ' AS ingresos, ' + suma('egreso', '$1', '$2') + ' AS egresos, '
    + suma('ingreso', '$3', '$4') + ' AS ingresos_anterior, ' + suma('egreso', '$3', '$4') + ' AS egresos_anterior, '
    + cargosDelPeriodo('SUM(v.monto - v.en_plan)') + ' AS emitido, ' + cargosDelPeriodo('SUM(v.pagado)') + ' AS cobrado, '
    + '(SELECT COUNT(DISTINCT v.id_departamento) FROM v_cargo v JOIN departamento d ON d.id_departamento = v.id_departamento '
    + "WHERE d.id_condominio = c.id_condominio AND d.estado = 'activo' AND v.estado = 'vencido')::int AS departamentos_en_mora "
    + 'FROM condominio c ORDER BY c.nombre, c.id_condominio';

// Ingresos y egresos de cada condominio por mes ('YYYY-MM') del período
const DEL_PERIODO = "estado = 'registrado' AND fecha >= $1 AND fecha < $2";
const SQL_MESES = 'SELECT m.id_condominio, m.mes, SUM(m.ingresos) AS ingresos, SUM(m.egresos) AS egresos FROM ('
    + "SELECT id_condominio, TO_CHAR(fecha, 'YYYY-MM') AS mes, monto AS ingresos, 0 AS egresos FROM ingreso WHERE " + DEL_PERIODO
    + " UNION ALL SELECT id_condominio, TO_CHAR(fecha, 'YYYY-MM'), 0, monto FROM egreso WHERE " + DEL_PERIODO
    + ') m GROUP BY m.id_condominio, m.mes';

// De dónde viene y a dónde va: ingresos y egresos de cada condominio por tipo
const SQL_INGRESOS_TIPO = 'SELECT i.id_condominio, t.nombre AS tipo, SUM(i.monto) AS monto FROM ingreso i '
    + 'JOIN tipo_ingreso t ON t.id_tipo_ingreso = i.id_tipo_ingreso '
    + "WHERE i.estado = 'registrado' AND i.fecha >= $1 AND i.fecha < $2 GROUP BY i.id_condominio, t.nombre";
const SQL_EGRESOS_TIPO = 'SELECT e.id_condominio, t.nombre AS tipo, SUM(e.monto) AS monto FROM egreso e '
    + 'JOIN tipo_egreso t ON t.id_tipo_egreso = e.id_tipo_egreso '
    + "WHERE e.estado = 'registrado' AND e.fecha >= $1 AND e.fecha < $2 GROUP BY e.id_condominio, t.nombre";

class negocioModel {
    constructor() { }

    //   rango: utils/periodo.js rangoDePeriodo()
    ObtenerRendimiento(rango) {
        let params = [rango.desde, rango.hasta, rango.desdeAnterior, rango.hastaAnterior];
        return Promise.all([
            objDao.consultar(SQL_CONDOMINIOS, params),
            objDao.consultar(SQL_MESES, params.slice(0, 2)),
            objDao.consultar(SQL_INGRESOS_TIPO, params.slice(0, 2)),
            objDao.consultar(SQL_EGRESOS_TIPO, params.slice(0, 2))
        ]).then(function (data) {
            return { Condominios: data[0], Meses: data[1], IngresosPorTipo: data[2], EgresosPorTipo: data[3] };
        });
    }
}

module.exports = negocioModel;

const dao = require('../dao/dao');
const { SQL_PERMITIDO } = require('../services/condominio');
const { calcularSaldos } = require('../services/caja');
const { CONCEPTO_EXPENSAS } = require('../config/config');
const { sinCuotasFuturas } = require('../services/deuda');
const objDao = new dao();

// Resumen ejecutivo: cómo están HOY todos los condominios que puede ver el usuario (el administrador, todos;
// el tesorero, los suyos), para compararlos y ver lo que requiere atención. Solo lee: no cambia nada.
// Lo que entró y salió en un período está en el Rendimiento del negocio (models/negocioModel.js).
// Todas las consultas reciben $1 = rol del usuario y $2 = id_usuario (para SQL_PERMITIDO).

// Suma de los movimientos registrados (no anulados) del condominio c en una tabla, con una condición adicional
const suma = (tabla, condicion = '') => '(SELECT COALESCE(SUM(x.monto), 0) FROM ' + tabla + ' x '
    + "WHERE x.id_condominio = c.id_condominio AND x.estado = 'registrado'" + condicion + ')';
const EFECTIVO = " AND x.metodo_pago = 'efectivo'";
const ESTE_MES = " AND x.fecha >= DATE_TRUNC('month', CURRENT_DATE)";
const MES_ANTERIOR = " AND x.fecha >= DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '1 month' AND x.fecha < DATE_TRUNC('month', CURRENT_DATE)";

// Un valor calculado sobre los cargos del condominio c (v), con una condición adicional
const cargos = (valor, condicion = '') => '(SELECT COALESCE(' + valor + ', 0) FROM v_cargo v '
    + 'JOIN departamento d ON d.id_departamento = v.id_departamento WHERE d.id_condominio = c.id_condominio' + condicion + ')';
const DEL_MES = " AND v.periodo = DATE_TRUNC('month', CURRENT_DATE) AND v.estado <> 'anulado'";
// Antigüedad de la deuda vencida: días desde que venció cada cargo
const VENCIDO_HACE = (desde, hasta) => " AND v.estado = 'vencido' AND CURRENT_DATE - v.vencimiento BETWEEN " + desde + ' AND ' + hasta;

// Un conteo sobre otra tabla del condominio c
const contar = (desde, condicion) => '(SELECT COUNT(*) FROM ' + desde + ' WHERE y.id_condominio = c.id_condominio' + condicion + ')::int';

// Una fila por condominio. Los totales de caja (ingresos, egresos, en efectivo, depósitos y retiros) son los
// mismos que usa la pantalla Caja y banco: services/caja.js calcula con ellos el disponible, la caja y el banco.
//   por_cobrar: la deuda de hoy (services/deuda.js); en_mora: lo vencido
//   mora_30 / mora_90 / mora_mas_90: lo vencido según hace cuánto venció (1 a 30, 31 a 90, más de 90 días)
//   emitido_mes / cobrado_mes: cobranza de los cargos de este mes (lo que pasó a un plan se cobra en sus cuotas)
//   sin_expensa: departamentos activos a los que todavía no se les emitió la expensa de este mes ($3 = concepto)
const SQL_CONDOMINIOS = 'SELECT c.id_condominio, c.nombre, c.direccion, '
    + contar('departamento y', " AND y.estado = 'activo'") + ' AS departamentos, '
    + contar('v_departamento y', " AND y.estado = 'activo' AND y.id_propietario IS NULL") + ' AS sin_propietario, '
    + suma('ingreso') + ' AS ingresos, ' + suma('egreso') + ' AS egresos, '
    + suma('ingreso', EFECTIVO) + ' AS ingresos_efectivo, ' + suma('egreso', EFECTIVO) + ' AS egresos_efectivo, '
    + suma('movimiento_caja', " AND x.sentido = 'caja_a_banco'") + ' AS depositado, '
    + suma('movimiento_caja', " AND x.sentido = 'banco_a_caja'") + ' AS retirado, '
    + suma('ingreso', ESTE_MES) + ' AS ingresos_mes, ' + suma('egreso', ESTE_MES) + ' AS egresos_mes, '
    + suma('ingreso', MES_ANTERIOR) + ' AS ingresos_mes_anterior, ' + suma('egreso', MES_ANTERIOR) + ' AS egresos_mes_anterior, '
    + cargos('SUM(v.saldo)', sinCuotasFuturas('v')) + ' AS por_cobrar, '
    + cargos('SUM(v.saldo)', " AND v.estado = 'vencido'") + ' AS en_mora, '
    + cargos('SUM(v.saldo)', VENCIDO_HACE(1, 30)) + ' AS mora_30, '
    + cargos('SUM(v.saldo)', VENCIDO_HACE(31, 90)) + ' AS mora_90, '
    + cargos('SUM(v.saldo)', VENCIDO_HACE(91, 100000)) + ' AS mora_mas_90, '
    + cargos('COUNT(DISTINCT v.id_departamento)', " AND d.estado = 'activo' AND v.estado = 'vencido'") + '::int AS departamentos_en_mora, '
    + cargos('SUM(v.monto - v.en_plan)', DEL_MES) + ' AS emitido_mes, '
    + cargos('SUM(v.pagado)', DEL_MES) + ' AS cobrado_mes, '
    + contar('departamento y', " AND y.estado = 'activo' AND NOT EXISTS (SELECT 1 FROM cargo k WHERE k.id_departamento = y.id_departamento "
        + "AND k.concepto = $3 AND k.periodo = DATE_TRUNC('month', CURRENT_DATE))") + ' AS sin_expensa, '
    + contar('solicitud_plan_pago y', " AND y.estado = 'pendiente'") + ' AS solicitudes_pendientes, '
    + contar('v_plan_pago y', " AND y.estado = 'activo'") + ' AS planes_activos, '
    + contar('v_plan_pago y', " AND y.estado = 'activo' AND y.cuotas_vencidas > 0") + ' AS planes_atrasados, '
    + contar('cuota_extraordinaria y', " AND y.estado = 'en_curso'") + ' AS cuotas_en_curso, '
    + contar('cuota_extraordinaria y', " AND y.estado = 'en_curso' AND y.fecha_limite < CURRENT_DATE") + ' AS cuotas_vencidas '
    + 'FROM condominio c WHERE ' + SQL_PERMITIDO + ' ORDER BY c.nombre, c.id_condominio';

// Los departamentos con más deuda vencida, de todos los condominios
const SQL_DEUDORES = 'SELECT c.id_condominio, c.nombre AS condominio, v.id_departamento, v.numero, v.propietario, '
    + "SUM(k.saldo) AS deuda, COUNT(*)::int AS cargos, TO_CHAR(MIN(k.periodo), 'YYYY-MM') AS desde FROM v_cargo k "
    + 'JOIN v_departamento v ON v.id_departamento = k.id_departamento JOIN condominio c ON c.id_condominio = v.id_condominio '
    + "WHERE k.estado = 'vencido' AND " + SQL_PERMITIDO + ' '
    + 'GROUP BY c.id_condominio, c.nombre, v.id_departamento, v.numero, v.propietario ORDER BY deuda DESC LIMIT 8';

class resumenModel {
    constructor() { }

    ObtenerResumen(usuario) {
        let params = [usuario.rol, usuario.id_usuario];
        return Promise.all([
            objDao.consultar(SQL_CONDOMINIOS, params.concat([CONCEPTO_EXPENSAS])),
            objDao.consultar(SQL_DEUDORES, params)
        ]).then(function (data) {
            // A cada condominio se le agregan saldo (disponible), efectivo (caja) y banco
            return { Condominios: data[0].map(calcularSaldos), Deudores: data[1] };
        });
    }
}

module.exports = resumenModel;

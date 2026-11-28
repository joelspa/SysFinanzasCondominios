const dao = require('./dao');
const { aplicar } = require('../services/aplicarPagos');
const { repartir } = require('../services/reparto');
const { sumarMeses } = require('../utils/periodo');
const objDao = new dao();

// Plan de pagos: cuando un propietario no puede pagar de una vez su cargo de una cuota extraordinaria.
// Flujo: SOLICITUD (se registra) -> VERIFICACIÓN (se revisa la vista previa) -> APROBACIÓN + APLICACIÓN
// (una sola transacción). Al aplicarlo:
//   a) el cargo de la cuota queda «en_plan_pago» por lo que le faltaba pagar (lo abonado no se toca)
//   b) se registra el plan a su nombre
//   c) se crean las cuotas del plan (cargos a su nombre, una por mes, sin intereses)
// Nadie más paga su parte: mientras el plan esté activo, la obra recibe ese dinero mes a mes.

const SQL_SOLICITUDES = "SELECT s.id_solicitud, s.estado, s.motivo, TO_CHAR(s.fecha_solicitud, 'YYYY-MM-DD') AS fecha_solicitud, "
    + "s.numero_acta, s.cuotas, TO_CHAR(s.fecha_primera_cuota, 'YYYY-MM-DD') AS fecha_primera_cuota, "
    + "s.motivo_rechazo, TO_CHAR(s.fecha_resolucion, 'YYYY-MM-DD') AS fecha_resolucion, "
    + 's.id_departamento, d.numero AS departamento, p.nombre AS propietario, s.id_cargo, c.concepto, '
    + 'c.monto AS monto_cargo, c.pagado, c.saldo, q.id_cuota_extraordinaria, q.motivo AS cuota, q.estado AS estado_cuota, '
    + "TO_CHAR(q.fecha_limite, 'YYYY-MM-DD') AS fecha_limite_cuota, ur.nombre AS registrada_por, ua.nombre AS resuelta_por, pl.id_plan_pago "
    + 'FROM solicitud_plan_pago s JOIN departamento d ON d.id_departamento = s.id_departamento '
    + 'JOIN persona p ON p.id_persona = s.id_persona JOIN v_cargo c ON c.id_cargo = s.id_cargo '
    + 'JOIN cuota_extraordinaria q ON q.id_cuota_extraordinaria = s.id_cuota_extraordinaria '
    + 'JOIN usuario ur ON ur.id_usuario = s.id_usuario LEFT JOIN usuario ua ON ua.id_usuario = s.resuelta_por '
    + 'LEFT JOIN plan_pago pl ON pl.id_solicitud = s.id_solicitud ';

const SQL_PLANES = "SELECT v.id_plan_pago, TO_CHAR(v.fecha_registro, 'YYYY-MM-DD') AS fecha, v.monto, v.pagado, v.saldo, v.estado, "
    + "v.cuotas, v.cuotas_pagadas, TO_CHAR(v.fecha_primera_cuota, 'YYYY-MM-DD') AS fecha_primera_cuota, "
    + 'v.numero_acta, v.id_departamento, d.numero AS departamento, p.nombre AS propietario, v.id_cuota_extraordinaria, q.motivo AS cuota '
    + 'FROM v_plan_pago v JOIN departamento d ON d.id_departamento = v.id_departamento JOIN persona p ON p.id_persona = v.id_persona '
    + 'JOIN cuota_extraordinaria q ON q.id_cuota_extraordinaria = v.id_cuota_extraordinaria ';

// Cargos por los que se puede pedir un plan: de una cuota en curso, con saldo, con responsable y sin
// otra solicitud pendiente o aprobada
const SQL_ELEGIBLES = "SELECT c.id_cargo, c.id_departamento, d.numero AS departamento, c.concepto, c.monto, c.pagado, c.saldo, "
    + 'c.id_responsable, p.nombre AS propietario, q.id_cuota_extraordinaria, q.motivo AS cuota FROM v_cargo c '
    + 'JOIN departamento d ON d.id_departamento = c.id_departamento '
    + "JOIN cuota_extraordinaria q ON q.id_cuota_extraordinaria = c.id_cuota_extraordinaria AND q.estado = 'en_curso' "
    + 'JOIN persona p ON p.id_persona = c.id_responsable '
    + "WHERE d.id_condominio = $1 AND c.tipo = 'cuota_extraordinaria' AND c.saldo > 0 "
    + "AND NOT EXISTS (SELECT 1 FROM solicitud_plan_pago s WHERE s.id_cargo = c.id_cargo AND s.estado IN ('pendiente', 'aprobada')) ";

// 'YYYY-MM-DD' + n meses, con el día ajustado al último del mes si no existe (31 de enero + 1 = 28/29 de febrero)
function sumarMesesFecha(fecha, meses) {
    let dia = Number(fecha.slice(8, 10));
    let periodo = sumarMeses(fecha.slice(0, 7), meses);
    let [a, m] = periodo.split('-').map(Number);
    let ultimo = new Date(a, m, 0).getDate();
    return periodo + '-' + String(Math.min(dia, ultimo)).padStart(2, '0');
}

// Calcula todo lo que hará la aprobación, sin guardar nada (lo usan la vista previa y la aprobación).
//   q: la transacción t (la de la aprobación, o una de solo lectura para la vista previa)
//   plan: { cuotas, fecha_primera_cuota }
async function calcularPlan(q, idCondominio, idSolicitud, plan) {
    let s = await q.oneOrNone(SQL_SOLICITUDES + 'WHERE s.id_solicitud = $1 AND s.id_condominio = $2', [idSolicitud, idCondominio]);
    if (!s) {
        throw new Error('La solicitud no existe');
    }
    if (s.estado !== 'pendiente') {
        throw new Error('La solicitud ya fue ' + s.estado);
    }
    if (s.estado_cuota !== 'en_curso') {
        throw new Error('La cuota «' + s.cuota + '» ya no está en curso');
    }
    let monto = Number(s.saldo);
    if (!(monto > 0)) {
        throw new Error('El cargo ya no tiene saldo pendiente: no hace falta un plan de pagos');
    }
    let n = Number(plan.cuotas);
    let cuotas = repartir(monto, Array.from({ length: n }, () => 1)).map((m, i) => ({
        numero: i + 1, vencimiento: sumarMesesFecha(plan.fecha_primera_cuota, i), monto: m.toFixed(2)
    }));
    return { solicitud: s, monto: monto.toFixed(2), cuotas };
}

class planPagoModel {
    constructor() { }

    // Bandeja de solicitudes, planes y cargos por los que se puede pedir un plan
    ObtenerPlanes(idCondominio) {
        return Promise.all([
            objDao.consultar(SQL_SOLICITUDES + "WHERE s.id_condominio = $1 ORDER BY (s.estado = 'pendiente') DESC, s.fecha_registro DESC", [idCondominio]),
            objDao.consultar(SQL_PLANES + "WHERE v.id_condominio = $1 ORDER BY (v.estado = 'activo') DESC, v.fecha_registro DESC", [idCondominio]),
            objDao.consultar(SQL_ELEGIBLES + 'ORDER BY d.numero, c.id_cargo', [idCondominio])
        ]).then(function (data) {
            return { Solicitudes: data[0], Planes: data[1], Elegibles: data[2] };
        });
    }

    // Registra la solicitud (pendiente). Se verifica que el cargo sea de una cuota en curso, tenga saldo
    // y no tenga otra solicitud abierta. El propietario es el responsable del cargo.
    Solicitar(idCondominio, data) {
        return objDao.transaccion(async function (t) {
            await t.any('SELECT 1 FROM cargo WHERE id_cargo = $1 FOR UPDATE', [data.id_cargo]);
            let cargo = await t.oneOrNone(SQL_ELEGIBLES + 'AND c.id_cargo = $2', [idCondominio, data.id_cargo]);
            if (!cargo) {
                throw new Error('Ese cargo no puede pasar a un plan de pagos: debe ser de una cuota extraordinaria en curso, '
                    + 'tener saldo pendiente y no tener otra solicitud abierta');
            }
            let sql = 'INSERT INTO solicitud_plan_pago (id_condominio, id_cuota_extraordinaria, id_cargo, id_departamento, id_persona, '
                + 'motivo, fecha_solicitud, id_usuario) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id_solicitud';
            return t.one(sql, [idCondominio, cargo.id_cuota_extraordinaria, cargo.id_cargo, cargo.id_departamento, cargo.id_responsable,
                data.motivo, data.fecha_solicitud, data.id_usuario]);
        });
    }

    // Verificación: lo que hará la aprobación, sin guardar nada (solo lee, dentro de una transacción
    // para que todos los datos sean del mismo momento)
    VistaPrevia(idCondominio, data) {
        return objDao.transaccion((t) => calcularPlan(t, idCondominio, data.id_solicitud, data)).then((plan) => {
            delete plan.solicitud;
            return plan;
        });
    }

    // Transacción: aprueba la solicitud y aplica el plan (pasos a-c de arriba)
    //   data: { id_solicitud, numero_acta, cuotas, fecha_primera_cuota, id_usuario }
    Aprobar(idCondominio, data) {
        return objDao.transaccion(async function (t) {
            // Bloqueos: la solicitud (nadie la aprueba dos veces) y su cargo (nadie lo paga mientras tanto)
            let fila = await t.oneOrNone('SELECT id_cargo FROM solicitud_plan_pago WHERE id_solicitud = $1 AND id_condominio = $2 FOR UPDATE',
                [data.id_solicitud, idCondominio]);
            if (!fila) {
                throw new Error('La solicitud no existe');
            }
            await t.any('SELECT 1 FROM cargo WHERE id_cargo = $1 FOR UPDATE', [fila.id_cargo]);

            let plan = await calcularPlan(t, idCondominio, data.id_solicitud, data);
            let s = plan.solicitud;

            await t.none("UPDATE solicitud_plan_pago SET estado = 'aprobada', resuelta_por = $2, fecha_resolucion = now(), numero_acta = $3, "
                + 'cuotas = $4, fecha_primera_cuota = $5 WHERE id_solicitud = $1',
                [s.id_solicitud, data.id_usuario, data.numero_acta, data.cuotas, data.fecha_primera_cuota]);

            // b) el plan, por lo que le faltaba pagar
            let { id_plan_pago: idPlan, id_persona: idPersona } = await t.one('INSERT INTO plan_pago (id_condominio, id_solicitud, '
                + 'id_cuota_extraordinaria, id_cargo_original, id_departamento, id_persona, monto) '
                + 'SELECT $1, $2, $3, $4, $5, id_persona, $6 FROM solicitud_plan_pago WHERE id_solicitud = $2 RETURNING id_plan_pago, id_persona',
                [idCondominio, s.id_solicitud, s.id_cuota_extraordinaria, s.id_cargo, s.id_departamento, plan.monto]);

            // a) el cargo de la cuota queda en el plan (v_cargo resta el monto del plan de su saldo)
            await t.none("UPDATE cargo SET estado_cierre = 'en_plan_pago', fecha_cierre = now() WHERE id_cargo = $1", [s.id_cargo]);

            // c) las cuotas del plan, una por mes
            let sqlCargo = 'INSERT INTO cargo (id_departamento, id_responsable, concepto, periodo, monto, vencimiento, tipo, id_cuota_extraordinaria, id_plan_pago) '
                + "VALUES ($1, $2, $3, $4, $5, $6, 'cuota_plan_pago', $7, $8)";
            for (let c of plan.cuotas) {
                let concepto = 'Plan de pagos N.º ' + idPlan + ' (cuota ' + c.numero + ' de ' + plan.cuotas.length + ')';
                await t.none(sqlCargo, [s.id_departamento, idPersona, concepto, c.vencimiento.slice(0, 7) + '-01', c.monto,
                    c.vencimiento, s.id_cuota_extraordinaria, idPlan]);
            }
            // Si el departamento tiene saldo a favor, se aplica a las cuotas del plan (como en cualquier cargo nuevo)
            await aplicar(t, s.id_departamento);

            return { id_plan_pago: idPlan, cuotas: plan.cuotas.length };
        });
    }

    // Rechaza una solicitud pendiente con su motivo
    Rechazar(idCondominio, data) {
        return objDao.obtenerUno("UPDATE solicitud_plan_pago SET estado = 'rechazada', resuelta_por = $3, fecha_resolucion = now(), motivo_rechazo = $4 "
            + "WHERE id_solicitud = $1 AND id_condominio = $2 AND estado = 'pendiente' RETURNING id_solicitud",
            [data.id_solicitud, idCondominio, data.id_usuario, data.motivo]).then((fila) => {
            if (!fila) {
                throw new Error('La solicitud no existe o ya fue resuelta');
            }
        });
    }
}

module.exports = planPagoModel;

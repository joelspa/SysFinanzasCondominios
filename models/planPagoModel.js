const dao = require('../dao/dao');
const { aplicar } = require('../services/aplicarPagos');
const { centavos } = require('../services/reparto');
const { armarCuotas, cerrarPlan } = require('../services/planPago');
const objDao = new dao();

// Plan de pagos: un propietario con una deuda atrasada grande la paga en cuotas. Cada mes paga su expensa
// como siempre y, además, una cuota fija del plan, sin intereses (ej. Bs 200 + Bs 100 = Bs 300 al mes).
// Flujo: SOLICITUD (se registra) -> VERIFICACIÓN (vista previa) -> APROBACIÓN + APLICACIÓN (una transacción):
//   a) toda su deuda vencida (expensas, multas, cuotas extraordinarias) pasa al plan: cada cargo queda
//      «en plan de pagos» por lo que le faltaba pagar (lo abonado no se toca)
//   b) se crean las cuotas del plan: un cargo por mes, a su nombre, que vence el mismo día que la expensa
// Nadie más paga su parte. Un departamento tiene a lo sumo un plan activo.
// Si se aprobó por error o el propietario dejó de pagar, el plan se cierra (services/planPago.js).

// Cargos vencidos del departamento ($1) que pasan al plan. Las cuotas de un plan no entran en otro.
const SQL_ATRASADOS = "SELECT c.id_cargo, c.concepto, TO_CHAR(c.periodo, 'YYYY-MM') AS periodo, TO_CHAR(c.vencimiento, 'YYYY-MM-DD') AS vencimiento, "
    + 'c.monto, c.pagado, c.saldo FROM v_cargo c '
    + "WHERE c.id_departamento = $1 AND c.estado = 'vencido' AND c.tipo IS DISTINCT FROM 'cuota_plan_pago' "
    + 'ORDER BY c.periodo, c.vencimiento, c.id_cargo';

// Deuda vencida de cada departamento (sin las cuotas de un plan)
const SQL_DEUDA_VENCIDA = 'SELECT c.id_departamento, SUM(c.saldo) AS deuda_vencida, COUNT(*)::int AS cargos_vencidos FROM v_cargo c '
    + "WHERE c.estado = 'vencido' AND c.tipo IS DISTINCT FROM 'cuota_plan_pago' GROUP BY c.id_departamento";

// ¿El departamento v ya tiene un plan activo?
const CON_PLAN_ACTIVO = "EXISTS (SELECT 1 FROM v_plan_pago p WHERE p.id_departamento = v.id_departamento AND p.estado = 'activo')";

// Departamentos que pueden pedir un plan: activos, con propietario, con deuda vencida, sin un plan activo
// y sin otra solicitud pendiente
const SQL_ELEGIBLES = 'SELECT v.id_departamento, v.numero, v.id_propietario, v.propietario, v.cuota_mensual, a.deuda_vencida, a.cargos_vencidos '
    + 'FROM v_departamento v JOIN (' + SQL_DEUDA_VENCIDA + ') a ON a.id_departamento = v.id_departamento '
    + "WHERE v.id_condominio = $1 AND v.estado = 'activo' AND v.id_propietario IS NOT NULL AND NOT " + CON_PLAN_ACTIVO + ' '
    + "AND NOT EXISTS (SELECT 1 FROM solicitud_plan_pago s WHERE s.id_departamento = v.id_departamento AND s.estado = 'pendiente') ";

const SQL_SOLICITUDES = "SELECT s.id_solicitud, s.estado, s.motivo, s.deuda, TO_CHAR(s.fecha_solicitud, 'YYYY-MM-DD') AS fecha_solicitud, "
    + "s.numero_acta, s.motivo_rechazo, TO_CHAR(s.fecha_resolucion, 'YYYY-MM-DD') AS fecha_resolucion, "
    + 's.id_departamento, v.numero AS departamento, p.nombre AS propietario, v.cuota_mensual, COALESCE(a.deuda_vencida, 0) AS deuda_actual, '
    + 'k.dia_vencimiento, ur.nombre AS registrada_por, ua.nombre AS resuelta_por, pl.id_plan_pago '
    + 'FROM solicitud_plan_pago s JOIN v_departamento v ON v.id_departamento = s.id_departamento '
    + 'JOIN condominio k ON k.id_condominio = s.id_condominio JOIN persona p ON p.id_persona = s.id_persona '
    + 'LEFT JOIN (' + SQL_DEUDA_VENCIDA + ') a ON a.id_departamento = s.id_departamento '
    + 'JOIN usuario ur ON ur.id_usuario = s.id_usuario LEFT JOIN usuario ua ON ua.id_usuario = s.resuelta_por '
    + 'LEFT JOIN plan_pago pl ON pl.id_solicitud = s.id_solicitud ';

// Planes con su avance. El propietario que se muestra es el actual mientras el plan está activo (si el
// departamento se vendió, el nuevo dueño asumió las cuotas); en un plan terminado, el que lo pidió.
//   con_pagos: ya se pagaron cuotas del plan después de aprobarlo (entonces no se puede anular)
const SQL_PLANES = "SELECT v.id_plan_pago, TO_CHAR(v.fecha_registro, 'YYYY-MM-DD') AS fecha, v.monto, v.cuota_mensual, v.cuotas, "
    + "v.cuotas_pagadas, v.cuotas_vencidas, v.pagado, v.devuelto, v.saldo, v.estado, v.numero_acta, "
    + "TO_CHAR(v.fecha_primera_cuota, 'YYYY-MM-DD') AS fecha_primera_cuota, "
    + "TO_CHAR(v.fecha_primera_cuota + (v.cuotas - 1) * INTERVAL '1 month', 'YYYY-MM-DD') AS fecha_ultima_cuota, "
    + "v.motivo_cierre, TO_CHAR(v.fecha_cierre, 'YYYY-MM-DD') AS fecha_cierre, uc.nombre AS cerrado_por, "
    + 'v.id_departamento, d.numero AS departamento, p.nombre AS propietario, p.documento AS propietario_documento, '
    + 't.cuota_mensual AS expensa, '
    + '(SELECT COUNT(*) FROM ingreso_cargo ic JOIN ingreso i ON i.id_ingreso = ic.id_ingreso JOIN cargo c ON c.id_cargo = ic.id_cargo '
    + 'WHERE c.id_plan_pago = v.id_plan_pago AND i.fecha_registro >= v.fecha_registro) > 0 AS con_pagos '
    + 'FROM v_plan_pago v JOIN departamento d ON d.id_departamento = v.id_departamento '
    + 'JOIN tipo_departamento t ON t.id_tipo_departamento = d.id_tipo_departamento '
    + "LEFT JOIN LATERAL (SELECT r.id_persona FROM residente r WHERE r.id_departamento = v.id_departamento AND r.estado = 'activo' "
    + 'ORDER BY r.fecha_inicio DESC, r.id_residente DESC LIMIT 1) actual ON TRUE '
    + "JOIN persona p ON p.id_persona = CASE WHEN v.estado = 'activo' AND actual.id_persona IS NOT NULL THEN actual.id_persona ELSE v.id_persona END "
    + 'LEFT JOIN usuario uc ON uc.id_usuario = v.cerrado_por ';

// Calcula todo lo que hará la aprobación, sin guardar nada (lo usan la vista previa y la aprobación).
//   q: la transacción t (la de la aprobación, o una de solo lectura para la vista previa)
//   plan: { cuota_mensual, fecha_primera_cuota }
async function calcularPlan(q, idCondominio, idSolicitud, plan) {
    let s = await q.oneOrNone(SQL_SOLICITUDES + 'WHERE s.id_solicitud = $1 AND s.id_condominio = $2', [idSolicitud, idCondominio]);
    if (!s) {
        throw new Error('La solicitud no existe');
    }
    if (s.estado !== 'pendiente') {
        throw new Error('La solicitud ya fue ' + s.estado);
    }
    let activo = await q.oneOrNone("SELECT id_plan_pago FROM v_plan_pago WHERE id_departamento = $1 AND estado = 'activo'", [s.id_departamento]);
    if (activo) {
        throw new Error('El departamento ya tiene un plan de pagos activo (N.º ' + activo.id_plan_pago + ')');
    }
    let cargos = await q.any(SQL_ATRASADOS, [s.id_departamento]);
    let deuda = cargos.reduce((suma, c) => suma + centavos(c.saldo), 0);
    if (deuda === 0) {
        throw new Error('El departamento ya no tiene deuda vencida: no hace falta un plan de pagos');
    }
    let cuota = centavos(plan.cuota_mensual);
    let cuotas = armarCuotas(deuda, cuota, plan.fecha_primera_cuota);
    return { solicitud: s, cargos, deuda: (deuda / 100).toFixed(2), cuota_mensual: (cuota / 100).toFixed(2), cuotas };
}

class planPagoModel {
    constructor() { }

    // Bandeja de solicitudes, planes y departamentos que pueden pedir un plan
    ObtenerPlanes(idCondominio) {
        return Promise.all([
            objDao.consultar(SQL_SOLICITUDES + "WHERE s.id_condominio = $1 ORDER BY (s.estado = 'pendiente') DESC, s.fecha_registro DESC", [idCondominio]),
            objDao.consultar(SQL_PLANES + "WHERE v.id_condominio = $1 ORDER BY (v.estado = 'activo') DESC, v.fecha_registro DESC", [idCondominio]),
            objDao.consultar(SQL_ELEGIBLES + 'ORDER BY v.numero', [idCondominio])
        ]).then(function (data) {
            return { Solicitudes: data[0], Planes: data[1], Elegibles: data[2] };
        });
    }

    // Planes activos de un departamento (ficha del departamento)
    ObtenerPorDepartamento(idDepartamento) {
        return objDao.consultar(SQL_PLANES + "WHERE v.id_departamento = $1 AND v.estado = 'activo'", [idDepartamento]);
    }

    // Convenio imprimible: el plan, los cargos que pasaron a él y sus cuotas
    async ObtenerConvenio(idCondominio, idPlan) {
        let plan = await objDao.obtenerUno(SQL_PLANES + 'WHERE v.id_plan_pago = $1 AND v.id_condominio = $2', [idPlan, idCondominio]);
        if (!plan) {
            throw new Error('El plan de pagos no existe');
        }
        let sqlCargos = "SELECT c.concepto, TO_CHAR(c.periodo, 'YYYY-MM') AS periodo, TO_CHAR(c.vencimiento, 'YYYY-MM-DD') AS vencimiento, pc.monto "
            + 'FROM plan_pago_cargo pc JOIN cargo c ON c.id_cargo = pc.id_cargo WHERE pc.id_plan_pago = $1 '
            + 'ORDER BY c.periodo, c.vencimiento, c.id_cargo';
        let sqlCuotas = "SELECT c.id_cargo, c.concepto, TO_CHAR(c.vencimiento, 'YYYY-MM-DD') AS vencimiento, c.monto, c.pagado, c.saldo, c.estado "
            + 'FROM v_cargo c WHERE c.id_plan_pago = $1 ORDER BY c.vencimiento, c.id_cargo';
        let [cargos, cuotas] = await Promise.all([objDao.consultar(sqlCargos, [idPlan]), objDao.consultar(sqlCuotas, [idPlan])]);
        return { Plan: plan, Cargos: cargos, Cuotas: cuotas };
    }

    // Registra la solicitud (pendiente) con la deuda vencida de ese momento. El propietario es el actual.
    Solicitar(idCondominio, data) {
        return objDao.transaccion(async function (t) {
            await t.any('SELECT 1 FROM departamento WHERE id_departamento = $1 AND id_condominio = $2 FOR NO KEY UPDATE',
                [data.id_departamento, idCondominio]);
            let elegible = await t.oneOrNone(SQL_ELEGIBLES + 'AND v.id_departamento = $2', [idCondominio, data.id_departamento]);
            if (!elegible) {
                throw new Error('Ese departamento no puede pedir un plan de pagos: debe tener propietario y deuda vencida, '
                    + 'y no tener otro plan activo ni una solicitud pendiente');
            }
            let sql = 'INSERT INTO solicitud_plan_pago (id_condominio, id_departamento, id_persona, deuda, motivo, fecha_solicitud, id_usuario) '
                + 'VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id_solicitud';
            return t.one(sql, [idCondominio, elegible.id_departamento, elegible.id_propietario, elegible.deuda_vencida,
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

    // Transacción: aprueba la solicitud y aplica el plan (pasos a y b de arriba)
    //   data: { id_solicitud, numero_acta, cuota_mensual, fecha_primera_cuota, id_usuario }
    // Recorrido ACID (buscar «ACID»): ACID1 dao.transaccion · ACID2 BEGIN · ACID3 bloqueos · ACID4 verificación ·
    // ACID5 escrituras · ACID6 reglas de la base · ACID7 saldo a favor · ACID8 COMMIT · ACID9 cierre de un plan
    Aprobar(idCondominio, data) {
        // ACID2 (Atomicidad): empieza la transacción (BEGIN). Todas las consultas de abajo usan «t»: la misma conexión
        return objDao.transaccion(async function (t) {
            // ACID3 (Aislamiento): bloqueos hasta el COMMIT. La solicitud (nadie la aprueba dos veces) y el departamento
            // (mientras tanto no se le aplica ningún pago: services/aplicarPagos.js espera este mismo bloqueo)
            let fila = await t.oneOrNone('SELECT id_departamento FROM solicitud_plan_pago WHERE id_solicitud = $1 AND id_condominio = $2 FOR UPDATE',
                [data.id_solicitud, idCondominio]);
            if (!fila) {
                throw new Error('La solicitud no existe');
            }
            await t.one('SELECT id_departamento FROM departamento WHERE id_departamento = $1 FOR NO KEY UPDATE', [fila.id_departamento]);
            // y sus propietarios vigentes (como en la emisión de una cuota): un traspaso a la vez espera, y después
            // pasa también las cuotas del plan al nuevo propietario
            await t.any("SELECT 1 FROM residente WHERE id_departamento = $1 AND estado = 'activo' FOR UPDATE", [fila.id_departamento]);

            // ACID4 (Consistencia): con las filas ya bloqueadas se verifican las reglas (sigue pendiente, no tiene otro
            // plan, tiene deuda vencida, máximo 60 cuotas, tiene propietario). Si una no se cumple: throw → ROLLBACK
            let plan = await calcularPlan(t, idCondominio, data.id_solicitud, data);
            let s = plan.solicitud;
            let duenio = await t.oneOrNone('SELECT id_propietario FROM v_departamento WHERE id_departamento = $1', [s.id_departamento]);
            if (!duenio || !duenio.id_propietario) {
                throw new Error('El departamento ya no tiene propietario: no se puede aprobar el plan');
            }

            // ACID5 (Atomicidad): se escribe en las tablas, todas con la misma «t»: solicitud_plan_pago, plan_pago,
            // plan_pago_cargo y cargo (ingreso_cargo en ACID7). Si falla cualquiera, no queda guardada ninguna.
            // ACID6 (Consistencia): en cada escritura la base revisa sus reglas (UNIQUE, CHECK: database/schema.sql)
            await t.none("UPDATE solicitud_plan_pago SET estado = 'aprobada', resuelta_por = $2, fecha_resolucion = now(), numero_acta = $3 "
                + 'WHERE id_solicitud = $1', [s.id_solicitud, data.id_usuario, data.numero_acta]);

            let { id_plan_pago: idPlan } = await t.one('INSERT INTO plan_pago (id_condominio, id_solicitud, id_departamento, id_persona, monto, '
                + 'cuota_mensual, cuotas, fecha_primera_cuota) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id_plan_pago',
                [idCondominio, s.id_solicitud, s.id_departamento, duenio.id_propietario, plan.deuda, plan.cuota_mensual,
                    plan.cuotas.length, data.fecha_primera_cuota]);

            // a) cada cargo vencido pasa al plan por lo que le faltaba pagar (v_cargo lo resta de su saldo)
            for (let c of plan.cargos) {
                await t.none('INSERT INTO plan_pago_cargo (id_plan_pago, id_cargo, monto) VALUES ($1, $2, $3)', [idPlan, c.id_cargo, c.saldo]);
            }

            // b) las cuotas del plan, una por mes
            let sqlCargo = 'INSERT INTO cargo (id_departamento, id_responsable, concepto, periodo, monto, vencimiento, tipo, id_plan_pago) '
                + "VALUES ($1, $2, $3, $4, $5, $6, 'cuota_plan_pago', $7)";
            for (let c of plan.cuotas) {
                let concepto = 'Plan de pagos N.º ' + idPlan + ': cuota ' + c.numero + ' de ' + plan.cuotas.length;
                await t.none(sqlCargo, [s.id_departamento, duenio.id_propietario, concepto, c.vencimiento.slice(0, 7) + '-01', c.monto,
                    c.vencimiento, idPlan]);
            }
            // ACID7 (Atomicidad y Aislamiento): si el departamento tiene saldo a favor, se aplica a las cuotas con la misma
            // «t» (escribe ingreso_cargo). aplicar() pide el mismo bloqueo del departamento que un pago: si llega uno a la vez, espera
            await aplicar(t, s.id_departamento);

            // ACID8 (Durabilidad): la función terminó bien → pg-promise envía COMMIT. Desde aquí los demás ven el plan
            // y ya no se pierde
            return { id_plan_pago: idPlan, cuotas: plan.cuotas.length };
        });
    }

    // Transacción: cierra un plan activo antes de terminar ('anulado' o 'incumplido', ver services/planPago.js)
    //   data: { id_plan_pago, tipo, motivo, id_usuario }
    // ACID9: otra transacción con los mismos pasos: bloquea el plan y el departamento, cerrarPlan() verifica y escribe
    // con la misma «t» (services/planPago.js) y termina con COMMIT, o con ROLLBACK si algo falla
    Cerrar(idCondominio, data) {
        return objDao.transaccion(async function (t) {
            // Bloqueos: el plan (nadie lo cierra dos veces) y el departamento (mientras tanto no se le aplica ningún pago)
            let fila = await t.oneOrNone('SELECT id_departamento FROM plan_pago WHERE id_plan_pago = $1 AND id_condominio = $2 FOR UPDATE',
                [data.id_plan_pago, idCondominio]);
            if (!fila) {
                throw new Error('El plan de pagos no existe');
            }
            await t.one('SELECT id_departamento FROM departamento WHERE id_departamento = $1 FOR NO KEY UPDATE', [fila.id_departamento]);
            let plan = await t.one('SELECT * FROM v_plan_pago WHERE id_plan_pago = $1', [data.id_plan_pago]);
            await cerrarPlan(t, plan, data.tipo, data.motivo, data.id_usuario);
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

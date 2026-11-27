const dao = require('./dao');
const { aplicar } = require('../services/aplicarPagos');
const { centavos, repartir } = require('../services/reparto');
const { sumarMeses } = require('../utils/periodo');
const { hoy } = require('../utils/fecha');
const objDao = new dao();

// Préstamo de la comunidad: cuando un propietario no puede pagar su cargo de una cuota extraordinaria.
// Flujo: SOLICITUD (se registra) -> VERIFICACIÓN (se revisa la vista previa) -> APROBACIÓN + APLICACIÓN
// (una sola transacción). Al aplicarlo:
//   a) el cargo del deudor queda «cubierto_por_prestamo» por lo que le faltaba pagar (lo abonado no se toca)
//   b) se registra el préstamo a su nombre
//   c) se usan primero los aportes voluntarios disponibles de la cuota; el resto se reparte en partes
//      iguales (mismo redondeo que la emisión) entre los demás departamentos a los que se cobró la cuota,
//      como cargos de redistribución. Se excluye al deudor, a los departamentos sin dueño y a todo
//      departamento que tenga un préstamo ACTIVO en esa misma cuota (ya no pudo pagar su parte).
//      Si después de las exclusiones no queda nadie y hay algo que repartir, no se aplica.
//   d) cada departamento que recibe ese cargo queda como aportante del préstamo
//   e) se crean los cargos de devolución del deudor según el plan acordado (sin intereses)

const SQL_SOLICITUDES = "SELECT s.id_solicitud, s.estado, s.motivo, TO_CHAR(s.fecha_solicitud, 'YYYY-MM-DD') AS fecha_solicitud, "
    + "s.numero_acta, s.cuotas_devolucion, TO_CHAR(s.fecha_inicio_devolucion, 'YYYY-MM-DD') AS fecha_inicio_devolucion, "
    + "s.motivo_rechazo, TO_CHAR(s.fecha_resolucion, 'YYYY-MM-DD') AS fecha_resolucion, "
    + 's.id_departamento, d.numero AS departamento, p.nombre AS propietario, s.id_cargo, c.concepto, c.tipo AS tipo_cargo, '
    + 'c.monto AS monto_cargo, c.pagado, c.saldo, q.id_cuota_extraordinaria, q.motivo AS cuota, q.estado AS estado_cuota, '
    + "TO_CHAR(q.fecha_limite, 'YYYY-MM-DD') AS fecha_limite_cuota, ur.nombre AS registrada_por, ua.nombre AS resuelta_por, pr.id_prestamo "
    + 'FROM solicitud_prestamo s JOIN departamento d ON d.id_departamento = s.id_departamento '
    + 'JOIN persona p ON p.id_persona = s.id_persona JOIN v_cargo c ON c.id_cargo = s.id_cargo '
    + 'JOIN cuota_extraordinaria q ON q.id_cuota_extraordinaria = s.id_cuota_extraordinaria '
    + 'JOIN usuario ur ON ur.id_usuario = s.id_usuario LEFT JOIN usuario ua ON ua.id_usuario = s.resuelta_por '
    + 'LEFT JOIN prestamo_comunitario pr ON pr.id_solicitud = s.id_solicitud ';

const SQL_PRESTAMOS = "SELECT v.id_prestamo, TO_CHAR(v.fecha_registro, 'YYYY-MM-DD') AS fecha, v.monto, v.monto_aportes, v.monto_redistribuido, "
    + "v.devuelto, v.saldo, v.estado, v.cuotas_devolucion, v.cuotas_pagadas, TO_CHAR(v.fecha_inicio_devolucion, 'YYYY-MM-DD') AS fecha_inicio_devolucion, "
    + 'v.numero_acta, v.id_departamento, d.numero AS departamento, p.nombre AS deudor, v.id_cuota_extraordinaria, q.motivo AS cuota, '
    + '(SELECT COUNT(*) FROM prestamo_aportante a WHERE a.id_prestamo = v.id_prestamo)::int AS aportantes, '
    + '(SELECT COALESCE(SUM(a.por_recuperar), 0) FROM v_prestamo_aportante a WHERE a.id_prestamo = v.id_prestamo) AS por_recuperar '
    + 'FROM v_prestamo v JOIN departamento d ON d.id_departamento = v.id_departamento JOIN persona p ON p.id_persona = v.id_persona '
    + 'JOIN cuota_extraordinaria q ON q.id_cuota_extraordinaria = v.id_cuota_extraordinaria ';

// Cargos por los que se puede pedir un préstamo: de una cuota en curso (o de una redistribución), con saldo,
// con responsable y sin otra solicitud pendiente o aprobada
const SQL_ELEGIBLES = "SELECT c.id_cargo, c.id_departamento, d.numero AS departamento, c.concepto, c.tipo, c.monto, c.pagado, c.saldo, "
    + 'c.id_responsable, p.nombre AS propietario, q.id_cuota_extraordinaria, q.motivo AS cuota FROM v_cargo c '
    + 'JOIN departamento d ON d.id_departamento = c.id_departamento '
    + "JOIN cuota_extraordinaria q ON q.id_cuota_extraordinaria = c.id_cuota_extraordinaria AND q.estado = 'en_curso' "
    + 'JOIN persona p ON p.id_persona = c.id_responsable '
    + "WHERE d.id_condominio = $1 AND c.tipo IN ('cuota_extraordinaria', 'redistribucion') AND c.saldo > 0 "
    + "AND NOT EXISTS (SELECT 1 FROM solicitud_prestamo s WHERE s.id_cargo = c.id_cargo AND s.estado IN ('pendiente', 'aprobada')) ";

// Departamentos a los que se cobró la cuota (cargo de cuota no anulado), sin contar al deudor ($2)
const SQL_COBRADOS = 'FROM cargo c JOIN departamento d ON d.id_departamento = c.id_departamento '
    + 'JOIN v_departamento v ON v.id_departamento = c.id_departamento '
    + "WHERE c.id_cuota_extraordinaria = $1 AND c.tipo = 'cuota_extraordinaria' AND c.estado_cierre IS DISTINCT FROM 'anulado' "
    + 'AND c.id_departamento <> $2 ';

// ¿El departamento c tiene un préstamo activo en esta cuota ($1)?
const CON_PRESTAMO_ACTIVO = 'EXISTS (SELECT 1 FROM v_prestamo vp WHERE vp.id_cuota_extraordinaria = $1 '
    + "AND vp.id_departamento = c.id_departamento AND vp.estado = 'activo')";

// Entre quiénes se reparte: los cobrados, activos, con propietario y sin un préstamo activo en esta cuota
const SQL_PARTICIPANTES = 'SELECT DISTINCT c.id_departamento, d.numero, v.id_propietario, v.propietario ' + SQL_COBRADOS
    + "AND d.estado = 'activo' AND v.id_propietario IS NOT NULL AND NOT " + CON_PRESTAMO_ACTIVO + ' ORDER BY d.numero';

// Los que se excluyen por tener un préstamo activo en esta cuota (para mostrarlo en la verificación)
const SQL_EXCLUIDOS = 'SELECT DISTINCT c.id_departamento, d.numero ' + SQL_COBRADOS + 'AND ' + CON_PRESTAMO_ACTIVO + ' ORDER BY d.numero';

// 'YYYY-MM-DD' + n meses, con el día ajustado al último del mes si no existe (31 de enero + 1 = 28/29 de febrero)
function sumarMesesFecha(fecha, meses) {
    let [anio, mes, dia] = fecha.split('-').map(Number);
    let periodo = sumarMeses(fecha.slice(0, 7), meses);
    let [a, m] = periodo.split('-').map(Number);
    let ultimo = new Date(a, m, 0).getDate();
    return periodo + '-' + String(Math.min(dia, ultimo)).padStart(2, '0');
}

// Calcula todo lo que hará la aprobación, sin guardar nada (lo usan la vista previa y la aprobación).
//   q: la transacción t (la de la aprobación, o una de solo lectura para la vista previa)
//   plan: { cuotas_devolucion, fecha_inicio_devolucion }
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
        throw new Error('El cargo ya no tiene saldo pendiente: no hace falta un préstamo');
    }
    let { aportes_disponibles: disponibles } = await q.one('SELECT aportes_disponibles FROM v_cuota_extraordinaria WHERE id_cuota_extraordinaria = $1',
        [s.id_cuota_extraordinaria]);
    let aportes = Math.min(centavos(disponibles), centavos(monto)) / 100;
    let redistribuido = (centavos(monto) - centavos(aportes)) / 100;

    let participantes = [];
    let excluidos = await q.any(SQL_EXCLUIDOS, [s.id_cuota_extraordinaria, s.id_departamento]);
    if (redistribuido > 0) {
        let candidatos = await q.any(SQL_PARTICIPANTES, [s.id_cuota_extraordinaria, s.id_departamento]);
        if (candidatos.length === 0) {
            throw new Error('No se puede aplicar el préstamo: no queda ningún departamento entre quienes repartir Bs ' + redistribuido.toFixed(2)
                + '. Se excluye al deudor, a los departamentos sin propietario'
                + (excluidos.length > 0 ? ' y a los que ya tienen un préstamo activo en esta cuota (' + excluidos.map((e) => e.numero).join(', ') + ')' : '')
                + '. Puede rechazar la solicitud o esperar a que haya aportes voluntarios que lo cubran');
        }
        let montos = repartir(redistribuido, candidatos.map(() => 1));
        // Si el monto es tan chico que a alguien le tocan 0 centavos, ese departamento no recibe cargo
        participantes = candidatos.map((c, i) => ({ ...c, monto: montos[i].toFixed(2) })).filter((c) => Number(c.monto) > 0);
    }

    let n = Number(plan.cuotas_devolucion);
    let devoluciones = repartir(monto, Array.from({ length: n }, () => 1)).map((m, i) => ({
        numero: i + 1, vencimiento: sumarMesesFecha(plan.fecha_inicio_devolucion, i), monto: m.toFixed(2)
    }));
    return { solicitud: s, monto: monto.toFixed(2), aportes: aportes.toFixed(2), disponibles: Number(disponibles).toFixed(2),
        redistribuido: redistribuido.toFixed(2), participantes, excluidos, devoluciones };
}

class prestamoModel {
    constructor() { }

    // Bandeja de solicitudes, préstamos y cargos por los que se puede pedir un préstamo
    ObtenerPrestamos(idCondominio) {
        return Promise.all([
            objDao.consultar(SQL_SOLICITUDES + "WHERE s.id_condominio = $1 ORDER BY (s.estado = 'pendiente') DESC, s.fecha_registro DESC", [idCondominio]),
            objDao.consultar(SQL_PRESTAMOS + "WHERE v.id_condominio = $1 ORDER BY (v.estado = 'activo') DESC, v.fecha_registro DESC", [idCondominio]),
            objDao.consultar(SQL_ELEGIBLES + 'ORDER BY d.numero, c.id_cargo', [idCondominio])
        ]).then(function (data) {
            return { Solicitudes: data[0], Prestamos: data[1], Elegibles: data[2] };
        });
    }

    // Registra la solicitud (pendiente). Se verifica que el cargo sea de una cuota en curso, tenga saldo
    // y no tenga otra solicitud abierta. El propietario es el responsable del cargo.
    Solicitar(idCondominio, data) {
        return objDao.transaccion(async function (t) {
            await t.any('SELECT 1 FROM cargo WHERE id_cargo = $1 FOR UPDATE', [data.id_cargo]);
            let cargo = await t.oneOrNone(SQL_ELEGIBLES + 'AND c.id_cargo = $2', [idCondominio, data.id_cargo]);
            if (!cargo) {
                throw new Error('Ese cargo no puede recibir un préstamo: debe ser de una cuota extraordinaria en curso, '
                    + 'tener saldo pendiente y no tener otra solicitud abierta');
            }
            let sql = 'INSERT INTO solicitud_prestamo (id_condominio, id_cuota_extraordinaria, id_cargo, id_departamento, id_persona, '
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

    // Transacción: aprueba la solicitud y aplica el préstamo (pasos a-e de arriba)
    //   data: { id_solicitud, numero_acta, cuotas_devolucion, fecha_inicio_devolucion, vencimiento_redistribucion, id_usuario }
    Aprobar(idCondominio, data) {
        return objDao.transaccion(async function (t) {
            // Bloqueos: la solicitud (nadie la aprueba dos veces), su cargo y la cuota (los aportes y el reparto)
            let fila = await t.oneOrNone('SELECT id_cargo, id_cuota_extraordinaria FROM solicitud_prestamo '
                + 'WHERE id_solicitud = $1 AND id_condominio = $2 FOR UPDATE', [data.id_solicitud, idCondominio]);
            if (!fila) {
                throw new Error('La solicitud no existe');
            }
            await t.any('SELECT 1 FROM cuota_extraordinaria WHERE id_cuota_extraordinaria = $1 FOR UPDATE', [fila.id_cuota_extraordinaria]);
            await t.any('SELECT 1 FROM cargo WHERE id_cargo = $1 FOR UPDATE', [fila.id_cargo]);

            let plan = await calcularPlan(t, idCondominio, data.id_solicitud, data);
            let s = plan.solicitud;

            await t.none("UPDATE solicitud_prestamo SET estado = 'aprobada', resuelta_por = $2, fecha_resolucion = now(), numero_acta = $3, "
                + 'cuotas_devolucion = $4, fecha_inicio_devolucion = $5 WHERE id_solicitud = $1',
                [s.id_solicitud, data.id_usuario, data.numero_acta, data.cuotas_devolucion, data.fecha_inicio_devolucion]);

            // b) el préstamo, por lo que le faltaba pagar
            let { id_prestamo: idPrestamo } = await t.one('INSERT INTO prestamo_comunitario (id_condominio, id_solicitud, id_cuota_extraordinaria, '
                + 'id_cargo_original, id_departamento, id_persona, monto, monto_aportes, monto_redistribuido) '
                + 'SELECT $1, $2, $3, $4, $5, id_persona, $6, $7, $8 FROM solicitud_prestamo WHERE id_solicitud = $2 RETURNING id_prestamo',
                [idCondominio, s.id_solicitud, s.id_cuota_extraordinaria, s.id_cargo, s.id_departamento, plan.monto, plan.aportes, plan.redistribuido]);

            // a) el cargo del deudor queda cubierto (v_cargo resta el monto del préstamo de su saldo)
            await t.none("UPDATE cargo SET estado_cierre = 'cubierto_por_prestamo', fecha_cierre = now() WHERE id_cargo = $1", [s.id_cargo]);

            // c) y d) cargos de redistribución y aportantes
            let periodoHoy = hoy().slice(0, 7) + '-01';
            let sqlCargo = 'INSERT INTO cargo (id_departamento, id_responsable, concepto, periodo, monto, vencimiento, tipo, id_cuota_extraordinaria, id_prestamo) '
                + 'VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id_cargo';
            for (let p of plan.participantes) {
                let concepto = ('Préstamo N.º ' + idPrestamo + ' de la cuota N.º ' + s.id_cuota_extraordinaria + ': aporte para cubrir a ' + s.departamento).slice(0, 180);
                let { id_cargo: idCargo } = await t.one(sqlCargo, [p.id_departamento, p.id_propietario, concepto, periodoHoy, p.monto,
                    data.vencimiento_redistribucion, 'redistribucion', s.id_cuota_extraordinaria, idPrestamo]);
                await t.none('INSERT INTO prestamo_aportante (id_prestamo, id_departamento, id_persona, id_cargo, monto_aportado) VALUES ($1, $2, $3, $4, $5)',
                    [idPrestamo, p.id_departamento, p.id_propietario, idCargo, p.monto]);
                await aplicar(t, p.id_departamento);
            }

            // e) cargos de devolución del deudor, uno por cuota del plan
            let deudor = await t.one('SELECT id_persona FROM prestamo_comunitario WHERE id_prestamo = $1', [idPrestamo]);
            for (let d of plan.devoluciones) {
                let concepto = 'Devolución del préstamo N.º ' + idPrestamo + ' (' + d.numero + ' de ' + plan.devoluciones.length + ')';
                await t.one(sqlCargo, [s.id_departamento, deudor.id_persona, concepto, d.vencimiento.slice(0, 7) + '-01', d.monto,
                    d.vencimiento, 'devolucion_prestamo', s.id_cuota_extraordinaria, idPrestamo]);
            }
            await aplicar(t, s.id_departamento);

            return { id_prestamo: idPrestamo, aportantes: plan.participantes.length, devoluciones: plan.devoluciones.length };
        });
    }

    // Rechaza una solicitud pendiente con su motivo
    Rechazar(idCondominio, data) {
        return objDao.obtenerUno("UPDATE solicitud_prestamo SET estado = 'rechazada', resuelta_por = $3, fecha_resolucion = now(), motivo_rechazo = $4 "
            + "WHERE id_solicitud = $1 AND id_condominio = $2 AND estado = 'pendiente' RETURNING id_solicitud",
            [data.id_solicitud, idCondominio, data.id_usuario, data.motivo]).then((fila) => {
            if (!fila) {
                throw new Error('La solicitud no existe o ya fue resuelta');
            }
        });
    }
}

module.exports = prestamoModel;

// Reglas del plan de pagos: cómo se arman sus cuotas y cómo se cierra un plan antes de terminar.
// La aprobación y el cierre los hace models/planPagoModel.js, cada uno en una transacción (t).
const { aplicar } = require('./aplicarPagos');
const { centavos } = require('./reparto');
const { sumarMeses } = require('../utils/periodo');

const MAXIMO_CUOTAS = 60;

// 'YYYY-MM-DD' + n meses, con el día ajustado al último del mes si no existe (31 de enero + 1 = 28/29 de febrero)
function sumarMesesFecha(fecha, meses) {
    let dia = Number(fecha.slice(8, 10));
    let periodo = sumarMeses(fecha.slice(0, 7), meses);
    let [a, m] = periodo.split('-').map(Number);
    let ultimo = new Date(a, m, 0).getDate();
    return periodo + '-' + String(Math.min(dia, ultimo)).padStart(2, '0');
}

// Cuotas del plan: todas iguales menos la última, que es lo que falta. Si lo que falta es menos de la mitad
// de una cuota, se suma a la anterior (así no queda una última cuota de Bs 0,01).
//   deuda y cuota en centavos; fechaPrimera 'YYYY-MM-DD'
//   devuelve [{ numero, vencimiento, monto: 'Bs con 2 decimales' }]
function armarCuotas(deuda, cuota, fechaPrimera) {
    if (!(cuota > 0)) {
        throw new Error('La cuota del plan debe ser de al menos Bs 0.01');
    }
    if (cuota > deuda) {
        throw new Error('La cuota del plan no puede ser mayor que la deuda (Bs ' + (deuda / 100).toFixed(2) + ')');
    }
    let n = Math.ceil(deuda / cuota);
    let resto = deuda - cuota * (n - 1);
    if (n > 1 && resto * 2 < cuota) {
        n--;
    }
    if (n > MAXIMO_CUOTAS) {
        throw new Error('Con Bs ' + (cuota / 100).toFixed(2) + ' por mes serían ' + n + ' cuotas y el máximo es ' + MAXIMO_CUOTAS
            + '. La cuota debe ser de al menos Bs ' + (Math.ceil(deuda / MAXIMO_CUOTAS) / 100).toFixed(2));
    }
    let cuotas = [];
    for (let i = 0; i < n; i++) {
        let monto = i < n - 1 ? cuota : deuda - cuota * (n - 1);
        cuotas.push({ numero: i + 1, vencimiento: sumarMesesFecha(fechaPrimera, i), monto: (monto / 100).toFixed(2) });
    }
    return cuotas;
}

// Pagos registrados DESPUÉS de aprobar el plan que se aplicaron a sus cuotas. El saldo a favor que el
// departamento ya tenía y se aplicó solo al aprobarlo no cuenta como pago (igual que en una cuota extraordinaria).
const SQL_PAGOS_DEL_PLAN = 'SELECT COUNT(*)::int AS pagos FROM ingreso_cargo ic JOIN ingreso i ON i.id_ingreso = ic.id_ingreso '
    + 'JOIN cargo c ON c.id_cargo = ic.id_cargo JOIN plan_pago p ON p.id_plan_pago = c.id_plan_pago '
    + 'WHERE c.id_plan_pago = $1 AND i.fecha_registro >= p.fecha_registro';

// Cierra un plan activo antes de terminar (la deuda que no se cobró vuelve a los cargos originales):
//   'anulado':    se aprobó por error. Solo si nadie pagó sus cuotas: todas se anulan y la deuda vuelve como estaba.
//   'incumplido': dejó de pagar (tiene cuotas vencidas). Se anulan las cuotas sin ningún pago y lo que sumaban
//                 vuelve a los cargos originales, empezando por los más nuevos (lo pagado cubrió primero lo más
//                 antiguo). Las cuotas con un pago parcial siguen cobrándose: así ningún cargo anulado tiene
//                 pagos y, si después se anula un recibo, no se pierde dinero.
//   plan: la fila de v_plan_pago, ya bloqueada por quien llama
// ACID9: se ejecuta dentro de la transacción de planPagoModel.Cerrar; todas sus consultas usan esa «t»
async function cerrarPlan(t, plan, tipo, motivo, idUsuario) {
    if (plan.estado !== 'activo') {
        throw new Error('Solo se puede cerrar un plan activo (este está ' + plan.estado + ')');
    }
    if (tipo === 'anulado') {
        let { pagos } = await t.one(SQL_PAGOS_DEL_PLAN, [plan.id_plan_pago]);
        if (pagos > 0) {
            throw new Error('No se puede anular: ya se pagaron cuotas del plan. Si dejó de pagar, márquelo como incumplido');
        }
        // El saldo a favor aplicado a las cuotas al aprobarlo se libera
        await t.none('DELETE FROM ingreso_cargo WHERE id_cargo IN (SELECT id_cargo FROM cargo WHERE id_plan_pago = $1)', [plan.id_plan_pago]);
        await t.none("UPDATE cargo SET estado_cierre = 'anulado', fecha_cierre = now() WHERE id_plan_pago = $1", [plan.id_plan_pago]);
        await t.none('UPDATE plan_pago_cargo SET devuelto = monto WHERE id_plan_pago = $1', [plan.id_plan_pago]);
    } else {
        if (plan.cuotas_vencidas === 0) {
            throw new Error('El plan está al día: solo se da por incumplido si tiene cuotas vencidas sin pagar');
        }
        let sinPago = await t.any("SELECT id_cargo, monto FROM v_cargo WHERE id_plan_pago = $1 AND pagado = 0 AND estado <> 'anulado'",
            [plan.id_plan_pago]);
        await t.none("UPDATE cargo SET estado_cierre = 'anulado', fecha_cierre = now() WHERE id_cargo = ANY($1::int[])",
            [sinPago.map((c) => c.id_cargo)]);
        let devolver = sinPago.reduce((suma, c) => suma + centavos(c.monto), 0);
        let filas = await t.any('SELECT pc.id_plan_pago_cargo, pc.monto FROM plan_pago_cargo pc JOIN cargo c ON c.id_cargo = pc.id_cargo '
            + 'WHERE pc.id_plan_pago = $1 ORDER BY c.periodo DESC, c.vencimiento DESC, c.id_cargo DESC', [plan.id_plan_pago]);
        for (let fila of filas) {
            if (devolver === 0) {
                break;
            }
            let parte = Math.min(devolver, centavos(fila.monto));
            await t.none('UPDATE plan_pago_cargo SET devuelto = $2 WHERE id_plan_pago_cargo = $1', [fila.id_plan_pago_cargo, parte / 100]);
            devolver -= parte;
        }
    }
    await t.none('UPDATE plan_pago SET estado_cierre = $2, fecha_cierre = now(), cerrado_por = $3, motivo_cierre = $4 WHERE id_plan_pago = $1',
        [plan.id_plan_pago, tipo, idUsuario, motivo]);
    // El saldo a favor del departamento (si lo tiene) cubre la deuda que volvió
    await aplicar(t, plan.id_departamento);
}

module.exports = { sumarMesesFecha, armarCuotas, cerrarPlan };

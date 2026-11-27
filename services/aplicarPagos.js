// Aplicación de pagos a cargos (tabla ingreso_cargo) y de créditos a cargos (tabla saldo_favor_aplicacion).
// Regla del negocio: el dinero de un departamento cubre primero sus deudas más antiguas (FIFO).
// Así funcionan los pagos parciales (un cargo queda con saldo) y los adelantados (un pago cubre
// varios meses). Lo que sobra queda como saldo a favor y se usa cuando se emiten nuevos cargos.
//
// Un recibo emitido no cambia: lo que ya se aplicó no se toca. Solo se reparte el dinero que
// todavía está disponible entre los cargos que todavía tienen saldo, en este orden:
//   1. los créditos por devolución de préstamos (saldo_favor), que son saldo a favor anterior
//   2. los pagos con saldo a favor (lo que sobró de cada ingreso), del más antiguo al más nuevo
// Después, si algo de ese dinero cubrió una cuota de devolución de un préstamo, se reparte entre los
// aportantes (services/devoluciones.js).
// Se llama después de registrar un pago, emitir o modificar un cargo, o anular un pago
// (lo que ese pago cubría vuelve a quedar pendiente y otro saldo a favor puede cubrirlo).
// Debe llamarse dentro de una transacción (t).
const { repartirDevoluciones } = require('./devoluciones');

// Se trabaja en centavos para evitar errores de redondeo con decimales
const centavos = (valor) => Math.round(Number(valor) * 100);

// Si el pago ya cubría una parte de ese cargo, la nueva parte se suma a la misma fila
const SQL_APLICAR = 'INSERT INTO ingreso_cargo (id_ingreso, id_cargo, monto) VALUES ($1, $2, $3) '
    + 'ON CONFLICT (id_ingreso, id_cargo) DO UPDATE SET monto = ingreso_cargo.monto + EXCLUDED.monto';
const SQL_APLICAR_CREDITO = 'INSERT INTO saldo_favor_aplicacion (id_saldo_favor, id_cargo, monto) VALUES ($1, $2, $3) '
    + 'ON CONFLICT (id_saldo_favor, id_cargo) DO UPDATE SET monto = saldo_favor_aplicacion.monto + EXCLUDED.monto';

// Reparte las fuentes de dinero (en orden) entre los cargos con saldo (en orden), FIFO.
//   fuentes: [{ id, disponible, sql }]  sql: cómo se registra la aplicación de esa fuente
async function repartir(t, fuentes, cargos) {
    let indice = 0;
    let saldoCargo = cargos.length > 0 ? centavos(cargos[0].saldo) : 0;
    for (let fuente of fuentes) {
        let disponible = centavos(fuente.disponible);
        while (disponible > 0 && indice < cargos.length) {
            let aplicado = Math.min(disponible, saldoCargo);
            await t.none(fuente.sql, [fuente.id, cargos[indice].id_cargo, aplicado / 100]);
            disponible -= aplicado;
            saldoCargo -= aplicado;
            if (saldoCargo === 0) {
                indice++;
                saldoCargo = indice < cargos.length ? centavos(cargos[indice].saldo) : 0;
            }
        }
    }
}

async function aplicar(t, idDepartamento) {
    let creditos = await t.any("SELECT id_saldo_favor AS id, disponible FROM v_saldo_favor WHERE id_departamento = $1 "
        + "AND origen = 'devolucion_prestamo' ORDER BY fecha, id_saldo_favor", [idDepartamento]);
    let pagos = await t.any('SELECT id_ingreso AS id, a_favor AS disponible FROM v_ingreso WHERE id_departamento = $1 AND a_favor > 0 '
        + 'ORDER BY fecha, id_ingreso', [idDepartamento]);
    if (creditos.length + pagos.length > 0) {
        let cargos = await t.any('SELECT id_cargo, saldo FROM v_cargo WHERE id_departamento = $1 AND saldo > 0 '
            + 'ORDER BY periodo, vencimiento, id_cargo', [idDepartamento]);
        let fuentes = creditos.map((c) => ({ ...c, sql: SQL_APLICAR_CREDITO })).concat(pagos.map((p) => ({ ...p, sql: SQL_APLICAR })));
        await repartir(t, fuentes, cargos);
    }
    // Si se cubrió una cuota de devolución, ese dinero va a los aportantes (que a su vez reciben crédito
    // y se vuelve a aplicar en sus departamentos)
    await repartirDevoluciones(t, idDepartamento, aplicar);
}

module.exports = { aplicar };

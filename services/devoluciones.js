// Devolución de los préstamos de la comunidad a sus aportantes.
// Cada vez que se aplica dinero a una cuota de devolución del deudor (un pago o un crédito suyo), ese
// dinero se reparte, en la misma transacción:
//   - entre los aportantes, en proporción a lo que cada uno REALMENTE aportó a su cargo de redistribución
//     (lo pagado, más lo que a su vez le cubrió otro préstamo, que también devuelve). Se les acredita como
//     saldo a favor (origen devolucion_prestamo) y se aplica solo a sus deudas.
//   - la parte de los aportes voluntarios y la que nadie financió vuelve a la comunidad (no genera crédito).
// Nadie recupera más de lo que aportó. Quien paga su parte tarde participa solo de las devoluciones
// siguientes (las anteriores no se recalculan).
// Es idempotente: compara lo aplicado a cada cuota de devolución con lo ya repartido y solo reparte la diferencia.
// Debe llamarse dentro de una transacción (t).
const { centavos } = require('./reparto');

// Dinero aplicado a las cuotas de devolución del departamento que todavía no se repartió, por fuente
const SQL_POR_REPARTIR = 'SELECT c.id_cargo, c.id_prestamo, f.id_ingreso, f.id_saldo_favor, f.aplicado - COALESCE(r.repartido, 0) AS por_repartir '
    + 'FROM cargo c JOIN ('
    + '  SELECT id_cargo, id_ingreso, NULL::int AS id_saldo_favor, monto AS aplicado FROM ingreso_cargo'
    + '  UNION ALL SELECT id_cargo, NULL::int, id_saldo_favor, monto FROM saldo_favor_aplicacion'
    + ') f ON f.id_cargo = c.id_cargo '
    + 'LEFT JOIN (SELECT id_cargo, id_ingreso, id_saldo_favor, SUM(monto) AS repartido FROM prestamo_devolucion '
    + "  WHERE estado = 'vigente' GROUP BY id_cargo, id_ingreso, id_saldo_favor) r ON r.id_cargo = c.id_cargo "
    + '  AND r.id_ingreso IS NOT DISTINCT FROM f.id_ingreso AND r.id_saldo_favor IS NOT DISTINCT FROM f.id_saldo_favor '
    + "WHERE c.id_departamento = $1 AND c.tipo = 'devolucion_prestamo' AND f.aplicado - COALESCE(r.repartido, 0) > 0 "
    + 'ORDER BY c.vencimiento, c.id_cargo';

// Aportantes con lo que aportaron y lo que ya recuperaron
const SQL_APORTANTES = 'SELECT pa.id_prestamo_aportante, pa.id_departamento, pa.id_persona, c.pagado + c.cubierto AS aportado, '
    + "COALESCE((SELECT SUM(s.monto) FROM saldo_favor s WHERE s.id_prestamo_aportante = pa.id_prestamo_aportante AND s.estado = 'vigente'), 0) AS devuelto "
    + 'FROM prestamo_aportante pa JOIN v_cargo c ON c.id_cargo = pa.id_cargo WHERE pa.id_prestamo = $1 ORDER BY pa.id_departamento';

// Reparte un monto (en centavos) entre participantes { peso, tope } en proporción a su peso, sin pasar
// el tope de cada uno: cuando alguien llega a su tope, lo que le tocaba se reparte entre los demás.
// Cada parte se redondea hacia abajo y los centavos que sobran van al último. Devuelve lo asignado a
// cada uno y lo que no se pudo asignar a nadie.
function repartirConTopes(monto, participantes) {
    let asignado = participantes.map(() => 0);
    let resto = monto;
    for (;;) {
        let activos = participantes.map((p, i) => i).filter((i) => participantes[i].peso > 0 && participantes[i].tope - asignado[i] > 0);
        if (resto <= 0 || activos.length === 0) {
            break;
        }
        let pesoTotal = activos.reduce((a, i) => a + participantes[i].peso, 0);
        let partes = activos.map((i) => Math.floor(resto * participantes[i].peso / pesoTotal));
        partes[partes.length - 1] += resto - partes.reduce((a, b) => a + b, 0);
        let repartidoAhora = 0;
        activos.forEach((i, k) => {
            let toma = Math.min(partes[k], participantes[i].tope - asignado[i]);
            asignado[i] += toma;
            repartidoAhora += toma;
        });
        resto -= repartidoAhora;
        if (repartidoAhora === 0) {
            break;
        }
    }
    return { asignado, sinAsignar: resto };
}

// Calcula cómo se reparte un monto devuelto del préstamo
async function calcularReparto(t, idPrestamo, monto) {
    let prestamo = await t.one('SELECT id_condominio, monto, monto_aportes FROM prestamo_comunitario WHERE id_prestamo = $1 FOR UPDATE', [idPrestamo]);
    let aportantes = await t.any(SQL_APORTANTES, [idPrestamo]);
    let { devuelto: aComunidad } = await t.one("SELECT COALESCE(SUM(monto_comunidad), 0) AS devuelto FROM prestamo_devolucion "
        + "WHERE id_prestamo = $1 AND estado = 'vigente'", [idPrestamo]);
    let aportadoTotal = aportantes.reduce((a, p) => a + centavos(p.aportado), 0);
    // La comunidad: pesa lo que pusieron los aportes voluntarios; puede recibir todo lo que no financiaron los aportantes
    let comunidad = { peso: centavos(prestamo.monto_aportes), tope: Math.max(centavos(prestamo.monto) - aportadoTotal - centavos(aComunidad), 0) };
    let participantes = aportantes.map((p) => ({ peso: centavos(p.aportado), tope: Math.max(centavos(p.aportado) - centavos(p.devuelto), 0) }))
        .concat([comunidad]);
    let { asignado, sinAsignar } = repartirConTopes(centavos(monto), participantes);
    let creditos = aportantes.map((p, i) => ({ ...p, monto: asignado[i] / 100 })).filter((p) => p.monto > 0);
    // Lo que no se pudo asignar (porque todos llegaron a su tope) también queda para la comunidad
    let paraComunidad = (asignado[asignado.length - 1] + sinAsignar) / 100;
    return { idCondominio: prestamo.id_condominio, creditos, paraComunidad };
}

// Reparte lo que se aplicó a las cuotas de devolución del departamento y todavía no se repartió.
//   aplicar: services/aplicarPagos.aplicar (se recibe como parámetro para no tener una referencia circular)
async function repartirDevoluciones(t, idDepartamento, aplicar) {
    let pendientes = await t.any(SQL_POR_REPARTIR, [idDepartamento]);
    let beneficiados = new Set();
    for (let p of pendientes) {
        let reparto = await calcularReparto(t, p.id_prestamo, p.por_repartir);
        let aportantes = reparto.creditos.reduce((a, c) => a + centavos(c.monto), 0) / 100;
        let { id_prestamo_devolucion: idDevolucion } = await t.one('INSERT INTO prestamo_devolucion (id_prestamo, id_cargo, id_ingreso, id_saldo_favor, '
            + 'monto, monto_aportantes, monto_comunidad) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id_prestamo_devolucion',
            [p.id_prestamo, p.id_cargo, p.id_ingreso, p.id_saldo_favor, p.por_repartir, aportantes.toFixed(2), reparto.paraComunidad.toFixed(2)]);
        for (let c of reparto.creditos) {
            await t.none('INSERT INTO saldo_favor (id_condominio, id_departamento, id_persona, monto, id_prestamo_devolucion, id_prestamo_aportante) '
                + 'VALUES ($1, $2, $3, $4, $5, $6)', [reparto.idCondominio, c.id_departamento, c.id_persona, c.monto.toFixed(2), idDevolucion, c.id_prestamo_aportante]);
            beneficiados.add(c.id_departamento);
        }
    }
    // El crédito de cada aportante se descuenta de sus deudas (si las tiene)
    for (let idBeneficiado of beneficiados) {
        await aplicar(t, idBeneficiado);
    }
}

// Antes de anular un pago: si devolvió parte de un préstamo, se anulan esos repartos y los créditos que
// generaron. No se puede si algún aportante ya usó ese crédito. Tampoco si con ese pago un aportante
// pagó su parte de un préstamo y ya recibió devoluciones por encima de lo que le quedaría aportado.
async function revertirDevoluciones(t, idIngreso) {
    let usados = await t.any('SELECT d.numero, SUM(u.monto) AS usado, pd.id_prestamo FROM prestamo_devolucion pd '
        + "JOIN saldo_favor s ON s.id_prestamo_devolucion = pd.id_prestamo_devolucion AND s.estado = 'vigente' "
        + 'JOIN saldo_favor_aplicacion u ON u.id_saldo_favor = s.id_saldo_favor '
        + 'JOIN departamento d ON d.id_departamento = s.id_departamento '
        + "WHERE pd.id_ingreso = $1 AND pd.estado = 'vigente' GROUP BY d.numero, pd.id_prestamo ORDER BY d.numero", [idIngreso]);
    if (usados.length > 0) {
        throw new Error('No se puede anular: este pago devolvió parte del préstamo N.º ' + usados[0].id_prestamo
            + ' y los aportantes ya usaron ese saldo a favor (' + usados.map((u) => u.numero + ': Bs ' + Number(u.usado).toFixed(2)).join(', ')
            + '). Primero habría que anular los pagos o cargos donde se usó');
    }
    let excedidos = await t.any('SELECT d.numero, pa.id_prestamo, a.monto_devuelto FROM ingreso_cargo ic '
        + "JOIN cargo c ON c.id_cargo = ic.id_cargo AND c.tipo = 'redistribucion' "
        + 'JOIN prestamo_aportante pa ON pa.id_cargo = c.id_cargo '
        + 'JOIN v_prestamo_aportante a ON a.id_prestamo_aportante = pa.id_prestamo_aportante '
        + 'JOIN v_cargo vc ON vc.id_cargo = c.id_cargo JOIN departamento d ON d.id_departamento = c.id_departamento '
        + 'WHERE ic.id_ingreso = $1 AND a.monto_devuelto > vc.pagado + vc.cubierto - ic.monto', [idIngreso]);
    if (excedidos.length > 0) {
        throw new Error('No se puede anular: con este pago ' + excedidos[0].numero + ' aportó al préstamo N.º ' + excedidos[0].id_prestamo
            + ' y ya recibió Bs ' + Number(excedidos[0].monto_devuelto).toFixed(2) + ' de devolución por ese aporte');
    }
    await t.none("UPDATE saldo_favor SET estado = 'anulado', fecha_anulacion = now() WHERE estado = 'vigente' AND id_prestamo_devolucion IN "
        + "(SELECT id_prestamo_devolucion FROM prestamo_devolucion WHERE id_ingreso = $1 AND estado = 'vigente')", [idIngreso]);
    await t.none("UPDATE prestamo_devolucion SET estado = 'anulado', fecha_anulacion = now() WHERE id_ingreso = $1 AND estado = 'vigente'", [idIngreso]);
}

module.exports = { repartirDevoluciones, revertirDevoluciones, repartirConTopes };

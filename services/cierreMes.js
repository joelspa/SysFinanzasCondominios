// Cierre de mes: un mes ya rendido a los propietarios no cambia.
// Regla del negocio: en un mes cerrado no se registran, editan ni anulan pagos, gastos, depósitos o retiros,
// ni se crean o cambian cargos de ese mes. Un error de un mes cerrado se corrige con un movimiento en un mes abierto.
// Cerrar un mes cierra también los anteriores: está cerrado todo mes hasta el último cierre vigente.

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

// '2026-10' -> 'octubre de 2026'
const nombreMes = (periodo) => MESES[Number(periodo.slice(5, 7)) - 1] + ' de ' + periodo.slice(0, 4);

// Último mes cerrado del condominio ('YYYY-MM') o null si no cerró ninguno
async function ultimoMesCerrado(t, idCondominio) {
    let fila = await t.one("SELECT TO_CHAR(MAX(periodo), 'YYYY-MM') AS periodo FROM cierre_mes "
        + 'WHERE id_condominio = $1 AND reabierto_por IS NULL', [idCondominio]);
    return fila.periodo;
}

// Debe llamarse dentro de una transacción (t), antes de bloquear departamentos: bloquea el condominio (en el mismo
// orden que la numeración de recibos y la caja), así nadie cierra el mes mientras se registra algo en él.
// Lanza un error si la fecha ('YYYY-MM-DD') o el período ('YYYY-MM') cae en un mes cerrado.
// Sin fecha (se usará la de hoy) no revisa nada: el mes actual nunca está cerrado.
async function validarMesAbierto(t, idCondominio, fecha) {
    await t.one('SELECT id_condominio FROM condominio WHERE id_condominio = $1 FOR NO KEY UPDATE', [idCondominio]);
    if (!fecha) {
        return;
    }
    let ultimo = await ultimoMesCerrado(t, idCondominio);
    let mes = String(fecha).slice(0, 7);
    if (ultimo && mes <= ultimo) {
        throw new Error('El mes de ' + nombreMes(mes) + ' ya está cerrado (rendido). '
            + 'Registre la corrección con fecha de un mes abierto.');
    }
}

module.exports = { nombreMes, ultimoMesCerrado, validarMesAbierto };

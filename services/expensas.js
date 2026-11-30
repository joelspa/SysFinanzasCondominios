const { CONCEPTO_EXPENSAS } = require('../config/config');
const { sumarMeses } = require('../utils/periodo');

// Emisión de expensas (cargos mensuales). La cuota sale del tipo de departamento, el responsable
// es el propietario actual y el vencimiento es el día configurado en el condominio.
// Si el departamento ya tiene la expensa del período no se duplica.
// Deben llamarse dentro de una transacción (t).

const SQL_GENERAR = 'INSERT INTO cargo (id_departamento, id_responsable, concepto, periodo, monto, vencimiento) '
    + 'SELECT d.id_departamento, d.id_propietario, $1, $2::date, d.cuota_mensual, $3::date FROM v_departamento d '
    + "WHERE d.estado = 'activo' AND d.id_condominio = $4 AND ($5::int IS NULL OR d.id_departamento = $5) "
    + 'ON CONFLICT (id_departamento, periodo, concepto) DO NOTHING RETURNING id_departamento';

// Emite la expensa del período ('YYYY-MM') para todos los departamentos activos del condominio
// o solo para uno. Devuelve los departamentos a los que se les creó.
// Antes bloquea los departamentos y a sus propietarios vigentes, en el mismo orden que la emisión de una cuota
// y el traspaso: si a la vez se registra un traspaso, uno espera al otro y la expensa queda a nombre del
// propietario correcto.
async function generarExpensas(t, idCondominio, periodo, diaVencimiento, idDepartamento = null) {
    let vencimiento = periodo + '-' + String(diaVencimiento).padStart(2, '0');
    let ids = (await t.any('SELECT id_departamento FROM departamento WHERE id_condominio = $1 AND ($2::int IS NULL OR id_departamento = $2) '
        + 'ORDER BY id_departamento FOR NO KEY UPDATE', [idCondominio, idDepartamento])).map((d) => d.id_departamento);
    await t.any("SELECT 1 FROM residente WHERE id_departamento = ANY($1::int[]) AND estado = 'activo' FOR UPDATE", [ids]);
    return t.any(SQL_GENERAR, [CONCEPTO_EXPENSAS, periodo + '-01', vencimiento, idCondominio, idDepartamento]);
}

// Emite por adelantado las expensas de los próximos meses de un departamento, desde el mes actual
// o desde el mes siguiente a su última expensa (el que sea mayor)
async function adelantarExpensas(t, idCondominio, idDepartamento, meses) {
    let { inicio } = await t.one("SELECT TO_CHAR(GREATEST(MAX(periodo) + INTERVAL '1 month', "
        + "DATE_TRUNC('month', CURRENT_DATE)), 'YYYY-MM') AS inicio "
        + 'FROM cargo WHERE id_departamento = $1 AND concepto = $2', [idDepartamento, CONCEPTO_EXPENSAS]);
    let { dia_vencimiento } = await t.one('SELECT dia_vencimiento FROM condominio WHERE id_condominio = $1', [idCondominio]);

    let creados = 0;
    for (let i = 0; i < meses; i++) {
        let filas = await generarExpensas(t, idCondominio, sumarMeses(inicio, i), dia_vencimiento, idDepartamento);
        creados += filas.length;
    }
    if (creados === 0) {
        throw new Error('No se pudieron emitir las expensas adelantadas: el departamento está inactivo');
    }
}

module.exports = { generarExpensas, adelantarExpensas };

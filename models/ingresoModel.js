const dao = require('../dao/dao');
const { aplicar } = require('../services/aplicarPagos');
const { adelantarExpensas } = require('../services/expensas');
const { validarDepartamento } = require('../services/condominio');
const { siguienteNumero } = require('../services/correlativo');
const { validarMesAbierto } = require('../services/cierreMes');
const { cuentaDelMetodo } = require('../services/caja');
const { CONCEPTO_EXPENSAS } = require('../config/config');
const { deudaHoy } = require('../services/deuda');
const cajaModel = require('./cajaModel');
const objDao = new dao();
const objCajaModel = new cajaModel();

// Cargos que cubre cada pago, como lista JSON: [{ id_cargo, concepto, periodo, monto, total }]
const SQL_APLICACIONES = "(SELECT JSON_AGG(JSON_BUILD_OBJECT('id_cargo', c.id_cargo, 'concepto', c.concepto, "
    + "'periodo', TO_CHAR(c.periodo, 'YYYY-MM'), 'monto', ic.monto, 'total', c.monto) ORDER BY c.periodo, c.id_cargo) "
    + 'FROM ingreso_cargo ic JOIN cargo c ON c.id_cargo = ic.id_cargo WHERE ic.id_ingreso = i.id_ingreso) AS aplicaciones';

// LEFT JOIN: un ingreso del condominio (alquiler del salón a un tercero) no tiene departamento
const SQL_INGRESOS = 'SELECT i.id_ingreso, i.numero, i.id_departamento, i.id_tipo_ingreso, i.concepto, i.monto, i.aplicado, i.a_favor, '
    + "TO_CHAR(i.fecha, 'YYYY-MM-DD') AS fecha, i.metodo_pago, i.referencia, i.pagador, i.pagador_documento, "
    + 'i.estado, i.aplica_deuda, i.motivo_anulacion, ua.nombre AS anulado_por, i.destino_excedente, i.aporte_voluntario, '
    + 'av.id_cuota_extraordinaria AS id_cuota_aporte, qa.motivo AS cuota_aporte, '
    + "TO_CHAR(i.fecha_anulacion, 'YYYY-MM-DD') AS fecha_anulacion, "
    + 'd.numero AS departamento, t.nombre AS tipo_ingreso, ' + SQL_APLICACIONES + ' FROM v_ingreso i '
    + 'LEFT JOIN departamento d ON d.id_departamento = i.id_departamento '
    + 'LEFT JOIN usuario ua ON ua.id_usuario = i.anulado_por '
    + 'LEFT JOIN aporte_voluntario av ON av.id_ingreso = i.id_ingreso '
    + 'LEFT JOIN cuota_extraordinaria qa ON qa.id_cuota_extraordinaria = av.id_cuota_extraordinaria '
    + 'JOIN tipo_ingreso t ON t.id_tipo_ingreso = i.id_tipo_ingreso ';

// Lo que sobró de un pago recién aplicado (su saldo a favor) va adonde eligió el propietario.
// Se calcula DESPUÉS de aplicar el pago: así el excedente es exactamente lo que no cubrió ninguna deuda.
// Si no sobró nada, no se marca ningún destino.
async function destinarExcedente(t, idCondominio, idIngreso, data) {
    let { a_favor: excedente } = await t.one('SELECT a_favor FROM v_ingreso WHERE id_ingreso = $1', [idIngreso]);
    if (!(Number(excedente) > 0)) {
        return;
    }
    if (data.destino_excedente !== 'aporte_voluntario') {
        await t.none("UPDATE ingreso SET destino_excedente = 'saldo_favor' WHERE id_ingreso = $1", [idIngreso]);
        return;
    }
    // FOR UPDATE: mientras se registra el aporte, nadie anula ni cierra esa cuota
    let cuota = await t.oneOrNone('SELECT estado FROM cuota_extraordinaria WHERE id_cuota_extraordinaria = $1 AND id_condominio = $2 FOR UPDATE',
        [data.id_cuota_aporte, idCondominio]);
    if (!cuota || cuota.estado !== 'en_curso') {
        throw new Error('Elija una cuota extraordinaria en curso para el aporte voluntario');
    }
    await t.none('INSERT INTO aporte_voluntario (id_condominio, id_cuota_extraordinaria, id_ingreso, id_departamento, monto) '
        + 'VALUES ($1, $2, $3, $4, $5)', [idCondominio, data.id_cuota_aporte, idIngreso, data.id_departamento, excedente]);
    await t.none("UPDATE ingreso SET destino_excedente = 'aporte_voluntario' WHERE id_ingreso = $1", [idIngreso]);
}

// Todos los métodos reciben primero el condominio activo: cada condominio ve y cambia solo sus ingresos
class ingresoModel {
    constructor() { }

    // Devuelve los ingresos, los departamentos con su cuenta (y los datos del propietario para proponer
    // quién paga), los tipos, los cargos con saldo (para mostrar cómo se aplicará el pago) y las cuotas
    // extraordinarias en curso (a las que se puede donar el excedente como aporte voluntario)
    ObtenerIngresos(idCondominio) {
        let sqlDepartamentos = 'SELECT v.id_departamento, v.numero, v.estado, v.cuota_mensual, v.propietario, v.deuda, v.saldo_favor, '
            + '(SELECT p.documento FROM persona p WHERE p.id_persona = v.id_propietario) AS documento_propietario, '
            + "(SELECT TO_CHAR(MAX(c.periodo), 'YYYY-MM') FROM cargo c WHERE c.id_departamento = v.id_departamento "
            + 'AND c.concepto = $2) AS ultima_expensa FROM v_departamento v WHERE v.id_condominio = $1 ORDER BY v.numero';
        let sqlTipos = 'SELECT id_tipo_ingreso, nombre FROM tipo_ingreso ORDER BY id_tipo_ingreso';
        let sqlPendientes = "SELECT c.id_cargo, c.id_departamento, c.concepto, TO_CHAR(c.periodo, 'YYYY-MM') AS periodo, "
            + "TO_CHAR(c.vencimiento, 'YYYY-MM-DD') AS vencimiento, c.monto, c.saldo, c.estado, c.tipo "
            + 'FROM v_cargo c JOIN departamento d ON d.id_departamento = c.id_departamento '
            + 'WHERE c.saldo > 0 AND d.id_condominio = $1 ORDER BY c.periodo, c.vencimiento, c.id_cargo';
        return Promise.all([
            objDao.consultar(SQL_INGRESOS + 'WHERE i.id_condominio = $1 ORDER BY i.fecha DESC, i.id_ingreso DESC', [idCondominio]),
            objDao.consultar(sqlDepartamentos, [idCondominio, CONCEPTO_EXPENSAS]),
            objDao.consultar(sqlTipos),
            objDao.consultar(sqlPendientes, [idCondominio]),
            objDao.consultar("SELECT id_cuota_extraordinaria, motivo FROM cuota_extraordinaria WHERE id_condominio = $1 AND estado = 'en_curso' "
                + 'ORDER BY fecha_emision DESC, id_cuota_extraordinaria DESC', [idCondominio])
        ]).then(function (data) {
            return { Ingresos: data[0], Departamentos: data[1], Tipos: data[2], Pendientes: data[3], CuotasEnCurso: data[4] };
        });
    }

    // Datos para imprimir el recibo de un pago. La deuda es la de hoy (sin las cuotas futuras de un plan de pagos).
    async ObtenerComprobante(idCondominio, idIngreso) {
        let sqlExtra = 'SELECT u.nombre AS usuario, v.propietario, ' + deudaHoy('v') + ' AS deuda, v.saldo_favor FROM ingreso i '
            + 'JOIN usuario u ON u.id_usuario = i.id_usuario '
            + 'LEFT JOIN v_departamento v ON v.id_departamento = i.id_departamento WHERE i.id_ingreso = $1';
        let [ingreso, extra, condominio] = await Promise.all([
            objDao.obtenerUno(SQL_INGRESOS + 'WHERE i.id_ingreso = $1 AND i.id_condominio = $2', [idIngreso, idCondominio]),
            objDao.obtenerUno(sqlExtra, [idIngreso]),
            objDao.obtenerUno('SELECT nombre, direccion, nit, telefono, correo FROM condominio WHERE id_condominio = $1', [idCondominio])
        ]);
        if (!ingreso) {
            throw new Error('El pago no existe');
        }
        return { Ingreso: { ...ingreso, ...extra }, Condominio: condominio };
    }

    // Transacción: registra el pago con el siguiente número de recibo del condominio (a nombre del
    // usuario que lo cobró). Si es de un departamento, emite las expensas adelantadas que pidió
    // y reparte el dinero entre sus cargos. Si sobra dinero (excedente), se hace lo que eligió el propietario:
    //   saldo_favor (por defecto): queda a favor del departamento y se descuenta de sus próximos cargos
    //   aporte_voluntario: se dona a una cuota extraordinaria en curso, para la obra (no reduce la cuota de nadie)
    async GuardarIngreso(idCondominio, data) {
        await validarDepartamento(idCondominio, data.id_departamento);
        let sql = 'INSERT INTO ingreso (id_condominio, numero, id_departamento, id_tipo_ingreso, id_usuario, concepto, monto, fecha, '
            + 'metodo_pago, aplica_deuda, pagador, pagador_documento, referencia) '
            + 'VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id_ingreso';
        return objDao.transaccion(async function (t) {
            let numero = await siguienteNumero(t, 'ingreso', idCondominio);
            await validarMesAbierto(t, idCondominio, data.fecha);
            let nuevo = await t.one(sql, [idCondominio, numero, data.id_departamento, data.id_tipo_ingreso, data.id_usuario,
                data.concepto, data.monto, data.fecha, data.metodo_pago, data.aplica_deuda,
                data.pagador, data.pagador_documento, data.referencia]);
            if (data.id_departamento) {
                if (data.meses_adelantados > 0) {
                    await adelantarExpensas(t, idCondominio, data.id_departamento, data.meses_adelantados);
                }
                await aplicar(t, data.id_departamento);
                await destinarExcedente(t, idCondominio, nuevo.id_ingreso, data);
            }
            return nuevo;
        });
    }

    // Un recibo emitido no cambia de monto, fecha ni departamento: si hubo un error se anula y se
    // registra otro. Solo se corrigen los datos que no mueven dinero: el método de pago tampoco se cambia,
    // porque decide si el dinero está en la caja o en el banco. En un mes cerrado no se edita (el tipo sale en el reporte).
    ActualizarIngreso(idCondominio, data) {
        let sql = 'UPDATE ingreso SET id_tipo_ingreso = $1, concepto = $2, pagador = $3, pagador_documento = $4, '
            + "referencia = $5 WHERE id_ingreso = $6 AND id_condominio = $7 AND estado = 'registrado' RETURNING id_ingreso";
        let params = [data.id_tipo_ingreso, data.concepto, data.pagador, data.pagador_documento,
            data.referencia, data.id_ingreso, idCondominio];
        return objDao.transaccion(async function (t) {
            let actual = await t.oneOrNone("SELECT TO_CHAR(fecha, 'YYYY-MM-DD') AS fecha FROM ingreso WHERE id_ingreso = $1 AND id_condominio = $2",
                [data.id_ingreso, idCondominio]);
            await validarMesAbierto(t, idCondominio, actual && actual.fecha);
            let editado = await t.oneOrNone(sql, params);
            if (!editado) {
                throw new Error('Solo se pueden editar pagos registrados (no anulados)');
            }
        });
    }

    // Los pagos no se eliminan, se anulan: quedan en el historial con el motivo, quién lo anuló y cuándo.
    // Lo que cubría vuelve a quedar pendiente (y si el departamento tiene otro saldo a favor, lo cubre).
    // Si donó un aporte voluntario, el aporte deja de contar (v_ingreso solo cuenta los pagos registrados).
    AnularIngreso(idCondominio, data) {
        let sql = "UPDATE ingreso SET estado = 'anulado', motivo_anulacion = $2, anulado_por = $3, fecha_anulacion = now() "
            + 'WHERE id_ingreso = $1';
        return objDao.transaccion(async function (t) {
            // Primero el condominio (como al registrar un pago), después el departamento y al final el pago, en el mismo
            // orden que la aplicación de pagos y el cierre de un plan (así no se esperan uno al otro en círculo).
            // Se comprueba que sea de este condominio y siga registrado.
            await t.one('SELECT id_condominio FROM condominio WHERE id_condominio = $1 FOR NO KEY UPDATE', [idCondominio]);
            let previo = await t.oneOrNone('SELECT id_departamento FROM ingreso WHERE id_ingreso = $1 AND id_condominio = $2',
                [data.id_ingreso, idCondominio]);
            if (previo && previo.id_departamento) {
                await t.one('SELECT id_departamento FROM departamento WHERE id_departamento = $1 FOR NO KEY UPDATE', [previo.id_departamento]);
            }
            let ingreso = await t.oneOrNone("SELECT id_departamento, metodo_pago, fecha_registro, TO_CHAR(fecha, 'YYYY-MM-DD') AS fecha FROM ingreso WHERE id_ingreso = $1 AND id_condominio = $2 "
                + "AND estado = 'registrado' FOR UPDATE", [data.id_ingreso, idCondominio]);
            if (!ingreso) {
                throw new Error('El pago no existe o ya estaba anulado');
            }
            await validarMesAbierto(t, idCondominio, ingreso.fecha);
            // Una cuota extraordinaria cerrada ya rindió cuentas: un pago registrado antes de cerrarla que cubrió sus
            // cargos, o un aporte a ella, no se anula. (Los pagos posteriores al cierre, por ejemplo de deuda que volvió
            // de un plan de pagos cerrado, sí se pueden anular.)
            let cerrada = await t.oneOrNone('SELECT q.motivo FROM cuota_extraordinaria q '
                + "WHERE q.estado = 'cerrada' AND (($2 < q.fecha_cierre AND q.id_cuota_extraordinaria IN (SELECT c.id_cuota_extraordinaria "
                + 'FROM ingreso_cargo ic JOIN cargo c ON c.id_cargo = ic.id_cargo WHERE ic.id_ingreso = $1)) '
                + 'OR q.id_cuota_extraordinaria IN (SELECT a.id_cuota_extraordinaria FROM aporte_voluntario a WHERE a.id_ingreso = $1)) LIMIT 1',
                [data.id_ingreso, ingreso.fecha_registro]);
            if (cerrada) {
                throw new Error('No se puede anular: el pago corresponde a la cuota extraordinaria «' + cerrada.motivo + '», que ya está cerrada');
            }
            await t.none(sql, [data.id_ingreso, data.motivo, data.id_usuario]);
            await t.none('DELETE FROM ingreso_cargo WHERE id_ingreso = $1', [data.id_ingreso]);
            if (ingreso.id_departamento) {
                await aplicar(t, ingreso.id_departamento);
            }
            // Si el dinero del pago ya se depositó o se gastó, anularlo dejaría la caja o el banco en negativo
            await objCajaModel.ComprobarSaldos(t, idCondominio, ingreso.fecha, cuentaDelMetodo(ingreso.metodo_pago));
        });
    }
}

module.exports = ingresoModel;

const dao = require('../dao/dao');
const { aplicar } = require('../services/aplicarPagos');
const { centavos, repartir, pesosDe } = require('../services/reparto');
const { validarMesAbierto } = require('../services/cierreMes');
const objDao = new dao();

// Cuota extraordinaria: cobro puntual a los PROPIETARIOS para una necesidad de la comunidad.
// Al emitirla se crea un cargo por departamento (cargo.tipo = 'cuota_extraordinaria') ligado a la cuota.
// Los cargos de una cuota no se editan ni se borran: si hubo un error se anula la cuota entera.

const SQL_CUOTAS = "SELECT q.id_cuota_extraordinaria, q.motivo, q.descripcion, q.monto_total, q.forma_reparto, q.estado, "
    + "TO_CHAR(q.fecha_emision, 'YYYY-MM-DD') AS fecha_emision, TO_CHAR(q.fecha_limite, 'YYYY-MM-DD') AS fecha_limite, "
    + 'q.cargos, q.emitido, q.cobrado, q.en_plan, q.faltante, q.cargos_pendientes, q.aportes_voluntarios, q.motivo_anulacion, '
    + "TO_CHAR(q.fecha_anulacion, 'YYYY-MM-DD') AS fecha_anulacion, TO_CHAR(q.fecha_cierre, 'YYYY-MM-DD') AS fecha_cierre, "
    + 'ue.nombre AS emitida_por, ua.nombre AS anulada_por, uc.nombre AS cerrada_por FROM v_cuota_extraordinaria q '
    + 'JOIN usuario ue ON ue.id_usuario = q.id_usuario '
    + 'LEFT JOIN usuario ua ON ua.id_usuario = q.anulado_por '
    + 'LEFT JOIN usuario uc ON uc.id_usuario = q.cerrada_por ';

// Departamentos a los que se les puede cobrar: activos y con propietario (la cuota se cobra solo a propietarios)
const SQL_DEPARTAMENTOS = 'SELECT id_departamento, numero, piso, metros_cuadrados, id_propietario, propietario, propietarios_activos, estado '
    + "FROM v_departamento WHERE id_condominio = $1 AND estado = 'activo' ORDER BY numero";

// Pagos hechos DESPUÉS de emitir la cuota que se aplicaron a sus cargos, por departamento. Si hay alguno,
// la cuota ya no se puede anular. (El saldo a favor que el departamento ya tenía y se aplicó solo al
// emitirla no cuenta como pago: al anular vuelve a quedar como saldo a favor.)
const SQL_PAGOS_DE_LA_CUOTA = 'SELECT d.numero, SUM(ic.monto) AS monto FROM ingreso_cargo ic '
    + 'JOIN ingreso i ON i.id_ingreso = ic.id_ingreso JOIN cargo c ON c.id_cargo = ic.id_cargo '
    + 'JOIN departamento d ON d.id_departamento = c.id_departamento '
    + 'JOIN cuota_extraordinaria q ON q.id_cuota_extraordinaria = c.id_cuota_extraordinaria '
    + 'WHERE c.id_cuota_extraordinaria = $1 AND i.fecha_registro >= q.fecha_registro GROUP BY d.numero ORDER BY d.numero';

// Concepto de cada cargo: lleva el número de la cuota, así no choca con otro cargo del mismo mes
// (UNIQUE id_departamento, periodo, concepto) aunque dos cuotas tengan el mismo motivo
const conceptoDe = (id, motivo) => ('Cuota extraordinaria N.º ' + id + ': ' + motivo).slice(0, 180);

// Departamentos elegidos, con sus datos, en el orden de la lista (por número). Comprueba que todos sean
// del condominio, estén activos y tengan propietario.
//   t: la transacción (la de la emisión, para que lo comprobado no cambie hasta insertar los cargos)
async function departamentosElegidos(t, idCondominio, ids) {
    let disponibles = await t.any(SQL_DEPARTAMENTOS, [idCondominio]);
    let elegidos = disponibles.filter((d) => ids.some((id) => id == d.id_departamento));
    if (elegidos.length !== ids.length) {
        throw new Error('Alguno de los departamentos elegidos no existe o está inactivo');
    }
    let sinDueno = elegidos.filter((d) => !d.id_propietario);
    if (sinDueno.length > 0) {
        throw new Error('La cuota se cobra solo a propietarios: ' + sinDueno.map((d) => d.numero).join(', ')
            + ' no tiene propietario registrado');
    }
    return elegidos;
}

// Todos los métodos reciben primero el condominio activo: cada condominio ve y cambia solo sus cuotas
class cuotaModel {
    constructor() { }

    // Cuotas con su avance y los departamentos a los que se les puede cobrar (para armar una nueva)
    ObtenerCuotas(idCondominio) {
        return Promise.all([
            objDao.consultar(SQL_CUOTAS + 'WHERE q.id_condominio = $1 ORDER BY q.fecha_emision DESC, q.id_cuota_extraordinaria DESC', [idCondominio]),
            objDao.consultar(SQL_DEPARTAMENTOS, [idCondominio])
        ]).then(function (data) {
            return { Cuotas: data[0], Departamentos: data[1] };
        });
    }

    // Detalle de una cuota: el cargo de cada departamento (con lo que pasó a un plan de pagos) y los aportes
    // voluntarios que recibió
    async ObtenerDetalle(idCondominio, idCuota) {
        let cuota = await objDao.obtenerUno(SQL_CUOTAS + 'WHERE q.id_cuota_extraordinaria = $1 AND q.id_condominio = $2', [idCuota, idCondominio]);
        if (!cuota) {
            throw new Error('La cuota no existe');
        }
        let sqlCargos = "SELECT c.id_cargo, c.id_departamento, d.numero AS departamento, c.concepto, c.monto, c.pagado, "
            + "c.en_plan, c.saldo, c.estado, TO_CHAR(c.vencimiento, 'YYYY-MM-DD') AS vencimiento, p.nombre AS responsable FROM v_cargo c "
            + 'JOIN departamento d ON d.id_departamento = c.id_departamento LEFT JOIN persona p ON p.id_persona = c.id_responsable '
            + 'WHERE c.id_cuota_extraordinaria = $1 ORDER BY d.numero, c.id_cargo';
        let sqlAportes = "SELECT a.id_aporte, d.numero AS departamento, i.numero AS recibo, i.id_ingreso, TO_CHAR(i.fecha, 'YYYY-MM-DD') AS fecha, a.monto "
            + 'FROM aporte_voluntario a JOIN ingreso i ON i.id_ingreso = a.id_ingreso JOIN departamento d ON d.id_departamento = a.id_departamento '
            + "WHERE a.id_cuota_extraordinaria = $1 AND i.estado = 'registrado' ORDER BY i.fecha, a.id_aporte";
        let [cargos, aportes] = await Promise.all([objDao.consultar(sqlCargos, [idCuota]), objDao.consultar(sqlAportes, [idCuota])]);
        return { Cuota: cuota, Cargos: cargos, Aportes: aportes };
    }

    // Vista previa del reparto: cuánto le toca a cada departamento elegido.
    //   data: { forma_reparto, monto (total, o por departamento si es fijo), departamentos: [id] }
    async Previsualizar(idCondominio, data) {
        let elegidos = await objDao.transaccion((t) => departamentosElegidos(t, idCondominio, data.departamentos));
        let montos = data.forma_reparto === 'fijo'
            ? elegidos.map(() => centavos(data.monto) / 100)
            : repartir(data.monto, pesosDe(data.forma_reparto, elegidos));
        let filas = elegidos.map((d, i) => ({
            id_departamento: d.id_departamento, numero: d.numero, piso: d.piso, metros_cuadrados: d.metros_cuadrados,
            propietario: d.propietario, propietarios_activos: d.propietarios_activos, monto: montos[i].toFixed(2)
        }));
        let total = montos.reduce((a, m) => a + centavos(m), 0) / 100;
        return { Filas: filas, Total: total.toFixed(2) };
    }

    // Transacción: registra la cuota y crea un cargo por departamento a nombre de su propietario actual,
    // con vencimiento en la fecha límite. Si el departamento tiene saldo a favor, se aplica (como en
    // cualquier cargo nuevo). La suma de los cargos debe ser exactamente el total de la cuota.
    //   data: { motivo, descripcion, forma_reparto, monto_total, fecha_emision, fecha_limite, id_usuario,
    //           cargos: [{ id_departamento, monto }] }  (los montos ya ajustados en la vista previa)
    async Emitir(idCondominio, data) {
        let suma = data.cargos.reduce((a, c) => a + centavos(c.monto), 0);
        if (suma !== centavos(data.monto_total)) {
            throw new Error('La suma de los cargos (Bs ' + (suma / 100).toFixed(2) + ') no coincide con el total de la cuota (Bs '
                + Number(data.monto_total).toFixed(2) + ')');
        }
        let ids = data.cargos.map((c) => c.id_departamento);

        let sqlCuota = 'INSERT INTO cuota_extraordinaria (id_condominio, motivo, descripcion, monto_total, forma_reparto, '
            + 'fecha_emision, fecha_limite, id_usuario) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id_cuota_extraordinaria';
        let sqlCargo = 'INSERT INTO cargo (id_departamento, id_responsable, concepto, periodo, monto, vencimiento, tipo, id_cuota_extraordinaria) '
            + "SELECT $1, v.id_propietario, $2, DATE_TRUNC('month', $3::date), $4, $5, 'cuota_extraordinaria', $6 "
            + 'FROM v_departamento v WHERE v.id_departamento = $1 AND v.id_propietario IS NOT NULL';
        return objDao.transaccion(async function (t) {
            // Los cargos son del mes de la fecha de emisión: no puede ser un mes cerrado
            await validarMesAbierto(t, idCondominio, data.fecha_emision);
            // Bloqueos hasta el final de la emisión: nadie desactiva ni borra estos departamentos (FOR NO KEY UPDATE
            // no frena los pagos que se registran a la vez) ni cambia o quita a sus propietarios actuales
            // (en orden por id, igual que la generación de expensas y la anulación de una cuota)
            await t.any('SELECT 1 FROM departamento WHERE id_condominio = $1 AND id_departamento = ANY($2::int[]) '
                + 'ORDER BY id_departamento FOR NO KEY UPDATE', [idCondominio, ids]);
            await t.any("SELECT 1 FROM residente WHERE id_departamento = ANY($1::int[]) AND estado = 'activo' FOR UPDATE", [ids]);
            await departamentosElegidos(t, idCondominio, ids);

            let { id_cuota_extraordinaria: id } = await t.one(sqlCuota, [idCondominio, data.motivo, data.descripcion,
                data.monto_total, data.forma_reparto, data.fecha_emision, data.fecha_limite, data.id_usuario]);
            let concepto = conceptoDe(id, data.motivo);
            for (let cargo of data.cargos) {
                let insertado = await t.result(sqlCargo, [cargo.id_departamento, concepto, data.fecha_emision, cargo.monto, data.fecha_limite, id]);
                // Exactamente un cargo por departamento: si no, se deshace toda la emisión
                if (insertado.rowCount !== 1) {
                    throw new Error('No se pudo crear el cargo de uno de los departamentos (ya no está disponible o no tiene propietario). '
                        + 'No se emitió la cuota: vuelva a revisar la vista previa');
                }
                await aplicar(t, cargo.id_departamento);
            }
            return { id_cuota_extraordinaria: id, cargos: data.cargos.length };
        });
    }

    // Transacción: anula una cuota en curso. Sus cargos quedan como 'anulado' (no se borran) y la cuota guarda
    // el motivo, quién y cuándo. No se puede si algún departamento ya pagó (después de emitirla), si recibió
    // aportes voluntarios o si alguno de sus cargos pasó a un plan de pagos. El saldo a favor que se había
    // aplicado solo a sus cargos vuelve al departamento. Tampoco si el mes de emisión está cerrado: sus cargos
    // y lo cobrado de ellos salen en el reporte de ese mes, que ya no cambia.
    Anular(idCondominio, data) {
        return objDao.transaccion(async function (t) {
            // validarMesAbierto bloquea primero el condominio, como la emisión y el registro de un pago
            let emision = await t.oneOrNone("SELECT TO_CHAR(fecha_emision, 'YYYY-MM-DD') AS fecha FROM cuota_extraordinaria "
                + 'WHERE id_cuota_extraordinaria = $1 AND id_condominio = $2', [data.id_cuota_extraordinaria, idCondominio]);
            await validarMesAbierto(t, idCondominio, emision && emision.fecha);
            // Mismo bloqueo que la aprobación de un plan de pagos: mientras se anula, ninguno de sus cargos pasa a un plan.
            // Después del condominio, los departamentos y al final la cuota, en el mismo orden que un pago con aporte
            // voluntario (bloquea su departamento al aplicar el pago y después la cuota): así no se esperan en círculo.
            await t.any('SELECT 1 FROM departamento WHERE id_condominio = $2 AND id_departamento IN '
                + '(SELECT id_departamento FROM cargo WHERE id_cuota_extraordinaria = $1) ORDER BY id_departamento FOR NO KEY UPDATE',
                [data.id_cuota_extraordinaria, idCondominio]);
            let cuota = await t.oneOrNone('SELECT estado FROM cuota_extraordinaria WHERE id_cuota_extraordinaria = $1 '
                + 'AND id_condominio = $2 FOR UPDATE', [data.id_cuota_extraordinaria, idCondominio]);
            if (!cuota) {
                throw new Error('La cuota no existe');
            }
            if (cuota.estado !== 'en_curso') {
                throw new Error('Solo se puede anular una cuota en curso (esta está ' + (cuota.estado === 'cerrada' ? 'cerrada' : 'anulada') + ')');
            }
            let pagos = await t.any(SQL_PAGOS_DE_LA_CUOTA, [data.id_cuota_extraordinaria]);
            if (pagos.length > 0) {
                throw new Error('No se puede anular: ya hay pagos aplicados a esta cuota ('
                    + pagos.map((p) => p.numero + ': Bs ' + Number(p.monto).toFixed(2)).join(', ')
                    + '). Para anularla, primero anule esos pagos en Ingresos');
            }
            let otros = await t.one('SELECT '
                + '(SELECT COUNT(*) FROM aporte_voluntario a JOIN ingreso i ON i.id_ingreso = a.id_ingreso '
                + "WHERE a.id_cuota_extraordinaria = $1 AND i.estado = 'registrado')::int AS aportes, "
                // (lo que volvió de un plan cerrado ya no está en él)
                + '(SELECT COUNT(*) FROM plan_pago_cargo pc JOIN cargo c ON c.id_cargo = pc.id_cargo '
                + 'WHERE c.id_cuota_extraordinaria = $1 AND pc.monto > pc.devuelto)::int AS en_plan',
                [data.id_cuota_extraordinaria]);
            if (otros.aportes > 0) {
                throw new Error('No se puede anular: la cuota recibió aportes voluntarios. Anule primero esos pagos en Ingresos');
            }
            if (otros.en_plan > 0) {
                throw new Error('No se puede anular: la parte de algún propietario ya pasó a un plan de pagos');
            }

            let cargos = await t.any('SELECT id_cargo, id_departamento FROM cargo WHERE id_cuota_extraordinaria = $1', [data.id_cuota_extraordinaria]);
            let ids = cargos.map((c) => c.id_cargo);
            // El saldo a favor aplicado a estos cargos se libera (no es un pago de la cuota)
            await t.none('DELETE FROM ingreso_cargo WHERE id_cargo = ANY($1::int[])', [ids]);
            await t.none("UPDATE cargo SET estado_cierre = 'anulado', fecha_cierre = now() WHERE id_cargo = ANY($1::int[])", [ids]);
            await t.none("UPDATE cuota_extraordinaria SET estado = 'anulada', motivo_anulacion = $2, anulado_por = $3, fecha_anulacion = now() "
                + 'WHERE id_cuota_extraordinaria = $1', [data.id_cuota_extraordinaria, data.motivo, data.id_usuario]);
            // Ese saldo a favor puede cubrir otras deudas del departamento
            for (let idDepartamento of new Set(cargos.map((c) => c.id_departamento))) {
                await aplicar(t, idDepartamento);
            }
        });
    }

    // Cierra una cuota en curso cuando ya no quedan cargos de la cuota pendientes.
    // Los planes de pago activos no lo impiden: sus cuotas se siguen cobrando mes a mes.
    Cerrar(idCondominio, data) {
        return objDao.transaccion(async function (t) {
            // Primero el condominio, como al registrar o anular un pago: si a la vez se anula un pago que cubría
            // esta cuota, uno espera al otro (no queda cerrada con un pago anulado después de revisarla)
            await t.one('SELECT id_condominio FROM condominio WHERE id_condominio = $1 FOR NO KEY UPDATE', [idCondominio]);
            let cuota = await t.oneOrNone('SELECT estado FROM cuota_extraordinaria WHERE id_cuota_extraordinaria = $1 '
                + 'AND id_condominio = $2 FOR UPDATE', [data.id_cuota_extraordinaria, idCondominio]);
            if (!cuota) {
                throw new Error('La cuota no existe');
            }
            if (cuota.estado !== 'en_curso') {
                throw new Error('Solo se puede cerrar una cuota en curso');
            }
            let { cargos_pendientes: pendientes } = await t.one('SELECT cargos_pendientes FROM v_cuota_extraordinaria '
                + 'WHERE id_cuota_extraordinaria = $1', [data.id_cuota_extraordinaria]);
            if (pendientes > 0) {
                throw new Error('Todavía hay ' + pendientes + (pendientes === 1 ? ' cargo pendiente' : ' cargos pendientes')
                    + ' en esta cuota. Se puede cerrar cuando todos estén pagados o en un plan de pagos');
            }
            await t.none("UPDATE cuota_extraordinaria SET estado = 'cerrada', cerrada_por = $2, fecha_cierre = now() "
                + 'WHERE id_cuota_extraordinaria = $1', [data.id_cuota_extraordinaria, data.id_usuario]);
        });
    }
}

module.exports = cuotaModel;

const dao = require('./dao');
const { personaDelCondominio, crearPersona, validarPersona } = require('../services/persona');
const objDao = new dao();

// Condición para que una consulta por id_residente solo alcance propietarios del condominio ($N = id_condominio)
const delCondominio = (parametro) => 'id_departamento IN (SELECT id_departamento FROM departamento WHERE id_condominio = ' + parametro + ')';

// La tabla residente guarda solo propietarios (no inquilinos ni familiares), vigentes y anteriores.
// Su columna tipo_relacion está en desuso (fase 9): no se lee; como es NOT NULL se guarda 'propietario'.

// Un propietario vigente no tiene fecha de salida: deja de serlo solo con un traspaso de propiedad,
// que es el que registra esa fecha. Un propietario anterior (inactivo) sí la tiene (opcional).
function fechaSalida(data) {
    return data.estado === 'activo' ? null : data.fecha_fin;
}

// Reglas antes de guardar un propietario vigente:
// - la misma persona no puede figurar dos veces como propietaria vigente del mismo departamento
//   (la base de datos también lo impide con el índice residente_activo_unico)
// - un segundo propietario vigente solo se acepta si se confirma que son copropietarios;
//   si fue una venta corresponde un traspaso de propiedad (deja el historial)
//   t: la transacción que guarda, con el departamento ya bloqueado (dos asignaciones o una asignación y un
//      traspaso del mismo departamento no se hacen a la vez)
async function validarAsignacion(t, data) {
    if (data.estado !== 'activo') {
        return;
    }
    let sql = 'SELECT r.id_persona, p.nombre FROM residente r JOIN persona p ON p.id_persona = r.id_persona '
        + "WHERE r.id_departamento = $1 AND r.estado = 'activo' AND r.id_residente <> $2";
    let otros = await t.any(sql, [data.id_departamento, data.id_residente || 0]);

    if (otros.some((o) => o.id_persona == data.id_persona)) {
        throw new Error('Esa persona ya es propietaria de este departamento');
    }
    if (otros.length > 0 && !data.confirmar_copropiedad) {
        throw new Error('El departamento ya tiene como propietario a ' + otros.map((p) => p.nombre).join(' y ')
            + '. Si fue una venta use «Traspaso de propiedad»; si son copropietarios, confírmelo en el formulario');
    }
}

// Bloquea el departamento del condominio hasta el final de la transacción (el mismo bloqueo que el traspaso)
async function bloquearDepartamento(t, idCondominio, idDepartamento) {
    let fila = await t.oneOrNone('SELECT id_departamento FROM departamento WHERE id_departamento = $1 AND id_condominio = $2 FOR NO KEY UPDATE',
        [idDepartamento, idCondominio]);
    if (!fila) {
        throw new Error('El departamento no pertenece a este condominio');
    }
}

// La persona de la asignación: la elegida o, si se registra junto con la propiedad, la nueva
// (la elegida debe ser de este condominio, salvo para el administrador: data.todas)
async function personaDe(t, idCondominio, data) {
    if (data.persona_nueva) {
        return crearPersona(t, data.persona_nueva);
    }
    await validarPersona(t, idCondominio, data.id_persona, data.todas);
    return data.id_persona;
}

// Todos los métodos reciben primero el condominio activo. Las personas son comunes a todos los
// condominios (alguien puede ser propietario en dos); los residentes son de los departamentos de cada uno.
class residenteModel {
    constructor() { }

    // Devuelve los propietarios (vigentes y anteriores) del condominio, sus departamentos y las personas para llenar los combos
    //   todas: true para el administrador (ve a todas las personas)
    ObtenerResidentes(idCondominio, todas) {
        let sqlResidentes = 'SELECT r.id_residente, r.id_departamento, r.id_persona, '
            + "TO_CHAR(r.fecha_inicio, 'YYYY-MM-DD') AS fecha_inicio, "
            + "TO_CHAR(r.fecha_fin, 'YYYY-MM-DD') AS fecha_fin, r.estado, "
            + 'd.numero AS departamento, p.nombre AS persona FROM residente r '
            + 'JOIN departamento d ON r.id_departamento = d.id_departamento '
            + 'JOIN persona p ON r.id_persona = p.id_persona WHERE d.id_condominio = $1 ORDER BY r.id_residente';
        let sqlDepartamentos = 'SELECT id_departamento, numero, estado FROM departamento WHERE id_condominio = $1 ORDER BY numero';
        // Personas que se pueden elegir (las del condominio y las nuevas; el administrador ve todas)
        let sqlPersonas = 'SELECT p.id_persona, p.nombre, p.documento, p.telefono, p.correo FROM persona p '
            + 'WHERE ($2 OR ' + personaDelCondominio('$1') + ') ORDER BY p.nombre';
        return Promise.all([
            objDao.consultar(sqlResidentes, [idCondominio]),
            objDao.consultar(sqlDepartamentos, [idCondominio]),
            objDao.consultar(sqlPersonas, [idCondominio, todas])
        ]).then(function (data) {
            return { Residentes: data[0], Departamentos: data[1], Personas: data[2] };
        });
    }

    // Transacción: registra al propietario (y a la persona, si es nueva)
    GuardarResidente(idCondominio, data) {
        return objDao.transaccion(async function (t) {
            await bloquearDepartamento(t, idCondominio, data.id_departamento);
            let idPersona = await personaDe(t, idCondominio, data);
            await validarAsignacion(t, { ...data, id_persona: idPersona });
            let sql = 'INSERT INTO residente (id_departamento, id_persona, fecha_inicio, fecha_fin, estado, tipo_relacion) '
                + "VALUES ($1, $2, $3, $4, $5, 'propietario') RETURNING id_residente";
            return t.one(sql, [data.id_departamento, idPersona, data.fecha_inicio, fechaSalida(data), data.estado]);
        });
    }

    // Transacción: corrige los datos de una propiedad. Un propietario anterior no vuelve a ser vigente:
    // si lo recompró, corresponde un traspaso (deja el historial)
    ActualizarResidente(idCondominio, data) {
        return objDao.transaccion(async function (t) {
            await bloquearDepartamento(t, idCondominio, data.id_departamento);
            let actual = await t.oneOrNone('SELECT estado FROM residente WHERE id_residente = $1 AND ' + delCondominio('$2') + ' FOR UPDATE',
                [data.id_residente, idCondominio]);
            if (!actual) {
                throw new Error('El propietario no existe');
            }
            if (actual.estado === 'inactivo' && data.estado === 'activo') {
                throw new Error('Un propietario anterior no vuelve a ser vigente. Si volvió a comprar el departamento, registre un traspaso de propiedad');
            }
            await validarPersona(t, idCondominio, data.id_persona, data.todas);
            await validarAsignacion(t, data);
            let sql = 'UPDATE residente SET id_departamento = $1, id_persona = $2, '
                + 'fecha_inicio = $3, fecha_fin = $4, estado = $5 WHERE id_residente = $6';
            await t.none(sql, [data.id_departamento, data.id_persona, data.fecha_inicio, fechaSalida(data), data.estado, data.id_residente]);
        });
    }

    EliminarResidente(idCondominio, data) {
        let sql = 'DELETE FROM residente WHERE id_residente = $1 AND ' + delCondominio('$2');
        let params = [data.id_residente, idCondominio];
        return objDao.ejecutar(sql, params);
    }
}

module.exports = residenteModel;

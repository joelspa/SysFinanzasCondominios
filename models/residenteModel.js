const dao = require('./dao');
const { validarDepartamento } = require('../services/condominio');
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
async function validarAsignacion(data) {
    if (data.estado !== 'activo') {
        return;
    }
    let sql = 'SELECT r.id_persona, p.nombre FROM residente r JOIN persona p ON p.id_persona = r.id_persona '
        + "WHERE r.id_departamento = $1 AND r.estado = 'activo' AND r.id_residente <> $2";
    let otros = await objDao.consultar(sql, [data.id_departamento, data.id_residente || 0]);

    if (otros.some((o) => o.id_persona == data.id_persona)) {
        throw new Error('Esa persona ya es propietaria de este departamento');
    }
    if (otros.length > 0 && !data.confirmar_copropiedad) {
        throw new Error('El departamento ya tiene como propietario a ' + otros.map((p) => p.nombre).join(' y ')
            + '. Si fue una venta use «Traspaso de propiedad»; si son copropietarios, confírmelo en el formulario');
    }
}

// Todos los métodos reciben primero el condominio activo. Las personas son comunes a todos los
// condominios (alguien puede ser propietario en dos); los residentes son de los departamentos de cada uno.
class residenteModel {
    constructor() { }

    // Devuelve los propietarios (vigentes y anteriores) del condominio, sus departamentos y las personas para llenar los combos
    ObtenerResidentes(idCondominio) {
        let sqlResidentes = 'SELECT r.id_residente, r.id_departamento, r.id_persona, '
            + "TO_CHAR(r.fecha_inicio, 'YYYY-MM-DD') AS fecha_inicio, "
            + "TO_CHAR(r.fecha_fin, 'YYYY-MM-DD') AS fecha_fin, r.estado, "
            + 'd.numero AS departamento, p.nombre AS persona FROM residente r '
            + 'JOIN departamento d ON r.id_departamento = d.id_departamento '
            + 'JOIN persona p ON r.id_persona = p.id_persona WHERE d.id_condominio = $1 ORDER BY r.id_residente';
        let sqlDepartamentos = 'SELECT id_departamento, numero, estado FROM departamento WHERE id_condominio = $1 ORDER BY numero';
        let sqlPersonas = 'SELECT id_persona, nombre FROM persona ORDER BY nombre';
        return Promise.all([
            objDao.consultar(sqlResidentes, [idCondominio]),
            objDao.consultar(sqlDepartamentos, [idCondominio]),
            objDao.consultar(sqlPersonas)
        ]).then(function (data) {
            return { Residentes: data[0], Departamentos: data[1], Personas: data[2] };
        });
    }

    async GuardarResidente(idCondominio, data) {
        await validarDepartamento(idCondominio, data.id_departamento);
        await validarAsignacion(data);
        let sql = 'INSERT INTO residente (id_departamento, id_persona, fecha_inicio, fecha_fin, estado, tipo_relacion) '
            + "VALUES ($1, $2, $3, $4, $5, 'propietario') RETURNING id_residente";
        let params = [data.id_departamento, data.id_persona, data.fecha_inicio, fechaSalida(data), data.estado];
        return objDao.insertar(sql, params);
    }

    async ActualizarResidente(idCondominio, data) {
        await validarDepartamento(idCondominio, data.id_departamento);
        await validarAsignacion(data);
        let sql = 'UPDATE residente SET id_departamento = $1, id_persona = $2, '
            + 'fecha_inicio = $3, fecha_fin = $4, estado = $5 WHERE id_residente = $6 AND ' + delCondominio('$7');
        let params = [data.id_departamento, data.id_persona, data.fecha_inicio, fechaSalida(data), data.estado,
            data.id_residente, idCondominio];
        return objDao.ejecutar(sql, params);
    }

    EliminarResidente(idCondominio, data) {
        let sql = 'DELETE FROM residente WHERE id_residente = $1 AND ' + delCondominio('$2');
        let params = [data.id_residente, idCondominio];
        return objDao.ejecutar(sql, params);
    }
}

module.exports = residenteModel;

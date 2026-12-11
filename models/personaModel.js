const dao = require('../dao/dao');
const { personaDelCondominio } = require('../services/persona');
const objDao = new dao();

// Dónde aparece cada persona en el historial (propiedades, traspasos y cargos a su nombre)
const SQL_HISTORIAL = '(SELECT COUNT(*) FROM residente r WHERE r.id_persona = p.id_persona)::int AS residencias, '
    + '(SELECT COUNT(*) FROM traspaso tr WHERE p.id_persona IN (tr.id_propietario_anterior, tr.id_propietario_nuevo))::int AS traspasos, '
    + '(SELECT COUNT(*) FROM cargo c WHERE c.id_responsable = p.id_persona)::int AS cargos';

const OTRO_CONDOMINIO = 'Esa persona es de otro condominio: solo un administrador puede cambiarla';

// Las personas son comunes a todos los condominios. Quien no es administrador solo ve y cambia las de su
// condominio (services/persona.js): todas = true para el administrador.
class personaModel {
    constructor() { }

    // Personas visibles, con los departamentos del condominio activo de los que son propietarias hoy
    ObtenerPersonas(idCondominio, todas) {
        let sql = 'SELECT p.*, ' + SQL_HISTORIAL + ', '
            + "(SELECT STRING_AGG(d.numero, ', ' ORDER BY d.numero) FROM residente r JOIN departamento d ON d.id_departamento = r.id_departamento "
            + "WHERE r.id_persona = p.id_persona AND r.estado = 'activo' AND d.id_condominio = $1) AS departamentos "
            + 'FROM persona p WHERE ($2 OR ' + personaDelCondominio('$1') + ') ORDER BY p.nombre';
        return objDao.consultar(sql, [idCondominio, todas]);
    }

    GuardarPersona(data) {
        let sql = 'INSERT INTO persona (nombre, documento, telefono, correo) VALUES ($1, $2, $3, $4) RETURNING id_persona';
        let params = [data.nombre, data.documento, data.telefono, data.correo];
        return objDao.insertar(sql, params);
    }

    async ActualizarPersona(idCondominio, todas, data) {
        let sql = 'UPDATE persona p SET nombre = $1, documento = $2, telefono = $3, correo = $4 '
            + 'WHERE p.id_persona = $5 AND ($6 OR ' + personaDelCondominio('$7') + ') RETURNING p.id_persona';
        let params = [data.nombre, data.documento, data.telefono, data.correo, data.id_persona, todas, idCondominio];
        if (!await objDao.obtenerUno(sql, params)) {
            throw new Error(OTRO_CONDOMINIO);
        }
    }

    // Una persona con historial no se elimina: se perdería quién fue dueño y quién debía
    async EliminarPersona(idCondominio, todas, data) {
        let uso = await objDao.obtenerUno('SELECT ' + SQL_HISTORIAL + ', ($2 OR ' + personaDelCondominio('$3') + ') AS visible '
            + 'FROM persona p WHERE p.id_persona = $1', [data.id_persona, todas, idCondominio]);
        if (!uso) {
            return;
        }
        if (!uso.visible) {
            throw new Error(OTRO_CONDOMINIO);
        }
        if (uso.residencias > 0 || uso.traspasos > 0 || uso.cargos > 0) {
            throw new Error('No se puede eliminar: la persona tiene historial (propiedades, traspasos o cargos a su nombre)');
        }
        return objDao.ejecutar('DELETE FROM persona WHERE id_persona = $1', [data.id_persona]);
    }
}

module.exports = personaModel;

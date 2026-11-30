// Reglas de las personas. Son comunes a todos los condominios (alguien puede ser dueño en dos), pero cada
// condominio ve solo las suyas: las que son o fueron propietarias de alguno de sus departamentos y las que
// todavía no son propietarias de ninguno (recién registradas). El administrador ve a todas.

// Condición sobre la tabla persona con alias p ($N = id_condominio)
const personaDelCondominio = (parametro) => '(EXISTS (SELECT 1 FROM residente r JOIN departamento d ON d.id_departamento = r.id_departamento '
    + 'WHERE r.id_persona = p.id_persona AND d.id_condominio = ' + parametro + ') '
    + 'OR NOT EXISTS (SELECT 1 FROM residente r WHERE r.id_persona = p.id_persona))';

// Una persona nueva que se registra junto con su propiedad (al asignar un propietario o en un traspaso).
//   persona: { nombre, documento, telefono, correo }   devuelve su id_persona
async function crearPersona(t, persona) {
    if (!persona.nombre) {
        throw new Error('Escriba el nombre de la persona nueva');
    }
    let fila = await t.one('INSERT INTO persona (nombre, documento, telefono, correo) VALUES ($1, $2, $3, $4) RETURNING id_persona',
        [persona.nombre, persona.documento, persona.telefono, persona.correo]);
    return fila.id_persona;
}

// Quien no es administrador solo puede elegir personas de su condominio (o nuevas), aunque envíe otro id
//   todas: true para el administrador
async function validarPersona(t, idCondominio, idPersona, todas) {
    if (todas || !idPersona) {
        return;
    }
    let fila = await t.oneOrNone('SELECT p.id_persona FROM persona p WHERE p.id_persona = $1 AND ' + personaDelCondominio('$2'),
        [idPersona, idCondominio]);
    if (!fila) {
        throw new Error('Esa persona es de otro condominio: solo un administrador puede elegirla');
    }
}

module.exports = { personaDelCondominio, crearPersona, validarPersona };

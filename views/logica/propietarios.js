import { formatoFecha } from '../formato';
import { ESTADOS_PROPIEDAD } from '../opciones';

// Solo se registran propietarios (no inquilinos ni familiares): vigentes (activos) y anteriores (inactivos)

// Un propietario vigente no tiene fecha de salida: deja de serlo solo con un traspaso de propiedad
// (misma regla que models/residenteModel.js)
export function puedeTenerSalida(propietario) {
    return propietario.estado !== 'activo';
}

// Otros propietarios vigentes del departamento del formulario (sin contar al que se está editando).
// Si hay alguno, hay que confirmar copropiedad o hacer un traspaso (misma regla que models/residenteModel.js)
export function otrosPropietarios(propietarios, formulario) {
    if (formulario.estado !== 'activo') {
        return [];
    }
    return propietarios.filter((r) => r.id_departamento == formulario.id_departamento && r.estado === 'activo'
        && r.id_residente != formulario.id_residente && r.id_persona != formulario.id_persona);
}

// Texto que acompaña a "Desde ..." en las tablas
export function textoSalida(propietario) {
    if (propietario.fecha_fin) {
        return 'Hasta ' + formatoFecha(propietario.fecha_fin);
    }
    return puedeTenerSalida(propietario) ? 'Sin fecha de salida' : 'Propiedad vigente';
}

// Estados que se pueden elegir en el formulario. Un propietario anterior no vuelve a ser vigente: si volvió
// a comprar el departamento corresponde un traspaso (misma regla que models/residenteModel.js)
export function estadosPermitidos(propietarios, formulario) {
    let guardado = propietarios.find((r) => r.id_residente == formulario.id_residente);
    return guardado && guardado.estado === 'inactivo' ? ESTADOS_PROPIEDAD.filter((e) => e.valor === 'inactivo') : ESTADOS_PROPIEDAD;
}

// 'activo' -> 'Vigente', 'inactivo' -> 'Anterior'
export function textoEstadoPropiedad(estado) {
    return (ESTADOS_PROPIEDAD.find((e) => e.valor === estado) || { texto: estado }).texto;
}

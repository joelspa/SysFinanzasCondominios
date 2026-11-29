import { dinero } from '../formato';

// Un departamento activo sin propietario vigente registrado. Igual se le emiten expensas
// (quedan sin responsable hasta que se asigne uno).
export function sinPropietario(departamento) {
    return departamento.estado === 'activo' && Number(departamento.propietarios_activos) === 0;
}

// 'sin_propietario' | 'con_propietario' | null (inactivo)
export function propiedad(departamento) {
    if (departamento.estado !== 'activo') {
        return null;
    }
    return sinPropietario(departamento) ? 'sin_propietario' : 'con_propietario';
}

// Cómo se muestra un departamento en una lista para elegirlo: el número, el propietario y, si se sabe, su deuda.
// Quien cobra conoce al vecino por su nombre, no siempre por el número.
//   '101 · Carlos Gutiérrez — debe Bs 620,00' | '101 · Carlos Gutiérrez — al día' | '3B · Sin propietario'
//   deuda: opcional (lo que debe hoy, sin las cuotas futuras de un plan)
export function textoDepartamento(departamento, deuda) {
    let texto = departamento.numero + ' · ' + (departamento.propietario || 'Sin propietario');
    if (deuda === undefined) {
        return texto;
    }
    return texto + ' — ' + (Number(deuda) > 0 ? 'debe ' + dinero(deuda) : 'al día');
}

export function enlaceFicha(idDepartamento) {
    return '/departamento/ficha?id=' + idDepartamento;
}

// Abre Ingresos con el formulario de pago listo para ese departamento
export function enlaceCobro(idDepartamento) {
    return '/ingreso?departamento=' + idDepartamento;
}

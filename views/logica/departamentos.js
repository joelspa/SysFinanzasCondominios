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

// Saldo a favor total del departamento: excedente de pagos + devolución de préstamos (v_departamento)
export function saldoFavorTotal(departamento) {
    return Number(departamento.saldo_favor || 0) + Number(departamento.credito_favor || 0);
}

export function enlaceFicha(idDepartamento) {
    return '/departamento/ficha?id=' + idDepartamento;
}

// Abre Ingresos con el formulario de pago listo para ese departamento
export function enlaceCobro(idDepartamento) {
    return '/ingreso?departamento=' + idDepartamento;
}

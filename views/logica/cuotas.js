// Reglas de la cuota extraordinaria que usan sus pantallas

// Formas de reparto (CHECK de cuota_extraordinaria.forma_reparto)
export const FORMAS_REPARTO = [
    {
        valor: 'iguales', texto: 'Partes iguales', corto: 'Partes iguales', icono: 'balanza',
        descripcion: 'Todos los departamentos elegidos pagan lo mismo.', ejemplo: 'Ej. reparar el portón o el ascensor.'
    },
    {
        valor: 'm2', texto: 'Proporcional a los m²', corto: 'Por m²', icono: 'departamentos',
        descripcion: 'Paga más quien tiene más superficie.', ejemplo: 'Ej. pintar la fachada o impermeabilizar el techo.'
    },
    {
        valor: 'fijo', texto: 'Monto fijo a algunos', corto: 'Monto fijo', icono: 'cargos',
        descripcion: 'El mismo monto solo a los departamentos que elija.', ejemplo: 'Ej. arreglar un daño o una mejora puntual.'
    }
];

export function formaReparto(valor) {
    return FORMAS_REPARTO.find((f) => f.valor === valor) || FORMAS_REPARTO[0];
}

// Estados de la cuota (CHECK de cuota_extraordinaria.estado)
export const ESTADOS_CUOTA = [
    { valor: 'en_curso', texto: 'En curso' },
    { valor: 'cerrada', texto: 'Cerrada' },
    { valor: 'anulada', texto: 'Anulada' }
];

export function textoEstadoCuota(estado) {
    return (ESTADOS_CUOTA.find((e) => e.valor === estado) || { texto: estado }).texto;
}

export const centavos = (valor) => Math.round(Number(valor || 0) * 100);

// Suma de montos en Bs sin errores de decimales
export function sumarMontos(montos) {
    return montos.reduce((a, m) => a + centavos(m), 0) / 100;
}

// Reparte el total en partes proporcionales a los pesos: cada parte se redondea hacia abajo al centavo
// y la diferencia se suma a la última, así la suma es exactamente el total.
// Misma regla que services/reparto.js (el servidor es quien calcula la vista previa definitiva).
export function repartir(total, pesos) {
    if (pesos.length === 0) {
        return [];
    }
    let totalCentavos = centavos(total);
    let enteros = pesos.map((peso) => Math.round(Number(peso) * 100));
    let sumaPesos = enteros.reduce((a, b) => a + b, 0);
    let partes = enteros.map((peso) => Math.floor(totalCentavos * peso / sumaPesos));
    let asignado = partes.slice(0, -1).reduce((a, b) => a + b, 0);
    partes[partes.length - 1] = totalCentavos - asignado;
    return partes.map((parte) => parte / 100);
}

// Estimación de lo que paga cada departamento elegido (para mostrarla mientras se eligen)
export function estimar(forma, monto, departamentos) {
    if (!(Number(monto) > 0)) {
        return departamentos.map(() => 0);
    }
    if (forma === 'fijo') {
        return departamentos.map(() => centavos(monto) / 100);
    }
    return repartir(monto, departamentos.map((d) => forma === 'm2' ? d.metros_cuadrados : 1));
}

// Total que se recauda: el monto escrito, o el monto fijo por la cantidad de departamentos
export function totalDe(forma, monto, cantidad) {
    return forma === 'fijo' ? centavos(monto) * cantidad / 100 : Number(monto || 0);
}

// Porcentaje entero (0 si no hay base)
export function porcentaje(parte, total) {
    return Number(total) > 0 ? Math.round(Number(parte) / Number(total) * 100) : 0;
}

// true si pasó la fecha límite y todavía falta cobrar
export function estaVencida(cuota, hoy) {
    return cuota.estado === 'en_curso' && cuota.fecha_limite < hoy && Number(cuota.faltante) > 0;
}

// Monto escrito a mano: positivo y con hasta 2 decimales
export function esMontoValido(valor) {
    return /^\d+(\.\d{1,2})?$/.test(String(valor)) && Number(valor) > 0;
}

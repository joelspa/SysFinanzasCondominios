// Los meses se manejan como texto 'YYYY-MM' (un período).

// '2026-11' + 3 meses -> '2027-02'; con cantidad negativa retrocede
function sumarMeses(periodo, cantidad) {
    let [anio, mes] = periodo.split('-').map(Number);
    let total = anio * 12 + (mes - 1) + cantidad;
    return Math.floor(total / 12) + '-' + String(total % 12 + 1).padStart(2, '0');
}

// Primer día del período y primer día del siguiente: el mes es desde <= fecha < hasta
function rangoDelMes(periodo) {
    return { desde: periodo + '-01', hasta: sumarMeses(periodo, 1) + '-01' };
}

// Períodos del Rendimiento del negocio: este mes, los últimos 3 o 12 meses (con el actual), este año
// (de enero al mes actual) y el año anterior completo
const PERIODOS = ['mes', '3m', '12m', 'anio', 'anio_anterior'];

// Días que tiene un mes ('YYYY-MM')
function diasDelMes(periodo) {
    let [anio, mes] = periodo.split('-').map(Number);
    return new Date(anio, mes, 0).getDate();
}

// Rango de fechas de un período y del período anterior del mismo largo, con el que se compara.
//   hoy: 'YYYY-MM-DD'. hasta y hastaAnterior son el primer día que ya no entra (desde <= fecha < hasta).
//   devuelve { desde, hasta, desdeAnterior, hastaAnterior, meses: ['YYYY-MM', ...], incluyeHoy, mesesTranscurridos }
//   Si el período llega hasta hoy (el mes actual no terminó), el anterior se corta en el mismo día del mes: así
//   se comparan tramos del mismo largo (del 1 al 3 de noviembre contra del 1 al 3 de octubre) y no un mes a
//   medias contra uno completo. mesesTranscurridos cuenta el mes actual por los días que van (para los promedios).
//   ej. '12m' el 2026-11-28: de 2025-12-01 a 2026-12-01, comparado con 2024-12-01 a 2025-11-29
function rangoDePeriodo(clave, hoy) {
    let actual = hoy.slice(0, 7);
    let anio = Number(actual.slice(0, 4));
    let primero, cantidad;
    if (clave === 'anio') {
        primero = anio + '-01';
        cantidad = Number(actual.slice(5, 7));
    } else if (clave === 'anio_anterior') {
        primero = (anio - 1) + '-01';
        cantidad = 12;
    } else {
        cantidad = { mes: 1, '3m': 3, '12m': 12 }[clave];
        primero = sumarMeses(actual, 1 - cantidad);
    }
    // Los años se comparan con los mismos meses del año anterior; los demás, con los meses de justo antes
    let anterior = clave === 'anio' || clave === 'anio_anterior' ? sumarMeses(primero, -12) : sumarMeses(primero, -cantidad);
    let incluyeHoy = clave !== 'anio_anterior';
    let hastaAnterior = sumarMeses(anterior, cantidad) + '-01';
    let mesesTranscurridos = cantidad;
    if (incluyeHoy) {
        let dia = Number(hoy.slice(8, 10));
        let ultimoAnterior = sumarMeses(anterior, cantidad - 1);
        // Si ese mes es más corto (hoy 31 y el mes anterior tiene 30 días), entra completo
        if (dia < diasDelMes(ultimoAnterior)) {
            hastaAnterior = ultimoAnterior + '-' + String(dia + 1).padStart(2, '0');
        }
        mesesTranscurridos = cantidad - 1 + dia / diasDelMes(actual);
    }
    return {
        desde: primero + '-01', hasta: sumarMeses(primero, cantidad) + '-01',
        desdeAnterior: anterior + '-01', hastaAnterior,
        meses: Array.from({ length: cantidad }, (x, i) => sumarMeses(primero, i)),
        incluyeHoy, mesesTranscurridos
    };
}

module.exports = { sumarMeses, rangoDelMes, PERIODOS, rangoDePeriodo };

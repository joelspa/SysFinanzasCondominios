// Reglas de Ingresos y gastos por período (views/pages/RendimientoNegocio.jsx). Los datos vienen de models/negocioModel.js.
import { sumar } from '../formato';

// Variación de una cifra respecto al período anterior, en %. null si el anterior es 0 (no hay con qué comparar).
export function variacion(actual, anterior) {
    return Number(anterior) !== 0 ? (Number(actual) - Number(anterior)) / Math.abs(Number(anterior)) * 100 : null;
}

// Filas de un condominio, o todas si idCondominio es '' (Todos los condominios)
export function delCondominio(filas, idCondominio) {
    return idCondominio === '' ? filas : filas.filter((f) => String(f.id_condominio) === String(idCondominio));
}

// Totales de varios condominios (con uno solo, son sus propias cifras)
export function totales(condominios) {
    let campos = ['ingresos', 'egresos', 'ingresos_anterior', 'egresos_anterior'];
    return Object.fromEntries(campos.map((campo) => [campo, sumar(condominios, campo)]));
}

// Ingresos y egresos de cada mes del período (los meses sin movimientos quedan en 0)
//   meses: ['YYYY-MM', ...]   filas: [{ mes, ingresos, egresos }]
export function porMes(meses, filas) {
    return meses.map((mes) => {
        let delMes = filas.filter((f) => f.mes === mes);
        return { mes, ingresos: sumar(delMes, 'ingresos'), egresos: sumar(delMes, 'egresos') };
    });
}

// Montos sumados por tipo, de mayor a menor: [{ etiqueta, valor }]
export function porTipo(filas) {
    let grupos = {};
    filas.forEach((f) => {
        grupos[f.tipo] = (grupos[f.tipo] || 0) + Number(f.monto);
    });
    return Object.entries(grupos).map(([etiqueta, valor]) => ({ etiqueta, valor })).sort((a, b) => b.valor - a.valor);
}

// Lista de condominios ordenada por una columna: el nombre alfabéticamente y los montos de mayor a menor (o al revés).
// 'resultado' es ingresos menos egresos; las demás columnas son campos del condominio.
export function ordenar(lista, campo, descendente) {
    const valor = (c) => {
        if (campo === 'nombre') {
            return c.nombre;
        }
        return campo === 'resultado' ? Number(c.ingresos) - Number(c.egresos) : Number(c[campo]);
    };
    return [...lista].sort((a, b) => {
        let x = valor(a);
        let y = valor(b);
        let orden = typeof x === 'string' ? x.localeCompare(y) : x - y;
        return descendente ? -orden : orden;
    });
}

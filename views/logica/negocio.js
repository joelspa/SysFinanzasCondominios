// Reglas del Rendimiento del negocio (views/pages/RendimientoNegocio.jsx). Los datos vienen de models/negocioModel.js.
import { sumar } from '../formato';

// Variación de una cifra respecto al período anterior, en %. null si el anterior es 0 (no hay con qué comparar).
export function variacion(actual, anterior) {
    return Number(anterior) !== 0 ? (Number(actual) - Number(anterior)) / Math.abs(Number(anterior)) * 100 : null;
}

// Margen: qué parte de lo que entra queda después de pagar los gastos, en %. null si no entró nada.
export function margen(ingresos, egresos) {
    return Number(ingresos) > 0 ? (Number(ingresos) - Number(egresos)) / Number(ingresos) * 100 : null;
}

// Filas de un condominio, o todas si idCondominio es '' (Todos los condominios)
export function delCondominio(filas, idCondominio) {
    return idCondominio === '' ? filas : filas.filter((f) => String(f.id_condominio) === String(idCondominio));
}

// Totales de varios condominios (con uno solo, son sus propias cifras)
export function totales(condominios) {
    let campos = ['departamentos', 'ingresos', 'egresos', 'ingresos_anterior', 'egresos_anterior', 'emitido', 'cobrado', 'departamentos_en_mora'];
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

// Valor de un condominio para ordenar la tabla por esa columna
export function valorDe(condominio, campo, totalIngresos) {
    let ingresos = Number(condominio.ingresos);
    let egresos = Number(condominio.egresos);
    switch (campo) {
        case 'nombre': return condominio.nombre;
        case 'resultado': return ingresos - egresos;
        case 'margen': return margen(ingresos, egresos) ?? -Infinity;
        case 'aporte': return totalIngresos > 0 ? ingresos / totalIngresos : 0;
        default: return Number(condominio[campo]);
    }
}

// Lista ordenada por una columna: el texto alfabéticamente y los números de mayor a menor (o al revés)
export function ordenar(lista, campo, descendente, totalIngresos) {
    return [...lista].sort((a, b) => {
        let x = valorDe(a, campo, totalIngresos);
        let y = valorDe(b, campo, totalIngresos);
        let orden = typeof x === 'string' ? x.localeCompare(y) : x - y;
        return descendente ? -orden : orden;
    });
}

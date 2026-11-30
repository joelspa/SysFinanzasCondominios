import { mesActual, desplazarMes } from '../formato';
import { CONCEPTO_EXPENSAS } from '../opciones';

// Reglas de pagos en el navegador, para mostrar ANTES de guardar cómo quedará la cuenta.
// Siguen el mismo criterio que el servidor (services/aplicarPagos.js y services/expensas.js);
// el resultado final siempre lo calcula el servidor.

const centavos = (valor) => Math.round(Number(valor || 0) * 100);

// Tipo de ingreso que se propone: el pago de un departamento suele ser su expensa; un ingreso sin
// departamento (alquiler del salón a un tercero, intereses) nunca es una expensa.
export function tipoSugerido(tipos, conDepartamento) {
    let esExpensa = (t) => t.nombre === CONCEPTO_EXPENSAS;
    let tipo = conDepartamento ? tipos.find(esExpensa) : tipos.find((t) => !esExpensa(t));
    return (tipo || tipos[0] || { id_tipo_ingreso: '' }).id_tipo_ingreso;
}

// Períodos que se emitirán al adelantar meses: desde el mes actual o desde el mes siguiente
// a la última expensa del departamento, el que sea mayor
export function periodosAdelantados(ultimaExpensa, cantidad) {
    let actual = mesActual();
    let siguiente = ultimaExpensa ? desplazarMes(ultimaExpensa, 1) : actual;
    let inicio = siguiente > actual ? siguiente : actual;
    return Array.from({ length: cantidad }, (_, i) => desplazarMes(inicio, i));
}

// Una cuota de un plan de pagos de un mes que todavía no llegó. Es deuda, pero no se cobra hoy: las pantallas
// la muestran aparte de lo que hay que cobrar ahora (y no la suman a «por cobrar»).
//   cargo: { tipo, periodo: 'YYYY-MM' }
export function esCuotaFutura(cargo) {
    return cargo.tipo === 'cuota_plan_pago' && cargo.periodo > mesActual();
}

// Orden en que el servidor cubre los cargos: por mes, después por vencimiento y después por id_cargo.
// Los meses adelantados (nuevo, todavía sin vencimiento ni id) van al final de su mes: se crean al guardar.
function ordenDeCobro(a, b) {
    return a.periodo.localeCompare(b.periodo)
        || (a.vencimiento || '9999').localeCompare(b.vencimiento || '9999')
        || (a.id_cargo || Infinity) - (b.id_cargo || Infinity);
}

// Reparte el pago, junto con el saldo a favor, entre los cargos del más antiguo al más nuevo.
//   cargos: [{ clave, id_cargo, concepto, periodo, vencimiento, saldo, nuevo }]
// Devuelve cada cargo con lo que se le aplica y lo que queda debiendo, más el saldo a favor que sobra
export function simularPago(monto, saldoFavor, cargos) {
    let disponible = centavos(monto) + centavos(saldoFavor);
    let ordenados = [...cargos].sort(ordenDeCobro);
    let detalle = ordenados.map((cargo) => {
        let saldo = centavos(cargo.saldo);
        let aplicado = Math.min(disponible, saldo);
        disponible -= aplicado;
        return { ...cargo, aplicado: aplicado / 100, restante: (saldo - aplicado) / 100 };
    });
    let restante = detalle.reduce((suma, cargo) => suma + centavos(cargo.restante), 0);
    return { detalle, aFavor: disponible / 100, deudaRestante: restante / 100 };
}

// Valor de la lista de departamentos para un ingreso del condominio. La lista empieza en «Elija un
// departamento…» (valor ''): nunca se propone uno, para no cobrar al departamento equivocado.
export const SIN_DEPARTAMENTO = 'condominio';

// Lo que falta en un pago antes de enviarlo, con cómo resolverlo (null si está completo).
//   enMasDatos: el campo está en el bloque plegado «Más datos» del formulario (hay que abrirlo)
export function revisarPago(formulario) {
    if (formulario.id_ingreso == 0 && formulario.id_departamento === '' && !formulario.sin_departamento) {
        return { mensaje: 'Elija el departamento que paga (o «Sin departamento» si es un ingreso del condominio).' };
    }
    if (!formulario.id_tipo_ingreso) {
        return { mensaje: 'Elija el tipo de ingreso en «Más datos».', enMasDatos: true };
    }
    if (String(formulario.concepto).trim() === '') {
        return { mensaje: 'Escriba el concepto en «Más datos».', enMasDatos: true };
    }
    return null;
}

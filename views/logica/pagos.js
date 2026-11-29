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

// Reparte el pago, junto con el saldo a favor, entre los cargos del más antiguo al más nuevo.
//   cargos: [{ clave, concepto, periodo, saldo, nuevo }]
// Devuelve cada cargo con lo que se le aplica y lo que queda debiendo, más el saldo a favor que sobra
export function simularPago(monto, saldoFavor, cargos) {
    let disponible = centavos(monto) + centavos(saldoFavor);
    let ordenados = [...cargos].sort((a, b) => a.periodo.localeCompare(b.periodo));
    let detalle = ordenados.map((cargo) => {
        let saldo = centavos(cargo.saldo);
        let aplicado = Math.min(disponible, saldo);
        disponible -= aplicado;
        return { ...cargo, aplicado: aplicado / 100, restante: (saldo - aplicado) / 100 };
    });
    let restante = detalle.reduce((suma, cargo) => suma + centavos(cargo.restante), 0);
    return { detalle, aFavor: disponible / 100, deudaRestante: restante / 100 };
}

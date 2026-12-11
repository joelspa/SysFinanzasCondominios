// Definiciones únicas de la deuda, para que todas las pantallas muestren la misma cifra:
//   deuda de hoy: todo lo que se debe, sin las cuotas de un plan de pagos de los meses que vienen
//                 (todavía no se cobran)
//   en mora:      lo vencido (v_cargo.estado = 'vencido')

// Condición sobre v_cargo con el alias indicado: deja fuera las cuotas futuras de un plan de pagos
const sinCuotasFuturas = (alias) => " AND NOT (" + alias + ".tipo = 'cuota_plan_pago' AND " + alias + ".periodo > DATE_TRUNC('month', CURRENT_DATE))";

// Deuda de hoy del departamento con el alias indicado (de departamento o v_departamento)
const deudaHoy = (alias) => '(SELECT COALESCE(SUM(c.saldo), 0) FROM v_cargo c WHERE c.id_departamento = ' + alias + '.id_departamento'
    + sinCuotasFuturas('c') + ')';

module.exports = { sinCuotasFuturas, deudaHoy };

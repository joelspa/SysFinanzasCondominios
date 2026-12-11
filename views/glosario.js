// Qué significa cada término del sistema, dicho en palabras simples.
// Una sola fuente: la usan las ayudas «?» de las pantallas y el glosario de la página Ayuda.
import { UMBRALES_MOROSIDAD } from './logica/resumen';

const { atencion, critico } = UMBRALES_MOROSIDAD;

// Definiciones únicas de la deuda (las mismas de services/deuda.js)
const DEUDA_HOY = {
    termino: 'Deuda de hoy',
    texto: 'Todo lo que los departamentos deben hoy, vencido o no, sin contar las cuotas de los meses que vienen de un plan de pagos.'
};
const EN_MORA = {
    termino: 'En mora',
    texto: 'La parte de la deuda cuya fecha de vencimiento ya pasó sin que se pagara completa.'
};

export const GLOSARIO = {
    deudaHoy: DEUDA_HOY,
    enMora: EN_MORA,
    morosidad: {
        termino: 'Morosidad',
        texto: 'Qué porcentaje de los departamentos activos tiene alguna deuda vencida: más del ' + atencion + '% pide atención y más del '
            + critico + '% es crítico.'
    },
    // Claves anteriores que todavía usan algunas pantallas: tienen la misma definición
    deudaTotal: DEUDA_HOY,
    porCobrar: DEUDA_HOY,
    mora: EN_MORA,
    expensa: {
        termino: 'Expensa',
        texto: 'Cuota mensual que paga cada departamento para cubrir los gastos comunes del condominio. El monto depende del tipo de departamento.'
    },
    planPago: {
        termino: 'Plan de pagos',
        texto: 'Cuando un propietario acumuló una deuda grande, toda su deuda vencida pasa a un plan: cada mes paga su expensa más una cuota fija del plan (por ejemplo Bs 200 + Bs 100 = Bs 300), sin intereses, hasta cancelarla. Nadie más paga su parte.'
    },
    planIncumplido: {
        termino: 'Plan incumplido',
        texto: 'Plan de pagos que el propietario dejó de pagar: sus cuotas sin pagar se anulan y lo que faltaba vuelve a ser deuda vencida en los cargos originales.'
    },
    convenio: {
        termino: 'Convenio de pago',
        texto: 'Documento imprimible del plan de pagos aprobado, con sus cuotas y fechas, para que lo firmen el propietario y la administración.'
    },
    certificadoNoAdeudo: {
        termino: 'Certificado de no adeudo',
        texto: 'Documento que se imprime desde la ficha del departamento y certifica que a esa fecha no debe nada al condominio.'
    },
    aporteVoluntario: {
        termino: 'Aporte voluntario',
        texto: 'Lo que sobra de un pago y el propietario decide donar a una cuota extraordinaria. Es una donación para la obra: no reduce la cuota de nadie.'
    },
    cuotaExtraordinaria: {
        termino: 'Cuota extraordinaria',
        texto: 'Cobro puntual a los propietarios para una necesidad de la comunidad (una reparación, una mejora). El monto se reparte en partes iguales, por m² o como monto fijo a algunos departamentos, y cada uno recibe su cargo.'
    },
    cargo: {
        termino: 'Cargo',
        texto: 'Todo lo que se le cobra a un departamento: la expensa del mes, una multa o una cuota extraordinaria. Cada cargo tiene una fecha de vencimiento.'
    },
    saldoFavor: {
        termino: 'Saldo a favor',
        texto: 'Dinero que un departamento pagó de más. Queda guardado en el departamento y se descuenta solo de su próxima expensa.'
    },
    pagoParcial: {
        termino: 'Pago parcial',
        texto: 'Cuando se paga solo una parte de un cargo. El resto queda pendiente y sigue figurando como deuda.'
    },
    recibo: {
        termino: 'Recibo',
        texto: 'Comprobante numerado que se entrega por cada pago. Una vez emitido no cambia: si tiene un error se anula y se emite otro.'
    },
    anular: {
        termino: 'Anular',
        texto: 'Dejar sin efecto un pago, un gasto, un movimiento de caja o un plan de pagos aprobado por error. No se borra: queda en el historial con el motivo, quién lo anuló y cuándo.'
    },
    disponible: {
        termino: 'Disponible',
        texto: 'Todo el dinero del condominio: lo cobrado menos lo gastado. Una parte está en la caja (efectivo) y otra en el banco.'
    },
    caja: {
        termino: 'Caja',
        texto: 'Efectivo que guarda la administración. Sube con los cobros en efectivo y baja con los gastos en efectivo y los depósitos al banco.'
    },
    banco: {
        termino: 'Banco',
        texto: 'Dinero en la cuenta del condominio: lo que entra o sale por transferencia, QR o tarjeta, más los depósitos de efectivo.'
    },
    resultadoMes: {
        termino: 'Superávit o déficit',
        texto: 'Lo que entró menos lo que salió en el mes (o en el período elegido): si sobra es superávit y si falta es déficit, con signo menos.'
    },
    estadoCondominio: {
        termino: 'Estado del condominio',
        texto: 'Crítico: disponible negativo o morosidad de más del ' + critico + '%. Atención: morosidad de más del ' + atencion
            + '%, déficit en el último mes cerrado o planes de pago atrasados. Saludable: todo lo demás.'
    },
    traspaso: {
        termino: 'Traspaso',
        texto: 'Cambio de dueño de un departamento. La deuda pertenece al departamento, no a la persona: quien lo compra asume lo que se debe.'
    },
    propietario: {
        termino: 'Propietario',
        texto: 'Dueño de un departamento y responsable de sus expensas: los cargos se emiten a su nombre (por eso figura como «responsable»). Puede haber copropietarios, y al venderlo se registra un traspaso que pasa lo pendiente al nuevo dueño.'
    }
};

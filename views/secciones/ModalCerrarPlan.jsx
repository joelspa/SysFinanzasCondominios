import { enviar } from '../api';
import { dinero, cantidad } from '../formato';
import ModalAnular from './ModalAnular';

// Las mismas reglas que services/planPago.js (el servidor también las exige):
// se anula un plan aprobado por error, si todavía nadie pagó sus cuotas
export function puedeAnular(plan) {
    return plan.estado === 'activo' && !plan.con_pagos;
}

// se da por incumplido un plan atrasado (con cuotas vencidas sin pagar)
export function puedeDarIncumplido(plan) {
    return plan.estado === 'activo' && plan.cuotas_vencidas > 0;
}

const TEXTOS = {
    anulado: {
        titulo: 'Anular plan',
        descripcion: 'Las cuotas se anulan y la deuda vuelve como estaba antes del plan.',
        placeholder: 'Ej. Se aprobó con una cuota equivocada',
        exito: 'El plan se anuló: la deuda volvió como estaba'
    },
    incumplido: {
        titulo: 'Dar por incumplido',
        descripcion: 'Las cuotas sin pagar se anulan y lo que falta vuelve a ser deuda vencida. Después puede pedir otro plan.',
        placeholder: 'Ej. No pagó las cuotas de octubre y noviembre',
        exito: 'El plan se dio por incumplido: lo que faltaba volvió a ser deuda vencida'
    }
};

// Cierre de un plan activo antes de terminar (solo el administrador): anular o dar por incumplido.
//   tipo: 'anulado' | 'incumplido'
//   onCerrado(texto): salió bien; texto es el aviso para mostrar
export default function ModalCerrarPlan({ plan, tipo, onCerrar, onCerrado }) {
    const textos = TEXTOS[tipo];

    async function confirmar(motivo) {
        let resultado = await enviar('/api/plan-pago/cerrarPlan', { id_plan_pago: plan.id_plan_pago, tipo, motivo });
        if (!resultado.Success) {
            return resultado.Mensaje;
        }
        onCerrado(textos.exito);
    }

    return (
        <ModalAnular titulo={textos.titulo} etiqueta="Motivo" descripcion={textos.descripcion} placeholder={textos.placeholder}
            onCerrar={onCerrar} onConfirmar={confirmar}>
            Plan N.º {plan.id_plan_pago} de <b>{plan.propietario}</b> ({plan.departamento}): falta pagar {dinero(plan.saldo)}
            {plan.cuotas_vencidas > 0 && ', ' + cantidad(plan.cuotas_vencidas, 'cuota vencida', 'cuotas vencidas')}.
        </ModalAnular>
    );
}

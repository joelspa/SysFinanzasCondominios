// Reglas del resumen ejecutivo (views/pages/ResumenEjecutivo.jsx). Cada condominio viene de models/resumenModel.js.
// También las usan el panel principal, el reporte mensual e Ingresos y gastos, para que digan lo mismo.
import { enviar } from '../api';
import { cantidad, dinero, dineroConSigno, mesLargo, mesActual, desplazarMes } from '../formato';

// Umbrales de morosidad (% de departamentos activos con deuda vencida): más del 15% pide atención,
// más del 30% es crítico. Los usan la tarjeta de morosidad, el semáforo y el glosario.
export const UMBRALES_MOROSIDAD = { atencion: 15, critico: 30 };

// Pasa a trabajar en ese condominio y abre una de sus pantallas (recarga completa: así el selector del
// menú también muestra el condominio elegido). La usan el Resumen ejecutivo e Ingresos y gastos.
//   avisar: setMensaje de la página, para mostrar con <Alerta> por qué no se pudo (ej. se cambió de condominio en otra pestaña)
export async function irA(idCondominio, ruta, avisar) {
    let resultado = await enviar('/api/condominio/seleccionarCondominio', { id_condominio: idCondominio });
    if (resultado.Success) {
        window.location.href = ruta;
    } else {
        avisar({ tipo: 'danger', texto: resultado.Mensaje });
    }
}

// Qué parte de un total representa una parte, en % (0 si el total es 0)
export function porcentaje(parte, total) {
    return Number(total) > 0 ? Number(parte) / Number(total) * 100 : 0;
}

// Morosidad: qué porcentaje de los departamentos activos tiene alguna deuda vencida
export function morosidad(condominio) {
    return porcentaje(condominio.departamentos_en_mora, condominio.departamentos);
}

// Tono de una morosidad según los umbrales: 'critico', 'aviso' o '' (normal)
export function tonoMorosidad(valor) {
    if (valor > UMBRALES_MOROSIDAD.critico) {
        return 'critico';
    }
    return valor > UMBRALES_MOROSIDAD.atencion ? 'aviso' : '';
}

// Un condominio no tiene fines de lucro: lo que entra menos lo que sale es superávit o déficit (nunca ganancia o pérdida)
export const nombreResultado = (valor) => Number(valor) < 0 ? 'Déficit' : 'Superávit';

// El resultado siempre con su signo: 1200 -> '+Bs 1.200,00'; -280 -> '−Bs 280,00'; 0 -> 'Bs 0,00'
export const resultadoConSigno = (valor) => (Number(valor) > 0 ? '+' : '') + dineroConSigno(valor);

export const resultadoMes = (c) => Number(c.ingresos_mes) - Number(c.egresos_mes);
export const resultadoMesAnterior = (c) => Number(c.ingresos_mes_anterior) - Number(c.egresos_mes_anterior);

// Semáforo de salud de un condominio:
//   crítico:  el dinero disponible es negativo o la morosidad pasa el umbral crítico
//   atención: la morosidad pasa el umbral de atención, el último mes cerrado tuvo déficit o tiene planes de pago atrasados
//             (se mira el mes anterior y no el que corre: a principio de mes los sueldos se pagan antes de cobrar)
//   saludable: todo lo demás
// Devuelve { tono, texto, motivo } (el tono es el de las etiquetas de estado: bueno, aviso, critico)
export function saludCondominio(c) {
    let mora = morosidad(c);
    let tono = tonoMorosidad(mora);
    if (Number(c.saldo) < 0) {
        return { tono: 'critico', texto: 'Crítico', motivo: 'Disponible negativo' };
    }
    if (tono === 'critico') {
        return { tono: 'critico', texto: 'Crítico', motivo: mora.toFixed(0) + '% de morosidad' };
    }
    if (tono === 'aviso') {
        return { tono: 'aviso', texto: 'Atención', motivo: mora.toFixed(0) + '% de morosidad' };
    }
    if (resultadoMesAnterior(c) < 0) {
        return { tono: 'aviso', texto: 'Atención', motivo: 'Déficit en ' + mesLargo(desplazarMes(mesActual(), -1)) };
    }
    if (c.planes_atrasados > 0) {
        return { tono: 'aviso', texto: 'Atención', motivo: 'Planes atrasados' };
    }
    return { tono: 'bueno', texto: 'Saludable', motivo: 'Al día' };
}

// Lo que requiere atención en cada condominio, de lo más urgente a lo menos, con la pantalla donde se resuelve:
// [{ clave, condominio, tono, texto, ruta }]
export function avisosDe(condominios) {
    let avisos = [];
    for (let c of condominios) {
        const agregar = (tipo, tono, texto, ruta) => avisos.push({ clave: c.id_condominio + '-' + tipo, idCondominio: c.id_condominio,
            condominio: c.nombre, tono, texto, ruta });
        if (Number(c.saldo) < 0) {
            agregar('saldo', 'critico', 'El dinero disponible es negativo: ' + dinero(c.saldo), '/caja');
        }
        if (c.planes_atrasados > 0) {
            agregar('planes', 'critico', cantidad(c.planes_atrasados, 'plan de pagos atrasado', 'planes de pago atrasados'), '/plan-pago');
        }
        if (c.cuotas_vencidas > 0) {
            agregar('cuotas', 'aviso', cantidad(c.cuotas_vencidas, 'cuota extraordinaria pasó', 'cuotas extraordinarias pasaron') + ' su fecha límite', '/cuota');
        }
        if (c.solicitudes_pendientes > 0) {
            agregar('solicitudes', 'aviso', cantidad(c.solicitudes_pendientes, 'solicitud de plan de pagos espera', 'solicitudes de plan de pagos esperan')
                + ' aprobación', '/plan-pago');
        }
        if (c.sin_expensa > 0) {
            agregar('expensas', 'aviso', 'Falta emitir la expensa de ' + mesLargo(mesActual()) + ' a '
                + cantidad(c.sin_expensa, 'departamento', 'departamentos'), '/cargo?generar=1');
        }
        if (c.sin_propietario > 0) {
            agregar('propietarios', 'info', cantidad(c.sin_propietario, 'departamento sin propietario', 'departamentos sin propietario'), '/propietario');
        }
    }
    let orden = { critico: 0, aviso: 1, info: 2 };
    return avisos.sort((a, b) => orden[a.tono] - orden[b.tono]);
}

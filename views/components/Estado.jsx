import { capitalizar } from '../formato';

// Tono de la etiqueta según el estado del registro
const tonos = {
    activo: 'bueno',
    registrado: 'bueno',
    pagado: 'bueno',
    pendiente: 'aviso',
    parcial: 'info',
    vencido: 'critico',
    en_plan_pago: 'info',
    en_curso: 'info',
    cerrada: 'bueno',
    aprobada: 'bueno',
    rechazada: 'critico',
    incumplido: 'critico',   // plan de pagos que dejó de pagarse
    anulado: 'neutro'
};

// Estados de varias palabras (los demás se muestran con mayúscula inicial)
const textos = {
    en_plan_pago: 'En plan de pagos',
    en_curso: 'En curso'
};

// Muestra el estado (activo, pagado, parcial, vencido, etc.) como una etiqueta con un punto de color.
//   texto: opcional, para mostrar otra palabra con el mismo color (ej. «Vigente» en vez de «Activo»)
export default function Estado({ valor, texto }) {
    let tono = tonos[valor] || 'neutro';
    return <span className={'estado estado-' + tono}>{texto || textos[valor] || capitalizar(valor)}</span>;
}

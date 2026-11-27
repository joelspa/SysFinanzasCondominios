import { capitalizar } from '../formato';

// Tono de la etiqueta según el estado del registro
const tonos = {
    activo: 'bueno',
    registrado: 'bueno',
    pagado: 'bueno',
    pendiente: 'aviso',
    parcial: 'info',
    vencido: 'critico',
    cubierto_por_prestamo: 'info',
    en_curso: 'info',
    cerrada: 'bueno',
    aprobada: 'bueno',
    rechazada: 'critico'
};

// Estados de varias palabras (los demás se muestran con mayúscula inicial)
const textos = {
    cubierto_por_prestamo: 'Cubierto por préstamo',
    en_curso: 'En curso'
};

// Muestra el estado (activo, pagado, parcial, vencido, etc.) como una etiqueta con un punto de color.
//   texto: opcional, para mostrar otra palabra con el mismo color (ej. «Vigente» en vez de «Activo»)
export default function Estado({ valor, texto }) {
    let tono = tonos[valor] || 'neutro';
    return <span className={'estado estado-' + tono}>{texto || textos[valor] || capitalizar(valor)}</span>;
}

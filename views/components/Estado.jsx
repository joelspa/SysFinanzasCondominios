import { capitalizar } from '../formato';

// Tono de la etiqueta según el estado del registro
const tonos = {
    activo: 'bueno',
    registrado: 'bueno',
    pagado: 'bueno',
    pendiente: 'aviso',
    parcial: 'info',
    vencido: 'critico'
};

// Muestra el estado (activo, pagado, parcial, vencido, etc.) como una etiqueta con un punto de color.
//   texto: opcional, para mostrar otra palabra con el mismo color (ej. «Vigente» en vez de «Activo»)
export default function Estado({ valor, texto }) {
    let tono = tonos[valor] || 'neutro';
    return <span className={'estado estado-' + tono}>{texto || capitalizar(valor)}</span>;
}

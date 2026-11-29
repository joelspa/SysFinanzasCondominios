import { useState, useEffect } from 'react';
import Icono from './Icono';

const iconos = { success: 'check', danger: 'alerta', warning: 'alerta' };

// Aviso flotante (abajo a la derecha) con el resultado de una acción.
//   mensaje: { tipo, texto, accion? }  accion: { texto, href } enlace para seguir (ej. ver el recibo)
// El de éxito se oculta solo (más tarde si trae una acción, para dar tiempo a usarla) y espera mientras
// el mouse o el foco están encima. Los de error y advertencia quedan hasta que el usuario los cierra.
export default function Alerta({ mensaje, onCerrar }) {
    const [pausado, setPausado] = useState(false);
    const esExito = mensaje && mensaje.tipo === 'success';

    // Cada aviso empieza sin pausa: al cerrar el anterior con la X, el mouse estaba encima y el aviso
    // desapareció sin que llegara a salir (no hubo mouseleave), así que la pausa quedaba puesta
    useEffect(() => {
        setPausado(false);
    }, [mensaje]);

    useEffect(() => {
        if (esExito && !pausado) {
            let temporizador = setTimeout(onCerrar, mensaje.accion ? 9000 : 5000);
            return () => clearTimeout(temporizador);
        }
    }, [mensaje, pausado]);

    if (!mensaje) {
        return null;
    }
    return (
        <div className={'aviso-flotante aviso-' + mensaje.tipo} role={esExito ? 'status' : 'alert'}
            onMouseEnter={() => setPausado(true)} onMouseLeave={() => setPausado(false)}
            onFocus={() => setPausado(true)} onBlur={() => setPausado(false)}>
            <Icono nombre={iconos[mensaje.tipo] || 'check'} tamano={20} className="aviso-icono" />
            <div className="flex-grow-1">
                {mensaje.texto}
                {mensaje.accion && (
                    <a className="aviso-accion" href={mensaje.accion.href}>
                        {mensaje.accion.texto} <Icono nombre="flecha" tamano={14} />
                    </a>
                )}
            </div>
            <button type="button" className="boton-icono" aria-label="Cerrar" onClick={onCerrar}>
                <Icono nombre="cerrar" tamano={16} />
            </button>
        </div>
    );
}

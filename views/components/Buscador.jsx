import { useEffect, useRef } from 'react';
import Icono from './Icono';

// Caja de búsqueda de las tablas.
// Atajos de teclado: «/» lleva el cursor al buscador (si no se está escribiendo en otro campo ni hay una
// ventana abierta) y Escape borra lo buscado.
export default function Buscador({ valor, onCambiar, placeholder = 'Buscar...' }) {
    const campo = useRef(null);

    useEffect(() => {
        function tecla(e) {
            let escribiendo = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName);
            if (e.key === '/' && !escribiendo && !document.querySelector('.modal')) {
                e.preventDefault();
                campo.current.focus();
            }
        }
        document.addEventListener('keydown', tecla);
        return () => document.removeEventListener('keydown', tecla);
    }, []);

    function teclaEnElCampo(e) {
        if (e.key === 'Escape' && valor !== '') {
            e.preventDefault();
            onCambiar('');
        }
    }

    return (
        <div className="buscador">
            <Icono nombre="buscar" tamano={16} />
            <input ref={campo} type="search" className="form-control" placeholder={placeholder} aria-label={placeholder}
                aria-keyshortcuts="/" title="Atajo: tecla /" value={valor}
                onChange={(e) => onCambiar(e.target.value)} onKeyDown={teclaEnElCampo} />
        </div>
    );
}

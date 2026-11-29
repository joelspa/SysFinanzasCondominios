import { useState, useEffect, useRef, useId } from 'react';
import Icono from './Icono';

// Lo escrito en los campos del formulario, para saber si el usuario cambió algo.
// Los botones no cuentan: algunos aparecen o desaparecen solos (ej. los atajos de monto al recargar los datos).
function datosDe(formulario) {
    return JSON.stringify([...formulario.elements]
        .filter((campo) => campo.tagName !== 'BUTTON' && campo.tagName !== 'FIELDSET')
        .map((campo) => campo.type === 'checkbox' || campo.type === 'radio' ? campo.checked : campo.value));
}

// Controles a los que se puede llegar con Tab dentro de la ventana
const LISTA_ENFOCABLES = ['a[href]', 'button:not([disabled])', 'input:not([disabled])', 'select:not([disabled])',
    'textarea:not([disabled])', '[tabindex]:not([tabindex="-1"])'];
const ENFOCABLES = LISTA_ENFOCABLES.join(', ');
// Los mismos, pero solo los del cuerpo de la ventana (sin la X del encabezado)
const ENFOCABLES_DEL_CUERPO = LISTA_ENFOCABLES.map((selector) => '.modal-body ' + selector).join(', ');

// Ventana modal con botones Cancelar y Aceptar. Enter acepta y Escape cierra.
// Si onAceptar devuelve un texto, se muestra como error dentro de la ventana.
// Si el usuario escribió algo y quiere cerrar (Escape, la X o Cancelar), primero pregunta si quiere salir sin guardar.
// El foco del teclado queda dentro de la ventana y al cerrarla vuelve al botón que la abrió.
//   tamano: 'lg' para formularios grandes
//   textoSecundario, onSecundario: un segundo botón opcional (ej. «Registrar y cobrar otro»)
export default function Modal({ titulo, descripcion, error, textoAceptar = 'Guardar', colorAceptar = 'primary', tamano,
    deshabilitado, onCerrar, onAceptar, textoSecundario, onSecundario, children }) {
    const [ocupado, setOcupado] = useState(false);
    const [errorAccion, setErrorAccion] = useState('');
    const [confirmandoSalida, setConfirmandoSalida] = useState(false);
    const formulario = useRef(null);
    const datosIniciales = useRef('');
    const idTitulo = useId();
    // El botón que abrió la ventana. Se toma al dibujarla por primera vez: antes de que un campo con autoFocus
    // se lleve el foco (eso pasa antes de que corran los efectos)
    const [abiertaDesde] = useState(() => document.activeElement);

    // Cierra, o pregunta primero si hay datos escritos que se perderían
    function intentarCerrar() {
        if (formulario.current && datosDe(formulario.current) !== datosIniciales.current) {
            setConfirmandoSalida(true);
            return;
        }
        onCerrar();
    }

    // Al abrir: guarda lo que traía el formulario, lleva el foco adentro (si ningún campo lo pidió con autoFocus)
    // y al cerrar lo devuelve al botón que abrió la ventana
    useEffect(() => {
        // Si ese botón ya no está en la página (la ventana se volvió a abrir, ej. «Registrar y cobrar otro»),
        // se usa el que tiene el foco ahora: la ventana anterior ya lo devolvió al botón que la abrió
        let anterior = document.contains(abiertaDesde) ? abiertaDesde : document.activeElement;
        datosIniciales.current = datosDe(formulario.current);
        if (!formulario.current.contains(document.activeElement)) {
            // data-enfoque marca el campo que debe recibir el foco (ej. el monto); si no hay, el primero del cuerpo
            // de la ventana y, si el cuerpo no tiene controles, el primero de la ventana
            let primero = formulario.current.querySelector('[data-enfoque]') || formulario.current.querySelector(ENFOCABLES_DEL_CUERPO)
                || formulario.current.querySelector(ENFOCABLES);
            if (primero) {
                primero.focus();
            }
        }
        document.body.classList.add('modal-open');
        return () => {
            document.body.classList.remove('modal-open');
            if (anterior && document.contains(anterior)) {
                anterior.focus();
            }
        };
    }, []);

    // Escape cierra; Tab y Shift+Tab dan la vuelta dentro de la ventana (si el foco quedó afuera, vuelve adentro)
    function tecla(e) {
        if (e.key === 'Escape') {
            e.preventDefault();
            if (confirmandoSalida) {
                setConfirmandoSalida(false);
            } else {
                intentarCerrar();
            }
            return;
        }
        if (e.key === 'Tab') {
            let controles = [...formulario.current.querySelectorAll(ENFOCABLES)];
            if (controles.length === 0) {
                return;
            }
            let primero = controles[0];
            let ultimo = controles[controles.length - 1];
            let adentro = formulario.current.contains(document.activeElement);
            if (!adentro || (e.shiftKey && document.activeElement === primero)) {
                e.preventDefault();
                (e.shiftKey ? ultimo : primero).focus();
            } else if (!e.shiftKey && document.activeElement === ultimo) {
                e.preventDefault();
                primero.focus();
            }
        }
    }

    // El teclado se escucha en toda la página (siempre con la versión actual de tecla)
    const manejador = useRef(tecla);
    manejador.current = tecla;
    useEffect(() => {
        let escuchar = (e) => manejador.current(e);
        document.addEventListener('keydown', escuchar);
        return () => document.removeEventListener('keydown', escuchar);
    }, []);

    // Evita que se envíe dos veces si el usuario hace doble clic
    async function ejecutar(accion) {
        if (ocupado || deshabilitado) {
            return;
        }
        setOcupado(true);
        setErrorAccion('');
        try {
            let resultado = await accion();
            if (typeof resultado === 'string') {
                setErrorAccion(resultado);
            }
        } finally {
            setOcupado(false);
        }
    }

    function aceptar(e) {
        e.preventDefault();
        ejecutar(onAceptar);
    }

    let mensajeError = error || errorAccion;

    return (
        <>
            <div className="modal d-block" tabIndex="-1" role="dialog" aria-modal="true" aria-labelledby={idTitulo}>
                <div className={'modal-dialog modal-dialog-centered modal-dialog-scrollable' + (tamano ? ' modal-' + tamano : '')}>
                    <form className="modal-content" ref={formulario} onSubmit={aceptar} noValidate>
                        <div className="modal-header">
                            <div>
                                <h5 className="modal-title" id={idTitulo}>{titulo}</h5>
                                {descripcion && <p className="modal-descripcion">{descripcion}</p>}
                            </div>
                            <button type="button" className="boton-icono" aria-label="Cerrar" onClick={intentarCerrar}>
                                <Icono nombre="cerrar" />
                            </button>
                        </div>
                        <div className="modal-body">
                            {mensajeError && (
                                <div className="modal-error" role="alert">
                                    <Icono nombre="alerta" tamano={18} />
                                    {mensajeError}
                                </div>
                            )}
                            {children}
                        </div>
                        {confirmandoSalida ? (
                            <div className="modal-footer modal-salida" role="alert">
                                <span className="me-auto"><Icono nombre="alerta" tamano={18} /> Hay datos sin guardar.</span>
                                <button type="button" className="btn btn-light" autoFocus onClick={() => setConfirmandoSalida(false)}>Seguir editando</button>
                                <button type="button" className="btn btn-outline-danger" onClick={onCerrar}>Salir sin guardar</button>
                            </div>
                        ) : (
                            <div className="modal-footer">
                                <button type="button" className="btn btn-light" onClick={intentarCerrar}>Cancelar</button>
                                {textoSecundario && (
                                    <button type="button" className="btn btn-outline-primary" disabled={ocupado || deshabilitado}
                                        onClick={() => ejecutar(onSecundario)}>
                                        {textoSecundario}
                                    </button>
                                )}
                                <button type="submit" className={'btn btn-' + colorAceptar} disabled={ocupado || deshabilitado}>
                                    {ocupado && <span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>}
                                    {textoAceptar}
                                </button>
                            </div>
                        )}
                    </form>
                </div>
            </div>
            <div className="modal-backdrop show"></div>
        </>
    );
}

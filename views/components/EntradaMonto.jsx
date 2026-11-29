import { useState, useEffect } from 'react';
import { leerMonto, montoATexto } from '../formato';

// Campo para escribir un monto en bolivianos. Acepta la coma o el punto para los decimales ('1250,50',
// '1.250,50' o '1250.50') y entrega al formulario el número con punto ('1250.50'), que es lo que se guarda.
// Se usa como un input: onChange recibe { target: { name, value } }.
//   valor: el monto del formulario (con punto); si cambia desde afuera (un atajo), el campo lo muestra
export default function EntradaMonto({ id, name, valor, onChange, autoFocus, disabled, className = '', etiqueta }) {
    const [texto, setTexto] = useState(montoATexto(valor));

    // Si otro control cambió el monto (por ejemplo «Poner al día»), se muestra el nuevo
    useEffect(() => {
        if (leerMonto(texto) !== String(valor ?? '')) {
            setTexto(montoATexto(valor));
        }
    }, [valor]);

    function cambiar(e) {
        setTexto(e.target.value);
        onChange({ target: { name, value: leerMonto(e.target.value) } });
    }

    return (
        <input id={id} name={name} type="text" inputMode="decimal" autoComplete="off" className={'form-control ' + className}
            placeholder="0,00" aria-label={etiqueta} autoFocus={autoFocus} data-enfoque={autoFocus ? 'si' : undefined}
            disabled={disabled} value={texto} onChange={cambiar} />
    );
}

// Campo enlaza su etiqueta con este control (igual que con un input)
EntradaMonto.aceptaId = true;

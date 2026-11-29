import { useState } from 'react';
import { obtener } from '../api';
import { navegar } from '../ruta';
import { coincide } from '../formato';
import { enlaceFicha, textoDepartamento } from '../logica/departamentos';
import Icono from './Icono';

// Campo de la barra superior para ir directo a la ficha de un departamento: se escribe el número o el nombre
// del propietario y se elige de la lista (o Enter abre el primero que coincide).
// La lista se pide al servidor cada vez que se entra al campo, así incluye los departamentos recién creados.
export default function IrADepartamento() {
    const [departamentos, setDepartamentos] = useState([]);
    const [texto, setTexto] = useState('');

    async function cargar() {
        let resultado = await obtener('/api/departamento/obtenerDepartamentos');
        if (resultado.Success) {
            setDepartamentos(resultado.Data.Departamentos);
        }
    }

    function ir(departamento, campo) {
        setTexto('');
        campo.blur();
        navegar(enlaceFicha(departamento.id_departamento));
    }

    // Al elegir una opción de la lista, el campo queda con su texto exacto
    function cambiar(e) {
        setTexto(e.target.value);
        let elegido = departamentos.find((d) => textoDepartamento(d) === e.target.value);
        if (elegido) {
            ir(elegido, e.target);
        }
    }

    function tecla(e) {
        if (e.key === 'Enter' && texto.trim() !== '') {
            e.preventDefault();
            let buscado = texto.trim().toLowerCase();
            let elegido = departamentos.find((d) => d.numero.toLowerCase() === buscado)
                || departamentos.find((d) => coincide(texto, d.numero, d.propietario));
            if (elegido) {
                ir(elegido, e.target);
            }
        }
    }

    return (
        <div className="buscador ir-departamento">
            <Icono nombre="buscar" tamano={16} />
            <input type="search" className="form-control" list="lista-ir-departamento" placeholder="Ir a un departamento…"
                aria-label="Ir a la ficha de un departamento (número o propietario)" value={texto}
                onFocus={cargar} onChange={cambiar} onKeyDown={tecla} />
            <datalist id="lista-ir-departamento">
                {departamentos.map((d) => <option key={d.id_departamento} value={textoDepartamento(d)} />)}
            </datalist>
        </div>
    );
}

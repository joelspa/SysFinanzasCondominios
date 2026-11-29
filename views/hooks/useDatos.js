import { useState, useEffect, useRef } from 'react';
import { obtener } from '../api';

// Carga datos de la API para mostrarlos. recargar() los vuelve a pedir.
//   inicial: valor de "datos" mientras no responde la API (con la misma forma que su Data)
// Si la dirección cambia (ej. otro período) antes de que llegue la respuesta anterior, esa respuesta se
// descarta: así una respuesta lenta no reemplaza a la de lo último que se eligió.
export default function useDatos(url, inicial) {
    const [datos, setDatos] = useState(inicial);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState('');
    const urlActual = useRef(url);
    urlActual.current = url;

    async function recargar() {
        let resultado = await obtener(url);
        if (url !== urlActual.current) {
            return;
        }
        setCargando(false);
        if (resultado.Success) {
            setDatos(resultado.Data);
            setError('');
        } else {
            setError(resultado.Mensaje);
        }
    }

    useEffect(() => { recargar(); }, [url]);

    return { datos, cargando, error, recargar };
}

import { useState, useEffect } from 'react';

// Muestra una lista larga de a partes: las primeras filas y un botón para ver más (PanelTabla lo dibuja).
// Si la lista cambia de largo (otra búsqueda u otro filtro), vuelve a empezar desde el principio.
// Los totales de la tabla se siguen calculando con la lista completa, no con lo visible.
//   devuelve { visibles, quedan, verMas }
export default function usePaginas(lista, tamano = 50) {
    const [cantidad, setCantidad] = useState(tamano);

    useEffect(() => {
        setCantidad(tamano);
    }, [lista.length]);

    return {
        visibles: lista.slice(0, cantidad),
        quedan: Math.max(lista.length - cantidad, 0),
        verMas: () => setCantidad(cantidad + tamano)
    };
}

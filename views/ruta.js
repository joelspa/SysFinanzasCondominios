// Lee un parámetro de la dirección actual: /departamento/ficha?id=3 -> parametro('id') = '3'
// Se llama dentro del componente (no al cargar el archivo): la dirección cambia sin recargar la página.
export function parametro(nombre) {
    return new URLSearchParams(window.location.search).get(nombre);
}

// '/cargo/' -> '/cargo'; '' -> '/'
export function limpiarRuta(ruta) {
    return ruta.replace(/\/$/, '') || '/';
}

const EVENTO = 'navegar';

// Cambia de página sin recargar: actualiza la dirección y avisa a main.jsx para que muestre la página nueva.
// El menú queda en su lugar y no se vuelve a pedir la sesión al servidor. La página nueva empieza desde arriba.
export function navegar(url) {
    window.history.pushState(null, '', url);
    window.dispatchEvent(new Event(EVENTO));
    window.scrollTo(0, 0);
}

// Llama a la función cada vez que cambia la página (con navegar o con los botones Atrás y Adelante
// del navegador). Devuelve la función que deja de escuchar.
export function alNavegar(funcion) {
    window.addEventListener(EVENTO, funcion);
    window.addEventListener('popstate', funcion);
    return () => {
        window.removeEventListener(EVENTO, funcion);
        window.removeEventListener('popstate', funcion);
    };
}

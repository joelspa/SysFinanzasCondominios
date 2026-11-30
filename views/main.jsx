import { useState, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { obtener, fijarCondominio } from './api';
import { RUTAS_ADMIN } from './opciones';
import { limpiarRuta, navegar, alNavegar } from './ruta';
import Menu from './components/Menu';
import Guia from './components/Guia';
import Login from './pages/Login';
import ErrorInicio from './pages/ErrorInicio';
import CentroAyuda from './pages/CentroAyuda';
import Inicio from './pages/Inicio';
import Departamentos from './pages/Departamentos';
import FichaDepartamento from './pages/FichaDepartamento';
import CertificadoNoAdeudo from './pages/CertificadoNoAdeudo';
import Propietarios from './pages/Propietarios';
import Cargos from './pages/Cargos';
import CuotasExtraordinarias from './pages/CuotasExtraordinarias';
import NuevaCuota from './pages/NuevaCuota';
import CuotaDetalle from './pages/CuotaDetalle';
import PlanesPago from './pages/PlanesPago';
import ConvenioPlan from './pages/ConvenioPlan';
import Ingresos from './pages/Ingresos';
import Comprobante from './pages/Comprobante';
import Egresos from './pages/Egresos';
import ComprobanteEgreso from './pages/ComprobanteEgreso';
import Caja from './pages/Caja';
import ReporteMensual from './pages/ReporteMensual';
import AvisosCobranza from './pages/AvisosCobranza';
import Configuracion from './pages/Configuracion';
import Usuarios from './pages/Usuarios';
import ResumenEjecutivo from './pages/ResumenEjecutivo';
import RendimientoNegocio from './pages/RendimientoNegocio';

// Express entrega esta misma app en cada ruta (routers/indexRouter.js); aquí se elige qué página mostrar
const paginas = {
    '/': Inicio,
    '/resumen': ResumenEjecutivo,
    '/negocio': RendimientoNegocio,
    '/ayuda': CentroAyuda,
    '/departamento': Departamentos,
    '/departamento/ficha': FichaDepartamento,
    '/departamento/certificado': CertificadoNoAdeudo,
    '/propietario': Propietarios,
    '/cargo': Cargos,
    '/cargo/avisos': AvisosCobranza,
    '/cuota': CuotasExtraordinarias,
    '/cuota/nueva': NuevaCuota,
    '/cuota/detalle': CuotaDetalle,
    '/plan-pago': PlanesPago,
    '/plan-pago/convenio': ConvenioPlan,
    '/reporte': ReporteMensual,
    '/ingreso': Ingresos,
    '/ingreso/comprobante': Comprobante,
    '/egreso': Egresos,
    '/egreso/comprobante': ComprobanteEgreso,
    '/caja': Caja,
    '/configuracion': Configuracion,
    '/usuario': Usuarios
};

const raiz = createRoot(document.getElementById('root'));

// Enlaces que se abren sin recargar: los de la misma aplicación hacia una de sus páginas, con clic normal
// (Ctrl, Shift o la rueda del ratón siguen abriendo una pestaña nueva como siempre)
function destinoInterno(e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
        return null;
    }
    let enlace = e.target.closest('a[href]');
    if (!enlace || (enlace.target && enlace.target !== '_self') || enlace.hasAttribute('download')) {
        return null;
    }
    let url = new URL(enlace.href);
    if (url.origin !== window.location.origin || !paginas[limpiarRuta(url.pathname)]) {
        return null;
    }
    // Si solo cambia lo que va después de # (las pestañas de Configuración), lo maneja el navegador
    if (url.pathname === window.location.pathname && url.search === window.location.search && url.hash) {
        return null;
    }
    return url.pathname + url.search + url.hash;
}

// La aplicación con la sesión abierta. Al cambiar de página solo se reemplaza el contenido principal
// (con una aparición suave, ver .app-principal en Site.css): el menú queda en su lugar, sin parpadeos.
//   usuario: { nombre, correo, rol, condominios: los que puede usar, id_condominio: en el que está trabajando }
function Aplicacion({ usuario }) {
    // Cada visita a una página la monta de nuevo (aunque sea la misma): carga sus datos y lee la dirección
    const [visita, setVisita] = useState(0);

    useEffect(() => {
        function clic(e) {
            let destino = destinoInterno(e);
            if (destino) {
                e.preventDefault();
                navegar(destino);
            }
        }
        document.addEventListener('click', clic);
        let dejarDeEscuchar = alNavegar(() => setVisita((v) => v + 1));
        return () => {
            document.removeEventListener('click', clic);
            dejarDeEscuchar();
        };
    }, []);

    let ruta = limpiarRuta(window.location.pathname);
    let permitida = usuario.rol === 'admin' || !RUTAS_ADMIN.includes(ruta);
    // Una dirección desconocida o sin permiso muestra el panel principal (y su menú y su guía)
    let mostrada = permitida && paginas[ruta] ? ruta : '/';
    let Pagina = paginas[mostrada];

    return (
        <div className="app">
            <Menu ruta={mostrada} usuario={usuario} />
            <main className="app-principal" key={"pagina-" + visita}>
                <Pagina usuario={usuario} />
            </main>
            <Guia key={"guia-" + visita} ruta={mostrada} usuario={usuario} />
        </div>
    );
}

// Antes de dibujar se pregunta al servidor quién ingresó. Sin sesión solo se muestra la pantalla de ingreso
// (api.js ya llevó el navegador a /login si estaba en otra página). Si el servidor falló por otro motivo
// (por ejemplo, la base de datos no responde), se muestra el error con un botón para reintentar.
async function iniciar() {
    let sesion = await obtener('/api/sesion/obtenerSesion');
    if (sesion.SinSesion) {
        raiz.render(<Login />);
        return;
    }
    if (!sesion.Success) {
        raiz.render(<ErrorInicio mensaje={sesion.Mensaje} />);
        return;
    }
    if (limpiarRuta(window.location.pathname) === '/login') {
        window.location.replace('/');
        return;
    }
    // Las escrituras de esta pestaña van con este condominio (cambiarlo recarga la página)
    fijarCondominio(sesion.Data.id_condominio);
    raiz.render(<Aplicacion usuario={sesion.Data} />);
}

iniciar();

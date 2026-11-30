import { useState } from 'react';
import Icono from './Icono';
import Alerta from './Alerta';
import Opciones from './Opciones';
import IrADepartamento from './IrADepartamento';
import ModalContrasena from '../secciones/ModalContrasena';
import { enviar } from '../api';
import { fechaLarga, iniciales } from '../formato';
import { RUTAS_ADMIN, textoRol } from '../opciones';
import { tieneGuia } from '../guias';
import { abrirGuia } from './Guia';
import { recordado, recordar } from '../recordar';

//   tambien: otras secciones que se marcan en esta opción (Cuentas por cobrar reúne en pestañas los cargos,
//            las cuotas extraordinarias y los planes de pago: views/secciones/PestanasCobro.jsx)
const grupos = [
    {
        titulo: 'General', opciones: [
            { ruta: '/', texto: 'Panel principal', icono: 'inicio' },
            { ruta: '/resumen', texto: 'Resumen ejecutivo', icono: 'grafico' },
            { ruta: '/negocio', texto: 'Ingresos y gastos', icono: 'balanza' }
        ]
    },
    {
        // En el orden del trabajo de cada mes: emitir lo que se cobra, cobrar, gastar, depositar y rendir cuentas
        titulo: 'Finanzas', opciones: [
            { ruta: '/cargo', texto: 'Cuentas por cobrar', icono: 'cargos', tambien: ['/cuota', '/plan-pago'] },
            { ruta: '/ingreso', texto: 'Ingresos', icono: 'ingresos' },
            { ruta: '/egreso', texto: 'Gastos', icono: 'gastos' },
            { ruta: '/caja', texto: 'Caja y banco', icono: 'caja' },
            { ruta: '/reporte', texto: 'Reporte mensual', icono: 'ficha' }
        ]
    },
    {
        titulo: 'Administración', opciones: [
            { ruta: '/departamento', texto: 'Departamentos', icono: 'departamentos' },
            { ruta: '/propietario', texto: 'Propietarios', icono: 'residentes' }
        ]
    },
    {
        titulo: 'Sistema', opciones: [
            { ruta: '/configuracion', texto: 'Configuración', icono: 'ajustes' },
            { ruta: '/usuario', texto: 'Usuarios', icono: 'usuarios' }
        ]
    }
];

// Páginas de detalle y secciones dentro de otra opción: se marcan dentro de su opción del menú
const subpaginas = {
    '/departamento/ficha': 'Ficha del departamento',
    '/departamento/certificado': 'Certificado de no adeudo',
    '/ingreso/comprobante': 'Recibo',
    '/cargo/avisos': 'Avisos de cobranza',
    '/cuota': 'Cuotas extraordinarias',
    '/cuota/nueva': 'Nueva cuota',
    '/cuota/detalle': 'Detalle de la cuota',
    '/plan-pago': 'Planes de pago',
    '/plan-pago/convenio': 'Convenio de pago',
    '/egreso/comprobante': 'Comprobante'
};

// Páginas de un registro de un condominio (una ficha, un recibo...): al cambiar de condominio se vuelve al listado
const DE_UN_REGISTRO = ['/departamento/ficha', '/departamento/certificado', '/ingreso/comprobante', '/cuota/detalle',
    '/plan-pago/convenio', '/egreso/comprobante'];

const dentroDe = (ruta, base) => ruta === base || (base !== '/' && ruta.startsWith(base + '/'));

function perteneceA(ruta, opcion) {
    return dentroDe(ruta, opcion.ruta) || (opcion.tambien || []).some((base) => dentroDe(ruta, base));
}

// Grupos del menú que puede ver el usuario: las páginas de RUTAS_ADMIN son solo del administrador
function gruposPara(usuario) {
    return grupos
        .map((grupo) => ({
            ...grupo, opciones: grupo.opciones.filter((o) => usuario.rol === 'admin' || !RUTAS_ADMIN.includes(o.ruta))
        }))
        .filter((grupo) => grupo.opciones.length > 0);
}

// Menú lateral y barra superior (en celular el menú se abre con el botón de la barra)
//   usuario: quien tiene la sesión abierta { nombre, correo, rol, condominios, id_condominio }
export default function Menu({ ruta, usuario }) {
    const [abierto, setAbierto] = useState(false);
    const [cambiandoContrasena, setCambiandoContrasena] = useState(false);
    const [mensaje, setMensaje] = useState(null);
    const [, setGuiasVistas] = useState(0);   // al abrir una guía se vuelve a dibujar el botón (sin su punto)

    const visibles = gruposPara(usuario);
    let actual = visibles.flatMap((grupo) => grupo.opciones).find((opcion) => perteneceA(ruta, opcion));
    let nombre = usuario.condominios.find((c) => c.id_condominio === usuario.id_condominio).nombre;

    // Cambia el condominio en el que se trabaja y vuelve a cargar la página con sus datos.
    // Una ficha o un comprobante pertenecen a un condominio: desde ahí se vuelve al listado de su sección.
    async function cambiarCondominio(e) {
        let resultado = await enviar('/api/condominio/seleccionarCondominio', { id_condominio: Number(e.target.value) });
        if (!resultado.Success) {
            setMensaje({ tipo: 'danger', texto: resultado.Mensaje });
            return;
        }
        window.location.href = DE_UN_REGISTRO.includes(ruta) ? ruta.slice(0, ruta.lastIndexOf('/')) : window.location.pathname;
    }

    // La guía se abre sola solo en el panel principal. En las demás pantallas, mientras el usuario no vio
    // su guía, el botón lleva un punto para que la encuentre.
    const vistaGuia = 'guia:' + ruta;
    const guiaNueva = tieneGuia(ruta) && ruta !== '/' && !recordado(usuario.id_usuario, vistaGuia);

    function verGuia() {
        recordar(usuario.id_usuario, vistaGuia);
        setGuiasVistas((n) => n + 1);
        abrirGuia();
    }

    async function cerrarSesion() {
        await enviar('/api/sesion/cerrarSesion', {});
        window.location.href = '/login';
    }

    function contrasenaCambiada() {
        setCambiandoContrasena(false);
        setMensaje({ tipo: 'success', texto: 'Su contraseña se cambió correctamente' });
    }

    return (
        <>
            <aside className={'menu-lateral' + (abierto ? ' abierto' : '')}>
                <a className="menu-marca" href="/" onClick={() => setAbierto(false)}>
                    <span className="menu-logo"><Icono nombre="departamentos" tamano={20} /></span>
                    <span>
                        <strong>{nombre}</strong>
                        <small>Finanzas y administración</small>
                    </span>
                </a>
                {usuario.condominios.length > 1 && (
                    <div className="menu-condominio" data-guia="selector-condominio">
                        <label htmlFor="condominio-activo">Trabajando en</label>
                        <select id="condominio-activo" className="form-select form-select-sm"
                            value={usuario.id_condominio} onChange={cambiarCondominio}>
                            <Opciones lista={usuario.condominios} valor="id_condominio" texto="nombre" />
                        </select>
                    </div>
                )}
                {/* En el celular, elegir una página cierra el menú (la página cambia sin recargar) */}
                <nav className="menu-navegacion" data-guia="menu" onClick={() => setAbierto(false)}>
                    {visibles.map((grupo) => (
                        <div key={grupo.titulo}>
                            <div className="menu-grupo">{grupo.titulo}</div>
                            {grupo.opciones.map((opcion) => (
                                <a key={opcion.ruta} href={opcion.ruta}
                                    className={'menu-enlace' + (perteneceA(ruta, opcion) ? ' activo' : '')}>
                                    <Icono nombre={opcion.icono} />
                                    {opcion.texto}
                                </a>
                            ))}
                        </div>
                    ))}
                </nav>
                <div className="menu-usuario">
                    <span className="avatar">{iniciales(usuario.nombre)}</span>
                    <span className="menu-usuario-datos" title={usuario.correo}>
                        <strong>{usuario.nombre}</strong>
                        <small>{textoRol(usuario.rol)}</small>
                    </span>
                    <button type="button" className="boton-icono" title="Cambiar mi contraseña" aria-label="Cambiar mi contraseña"
                        onClick={() => setCambiandoContrasena(true)}>
                        <Icono nombre="llave" tamano={17} />
                    </button>
                    <button type="button" className="boton-icono" title="Cerrar sesión" aria-label="Cerrar sesión" onClick={cerrarSesion}>
                        <Icono nombre="salir" tamano={17} />
                    </button>
                </div>
            </aside>
            <div className={'menu-fondo' + (abierto ? ' visible' : '')} onClick={() => setAbierto(false)}></div>

            <header className="barra-superior">
                <button type="button" className="boton-menu" aria-label="Abrir menú" onClick={() => setAbierto(true)}>
                    <Icono nombre="menu" tamano={22} />
                </button>
                <div className="barra-ruta">
                    {nombre} <span className="mx-1">/</span>
                    {subpaginas[ruta] && actual ? (
                        <><a href={actual.ruta}>{actual.texto}</a> <span className="mx-1">/</span> <strong>{subpaginas[ruta]}</strong></>
                    ) : (
                        <strong>{actual ? actual.texto : (ruta === '/ayuda' ? 'Ayuda' : 'Panel principal')}</strong>
                    )}
                </div>
                <div className="barra-rapida ms-auto">
                    <IrADepartamento />
                    {tieneGuia(ruta) && (
                        <button type="button" className={'boton-guia' + (guiaNueva ? ' nueva' : '')} data-guia="boton-guia" onClick={verGuia}
                            aria-label="Guía de esta pantalla"
                            title={guiaNueva ? 'Esta pantalla tiene una guía que todavía no vio' : 'Guía de esta pantalla'}>
                            <Icono nombre="info" tamano={18} />
                        </button>
                    )}
                    <a className={'boton-guia' + (ruta === '/ayuda' ? ' activo' : '')} href="/ayuda" data-guia="boton-ayuda"
                        aria-label="Ayuda y glosario" title="Ayuda y glosario">
                        <Icono nombre="ayuda" tamano={18} />
                    </a>
                    {ruta !== '/ingreso' && (
                        <a className="btn btn-primary btn-sm boton-cobrar" href="/ingreso?nuevo=1">
                            <Icono nombre="mas" tamano={15} /> Registrar pago
                        </a>
                    )}
                </div>
                <div className="barra-fecha">
                    <Icono nombre="calendario" tamano={16} />
                    {fechaLarga()}
                </div>
            </header>

            <Alerta mensaje={mensaje} onCerrar={() => setMensaje(null)} />
            {cambiandoContrasena && (
                <ModalContrasena onCerrar={() => setCambiandoContrasena(false)} onCambiada={contrasenaCambiada} />
            )}
        </>
    );
}

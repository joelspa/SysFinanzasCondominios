import { useState, useEffect } from 'react';
import useCrud from '../hooks/useCrud';
import { parametro, navegar } from '../ruta';
import { coincide, dinero, cantidad } from '../formato';
import { porcentaje } from '../logica/cuotas';
import Encabezado from '../components/Encabezado';
import Alerta from '../components/Alerta';
import Resumen from '../components/Resumen';
import Pestanas from '../components/Pestanas';
import Buscador from '../components/Buscador';
import Cargando from '../components/Cargando';
import Icono from '../components/Icono';
import Modal from '../components/Modal';
import Nota from '../components/Nota';
import ModalAnular from '../secciones/ModalAnular';
import TarjetaCuota from '../secciones/TarjetaCuota';

// Cuotas extraordinarias del condominio en tarjetas, con su avance de cobro.
//   usuario: cerrar y anular son solo del administrador
export default function CuotasExtraordinarias({ usuario }) {
    const crud = useCrud({
        rutas: { obtener: '/api/cuota/obtenerCuotas' },
        id: 'id_cuota_extraordinaria', nombre: 'La cuota', inicial: { Cuotas: [], Departamentos: [] }
    });
    const [pestana, setPestana] = useState('en_curso');
    const [busqueda, setBusqueda] = useState('');
    const [aCerrar, setACerrar] = useState(null);
    const [aAnular, setAAnular] = useState(null);
    const [emitida] = useState(parametro('emitida'));
    const esAdmin = usuario.rol === 'admin';
    const cuotas = crud.datos.Cuotas;

    // Al volver de emitir una cuota se avisa y se resalta su tarjeta
    useEffect(() => {
        if (emitida) {
            crud.avisar('success', 'La cuota N.º ' + emitida + ' se emitió: se creó un cargo para cada departamento elegido',
                { texto: 'Ver el detalle', href: '/cuota/detalle?id=' + emitida });
            window.history.replaceState(null, '', '/cuota');
        }
    }, []);

    async function cerrar() {
        let error = await crud.ejecutar('/api/cuota/cerrarCuota', { id_cuota_extraordinaria: aCerrar.id_cuota_extraordinaria },
            'La cuota «' + aCerrar.motivo + '» se cerró');
        if (error) {
            return error;
        }
        setACerrar(null);
    }

    async function anular(motivo) {
        let error = await crud.ejecutar('/api/cuota/anularCuota', { id_cuota_extraordinaria: aAnular.id_cuota_extraordinaria, motivo },
            'La cuota «' + aAnular.motivo + '» se anuló');
        if (error) {
            return error;
        }
        setAAnular(null);
    }

    const enCurso = cuotas.filter((c) => c.estado === 'en_curso');
    const meta = enCurso.reduce((a, c) => a + Number(c.emitido), 0);
    const cobrado = enCurso.reduce((a, c) => a + Number(c.cobrado), 0);
    const faltante = enCurso.reduce((a, c) => a + Number(c.faltante), 0);
    const contar = (estado) => cuotas.filter((c) => c.estado === estado).length;
    const visibles = cuotas.filter((c) => (pestana === 'todas' || c.estado === pestana) && coincide(busqueda, c.motivo, c.descripcion));

    return (
        <>
            <Encabezado titulo="Cuotas extraordinarias"
                descripcion="Cobros puntuales a los propietarios para reparaciones, mejoras u otras necesidades de la comunidad."
                textoBoton="Nueva cuota extraordinaria" onAdicionar={() => navegar('/cuota/nueva')} />
            <Alerta mensaje={crud.mensaje} onCerrar={crud.cerrarMensaje} />

            {crud.cargando ? <Cargando texto="Cargando las cuotas..." /> : (
                <>
                    <Resumen items={[
                        { etiqueta: 'Cuotas en curso', valor: enCurso.length, detalle: cuotas.length + ' en total' },
                        { etiqueta: 'Meta de las cuotas en curso', valor: dinero(meta), ayuda: 'cuotaExtraordinaria' },
                        { etiqueta: 'Cobrado', valor: dinero(cobrado), detalle: porcentaje(cobrado, meta) + '% de la meta', tono: 'bueno' },
                        { etiqueta: 'Falta cobrar', valor: dinero(faltante), tono: faltante > 0 ? 'aviso' : undefined }
                    ]} />

                    <div className="cuotas-herramientas">
                        <Pestanas activa={pestana} onCambiar={setPestana} pestanas={[
                            { clave: 'en_curso', texto: 'En curso', contador: contar('en_curso') },
                            { clave: 'cerrada', texto: 'Cerradas', contador: contar('cerrada') },
                            { clave: 'anulada', texto: 'Anuladas', contador: contar('anulada') },
                            { clave: 'todas', texto: 'Todas', contador: cuotas.length }
                        ]} />
                        <Buscador valor={busqueda} onCambiar={setBusqueda} placeholder="Buscar por motivo" />
                    </div>

                    {visibles.length === 0 ? (
                        <section className="panel cuotas-vacio">
                            <span className="sin-datos-icono"><Icono nombre={cuotas.length === 0 ? 'cuota' : 'buscar'} tamano={22} /></span>
                            {cuotas.length === 0 ? (
                                <>
                                    <strong>Todavía no hay cuotas extraordinarias</strong>
                                    <span>Cuando la comunidad necesite reunir dinero para una reparación o una mejora, emita una cuota:
                                        el sistema reparte el monto entre los propietarios y crea sus cargos.</span>
                                    <button type="button" className="btn btn-primary btn-sm mt-2" onClick={() => navegar('/cuota/nueva')}>
                                        <Icono nombre="mas" tamano={14} /> Emitir la primera cuota
                                    </button>
                                </>
                            ) : (
                                <>
                                    <strong>No hay cuotas aquí</strong>
                                    <span>Ninguna cuota coincide con la pestaña o la búsqueda.</span>
                                </>
                            )}
                        </section>
                    ) : (
                        <div className="cuotas-grilla">
                            {visibles.map((cuota) => (
                                <TarjetaCuota key={cuota.id_cuota_extraordinaria} cuota={cuota} esAdmin={esAdmin}
                                    destacada={String(cuota.id_cuota_extraordinaria) === emitida}
                                    onCerrar={setACerrar} onAnular={setAAnular} />
                            ))}
                        </div>
                    )}
                </>
            )}

            {aCerrar && (
                <Modal titulo="Cerrar cuota" textoAceptar="Cerrar cuota" onCerrar={() => setACerrar(null)} onAceptar={cerrar}
                    descripcion="Todos sus cargos están pagados o cubiertos por un préstamo.">
                    <p>¿Cerrar la cuota <b>{aCerrar.motivo}</b>? Se recaudaron <b>{dinero(aCerrar.cobrado)}</b> de una meta
                        de {dinero(aCerrar.emitido)}.</p>
                    {Number(aCerrar.cubierto_prestamo) > 0 && (
                        <Nota tono="info">
                            {dinero(aCerrar.cubierto_prestamo)} se cubrieron con préstamos de la comunidad: esos préstamos siguen
                            su curso aunque la cuota esté cerrada.
                        </Nota>
                    )}
                </Modal>
            )}

            {aAnular && (
                <ModalAnular titulo="Anular cuota" placeholder="Ej. el monto aprobado en la asamblea era otro" onCerrar={() => setAAnular(null)}
                    onConfirmar={anular}
                    descripcion="Sus cargos quedan anulados (no se borran) y la cuota pasa al historial con el motivo.">
                    ¿Anular la cuota <b>{aAnular.motivo}</b> ({cantidad(aAnular.cargos, 'cargo', 'cargos')}, {dinero(aAnular.emitido)})?
                    Solo se puede si nadie la pagó todavía. Si un departamento tenía saldo a favor y se le aplicó a esta cuota,
                    lo recupera.
                </ModalAnular>
            )}
        </>
    );
}

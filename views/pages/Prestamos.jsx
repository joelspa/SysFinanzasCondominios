import { useState, useEffect, useRef } from 'react';
import useCrud from '../hooks/useCrud';
import { parametro } from '../ruta';
import { coincide, dinero, formatoFecha, hoy, sumar } from '../formato';
import Encabezado from '../components/Encabezado';
import Alerta from '../components/Alerta';
import Resumen from '../components/Resumen';
import Pestanas from '../components/Pestanas';
import PanelTabla from '../components/PanelTabla';
import Buscador from '../components/Buscador';
import SinDatos from '../components/SinDatos';
import Estado from '../components/Estado';
import BotonIcono from '../components/BotonIcono';
import BarraProgreso from '../components/BarraProgreso';
import Modal from '../components/Modal';
import Campo from '../components/Campo';
import Nota from '../components/Nota';
import Icono from '../components/Icono';
import ModalAnular from '../secciones/ModalAnular';
import ModalAprobarPrestamo from '../secciones/ModalAprobarPrestamo';

const textoCargo = (c) => c.departamento + ' · ' + c.propietario + ' — ' + (c.tipo === 'redistribucion' ? 'Redistribución' : 'Cuota')
    + ' «' + c.cuota + '» — debe ' + dinero(c.saldo);

// Préstamos de la comunidad: bandeja de solicitudes (aprobar / rechazar) y préstamos con su devolución.
//   usuario: aprobar y rechazar son solo del administrador; registrar una solicitud, también del tesorero
export default function Prestamos({ usuario }) {
    const crud = useCrud({
        rutas: { obtener: '/api/prestamo/obtenerPrestamos' },
        id: 'id_solicitud', nombre: 'La solicitud', inicial: { Solicitudes: [], Prestamos: [], Elegibles: [] }
    });
    const [pestana, setPestana] = useState('solicitudes');
    const [busqueda, setBusqueda] = useState('');
    const [solicitando, setSolicitando] = useState(null);   // formulario de nueva solicitud
    const [aAprobar, setAAprobar] = useState(null);
    const [aRechazar, setARechazar] = useState(null);
    const esAdmin = usuario.rol === 'admin';
    const { Solicitudes: solicitudes, Prestamos: prestamos, Elegibles: elegibles } = crud.datos;

    function nuevaSolicitud(idCargo) {
        if (elegibles.length === 0) {
            crud.avisar('warning', 'No hay cargos de cuotas extraordinarias pendientes por los que se pueda pedir un préstamo');
            return;
        }
        let cargo = elegibles.find((c) => c.id_cargo == idCargo) || elegibles[0];
        setSolicitando({ id_cargo: cargo.id_cargo, motivo: '', fecha_solicitud: hoy(), error: '' });
    }

    // Desde Cuentas por cobrar se llega con ?solicitar=ID_CARGO
    const desdeCargo = useRef(parametro('solicitar'));
    useEffect(() => {
        if (!crud.cargando && desdeCargo.current) {
            if (elegibles.some((c) => c.id_cargo == desdeCargo.current)) {
                nuevaSolicitud(desdeCargo.current);
            } else {
                crud.avisar('warning', 'Ese cargo no puede recibir un préstamo: ya tiene una solicitud abierta, no tiene saldo o su cuota no está en curso');
            }
            desdeCargo.current = null;
            window.history.replaceState(null, '', '/prestamo');
        }
    }, [crud.cargando]);

    async function registrar() {
        let error = await crud.ejecutar('/api/prestamo/solicitarPrestamo', solicitando,
            'La solicitud se registró. Queda pendiente de aprobación del administrador');
        if (error) {
            return error;
        }
        setSolicitando(null);
        setPestana('solicitudes');
    }

    async function aprobar(datos) {
        let error = await crud.ejecutar('/api/prestamo/aprobarSolicitud', datos,
            (data) => 'Préstamo N.º ' + data.id_prestamo + ' aplicado: se crearon ' + data.aportantes + ' cargos de redistribución y '
                + data.devoluciones + ' cuotas de devolución');
        if (error) {
            return error;
        }
        setAAprobar(null);
        setPestana('prestamos');
    }

    async function rechazar(motivo) {
        let error = await crud.ejecutar('/api/prestamo/rechazarSolicitud', { id_solicitud: aRechazar.id_solicitud, motivo }, 'La solicitud se rechazó');
        if (error) {
            return error;
        }
        setARechazar(null);
    }

    const pendientes = solicitudes.filter((s) => s.estado === 'pendiente');
    const activos = prestamos.filter((p) => p.estado === 'activo');
    const solicitudesFiltradas = solicitudes.filter((s) => coincide(busqueda, s.departamento, s.propietario, s.cuota, s.motivo));
    const prestamosFiltrados = prestamos.filter((p) => coincide(busqueda, p.departamento, p.deudor, p.cuota));
    const cargoElegido = solicitando ? elegibles.find((c) => c.id_cargo == solicitando.id_cargo) : null;

    return (
        <>
            <Encabezado titulo="Préstamos de la comunidad"
                descripcion="Si un propietario no puede pagar su parte de una cuota, la comunidad la cubre y él la devuelve en cuotas, sin intereses."
                textoBoton="Registrar solicitud" onAdicionar={() => nuevaSolicitud()} />
            <Alerta mensaje={crud.mensaje} onCerrar={crud.cerrarMensaje} />

            <Resumen items={[
                { etiqueta: 'Solicitudes pendientes', valor: pendientes.length, tono: pendientes.length > 0 ? 'aviso' : undefined,
                    detalle: esAdmin && pendientes.length > 0 ? 'Esperan su aprobación' : undefined },
                { etiqueta: 'Préstamos activos', valor: activos.length, detalle: prestamos.length + ' en total' },
                { etiqueta: 'Prestado (activos)', valor: dinero(sumar(activos)) },
                { etiqueta: 'Falta devolver', valor: dinero(sumar(activos, 'saldo')), ayuda: 'prestamoComunitario' }
            ]} />

            <Pestanas activa={pestana} onCambiar={setPestana} pestanas={[
                { clave: 'solicitudes', texto: 'Solicitudes', contador: pendientes.length },
                { clave: 'prestamos', texto: 'Préstamos', contador: prestamos.length }
            ]} />

            {pestana === 'solicitudes' && (
                <PanelTabla mostrados={solicitudesFiltradas.length} total={solicitudes.length}
                    herramientas={<Buscador valor={busqueda} onCambiar={setBusqueda} placeholder="Buscar por departamento, propietario o cuota" />}>
                    <thead>
                        <tr>
                            <th>Fecha</th>
                            <th>Propietario</th>
                            <th>Cargo que no puede pagar</th>
                            <th className="text-end">Debe</th>
                            <th>Motivo</th>
                            <th>Estado</th>
                            <th className="text-end columna-acciones">Acciones</th>
                        </tr>
                    </thead>
                    <tbody>
                        {solicitudesFiltradas.length === 0 && <SinDatos columnas={7} cargando={crud.cargando} filtrado={solicitudes.length > 0}
                            titulo="No hay solicitudes de préstamo"
                            texto="Cuando un propietario no pueda pagar su parte de una cuota extraordinaria, registre aquí su solicitud."
                            accion={{ texto: 'Registrar una solicitud', onClick: () => nuevaSolicitud() }} />}
                        {solicitudesFiltradas.map((s) => (
                            <tr key={s.id_solicitud} className={s.estado === 'pendiente' ? 'fila-pendiente' : ''}>
                                <td className="text-nowrap">{formatoFecha(s.fecha_solicitud)}<span className="secundario">por {s.registrada_por}</span></td>
                                <td><span className="etiqueta">{s.departamento}</span> {s.propietario}</td>
                                <td className="celda-concepto">
                                    {s.tipo_cargo === 'redistribucion' ? 'Redistribución de un préstamo' : 'Su parte de la cuota'}
                                    <span className="secundario">«{s.cuota}»</span>
                                </td>
                                <td className="text-end numero fw-semibold">{s.estado === 'pendiente' ? dinero(s.saldo) : '—'}</td>
                                <td className="celda-motivo">
                                    {s.motivo}
                                    {s.estado === 'rechazada' && <span className="secundario texto-deuda">Rechazada: {s.motivo_rechazo}</span>}
                                    {s.estado === 'aprobada' && <span className="secundario">Aprobada el {formatoFecha(s.fecha_resolucion)} por {s.resuelta_por}{s.numero_acta && ' · Acta ' + s.numero_acta}</span>}
                                </td>
                                <td><Estado valor={s.estado} /></td>
                                <td className="text-end text-nowrap columna-acciones">
                                    {s.estado === 'pendiente' && esAdmin && (
                                        <>
                                            <button type="button" className="btn btn-primary btn-sm me-1" onClick={() => setAAprobar(s)}>
                                                <Icono nombre="check" tamano={14} /> Revisar y aprobar
                                            </button>
                                            <BotonIcono icono="anular" titulo="Rechazar" peligro onClick={() => setARechazar(s)} />
                                        </>
                                    )}
                                    {s.estado === 'pendiente' && !esAdmin && <span className="text-body-tertiary small">Espera al administrador</span>}
                                    {s.id_prestamo && (
                                        <button type="button" className="btn btn-light btn-sm" onClick={() => { setPestana('prestamos'); setBusqueda(s.departamento); }}>
                                            Préstamo N.º {s.id_prestamo}
                                        </button>
                                    )}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </PanelTabla>
            )}

            {pestana === 'prestamos' && (
                <PanelTabla mostrados={prestamosFiltrados.length} total={prestamos.length}
                    herramientas={<Buscador valor={busqueda} onCambiar={setBusqueda} placeholder="Buscar por departamento, deudor o cuota" />}>
                    <thead>
                        <tr>
                            <th>Préstamo</th>
                            <th>Deudor</th>
                            <th className="text-end">Monto</th>
                            <th>Cómo se cubrió</th>
                            <th className="columna-progreso">Devuelto</th>
                            <th className="text-end">Falta devolver</th>
                            <th>Estado</th>
                        </tr>
                    </thead>
                    <tbody>
                        {prestamosFiltrados.length === 0 && <SinDatos columnas={7} cargando={crud.cargando} filtrado={prestamos.length > 0}
                            titulo="Todavía no hay préstamos" texto="Se crean al aprobar una solicitud." />}
                        {prestamosFiltrados.map((p) => (
                            <tr key={p.id_prestamo}>
                                <td className="text-nowrap">
                                    <span className="numero fw-semibold">N.º {p.id_prestamo}</span>
                                    <span className="secundario">{formatoFecha(p.fecha)}</span>
                                </td>
                                <td>
                                    <span className="etiqueta">{p.departamento}</span> {p.deudor}
                                    <span className="secundario">Cuota «{p.cuota}»</span>
                                </td>
                                <td className="text-end numero fw-semibold">{dinero(p.monto)}</td>
                                <td className="small">
                                    {Number(p.monto_aportes) > 0 && <span className="d-block">{dinero(p.monto_aportes)} de aportes voluntarios</span>}
                                    {Number(p.monto_redistribuido) > 0 && <span className="d-block">{dinero(p.monto_redistribuido)} entre {p.aportantes} propietarios</span>}
                                </td>
                                <td className="columna-progreso">
                                    <BarraProgreso valor={Number(p.devuelto)} total={Number(p.monto)} />
                                    <span className="secundario numero">{dinero(p.devuelto)} · {p.cuotas_pagadas} de {p.cuotas_devolucion} cuotas</span>
                                </td>
                                <td className={'text-end numero fw-semibold' + (Number(p.saldo) > 0 ? ' texto-deuda' : '')}>{dinero(p.saldo)}</td>
                                <td><Estado valor={p.estado === 'activo' ? 'en_curso' : 'pagado'} texto={p.estado === 'activo' ? 'Activo' : 'Pagado'} /></td>
                            </tr>
                        ))}
                    </tbody>
                </PanelTabla>
            )}

            {solicitando && (
                <Modal titulo="Registrar solicitud de préstamo" textoAceptar="Registrar solicitud" onCerrar={() => setSolicitando(null)} onAceptar={registrar}
                    deshabilitado={solicitando.motivo.trim() === ''}
                    descripcion="Queda pendiente: después el administrador la verifica y la aprueba o la rechaza.">
                    <div className="row g-3">
                        <Campo etiqueta="Cargo que no puede pagar" requerido>
                            <select className="form-select" value={solicitando.id_cargo} onChange={(e) => setSolicitando({ ...solicitando, id_cargo: e.target.value })}>
                                {elegibles.map((c) => <option key={c.id_cargo} value={c.id_cargo}>{textoCargo(c)}</option>)}
                            </select>
                        </Campo>
                        {cargoElegido && (
                            <div className="col-12">
                                <div className="solicitud-resumen">
                                    <div><span>Monto del cargo</span><strong className="numero">{dinero(cargoElegido.monto)}</strong></div>
                                    <div><span>Ya pagó</span><strong className="numero">{dinero(cargoElegido.pagado)}</strong></div>
                                    <div><span>El préstamo cubriría</span><strong className="numero texto-deuda">{dinero(cargoElegido.saldo)}</strong></div>
                                </div>
                            </div>
                        )}
                        <Campo etiqueta="Motivo" requerido ancho="col-md-8">
                            <textarea className="form-control" rows="2" maxLength="300" autoFocus placeholder="Ej. Perdió su empleo y no puede pagar este mes"
                                value={solicitando.motivo} onChange={(e) => setSolicitando({ ...solicitando, motivo: e.target.value })} />
                        </Campo>
                        <Campo etiqueta="Fecha de la solicitud" requerido ancho="col-md-4">
                            <input type="date" className="form-control" max={hoy()} value={solicitando.fecha_solicitud}
                                onChange={(e) => setSolicitando({ ...solicitando, fecha_solicitud: e.target.value })} />
                        </Campo>
                        <div className="col-12">
                            <Nota tono="info">
                                Si se aprueba, el cargo queda cubierto por la comunidad: primero con los aportes voluntarios de la cuota y el resto
                                repartido entre los demás propietarios. El propietario lo devuelve en cuotas, sin intereses.
                            </Nota>
                        </div>
                    </div>
                </Modal>
            )}

            {aAprobar && <ModalAprobarPrestamo solicitud={aAprobar} onCerrar={() => setAAprobar(null)} onAprobar={aprobar} />}

            {aRechazar && (
                <ModalAnular titulo="Rechazar solicitud" etiqueta="Motivo del rechazo" placeholder="Ej. La asamblea no aprobó el préstamo"
                    descripcion="La solicitud queda en el historial como rechazada, con su motivo. Se puede registrar otra más adelante."
                    onCerrar={() => setARechazar(null)} onConfirmar={rechazar}>
                    Solicitud de <b>{aRechazar.propietario}</b> ({aRechazar.departamento}) por {dinero(aRechazar.saldo)} de la cuota «{aRechazar.cuota}».
                </ModalAnular>
            )}
        </>
    );
}

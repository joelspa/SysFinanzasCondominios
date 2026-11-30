import { useState, useEffect, useRef } from 'react';
import useCrud from '../hooks/useCrud';
import { parametro } from '../ruta';
import { coincide, dinero, formatoFecha, hoy, sumar, cantidad } from '../formato';
import { enlaceFicha } from '../logica/departamentos';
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
import ModalAprobarPlan from '../secciones/ModalAprobarPlan';
import ModalCerrarPlan, { puedeAnular, puedeDarIncumplido } from '../secciones/ModalCerrarPlan';
import PestanasCobro from '../secciones/PestanasCobro';

const textoDepartamento = (d) => d.numero + ' · ' + d.propietario + ' — debe ' + dinero(d.deuda_vencida) + ' vencido';

// Estado de un plan para la tabla: pagado, anulado, incumplido o, si está activo, atrasado (tiene cuotas
// vencidas sin pagar) o al día
function estadoPlan(plan) {
    if (plan.estado !== 'activo') {
        return { valor: plan.estado };
    }
    return plan.cuotas_vencidas > 0 ? { valor: 'vencido', texto: 'Atrasado' } : { valor: 'en_curso', texto: 'Al día' };
}

// Planes de pago (pestaña de Cuentas por cobrar): bandeja de solicitudes (aprobar / rechazar) y planes con lo
// que lleva pagado, su convenio imprimible y, para el administrador, anularlo o darlo por incumplido.
//   usuario: aprobar, rechazar y cerrar planes son solo del administrador; registrar una solicitud, también del tesorero
export default function PlanesPago({ usuario }) {
    const crud = useCrud({
        rutas: { obtener: '/api/plan-pago/obtenerPlanes' },
        id: 'id_solicitud', nombre: 'La solicitud', inicial: { Solicitudes: [], Planes: [], Elegibles: [] }
    });
    const [pestana, setPestana] = useState('solicitudes');
    const [busqueda, setBusqueda] = useState('');
    const [solicitando, setSolicitando] = useState(null);   // formulario de nueva solicitud
    const [aAprobar, setAAprobar] = useState(null);
    const [aRechazar, setARechazar] = useState(null);
    const [aCerrar, setACerrar] = useState(null);       // { plan, tipo: 'anulado' | 'incumplido' }
    const esAdmin = usuario.rol === 'admin';
    const { Solicitudes: solicitudes, Planes: planes, Elegibles: elegibles } = crud.datos;

    function nuevaSolicitud(idDepartamento) {
        if (elegibles.length === 0) {
            crud.avisar('warning', 'Ningún departamento puede pedir un plan de pagos: hace falta tener deuda vencida, sin otro plan activo ni una solicitud pendiente');
            return;
        }
        let departamento = elegibles.find((d) => d.id_departamento == idDepartamento) || elegibles[0];
        setSolicitando({ id_departamento: departamento.id_departamento, motivo: '', fecha_solicitud: hoy() });
    }

    // Desde Cuentas por cobrar o la ficha del departamento se llega con ?departamento=ID
    const desdeDepartamento = useRef(parametro('departamento'));
    useEffect(() => {
        if (!crud.cargando && desdeDepartamento.current) {
            if (elegibles.some((d) => d.id_departamento == desdeDepartamento.current)) {
                nuevaSolicitud(desdeDepartamento.current);
            } else {
                crud.avisar('warning', 'Ese departamento no puede pedir un plan de pagos: no tiene deuda vencida, ya tiene un plan activo o una solicitud pendiente');
            }
            desdeDepartamento.current = null;
            window.history.replaceState(null, '', '/plan-pago');
        }
    }, [crud.cargando]);

    async function registrar() {
        let error = await crud.ejecutar('/api/plan-pago/solicitarPlan', solicitando,
            'La solicitud se registró. Queda pendiente de aprobación del administrador');
        if (error) {
            return error;
        }
        setSolicitando(null);
        setPestana('solicitudes');
    }

    async function aprobar(datos) {
        let error = await crud.ejecutar('/api/plan-pago/aprobarSolicitud', datos,
            (data) => 'Plan de pagos N.º ' + data.id_plan_pago + ' aprobado: se crearon ' + cantidad(data.cuotas, 'cuota', 'cuotas'));
        if (error) {
            return error;
        }
        setAAprobar(null);
        setPestana('planes');
    }

    async function rechazar(motivo) {
        let error = await crud.ejecutar('/api/plan-pago/rechazarSolicitud', { id_solicitud: aRechazar.id_solicitud, motivo }, 'La solicitud se rechazó');
        if (error) {
            return error;
        }
        setARechazar(null);
    }

    function cerrado(texto) {
        setACerrar(null);
        crud.avisar('success', texto);
        crud.recargar();
    }

    const pendientes = solicitudes.filter((s) => s.estado === 'pendiente');
    const activos = planes.filter((p) => p.estado === 'activo');
    const atrasados = activos.filter((p) => p.cuotas_vencidas > 0);
    const solicitudesFiltradas = solicitudes.filter((s) => coincide(busqueda, s.departamento, s.propietario, s.motivo));
    const planesFiltrados = planes.filter((p) => coincide(busqueda, p.departamento, p.propietario));
    const elegido = solicitando ? elegibles.find((d) => d.id_departamento == solicitando.id_departamento) : null;
    // Solo si los datos llegaron: si fallaron, la lista vacía no quiere decir que nadie pueda pedir un plan
    const nadiePuedePedir = !crud.cargando && !crud.errorDatos && elegibles.length === 0;
    const MOTIVO_SIN_ELEGIBLES = 'Ningún departamento puede pedir un plan: hace falta deuda vencida, sin otro plan activo ni solicitud pendiente.';

    return (
        <>
            <Encabezado titulo="Cuentas por cobrar" descripcion="La deuda vencida en cuotas mensuales, sin intereses."
                textoBoton="Registrar solicitud" onAdicionar={() => nuevaSolicitud()} deshabilitado={nadiePuedePedir} motivo={MOTIVO_SIN_ELEGIBLES} />
            <PestanasCobro activa="/plan-pago" />
            <Alerta mensaje={crud.mensaje} onCerrar={crud.cerrarMensaje} />
            {nadiePuedePedir && <div className="mb-3"><Nota tono="info">{MOTIVO_SIN_ELEGIBLES}</Nota></div>}

            <Resumen items={[
                { etiqueta: 'Solicitudes pendientes', valor: pendientes.length, tono: pendientes.length > 0 ? 'aviso' : undefined,
                    detalle: esAdmin && pendientes.length > 0 ? 'Esperan su aprobación' : undefined },
                { etiqueta: 'Planes activos', valor: activos.length, detalle: planes.length + ' en total' },
                { etiqueta: 'Falta cobrar en planes', valor: dinero(sumar(activos, 'saldo')), ayuda: 'planPago' },
                { etiqueta: 'Planes atrasados', valor: atrasados.length, tono: atrasados.length > 0 ? 'critico' : undefined,
                    detalle: atrasados.length > 0 ? 'Tienen cuotas vencidas' : 'Todos al día' }
            ]} />

            <Pestanas activa={pestana} onCambiar={setPestana} pestanas={[
                { clave: 'solicitudes', texto: 'Solicitudes', contador: pendientes.length },
                { clave: 'planes', texto: 'Planes', contador: planes.length }
            ]} />

            {pestana === 'solicitudes' && (
                <PanelTabla mostrados={solicitudesFiltradas.length} total={solicitudes.length}
                    herramientas={<Buscador valor={busqueda} onCambiar={setBusqueda} placeholder="Buscar por departamento o propietario" />}>
                    <thead>
                        <tr>
                            <th>Fecha</th>
                            <th>Propietario</th>
                            <th className="text-end">Deuda vencida</th>
                            <th>Motivo</th>
                            <th>Estado</th>
                            <th className="text-end columna-acciones">Acciones</th>
                        </tr>
                    </thead>
                    <tbody>
                        {solicitudesFiltradas.length === 0 && <SinDatos columnas={6} cargando={crud.cargando} filtrado={solicitudes.length > 0}
                            titulo="No hay solicitudes de plan de pagos"
                            texto="Cuando un propietario pida pagar su deuda vencida en cuotas, regístrelo aquí."
                            accion={nadiePuedePedir ? undefined : { texto: 'Registrar una solicitud', onClick: () => nuevaSolicitud() }} />}
                        {solicitudesFiltradas.map((s) => {
                            // Si pagó mientras esperaba, ya no hay deuda que pase al plan: solo queda rechazarla
                            let sinDeuda = s.estado === 'pendiente' && Number(s.deuda_actual) === 0;
                            return (
                                <tr key={s.id_solicitud} className={s.estado === 'pendiente' ? 'fila-pendiente' : ''}>
                                    <td className="text-nowrap">{formatoFecha(s.fecha_solicitud)}<span className="secundario">por {s.registrada_por}</span></td>
                                    <td><a className="etiqueta enlace-etiqueta" href={enlaceFicha(s.id_departamento)}>{s.departamento}</a> {s.propietario}</td>
                                    <td className="text-end numero fw-semibold">
                                        {sinDeuda ? <span className="sube">Ya no tiene deuda vencida</span> : dinero(s.estado === 'pendiente' ? s.deuda_actual : s.deuda)}
                                        {s.estado === 'pendiente' && Number(s.deuda_actual) !== Number(s.deuda) && (
                                            <span className="secundario">Al pedirlo: {dinero(s.deuda)}</span>
                                        )}
                                    </td>
                                    <td className="celda-motivo">
                                        {s.motivo}
                                        {s.estado === 'rechazada' && <span className="secundario texto-deuda">Rechazada: {s.motivo_rechazo}</span>}
                                        {s.estado === 'aprobada' && <span className="secundario">Aprobada el {formatoFecha(s.fecha_resolucion)} por {s.resuelta_por}{s.numero_acta && ' · Acta ' + s.numero_acta}</span>}
                                    </td>
                                    <td><Estado valor={s.estado} /></td>
                                    <td className="text-end text-nowrap columna-acciones">
                                        {s.estado === 'pendiente' && esAdmin && sinDeuda && (
                                            <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => setARechazar(s)}>Rechazar</button>
                                        )}
                                        {s.estado === 'pendiente' && esAdmin && !sinDeuda && (
                                            <>
                                                <button type="button" className="btn btn-primary btn-sm me-1" onClick={() => setAAprobar(s)}>
                                                    <Icono nombre="check" tamano={14} /> Revisar y aprobar
                                                </button>
                                                <BotonIcono icono="anular" titulo="Rechazar" peligro onClick={() => setARechazar(s)} />
                                            </>
                                        )}
                                        {s.estado === 'pendiente' && !esAdmin && <span className="text-body-tertiary small">Espera al administrador</span>}
                                        {s.id_plan_pago && (
                                            <button type="button" className="btn btn-light btn-sm" onClick={() => { setPestana('planes'); setBusqueda(s.departamento); }}>
                                                Plan N.º {s.id_plan_pago}
                                            </button>
                                        )}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </PanelTabla>
            )}

            {pestana === 'planes' && (
                <PanelTabla mostrados={planesFiltrados.length} total={planes.length}
                    herramientas={<Buscador valor={busqueda} onCambiar={setBusqueda} placeholder="Buscar por departamento o propietario" />}>
                    <thead>
                        <tr>
                            <th>Plan</th>
                            <th>Propietario</th>
                            <th className="text-end">Deuda</th>
                            <th className="text-end">Paga cada mes</th>
                            <th className="columna-progreso">Pagado</th>
                            <th className="text-end">Falta pagar</th>
                            <th>Estado</th>
                            <th className="text-end columna-acciones">Acciones</th>
                        </tr>
                    </thead>
                    <tbody>
                        {planesFiltrados.length === 0 && <SinDatos columnas={8} cargando={crud.cargando} filtrado={planes.length > 0}
                            titulo="Todavía no hay planes de pago" texto="Se crean al aprobar una solicitud." />}
                        {planesFiltrados.map((p) => {
                            let estado = estadoPlan(p);
                            return (
                                <tr key={p.id_plan_pago} className={p.estado === 'anulado' ? 'anulado' : ''}>
                                    <td className="text-nowrap">
                                        <span className="numero fw-semibold">N.º {p.id_plan_pago}</span>
                                        <span className="secundario">{formatoFecha(p.fecha_primera_cuota)} a {formatoFecha(p.fecha_ultima_cuota)}</span>
                                    </td>
                                    <td><a className="etiqueta enlace-etiqueta" href={enlaceFicha(p.id_departamento)}>{p.departamento}</a> {p.propietario}</td>
                                    <td className="text-end numero">{dinero(p.monto)}</td>
                                    <td className="text-end numero">
                                        <span className="fw-semibold">{dinero(Number(p.expensa) + Number(p.cuota_mensual))}</span>
                                        <span className="secundario">{dinero(p.expensa)} + {dinero(p.cuota_mensual)} del plan</span>
                                    </td>
                                    <td className="columna-progreso">
                                        <BarraProgreso valor={Number(p.pagado)} total={Number(p.monto)} />
                                        <span className="secundario numero">{dinero(p.pagado)} · {p.cuotas_pagadas} de {p.cuotas} cuotas</span>
                                    </td>
                                    <td className="text-end">
                                        <span className={'numero fw-semibold' + (Number(p.saldo) > 0 ? ' texto-deuda' : '')}>{dinero(p.saldo)}</span>
                                        {Number(p.devuelto) > 0 && <span className="secundario numero">{dinero(p.devuelto)} volvió a la deuda</span>}
                                    </td>
                                    <td className="celda-motivo">
                                        <Estado valor={estado.valor} texto={estado.texto} />
                                        {p.estado === 'activo' && p.cuotas_vencidas > 0 && (
                                            <span className="secundario texto-deuda">{cantidad(p.cuotas_vencidas, 'cuota vencida', 'cuotas vencidas')}</span>
                                        )}
                                        {p.motivo_cierre && (
                                            <span className="secundario">{p.motivo_cierre} · {formatoFecha(p.fecha_cierre)}{p.cerrado_por && ' por ' + p.cerrado_por}</span>
                                        )}
                                    </td>
                                    <td className="text-end text-nowrap columna-acciones">
                                        <a className="btn btn-light btn-sm" href={'/plan-pago/convenio?id=' + p.id_plan_pago}>
                                            <Icono nombre="imprimir" tamano={14} /> Convenio
                                        </a>
                                        {esAdmin && puedeDarIncumplido(p) && (
                                            <BotonIcono icono="alerta" titulo="Dar por incumplido" peligro onClick={() => setACerrar({ plan: p, tipo: 'incumplido' })} />
                                        )}
                                        {esAdmin && puedeAnular(p) && (
                                            <BotonIcono icono="anular" titulo="Anular plan" peligro onClick={() => setACerrar({ plan: p, tipo: 'anulado' })} />
                                        )}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </PanelTabla>
            )}

            {solicitando && (
                <Modal titulo="Registrar solicitud de plan de pagos" textoAceptar="Registrar solicitud" onCerrar={() => setSolicitando(null)} onAceptar={registrar}
                    deshabilitado={solicitando.motivo.trim() === ''}
                    descripcion="Queda pendiente hasta que el administrador la apruebe o la rechace.">
                    <div className="row g-3">
                        <Campo etiqueta="Departamento con deuda vencida" requerido>
                            <select className="form-select" value={solicitando.id_departamento}
                                onChange={(e) => setSolicitando({ ...solicitando, id_departamento: e.target.value })}>
                                {elegibles.map((d) => <option key={d.id_departamento} value={d.id_departamento}>{textoDepartamento(d)}</option>)}
                            </select>
                        </Campo>
                        {elegido && (
                            <div className="col-12">
                                <div className="solicitud-resumen">
                                    <div><span>Deuda vencida</span><strong className="numero texto-deuda">{dinero(elegido.deuda_vencida)}</strong></div>
                                    <div><span>Cargos atrasados</span><strong className="numero">{elegido.cargos_vencidos}</strong></div>
                                    <div><span>Su expensa mensual</span><strong className="numero">{dinero(elegido.cuota_mensual)}</strong></div>
                                </div>
                            </div>
                        )}
                        <Campo etiqueta="Motivo" requerido ancho="col-md-8">
                            <textarea className="form-control" rows="2" maxLength="300" autoFocus placeholder="Ej. Estuvo sin trabajo y no pudo pagar varios meses"
                                value={solicitando.motivo} onChange={(e) => setSolicitando({ ...solicitando, motivo: e.target.value })} />
                        </Campo>
                        <Campo etiqueta="Fecha de la solicitud" requerido ancho="col-md-4">
                            <input type="date" className="form-control" max={hoy()} value={solicitando.fecha_solicitud}
                                onChange={(e) => setSolicitando({ ...solicitando, fecha_solicitud: e.target.value })} />
                        </Campo>
                        <div className="col-12">
                            <Nota tono="info">Si se aprueba, su deuda vencida pasa al plan: cada mes paga su expensa más una cuota fija, sin intereses.</Nota>
                        </div>
                    </div>
                </Modal>
            )}

            {aAprobar && <ModalAprobarPlan solicitud={aAprobar} onCerrar={() => setAAprobar(null)} onAprobar={aprobar} />}

            {aRechazar && (
                <ModalAnular titulo="Rechazar solicitud" etiqueta="Motivo del rechazo" placeholder="Ej. La asamblea no aprobó el plan de pagos"
                    descripcion="Queda en el historial con su motivo. Se puede registrar otra más adelante."
                    onCerrar={() => setARechazar(null)} onConfirmar={rechazar}>
                    Solicitud de <b>{aRechazar.propietario}</b> ({aRechazar.departamento}){Number(aRechazar.deuda_actual) > 0
                        ? ' por una deuda vencida de ' + dinero(aRechazar.deuda_actual) : ', que ya no tiene deuda vencida'}.
                </ModalAnular>
            )}

            {aCerrar && <ModalCerrarPlan plan={aCerrar.plan} tipo={aCerrar.tipo} onCerrar={() => setACerrar(null)} onCerrado={cerrado} />}
        </>
    );
}

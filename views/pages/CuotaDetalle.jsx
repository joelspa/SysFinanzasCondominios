import { useState } from 'react';
import useDatos from '../hooks/useDatos';
import { enviar } from '../api';
import { parametro } from '../ruta';
import { dinero, formatoFecha, hoy, cantidad, sumar } from '../formato';
import { formaReparto, textoEstadoCuota, porcentaje, estaVencida } from '../logica/cuotas';
import { enlaceFicha, enlaceCobro } from '../logica/departamentos';
import Alerta from '../components/Alerta';
import Cargando from '../components/Cargando';
import Pestanas from '../components/Pestanas';
import Estado from '../components/Estado';
import Icono from '../components/Icono';
import Nota from '../components/Nota';
import Modal from '../components/Modal';
import BotonIcono from '../components/BotonIcono';
import BarraProgreso from '../components/BarraProgreso';
import ModalAnular from '../secciones/ModalAnular';
import { BarraCuota, LeyendaCuota } from '../secciones/TarjetaCuota';

const TIPOS = {
    cuota_extraordinaria: 'Su parte de la cuota',
    redistribucion: 'Aporte a un préstamo',
    devolucion_prestamo: 'Devolución de préstamo'
};

// Detalle de una cuota extraordinaria: avance, cargos por departamento, quién debe, préstamos (con lo que
// falta recuperar y quiénes aportaron) y aportes voluntarios.
//   usuario: cerrar y anular son solo del administrador
export default function CuotaDetalle({ usuario }) {
    const idCuota = parametro('id');
    const detalle = useDatos('/api/cuota/obtenerDetalle?id=' + idCuota, null);
    const [pestana, setPestana] = useState('departamentos');
    const [mensaje, setMensaje] = useState(null);
    const [cerrando, setCerrando] = useState(false);
    const [anulando, setAnulando] = useState(false);
    const esAdmin = usuario.rol === 'admin';

    if (!detalle.datos) {
        return <Cargando texto="Cargando la cuota..." error={detalle.error} />;
    }

    const { Cuota: cuota, Cargos: cargos, Prestamos: prestamos, Aportantes: aportantes, Aportes: aportes } = detalle.datos;
    const deCuota = cargos.filter((c) => c.tipo === 'cuota_extraordinaria');
    const conSaldo = cargos.filter((c) => Number(c.saldo) > 0);
    const activos = prestamos.filter((p) => p.estado === 'activo');
    const porRecuperar = sumar(activos, 'saldo');
    const pendientes = Number(cuota.cargos_pendientes);
    const avance = porcentaje(cuota.cobrado, cuota.emitido);

    async function ejecutar(ruta, datos, texto) {
        let resultado = await enviar(ruta, datos);
        if (!resultado.Success) {
            return resultado.Mensaje;
        }
        setMensaje({ tipo: 'success', texto });
        setCerrando(false);
        setAnulando(false);
        detalle.recargar();
        return null;
    }

    return (
        <>
            <a className="volver no-imprimir" href="/cuota"><Icono nombre="volver" tamano={16} /> Cuotas extraordinarias</a>
            <Alerta mensaje={mensaje} onCerrar={() => setMensaje(null)} />

            <section className="panel cuota-cabecera">
                <div className="flex-grow-1">
                    <div className="cuota-tarjeta-cabecera">
                        <Estado valor={cuota.estado} texto={textoEstadoCuota(cuota.estado)} />
                        <span className="etiqueta">{formaReparto(cuota.forma_reparto).texto}</span>
                        {estaVencida(cuota, hoy()) && <span className="estado estado-critico">Plazo vencido</span>}
                        <span className="cuota-numero ms-0">Cuota N.º {cuota.id_cuota_extraordinaria}</span>
                    </div>
                    <h1>{cuota.motivo}</h1>
                    {cuota.descripcion && <p className="cuota-descripcion-larga">{cuota.descripcion}</p>}
                    <p className="cuota-fechas">
                        <Icono nombre="calendario" tamano={14} />
                        Emitida el {formatoFecha(cuota.fecha_emision)} por {cuota.emitida_por} · Fecha límite {formatoFecha(cuota.fecha_limite)}
                        {cuota.estado === 'cerrada' && <> · Cerrada el {formatoFecha(cuota.fecha_cierre)} por {cuota.cerrada_por}</>}
                    </p>
                    {cuota.estado === 'anulada' && (
                        <Nota tono="critico" titulo={'Anulada el ' + formatoFecha(cuota.fecha_anulacion) + ' por ' + cuota.anulada_por}>{cuota.motivo_anulacion}</Nota>
                    )}
                </div>
                <div className="encabezado-acciones no-imprimir">
                    <button className="btn btn-light" onClick={() => window.print()}><Icono nombre="imprimir" tamano={16} /> Imprimir</button>
                    {cuota.estado !== 'anulada' && (
                        <a className="btn btn-light" href={'/cargo?cuota=' + cuota.id_cuota_extraordinaria}>Ver en Cuentas por cobrar</a>
                    )}
                    {esAdmin && cuota.estado === 'en_curso' && (
                        <>
                            <button className="btn btn-outline-primary" disabled={pendientes > 0} onClick={() => setCerrando(true)}
                                title={pendientes > 0 ? 'Se puede cerrar cuando no quedan cargos pendientes' : 'Cerrar la cuota'}>
                                <Icono nombre="check" tamano={16} /> Cerrar cuota
                            </button>
                            <button className="btn btn-outline-danger" onClick={() => setAnulando(true)}>
                                <Icono nombre="anular" tamano={16} /> Anular
                            </button>
                        </>
                    )}
                </div>
            </section>

            <section className="panel panel-cuerpo cuota-avance">
                <div className="cuota-avance-cifras">
                    <div><span>Meta</span><strong className="numero">{dinero(cuota.emitido)}</strong><small>{cantidad(Number(cuota.cargos), 'departamento', 'departamentos')}</small></div>
                    <div><span>Cobrado</span><strong className="numero sube">{dinero(cuota.cobrado)}</strong><small>{avance}% de la meta</small></div>
                    <div><span>Cubierto por préstamo</span><strong className="numero texto-serie">{dinero(cuota.cubierto_prestamo)}</strong>
                        <small>{cantidad(prestamos.length, 'préstamo', 'préstamos')}</small></div>
                    <div><span>Falta cobrar</span><strong className={'numero' + (Number(cuota.faltante) > 0 ? ' texto-deuda' : '')}>{dinero(cuota.faltante)}</strong>
                        <small>{pendientes === 0 ? 'Nadie debe' : cantidad(pendientes, 'cargo pendiente', 'cargos pendientes')}</small></div>
                    <div><span>Aportes voluntarios</span><strong className="numero texto-aporte">{dinero(cuota.aportes_voluntarios)}</strong>
                        <small>{dinero(cuota.aportes_disponibles)} disponibles</small></div>
                </div>
                <div className="cuota-avance-barra"><BarraCuota cuota={cuota} /></div>
                <LeyendaCuota cuota={cuota} />
                {esAdmin && cuota.estado === 'en_curso' && pendientes === 0 && (
                    <Nota tono="bueno" titulo="Todos los cargos están pagados o cubiertos">Ya puede cerrar la cuota. Los préstamos activos siguen su curso.</Nota>
                )}
            </section>

            <div className="no-imprimir">
                <Pestanas activa={pestana} onCambiar={setPestana} pestanas={[
                    { clave: 'departamentos', texto: 'Departamentos', contador: deCuota.length },
                    { clave: 'deben', texto: 'Quién debe', contador: conSaldo.length },
                    { clave: 'prestamos', texto: 'Préstamos', contador: prestamos.length },
                    { clave: 'aportes', texto: 'Aportes voluntarios', contador: aportes.length }
                ]} />
            </div>

            {pestana === 'departamentos' && (
                <section className="panel panel-tabla">
                    <div className="table-responsive">
                        <table className="table tabla">
                            <thead>
                                <tr>
                                    <th>Departamento</th>
                                    <th>Propietario</th>
                                    <th className="text-end">Monto</th>
                                    <th className="columna-progreso">Pagado</th>
                                    <th className="text-end">Cubierto por préstamo</th>
                                    <th className="text-end">Saldo</th>
                                    <th>Estado</th>
                                </tr>
                            </thead>
                            <tbody>
                                {deCuota.map((c) => (
                                    <tr key={c.id_cargo}>
                                        <td><a className="etiqueta enlace-etiqueta" href={enlaceFicha(c.id_departamento)}>{c.departamento}</a></td>
                                        <td>{c.responsable}</td>
                                        <td className="text-end numero">{dinero(c.monto)}</td>
                                        <td className="columna-progreso">
                                            <BarraProgreso valor={Number(c.pagado) + Number(c.cubierto)} total={Number(c.monto)} />
                                            <span className="secundario numero">{dinero(c.pagado)}</span>
                                        </td>
                                        <td className="text-end numero">{Number(c.cubierto) > 0 ? dinero(c.cubierto) : '—'}</td>
                                        <td className={'text-end numero fw-semibold' + (Number(c.saldo) > 0 ? ' texto-deuda' : '')}>{dinero(c.saldo)}</td>
                                        <td><Estado valor={c.estado} /></td>
                                    </tr>
                                ))}
                            </tbody>
                            <tfoot>
                                <tr>
                                    <th colSpan="2">Total</th>
                                    <th className="text-end numero">{dinero(sumar(deCuota))}</th>
                                    <th className="numero">{dinero(sumar(deCuota, 'pagado'))}</th>
                                    <th className="text-end numero">{dinero(sumar(deCuota, 'cubierto'))}</th>
                                    <th className="text-end numero">{dinero(sumar(deCuota, 'saldo'))}</th>
                                    <th></th>
                                </tr>
                            </tfoot>
                        </table>
                    </div>
                </section>
            )}

            {pestana === 'deben' && (
                conSaldo.length === 0 ? (
                    <Nota tono="bueno" titulo="Nadie debe en esta cuota">Todos sus cargos están pagados o cubiertos por un préstamo.</Nota>
                ) : (
                    <section className="panel panel-tabla">
                        <div className="table-responsive">
                            <table className="table tabla">
                                <thead>
                                    <tr>
                                        <th>Departamento</th>
                                        <th>Propietario</th>
                                        <th>Qué debe</th>
                                        <th>Vence</th>
                                        <th className="text-end">Saldo</th>
                                        <th className="text-end columna-acciones">Acciones</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {conSaldo.map((c) => (
                                        <tr key={c.id_cargo}>
                                            <td><a className="etiqueta enlace-etiqueta" href={enlaceFicha(c.id_departamento)}>{c.departamento}</a></td>
                                            <td>{c.responsable}</td>
                                            <td>{TIPOS[c.tipo]}{c.id_prestamo && <span className="secundario">Préstamo N.º {c.id_prestamo}</span>}</td>
                                            <td className="text-nowrap">{formatoFecha(c.vencimiento)}{c.estado === 'vencido' && <span className="secundario texto-deuda">Vencido</span>}</td>
                                            <td className="text-end numero fw-semibold texto-deuda">{dinero(c.saldo)}</td>
                                            <td className="text-end text-nowrap columna-acciones">
                                                {c.tipo !== 'devolucion_prestamo' && cuota.estado === 'en_curso' && (
                                                    <BotonIcono icono="prestamo" titulo="No puede pagar: solicitar préstamo de la comunidad" href={'/prestamo?solicitar=' + c.id_cargo} />
                                                )}
                                                <BotonIcono icono="ingresos" titulo="Cobrar a este departamento" href={enlaceCobro(c.id_departamento)} />
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                                <tfoot>
                                    <tr><th colSpan="4">Total pendiente</th><th className="text-end numero">{dinero(sumar(conSaldo, 'saldo'))}</th><th></th></tr>
                                </tfoot>
                            </table>
                        </div>
                    </section>
                )
            )}

            {pestana === 'prestamos' && (
                prestamos.length === 0 ? (
                    <Nota tono="info" titulo="Esta cuota no tiene préstamos">
                        Si un propietario no puede pagar su parte, registre su solicitud en <a href="/prestamo">Préstamos de la comunidad</a>.
                    </Nota>
                ) : (
                    <>
                        <div className="resumen resumen-chico">
                            <div className="resumen-item"><span className="resumen-etiqueta">Préstamos activos</span><span className="resumen-valor">{activos.length}</span></div>
                            <div className="resumen-item tono-aviso"><span className="resumen-etiqueta">Monto por recuperar</span><span className="resumen-valor">{dinero(porRecuperar)}</span>
                                <span className="resumen-detalle">Lo que los deudores todavía deben devolver</span></div>
                        </div>
                        {prestamos.map((p) => {
                            let suyos = aportantes.filter((a) => a.id_prestamo === p.id_prestamo);
                            return (
                                <section key={p.id_prestamo} className="panel prestamo-detalle">
                                    <div className="prestamo-detalle-cabecera">
                                        <div>
                                            <strong>Préstamo N.º {p.id_prestamo}</strong> · <span className="etiqueta">{p.departamento}</span> {p.deudor}
                                            <span className="secundario">Aprobado el {formatoFecha(p.fecha)}{p.numero_acta && ' · Acta ' + p.numero_acta}</span>
                                        </div>
                                        <Estado valor={p.estado === 'activo' ? 'en_curso' : 'pagado'} texto={p.estado === 'activo' ? 'Activo' : 'Pagado'} />
                                    </div>
                                    <div className="prestamo-detalle-cifras">
                                        <div><span>Monto</span><strong className="numero">{dinero(p.monto)}</strong></div>
                                        <div><span>Con aportes voluntarios</span><strong className="numero">{dinero(p.monto_aportes)}</strong></div>
                                        <div><span>Redistribuido</span><strong className="numero">{dinero(p.monto_redistribuido)}</strong></div>
                                        <div className="flex-grow-1">
                                            <span>Devuelto · {p.cuotas_pagadas} de {p.cuotas_devolucion} cuotas</span>
                                            <BarraProgreso valor={Number(p.devuelto)} total={Number(p.monto)} />
                                            <small className="numero">{dinero(p.devuelto)} · falta {dinero(p.saldo)}</small>
                                        </div>
                                    </div>
                                    {suyos.length > 0 && (
                                        <ul className="aportantes">
                                            {suyos.map((a) => (
                                                <li key={a.departamento}>
                                                    <span className="etiqueta">{a.departamento}</span>
                                                    <span className="flex-grow-1">{a.propietario}</span>
                                                    <span className="numero">aportó {dinero(a.aportado)}{Number(a.aportado) < Number(a.monto_aportado) && <> de {dinero(a.monto_aportado)}</>}</span>
                                                    <span className="numero sube">recuperó {dinero(a.monto_devuelto)}</span>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </section>
                            );
                        })}
                    </>
                )
            )}

            {pestana === 'aportes' && (
                aportes.length === 0 ? (
                    <Nota tono="info" titulo="Esta cuota no recibió aportes voluntarios">
                        Cuando un propietario paga de más, puede elegir donar el excedente a la cuota. Se usa primero para cubrir préstamos.
                    </Nota>
                ) : (
                    <section className="panel panel-tabla">
                        <div className="table-responsive">
                            <table className="table tabla">
                                <thead><tr><th>Departamento</th><th>Recibo</th><th>Fecha</th><th className="text-end">Aporte</th></tr></thead>
                                <tbody>
                                    {aportes.map((a) => (
                                        <tr key={a.id_aporte}>
                                            <td><span className="etiqueta">{a.departamento}</span></td>
                                            <td><a href={'/ingreso/comprobante?id=' + a.id_ingreso}>N.º {String(a.recibo).padStart(6, '0')}</a></td>
                                            <td>{formatoFecha(a.fecha)}</td>
                                            <td className="text-end numero fw-semibold texto-aporte">{dinero(a.monto)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                                <tfoot>
                                    <tr><th colSpan="3">Total · {dinero(cuota.aportes_disponibles)} todavía disponibles para préstamos</th>
                                        <th className="text-end numero">{dinero(cuota.aportes_voluntarios)}</th></tr>
                                </tfoot>
                            </table>
                        </div>
                    </section>
                )
            )}

            {cerrando && (
                <Modal titulo="Cerrar cuota" textoAceptar="Cerrar cuota" onCerrar={() => setCerrando(false)}
                    onAceptar={() => ejecutar('/api/cuota/cerrarCuota', { id_cuota_extraordinaria: cuota.id_cuota_extraordinaria }, 'La cuota se cerró')}>
                    <p>¿Cerrar la cuota <b>{cuota.motivo}</b>? Se recaudaron <b>{dinero(cuota.cobrado)}</b> de {dinero(cuota.emitido)}.</p>
                    {activos.length > 0 && <Nota tono="info">{cantidad(activos.length, 'préstamo sigue', 'préstamos siguen')} su curso: falta devolver {dinero(porRecuperar)}.</Nota>}
                </Modal>
            )}
            {anulando && (
                <ModalAnular titulo="Anular cuota" placeholder="Ej. el monto aprobado en la asamblea era otro" onCerrar={() => setAnulando(false)}
                    descripcion="Sus cargos quedan anulados (no se borran) y la cuota pasa al historial con el motivo."
                    onConfirmar={(motivo) => ejecutar('/api/cuota/anularCuota', { id_cuota_extraordinaria: cuota.id_cuota_extraordinaria, motivo }, 'La cuota se anuló')}>
                    ¿Anular la cuota <b>{cuota.motivo}</b>? Solo se puede si nadie la pagó todavía.
                </ModalAnular>
            )}
        </>
    );
}

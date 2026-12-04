import { useState } from 'react';
import useDatos from '../hooks/useDatos';
import { enviar } from '../api';
import { dinero, dineroConSigno, formatoFecha, capitalizar, hoy, mesActual, mesLargo, desplazarMes, sumar, numeroRecibo, cantidad } from '../formato';
import { enlaceFicha } from '../logica/departamentos';
import { nombreResultado, resultadoConSigno } from '../logica/resumen';
import Encabezado from '../components/Encabezado';
import Cargando from '../components/Cargando';
import Membrete from '../components/Membrete';
import Resumen from '../components/Resumen';
import Icono from '../components/Icono';
import Nota from '../components/Nota';
import Modal from '../components/Modal';
import Alerta from '../components/Alerta';
import ModalAnular from '../secciones/ModalAnular';
import BarraProgreso from '../components/BarraProgreso';
import { BarrasHorizontales } from '../components/Graficos';

// Suma los montos por tipo y los ordena de mayor a menor: [{ etiqueta, valor }] para las barras
function porTipo(movimientos) {
    let totales = {};
    movimientos.forEach((m) => { totales[m.tipo] = (totales[m.tipo] || 0) + Number(m.monto); });
    return Object.entries(totales).map(([etiqueta, valor]) => ({ etiqueta, valor })).sort((a, b) => b.valor - a.valor);
}

// Rendición de cuentas de un mes, lista para imprimir o guardar como PDF: con cuánto empezó el
// condominio, qué entró, qué salió, con cuánto terminó, cómo va la cobranza y quiénes están en mora.
// Un mes ya rendido se cierra aquí (y ya no cambia). Solo el administrador puede reabrir el último mes cerrado.
export default function ReporteMensual({ usuario }) {
    const [periodo, setPeriodo] = useState(mesActual());
    const reporte = useDatos('/api/reporte/obtenerMensual?periodo=' + periodo, null);
    const [cerrando, setCerrando] = useState(false);
    const [reabriendo, setReabriendo] = useState(false);
    const [mensaje, setMensaje] = useState(null);

    if (!reporte.datos) {
        return <Cargando texto="Preparando el reporte..." error={reporte.error} />;
    }

    const { Condominio: condominio, Periodo: mes, SaldoInicial: inicial, SaldoFinal: final,
        Ingresos: ingresos, Egresos: egresos, Cobranza: cobranza, Morosos: morosos,
        Cierre: cierreMes, UltimoCerrado: ultimoCerrado } = reporte.datos;
    const totalIngresos = sumar(ingresos);
    const totalEgresos = sumar(egresos);
    const resultado = totalIngresos - totalEgresos;
    const nombreMes = mesLargo(mes);
    // La cobranza se mide al cierre del mes (lo cobrado hasta su último día); el mes en curso, hasta hoy
    const [anio, numeroMes] = mes.split('-').map(Number);
    const cierre = new Date(anio, numeroMes, 0).toLocaleDateString('en-CA');
    const esMesActual = mes === mesActual();
    // Al cerrar este mes también se cierran los anteriores que sigan abiertos
    const cierraAnteriores = ultimoCerrado !== desplazarMes(mes, -1);

    // Devuelven el error para mostrarlo en la ventana, o nada si salió bien
    async function cerrarMes() {
        let resultado = await enviar('/api/reporte/cerrarMes', { periodo: mes });
        if (!resultado.Success) {
            return resultado.Mensaje;
        }
        setCerrando(false);
        setMensaje({ tipo: 'success', texto: 'Se cerró ' + nombreMes + ': su reporte ya no cambia' });
        reporte.recargar();
    }

    async function reabrirMes(motivo) {
        let resultado = await enviar('/api/reporte/reabrirMes', { periodo: mes, motivo });
        if (!resultado.Success) {
            return resultado.Mensaje;
        }
        setReabriendo(false);
        setMensaje({ tipo: 'success', texto: 'Se reabrió ' + nombreMes });
        reporte.recargar();
    }

    return (
        <>
            <div className="no-imprimir">
                <Encabezado titulo="Reporte mensual" descripcion="Rendición de cuentas del mes, para presentar a los propietarios.">
                    {/* Un mes vacío no se envía: el reporte siempre es de un mes */}
                    <input type="month" className="form-control selector-mes" aria-label="Mes del reporte" max={mesActual()}
                        value={periodo} onChange={(e) => e.target.value && setPeriodo(e.target.value)} />
                    <button className="btn btn-primary" onClick={() => window.print()}>
                        <Icono nombre="imprimir" tamano={16} /> Imprimir o guardar PDF
                    </button>
                </Encabezado>
                <Alerta mensaje={mensaje} onCerrar={() => setMensaje(null)} />

                {cierreMes ? (
                    <Nota tono="bueno" titulo={'Mes cerrado el ' + formatoFecha(cierreMes.fecha_cierre) + ' por ' + cierreMes.cerrado_por}>
                        Ya no se pueden registrar, editar ni anular pagos, gastos, depósitos o cargos de {nombreMes}: este reporte no cambia.
                        Un error de este mes se corrige con un movimiento en un mes abierto.
                        {usuario.rol === 'admin' && mes === ultimoCerrado && (
                            <div className="mt-2">
                                <button className="btn btn-outline-danger btn-sm" onClick={() => setReabriendo(true)}>Reabrir {nombreMes}</button>
                            </div>
                        )}
                    </Nota>
                ) : !esMesActual && (
                    <Nota tono="info" titulo={capitalizar(nombreMes) + ' está abierto'}>
                        Todavía se pueden registrar o corregir pagos, gastos y cargos con fecha de este mes, y el reporte puede cambiar.
                        Ciérrelo cuando lo haya rendido a los propietarios.
                        <div className="mt-2">
                            <button className="btn btn-outline-primary btn-sm" onClick={() => setCerrando(true)}>Cerrar {nombreMes}</button>
                        </div>
                    </Nota>
                )}
            </div>

            {cerrando && (
                <Modal titulo={'Cerrar ' + nombreMes} textoAceptar="Sí, cerrar el mes" onCerrar={() => setCerrando(false)} onAceptar={cerrarMes}>
                    <p>
                        Después de cerrarlo no se podrán registrar, editar ni anular pagos, gastos, depósitos, retiros ni cargos
                        con fecha de {nombreMes}. Saldo final: <b>{dineroConSigno(final.saldo)}</b>.
                    </p>
                    {cierraAnteriores && <Nota tono="aviso">También quedan cerrados los meses anteriores que sigan abiertos.</Nota>}
                    <p className="secundario mb-0">Si hiciera falta corregirlo, un administrador puede reabrir el último mes cerrado.</p>
                </Modal>
            )}
            {reabriendo && (
                <ModalAnular titulo={'Reabrir ' + nombreMes} etiqueta="Motivo de la reapertura"
                    descripcion="Queda en el historial quién lo reabrió, cuándo y por qué."
                    onCerrar={() => setReabriendo(false)} onConfirmar={reabrirMes}>
                    Se vuelve a poder registrar y corregir en {nombreMes} (y en los meses anteriores, si se cerraron junto con él).
                </ModalAnular>
            )}

            <article className="reporte">
                <header className="panel reporte-cabecera">
                    <Membrete condominio={condominio} />
                    <div className="text-end">
                        <span className="secundario">Rendición de cuentas</span>
                        <strong className="reporte-mes">{capitalizar(nombreMes)}</strong>
                        <span className="secundario">Emitido el {formatoFecha(hoy())}</span>
                        {cierreMes && <span className="secundario">Mes cerrado el {formatoFecha(cierreMes.fecha_cierre)}</span>}
                    </div>
                </header>

                <Resumen items={[
                    { etiqueta: 'Saldo al inicio del mes', valor: dineroConSigno(inicial.saldo) },
                    { etiqueta: 'Ingresos del mes', valor: dinero(totalIngresos), detalle: cantidad(sumar(ingresos, 'cantidad'), 'pago recibido', 'pagos recibidos') },
                    { etiqueta: 'Gastos del mes', valor: dinero(totalEgresos), detalle: cantidad(egresos.length, 'gasto', 'gastos') },
                    {
                        etiqueta: 'Saldo al final del mes', valor: dineroConSigno(final.saldo),
                        detalle: nombreResultado(resultado) + ' del mes: ' + resultadoConSigno(resultado),
                        tono: Number(final.saldo) < 0 ? 'critico' : 'bueno'
                    }
                ]} />

                <section className="panel panel-tabla">
                    <div className="panel-cabecera">
                        <div><h2>Dónde está el dinero</h2><p>El efectivo está en la caja; transferencias, QR y tarjeta, en el banco</p></div>
                    </div>
                    <table className="table tabla">
                        <thead>
                            <tr><th>Cuenta</th><th className="text-end">Al inicio del mes</th><th className="text-end">Al final del mes</th></tr>
                        </thead>
                        <tbody>
                            <tr>
                                <td>Caja (efectivo)</td>
                                <td className="text-end numero">{dineroConSigno(inicial.efectivo)}</td>
                                <td className="text-end numero">{dineroConSigno(final.efectivo)}</td>
                            </tr>
                            <tr>
                                <td>Banco</td>
                                <td className="text-end numero">{dineroConSigno(inicial.banco)}</td>
                                <td className="text-end numero">{dineroConSigno(final.banco)}</td>
                            </tr>
                        </tbody>
                        <tfoot>
                            <tr>
                                <th>Total disponible</th>
                                <th className="text-end numero">{dineroConSigno(inicial.saldo)}</th>
                                <th className="text-end numero">{dineroConSigno(final.saldo)}</th>
                            </tr>
                        </tfoot>
                    </table>
                </section>

                {/* En pantalla van lado a lado; al imprimir, uno debajo del otro (ver .reporte-columnas) */}
                <div className="reporte-columnas">
                    <section className="panel">
                        <div className="panel-cabecera">
                            <div><h2>Ingresos por tipo</h2><p>Lo que entró en {nombreMes}</p></div>
                            <span className="panel-total">{dinero(totalIngresos)}</span>
                        </div>
                        <div className="panel-cuerpo">
                            {ingresos.length === 0
                                ? <div className="panel-vacio">No se registraron ingresos en {nombreMes}.</div>
                                : <BarrasHorizontales datos={ingresos.map((i) => ({ etiqueta: i.tipo, valor: Number(i.monto) }))} />}
                        </div>
                    </section>
                    <section className="panel">
                        <div className="panel-cabecera">
                            <div><h2>Gastos por tipo</h2><p>Lo que salió en {nombreMes}</p></div>
                            <span className="panel-total">{dinero(totalEgresos)}</span>
                        </div>
                        <div className="panel-cuerpo">
                            {egresos.length === 0
                                ? <div className="panel-vacio">No se registraron gastos en {nombreMes}.</div>
                                : <BarrasHorizontales datos={porTipo(egresos)} clase="serie-2" />}
                        </div>
                    </section>
                </div>

                {egresos.length > 0 && (
                    <section className="panel panel-tabla">
                        <div className="panel-cabecera">
                            <div><h2>Detalle de gastos</h2><p>Cada gasto con su comprobante y el respaldo del proveedor</p></div>
                        </div>
                        <div className="table-responsive">
                            <table className="table tabla">
                                <thead>
                                    <tr>
                                        <th>Comprobante</th>
                                        <th>Concepto</th>
                                        <th>Pagado a</th>
                                        <th>Método</th>
                                        <th className="text-end">Monto</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {egresos.map((egreso) => (
                                        <tr key={egreso.id_egreso}>
                                            <td className="text-nowrap">
                                                <span className="numero fw-semibold">Nº {numeroRecibo(egreso.numero)}</span>
                                                <span className="secundario">{formatoFecha(egreso.fecha)}</span>
                                            </td>
                                            <td>{egreso.concepto}<span className="secundario">{egreso.tipo}</span></td>
                                            <td>
                                                {egreso.proveedor || '—'}
                                                {egreso.numero_documento && <span className="secundario">Doc. {egreso.numero_documento}</span>}
                                            </td>
                                            <td>{capitalizar(egreso.metodo_pago)}</td>
                                            <td className="text-end numero">{dinero(egreso.monto)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                                <tfoot>
                                    <tr>
                                        <th colSpan={4} className="text-end">Total de gastos</th>
                                        <th className="text-end numero">{dinero(totalEgresos)}</th>
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                    </section>
                )}

                <section className="panel">
                    <div className="panel-cabecera">
                        <div>
                            <h2>Cobranza de {nombreMes}, {esMesActual ? 'hasta hoy' : 'al cierre del mes'}</h2>
                            <p>Lo cobrado hasta el {formatoFecha(esMesActual ? hoy() : cierre)} de los cargos emitidos para ese mes</p>
                        </div>
                    </div>
                    <div className="panel-cuerpo">
                        {cobranza.cargos === 0 ? (
                            <div className="panel-vacio">No se emitieron cargos para {nombreMes}.</div>
                        ) : (
                            <>
                                <dl className="reporte-cobranza">
                                    <div><dt>Emitido</dt><dd className="numero">{dinero(cobranza.emitido)}</dd></div>
                                    <div><dt>Cobrado</dt><dd className="numero sube">{dinero(cobranza.cobrado)}</dd></div>
                                    <div>
                                        <dt>Falta cobrar</dt>
                                        <dd className={'numero' + (Number(cobranza.pendiente) > 0 ? ' texto-deuda' : '')}>{dinero(cobranza.pendiente)}</dd>
                                    </div>
                                </dl>
                                <BarraProgreso valor={Number(cobranza.cobrado)} total={Number(cobranza.emitido)} />
                                <span className="secundario">
                                    Se cobró el {(Number(cobranza.cobrado) / Number(cobranza.emitido) * 100).toFixed(0)}% de {cantidad(cobranza.cargos, 'cargo', 'cargos')}.
                                </span>
                            </>
                        )}
                    </div>
                </section>

                <section className="panel panel-tabla">
                    <div className="panel-cabecera">
                        <div>
                            <h2>Departamentos con deuda vencida a hoy ({formatoFecha(hoy())})</h2>
                            <p>Es la situación de hoy, no la del mes del reporte</p>
                        </div>
                        {morosos.length > 0 && <span className="panel-total texto-deuda">{dinero(sumar(morosos, 'deuda'))}</span>}
                    </div>
                    {morosos.length === 0 ? (
                        <div className="panel-cuerpo"><Nota tono="bueno">Ningún departamento tiene cargos vencidos.</Nota></div>
                    ) : (
                        <table className="table tabla">
                            <thead>
                                <tr><th>Departamento</th><th>Propietario</th><th>Debe desde</th><th className="text-end">Deuda vencida</th></tr>
                            </thead>
                            <tbody>
                                {morosos.map((moroso) => (
                                    <tr key={moroso.id_departamento}>
                                        <td><a className="etiqueta enlace-etiqueta" href={enlaceFicha(moroso.id_departamento)}>{moroso.numero}</a></td>
                                        <td>{moroso.propietario || 'Sin propietario'}</td>
                                        <td>
                                            {capitalizar(mesLargo(moroso.desde))}
                                            <span className="secundario">{cantidad(moroso.cargos, 'cargo vencido', 'cargos vencidos')}</span>
                                        </td>
                                        <td className="text-end numero fw-semibold texto-deuda">{dinero(moroso.deuda)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </section>

                <div className="comprobante-firmas">
                    <div>Administración</div>
                    <div>Directorio</div>
                </div>
            </article>
        </>
    );
}

import useDatos from '../hooks/useDatos';
import { enviar } from '../api';
import Icono from '../components/Icono';
import Indicador from '../components/Indicador';
import Cargando from '../components/Cargando';
import CifraAnimada from '../components/CifraAnimada';
import BarraProgreso from '../components/BarraProgreso';
import { GraficoColumnas, BarrasHorizontales } from '../components/Graficos';
import { dinero, dineroConSigno, formatoFecha, hoy, mesActual, desplazarMes, mesCorto, mesLargo, mesAbreviado, capitalizar, sumar, cantidad } from '../formato';
import { porcentaje, morosidad, resultadoMes, resultadoMesAnterior, saludCondominio, avisosDe } from '../logica/resumen';

const SERIES = [
    { clave: 'ingresos', etiqueta: 'Ingresos', clase: 'serie-1' },
    { clave: 'gastos', etiqueta: 'Gastos', clase: 'serie-2' }
];

// Pasa a trabajar en ese condominio y abre una de sus pantallas (recarga completa: así el selector del
// menú también muestra el condominio elegido)
async function irA(idCondominio, ruta) {
    let resultado = await enviar('/api/condominio/seleccionarCondominio', { id_condominio: idCondominio });
    if (resultado.Success) {
        window.location.href = ruta;
    }
}

// Resumen ejecutivo: todos los condominios que administra el usuario, sumados y comparados, con lo que
// requiere atención en cada uno. El panel de cada condominio sigue en Inicio.
export default function ResumenEjecutivo() {
    const resumen = useDatos('/api/resumen/obtenerResumen', null);
    if (!resumen.datos) {
        return <Cargando texto="Cargando el resumen..." error={resumen.error && 'No se pudo cargar el resumen: ' + resumen.error} />;
    }

    const { Condominios: condominios, Meses, Gastos: gastos, Deudores: deudores } = resumen.datos;
    const esteMes = mesActual();
    const disponible = sumar(condominios, 'saldo');
    const resultado = condominios.reduce((s, c) => s + resultadoMes(c), 0);
    const anterior = condominios.reduce((s, c) => s + resultadoMesAnterior(c), 0);
    const porCobrar = sumar(condominios, 'por_cobrar');
    const enMora = sumar(condominios, 'en_mora');
    const departamentos = sumar(condominios, 'departamentos');
    const enMoraDepartamentos = sumar(condominios, 'departamentos_en_mora');
    const morosidadTotal = porcentaje(enMoraDepartamentos, departamentos);
    const cobranzaMes = porcentaje(sumar(condominios, 'cobrado_mes'), sumar(condominios, 'emitido_mes'));
    const avisos = avisosDe(condominios);

    // Los 12 meses con los ingresos y gastos de todos los condominios sumados
    const meses = Array.from({ length: 12 }, (x, i) => {
        let clave = desplazarMes(esteMes, i - 11);
        let fila = Meses.find((m) => m.mes === clave);
        let entrada = fila ? Number(fila.ingresos) : 0;
        let salida = fila ? Number(fila.egresos) : 0;
        return {
            clave, etiqueta: mesCorto(clave), detalle: capitalizar(mesLargo(clave)),
            valores: { ingresos: entrada, gastos: salida },
            nota: (entrada - salida >= 0 ? 'Ganancia ' : 'Pérdida ') + dinero(Math.abs(entrada - salida))
        };
    });
    const resultadoAnual = meses.reduce((s, m) => s + m.valores.ingresos - m.valores.gastos, 0);
    const listaGastos = gastos.map((g) => ({ etiqueta: g.etiqueta, valor: Number(g.valor) }));

    return (
        <>
            <div className="encabezado">
                <div>
                    <h1>Resumen ejecutivo</h1>
                    <p>{cantidad(condominios.length, 'condominio', 'condominios')} · {cantidad(departamentos, 'departamento activo', 'departamentos activos')} · al {formatoFecha(hoy())}</p>
                </div>
                <div className="encabezado-acciones no-imprimir">
                    <button className="btn btn-light" onClick={() => window.print()}><Icono nombre="imprimir" tamano={16} /> Imprimir</button>
                </div>
            </div>

            <div className="row g-3 mb-4 indicadores" data-guia="indicadores">
                <div className="col-sm-6 col-xl-3">
                    <Indicador etiqueta="Disponible en total" ayuda="disponible" icono="caja" tono={disponible < 0 ? 'critico' : ''}
                        valor={<CifraAnimada valor={disponible} formato={dineroConSigno} />}>
                        <span className="indicador-detalle">Caja {dineroConSigno(sumar(condominios, 'efectivo'))} · Banco {dineroConSigno(sumar(condominios, 'banco'))}</span>
                    </Indicador>
                </div>
                <div className="col-sm-6 col-xl-3">
                    <Indicador etiqueta="Resultado del mes" ayuda="resultadoMes" icono="balanza" tono={resultado < 0 ? 'critico' : ''}
                        valor={<span className={resultado < 0 ? 'baja' : ''}><CifraAnimada valor={resultado} formato={dineroConSigno} /></span>}>
                        <span className="indicador-detalle">
                            {capitalizar(mesLargo(esteMes))} · en {mesLargo(desplazarMes(esteMes, -1))} fue{' '}
                            <b className={anterior >= 0 ? 'sube' : 'baja'}>{dineroConSigno(anterior)}</b>
                        </span>
                    </Indicador>
                </div>
                <div className="col-sm-6 col-xl-3">
                    <Indicador etiqueta="Por cobrar" ayuda="deudaTotal" icono="reloj" tono="aviso" valor={<CifraAnimada valor={porCobrar} formato={dinero} />}>
                        <span className="indicador-detalle">
                            {enMora === 0 ? 'Nada en mora' : <><b className="baja">{dinero(enMora)} en mora</b> · cobranza de {mesLargo(esteMes)}: {cobranzaMes.toFixed(0)}%</>}
                        </span>
                    </Indicador>
                </div>
                <div className="col-sm-6 col-xl-3">
                    <Indicador etiqueta="Morosidad" icono="departamentos" tono={morosidadTotal > 15 ? 'critico' : ''} valor={morosidadTotal.toFixed(0) + '%'}>
                        <span className="indicador-detalle">{enMoraDepartamentos} de {departamentos} departamentos con deuda vencida</span>
                        <div className="medidor medidor-mora"><span style={{ width: morosidadTotal + '%' }}></span></div>
                    </Indicador>
                </div>
            </div>

            <div className="row g-4 mb-4">
                <div className="col-xl-8">
                    <section className="panel h-100">
                        <div className="panel-cabecera">
                            <div>
                                <h2>Ingresos y gastos de los últimos 12 meses</h2>
                                <p>Todos los condominios sumados (no incluye anulados)</p>
                            </div>
                            <div className="text-end">
                                <span className={'panel-total' + (resultadoAnual < 0 ? ' baja' : '')}>{dineroConSigno(resultadoAnual)}</span>
                                <small className="secundario">{resultadoAnual >= 0 ? 'de ganancia' : 'de pérdida'} en el año</small>
                            </div>
                        </div>
                        <div className="panel-cuerpo">
                            <GraficoColumnas datos={meses} series={SERIES} />
                        </div>
                    </section>
                </div>
                <div className="col-xl-4">
                    <section className="panel h-100 d-flex flex-column">
                        <div className="panel-cabecera">
                            <div>
                                <h2>Requiere atención</h2>
                                <p>{avisos.length === 0 ? 'Nada pendiente' : cantidad(avisos.length, 'aviso', 'avisos') + ', de lo más urgente a lo menos'}</p>
                            </div>
                        </div>
                        {avisos.length === 0 ? (
                            <div className="panel-vacio">Todos los condominios están al día.</div>
                        ) : (
                            <ul className="lista lista-avisos">
                                {avisos.map((a) => (
                                    <li key={a.clave}>
                                        <span className={'aviso-punto aviso-' + a.tono}></span>
                                        <span className="flex-grow-1">
                                            {a.texto}
                                            <small className="secundario">{a.condominio}</small>
                                        </span>
                                        <button type="button" className="btn btn-light btn-sm no-imprimir" onClick={() => irA(a.idCondominio, a.ruta)}>Ver</button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                </div>
            </div>

            <section className="panel panel-tabla mb-4">
                <div className="panel-cabecera">
                    <div>
                        <h2>Comparación por condominio</h2>
                        <p>Crítico: disponible negativo o más del 30% en mora · Atención: más del 15% en mora, pérdida en el mes o planes atrasados</p>
                    </div>
                </div>
                <div className="table-responsive">
                    <table className="table table-hover tabla">
                        <thead>
                            <tr>
                                <th>Condominio</th>
                                <th>Estado</th>
                                <th className="text-end">Disponible</th>
                                <th className="text-end">Resultado del mes</th>
                                <th className="text-end">Por cobrar</th>
                                <th className="text-end">Morosidad</th>
                                <th className="columna-progreso">Cobranza del mes</th>
                                <th className="text-end columna-acciones no-imprimir">Acciones</th>
                            </tr>
                        </thead>
                        <tbody>
                            {condominios.map((c) => {
                                let salud = saludCondominio(c);
                                let resultadoC = resultadoMes(c);
                                return (
                                    <tr key={c.id_condominio}>
                                        <td>
                                            <span className="fw-semibold text-nowrap">{c.nombre}</span>
                                            <span className="secundario">{cantidad(c.departamentos, 'departamento', 'departamentos')}</span>
                                        </td>
                                        <td>
                                            <span className={'estado estado-' + salud.tono}>{salud.texto}</span>
                                            <span className="secundario">{salud.motivo}</span>
                                        </td>
                                        <td className={'text-end numero fw-semibold' + (Number(c.saldo) < 0 ? ' baja' : '')}
                                            title={'Caja ' + dinero(c.efectivo) + ' · Banco ' + dinero(c.banco)}>{dineroConSigno(c.saldo)}</td>
                                        <td className={'text-end numero' + (resultadoC < 0 ? ' baja' : ' sube')}>{dineroConSigno(resultadoC)}</td>
                                        <td className="text-end numero">
                                            {dinero(c.por_cobrar)}
                                            {Number(c.en_mora) > 0 && <span className="secundario texto-deuda">{dinero(c.en_mora)} en mora</span>}
                                        </td>
                                        <td className="text-end numero">
                                            {morosidad(c).toFixed(0)}%
                                            <span className="secundario">{c.departamentos_en_mora} de {c.departamentos}</span>
                                        </td>
                                        <td className="columna-progreso">
                                            <BarraProgreso valor={Number(c.cobrado_mes)} total={Number(c.emitido_mes)} />
                                            <span className="secundario numero" title={dinero(c.cobrado_mes) + ' de ' + dinero(c.emitido_mes)}>
                                                {Number(c.emitido_mes) > 0 ? porcentaje(c.cobrado_mes, c.emitido_mes).toFixed(0) + '% cobrado' : 'Sin cargos este mes'}
                                            </span>
                                        </td>
                                        <td className="text-end text-nowrap columna-acciones no-imprimir">
                                            <button type="button" className="btn btn-light btn-sm" onClick={() => irA(c.id_condominio, '/')}>
                                                Ver panel <Icono nombre="flecha" tamano={14} />
                                            </button>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                        <tfoot>
                            <tr>
                                <th>Total</th>
                                <th></th>
                                <th className="text-end numero">{dineroConSigno(disponible)}</th>
                                <th className="text-end numero">{dineroConSigno(resultado)}</th>
                                <th className="text-end numero">{dinero(porCobrar)}</th>
                                <th className="text-end numero">{morosidadTotal.toFixed(0)}%</th>
                                <th className="numero">{cobranzaMes.toFixed(0)}% cobrado</th>
                                <th className="no-imprimir"></th>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </section>

            <div className="row g-4">
                <div className="col-lg-7">
                    <section className="panel h-100 d-flex flex-column">
                        <div className="panel-cabecera">
                            <div>
                                <h2>Mayores deudores</h2>
                                <p>Departamentos con más deuda vencida, de todos los condominios</p>
                            </div>
                        </div>
                        {deudores.length === 0 ? (
                            <div className="panel-vacio">Ningún departamento tiene deuda vencida.</div>
                        ) : (
                            <ul className="lista">
                                {deudores.map((d) => (
                                    <li key={d.id_departamento}>
                                        <span className="etiqueta">{d.numero}</span>
                                        <span className="flex-grow-1 text-truncate">
                                            {d.propietario || 'Sin propietario'}
                                            <small className="secundario">{d.condominio} · debe desde {mesAbreviado(d.desde)} · {cantidad(d.cargos, 'cargo vencido', 'cargos vencidos')}</small>
                                        </span>
                                        <span className="numero fw-semibold texto-deuda">{dinero(d.deuda)}</span>
                                        <button type="button" className="btn btn-light btn-sm no-imprimir"
                                            onClick={() => irA(d.id_condominio, '/departamento/ficha?id=' + d.id_departamento)}>Ficha</button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                </div>
                <div className="col-lg-5">
                    <section className="panel h-100">
                        <div className="panel-cabecera">
                            <div>
                                <h2>Gastos por tipo</h2>
                                <p>Últimos 12 meses, todos los condominios: {dinero(sumar(listaGastos, 'valor'))}</p>
                            </div>
                        </div>
                        <div className="panel-cuerpo">
                            {listaGastos.length === 0
                                ? <div className="panel-vacio">Aún no hay gastos registrados.</div>
                                : <BarrasHorizontales datos={listaGastos} clase="serie-2" />}
                        </div>
                    </section>
                </div>
            </div>
        </>
    );
}

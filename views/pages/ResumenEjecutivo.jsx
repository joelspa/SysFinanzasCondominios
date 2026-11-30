import { useState } from 'react';
import useDatos from '../hooks/useDatos';
import Icono from '../components/Icono';
import Alerta from '../components/Alerta';
import Ayuda from '../components/Ayuda';
import Indicador from '../components/Indicador';
import Cargando from '../components/Cargando';
import CifraAnimada from '../components/CifraAnimada';
import BarraProgreso from '../components/BarraProgreso';
import { BarraEstados } from '../components/Graficos';
import { dinero, dineroConSigno, formatoFecha, hoy, mesActual, desplazarMes, mesLargo, mesAbreviado, sumar, cantidad } from '../formato';
import {
    porcentaje, morosidad, tonoMorosidad, resultadoMes, resultadoMesAnterior, nombreResultado, resultadoConSigno,
    saludCondominio, avisosDe, irA
} from '../logica/resumen';

// Resumen ejecutivo: cómo están HOY todos los condominios que administra el usuario, sumados y comparados,
// con lo que requiere atención en cada uno. La tabla del final es el único lugar donde se comparan los
// condominios («Ver panel» entra a trabajar en uno); lo que entró y salió en un período está en Ingresos y
// gastos (solo el administrador).
//   usuario: el administrador ve el botón hacia Ingresos y gastos
export default function ResumenEjecutivo({ usuario }) {
    const resumen = useDatos('/api/resumen/obtenerResumen', null);
    const [mensaje, setMensaje] = useState(null);
    if (!resumen.datos) {
        return <Cargando texto="Cargando el resumen..." error={resumen.error && 'No se pudo cargar el resumen: ' + resumen.error} />;
    }

    const { Condominios: condominios, Deudores: deudores } = resumen.datos;
    const esteMes = mesActual();
    const disponible = sumar(condominios, 'saldo');
    const resultado = condominios.reduce((s, c) => s + resultadoMes(c), 0);
    const anterior = condominios.reduce((s, c) => s + resultadoMesAnterior(c), 0);
    const deudaHoy = sumar(condominios, 'por_cobrar');
    const enMora = sumar(condominios, 'en_mora');
    const departamentos = sumar(condominios, 'departamentos');
    const enMoraDepartamentos = sumar(condominios, 'departamentos_en_mora');
    const morosidadTotal = porcentaje(enMoraDepartamentos, departamentos);
    const cobranzaMes = porcentaje(sumar(condominios, 'cobrado_mes'), sumar(condominios, 'emitido_mes'));
    const avisos = avisosDe(condominios);

    // Antigüedad de la deuda vencida: hace cuánto venció lo que está en mora (las tres partes suman en_mora)
    const antiguedad = [
        { clave: 'mora_30', etiqueta: '1 a 30 días', tono: 'aviso' },
        { clave: 'mora_90', etiqueta: '31 a 90 días', tono: 'critico' },
        { clave: 'mora_mas_90', etiqueta: 'Más de 90 días', tono: 'critico-oscuro' }
    ].map((s) => {
        let monto = sumar(condominios, s.clave);
        return { ...s, monto, detalle: porcentaje(monto, enMora).toFixed(0) + '% de lo vencido' };
    });

    return (
        <>
            <div className="encabezado">
                <div>
                    <h1>Resumen ejecutivo</h1>
                    <p>{cantidad(condominios.length, 'condominio', 'condominios')} · {cantidad(departamentos, 'departamento activo', 'departamentos activos')} · al {formatoFecha(hoy())}</p>
                </div>
                <div className="encabezado-acciones no-imprimir">
                    <button className="btn btn-light" onClick={() => window.print()}><Icono nombre="imprimir" tamano={16} /> Imprimir</button>
                    {usuario.rol === 'admin' && (
                        <a className="btn btn-outline-primary" href="/negocio"><Icono nombre="balanza" tamano={16} /> Ver ingresos y gastos</a>
                    )}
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
                    <Indicador etiqueta={nombreResultado(resultado) + ' del mes'} ayuda="resultadoMes" icono="balanza" tono={resultado < 0 ? 'critico' : ''}
                        valor={<span className={resultado < 0 ? 'baja' : ''}><CifraAnimada valor={resultado} formato={resultadoConSigno} /></span>}>
                        <span className="indicador-detalle">
                            En {mesLargo(desplazarMes(esteMes, -1))}:{' '}
                            <b className={anterior >= 0 ? 'sube' : 'baja'}>{resultadoConSigno(anterior)}</b>
                        </span>
                    </Indicador>
                </div>
                <div className="col-sm-6 col-xl-3">
                    <Indicador etiqueta="Deuda de hoy" ayuda="deudaHoy" icono="reloj" tono="aviso" valor={<CifraAnimada valor={deudaHoy} formato={dinero} />}>
                        <span className="indicador-detalle">
                            {enMora === 0 ? 'Nada en mora' : <b className="baja">{dinero(enMora)} en mora</b>}
                            {' '}· cobranza de {mesLargo(esteMes)}: {cobranzaMes.toFixed(0)}%
                        </span>
                    </Indicador>
                </div>
                <div className="col-sm-6 col-xl-3">
                    <Indicador etiqueta="Morosidad" ayuda="morosidad" icono="departamentos" tono={tonoMorosidad(morosidadTotal)} valor={morosidadTotal.toFixed(0) + '%'}>
                        <span className="indicador-detalle">{enMoraDepartamentos} de {departamentos} departamentos con deuda vencida</span>
                        <div className="medidor medidor-mora"><span style={{ width: morosidadTotal + '%' }}></span></div>
                    </Indicador>
                </div>
            </div>

            <div className="row g-4 mb-4">
                <div className="col-lg-6 col-xl-4">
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
                                        <button type="button" className="btn btn-light btn-sm no-imprimir" onClick={() => irA(a.idCondominio, a.ruta, setMensaje)}>Ver</button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                </div>
                <div className="col-lg-6 col-xl-4">
                    <section className="panel h-100">
                        <div className="panel-cabecera">
                            <div>
                                <h2>Antigüedad de la deuda vencida</h2>
                                <p>Hace cuánto venció lo que está en mora</p>
                            </div>
                            {enMora > 0 && <span className="panel-total texto-deuda">{dinero(enMora)}</span>}
                        </div>
                        <div className="panel-cuerpo">
                            {enMora === 0
                                ? <div className="panel-vacio">Ningún departamento tiene deuda vencida.</div>
                                : <BarraEstados segmentos={antiguedad} />}
                        </div>
                    </section>
                </div>
                <div className="col-lg-12 col-xl-4">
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
                                            onClick={() => irA(d.id_condominio, '/departamento/ficha?id=' + d.id_departamento, setMensaje)}>Ficha</button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                </div>
            </div>

            <section className="panel panel-tabla">
                <div className="panel-cabecera">
                    <div>
                        <h2>Comparación por condominio<Ayuda termino="estadoCondominio" /></h2>
                        <p>El estado sigue un semáforo · «Ver panel» pasa a trabajar en ese condominio</p>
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
                                <th className="text-end">Deuda de hoy</th>
                                <th className="text-end">Morosidad</th>
                                <th className="columna-progreso">Cobranza del mes</th>
                            </tr>
                        </thead>
                        <tbody>
                            {condominios.map((c) => {
                                let salud = saludCondominio(c);
                                let resultadoC = resultadoMes(c);
                                let mora = Number(c.en_mora);
                                return (
                                    <tr key={c.id_condominio}>
                                        <td>
                                            <span className="fw-semibold text-nowrap">{c.nombre}</span>
                                            <span className="secundario">
                                                {cantidad(c.departamentos, 'departamento', 'departamentos')}
                                                <button type="button" className="btn btn-link btn-sm p-0 ms-2 align-baseline no-imprimir" onClick={() => irA(c.id_condominio, '/', setMensaje)}>
                                                    Ver panel
                                                </button>
                                            </span>
                                        </td>
                                        <td>
                                            <span className={'estado estado-' + salud.tono}>{salud.texto}</span>
                                            <span className="secundario">{salud.motivo}</span>
                                        </td>
                                        <td className={'text-end numero fw-semibold' + (Number(c.saldo) < 0 ? ' baja' : '')}
                                            title={'Caja ' + dinero(c.efectivo) + ' · Banco ' + dinero(c.banco)}>{dineroConSigno(c.saldo)}</td>
                                        <td className={'text-end numero' + (resultadoC < 0 ? ' baja' : ' sube')}>{resultadoConSigno(resultadoC)}</td>
                                        <td className="text-end numero">
                                            {dinero(c.por_cobrar)}
                                            {mora > 0 && <span className="secundario texto-deuda">{dinero(mora)} en mora</span>}
                                            {Number(c.mora_mas_90) > 0 && (
                                                <span className="secundario">{porcentaje(c.mora_mas_90, mora).toFixed(0)}% con más de 90 días</span>
                                            )}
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
                                    </tr>
                                );
                            })}
                        </tbody>
                        <tfoot>
                            <tr>
                                <th>Total</th>
                                <th></th>
                                <th className="text-end numero">{dineroConSigno(disponible)}</th>
                                <th className="text-end numero">{resultadoConSigno(resultado)}</th>
                                <th className="text-end numero">{dinero(deudaHoy)}</th>
                                <th className="text-end numero">{morosidadTotal.toFixed(0)}%</th>
                                <th className="numero">{cobranzaMes.toFixed(0)}% cobrado</th>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </section>

            <Alerta mensaje={mensaje} onCerrar={() => setMensaje(null)} />
        </>
    );
}

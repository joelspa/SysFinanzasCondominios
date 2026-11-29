import useDatos from '../hooks/useDatos';
import { enviar } from '../api';
import Icono from '../components/Icono';
import Indicador from '../components/Indicador';
import Cargando from '../components/Cargando';
import CifraAnimada from '../components/CifraAnimada';
import BarraProgreso from '../components/BarraProgreso';
import { GraficoColumnas, BarrasHorizontales } from '../components/Graficos';
import { dinero, dineroConSigno, formatoFecha, hoy, mesActual, desplazarMes, mesCorto, mesLargo, capitalizar, sumar, cantidad } from '../formato';

const SERIES = [
    { clave: 'ingresos', etiqueta: 'Ingresos', clase: 'serie-1' },
    { clave: 'gastos', etiqueta: 'Gastos', clase: 'serie-2' }
];

// Cifras de cada condominio que se calculan a partir de los totales (models/condominioModel.js)
const disponible = (c) => Number(c.ingresos) - Number(c.egresos);
const resultadoMes = (c) => Number(c.ingresos_mes) - Number(c.egresos_mes);
const porcentajeCobrado = (cobrado, porCobrar) => cobrado + porCobrar > 0 ? cobrado / (cobrado + porCobrar) * 100 : 0;

// Panel general: todos los condominios que puede ver el usuario, sumados y comparados.
// Desde la tabla se entra al panel de cada condominio (pasa a ser el condominio en el que trabaja).
//   pestanas: el selector «Este condominio / Todos los condominios» del inicio
export default function PanelGeneral({ usuario, pestanas }) {
    const panel = useDatos('/api/condominio/obtenerPanelGeneral', null);
    if (!panel.datos) {
        return <Cargando texto="Cargando el panel general..." error={panel.error && 'No se pudieron cargar los datos: ' + panel.error} />;
    }

    const condominios = panel.datos.Condominios;
    const totalDisponible = condominios.reduce((s, c) => s + disponible(c), 0);
    const totalResultado = condominios.reduce((s, c) => s + resultadoMes(c), 0);
    const porCobrar = sumar(condominios, 'por_cobrar');
    const enMora = sumar(condominios, 'en_mora');
    const cobrado = sumar(condominios, 'cobrado');
    const cobranza = porcentajeCobrado(cobrado, porCobrar);
    const esteMes = mesActual();

    // Los 6 meses con los ingresos y gastos de todos los condominios sumados
    const meses = [5, 4, 3, 2, 1, 0].map((n) => {
        let clave = desplazarMes(esteMes, -n);
        let delMes = panel.datos.Meses.filter((m) => m.mes === clave);
        let entrada = sumar(delMes, 'ingresos');
        let salida = sumar(delMes, 'egresos');
        return {
            clave, etiqueta: mesCorto(clave), detalle: capitalizar(mesLargo(clave)),
            valores: { ingresos: entrada, gastos: salida },
            nota: (entrada - salida >= 0 ? 'Ganancia ' : 'Pérdida ') + dinero(Math.abs(entrada - salida))
        };
    });
    const resultadoPeriodo = meses.reduce((s, m) => s + m.valores.ingresos - m.valores.gastos, 0);
    const deudaPorCondominio = condominios.map((c) => ({ etiqueta: c.nombre, valor: Number(c.por_cobrar) }))
        .filter((c) => c.valor > 0).sort((a, b) => b.valor - a.valor);

    async function verCondominio(idCondominio) {
        let resultado = await enviar('/api/condominio/seleccionarCondominio', { id_condominio: idCondominio });
        if (resultado.Success) {
            // Recarga completa: así el selector del menú también muestra el condominio elegido
            window.location.href = '/';
        }
    }

    return (
        <>
            <div className="encabezado">
                <div>
                    <h1>Todos los condominios</h1>
                    <p>Resumen de {cantidad(condominios.length, 'condominio', 'condominios')} al {formatoFecha(hoy())}.</p>
                </div>
            </div>
            {pestanas}

            <div className="row g-3 mb-4 indicadores">
                <div className="col-sm-6 col-xl-3">
                    <Indicador etiqueta="Disponible en total" ayuda="disponible" icono="caja" tono={totalDisponible < 0 ? 'critico' : ''}
                        valor={<CifraAnimada valor={totalDisponible} formato={dineroConSigno} />}>
                        <span className="indicador-detalle">{cantidad(sumar(condominios, 'departamentos'), 'departamento activo', 'departamentos activos')}</span>
                    </Indicador>
                </div>
                <div className="col-sm-6 col-xl-3">
                    <Indicador etiqueta="Resultado del mes" ayuda="resultadoMes" icono="balanza" tono={totalResultado < 0 ? 'critico' : ''}
                        valor={<span className={totalResultado < 0 ? 'baja' : ''}><CifraAnimada valor={totalResultado} formato={dineroConSigno} /></span>}>
                        <span className="indicador-detalle">
                            <b className={totalResultado >= 0 ? 'sube' : 'baja'}>{totalResultado >= 0 ? 'Ganancia' : 'Pérdida'}</b>
                            {' '}en {mesLargo(esteMes)} · cobrado {dinero(sumar(condominios, 'ingresos_mes'))}
                        </span>
                    </Indicador>
                </div>
                <div className="col-sm-6 col-xl-3">
                    <Indicador etiqueta="Total por cobrar" ayuda="deudaTotal" icono="reloj" tono="aviso"
                        valor={<CifraAnimada valor={porCobrar} formato={dinero} />}>
                        <span className="indicador-detalle">
                            {enMora === 0 ? 'Ningún departamento en mora'
                                : <><b className="baja">{dinero(enMora)} en mora</b> · {cantidad(sumar(condominios, 'departamentos_en_mora'), 'departamento', 'departamentos')}</>}
                        </span>
                    </Indicador>
                </div>
                <div className="col-sm-6 col-xl-3">
                    <Indicador etiqueta="Cobranza" icono="check" valor={cobranza.toFixed(0) + '%'}>
                        <span className="indicador-detalle">{dinero(cobrado)} cobrado de {dinero(cobrado + porCobrar)}</span>
                        <div className="medidor"><span style={{ width: cobranza + '%' }}></span></div>
                    </Indicador>
                </div>
            </div>

            <div className="row g-4 mb-4">
                <div className="col-xl-8">
                    <section className="panel h-100">
                        <div className="panel-cabecera">
                            <div>
                                <h2>Ingresos y gastos de los últimos 6 meses</h2>
                                <p>Todos los condominios sumados (no incluye anulados)</p>
                            </div>
                            <div className="text-end">
                                <span className={'panel-total' + (resultadoPeriodo < 0 ? ' baja' : '')}>{dineroConSigno(resultadoPeriodo)}</span>
                                <small className="secundario">{resultadoPeriodo >= 0 ? 'de ganancia' : 'de pérdida'} en el período</small>
                            </div>
                        </div>
                        <div className="panel-cuerpo">
                            <GraficoColumnas datos={meses} series={SERIES} />
                        </div>
                    </section>
                </div>
                <div className="col-xl-4">
                    <section className="panel h-100">
                        <div className="panel-cabecera">
                            <div>
                                <h2>Por cobrar en cada condominio</h2>
                                <p>De mayor a menor deuda</p>
                            </div>
                        </div>
                        <div className="panel-cuerpo">
                            {deudaPorCondominio.length === 0
                                ? <div className="panel-vacio">Todos los condominios están al día.</div>
                                : <BarrasHorizontales datos={deudaPorCondominio} clase="serie-2" />}
                        </div>
                    </section>
                </div>
            </div>

            <section className="panel panel-tabla">
                <div className="panel-cabecera">
                    <div>
                        <h2>Comparación por condominio</h2>
                        <p>Elija uno para ver su panel con el detalle</p>
                    </div>
                </div>
                <div className="table-responsive">
                    <table className="table table-hover tabla">
                        <thead>
                            <tr>
                                <th>Condominio</th>
                                <th className="text-end">Departamentos</th>
                                <th className="text-end">Disponible</th>
                                <th className="text-end">Resultado del mes</th>
                                <th className="text-end">Por cobrar</th>
                                <th className="text-end">En mora</th>
                                <th className="columna-progreso">Cobranza</th>
                                <th className="text-end columna-acciones">Acciones</th>
                            </tr>
                        </thead>
                        <tbody>
                            {condominios.map((c) => {
                                let resultado = resultadoMes(c);
                                let porcentaje = porcentajeCobrado(Number(c.cobrado), Number(c.por_cobrar));
                                return (
                                    <tr key={c.id_condominio}>
                                        <td>
                                            <span className="fw-semibold">{c.nombre}</span>
                                            {c.id_condominio === usuario.id_condominio && <span className="etiqueta ms-2">Actual</span>}
                                            <span className="secundario">{c.direccion}</span>
                                        </td>
                                        <td className="text-end numero">{c.departamentos}</td>
                                        <td className={'text-end numero fw-semibold' + (disponible(c) < 0 ? ' baja' : '')}>{dineroConSigno(disponible(c))}</td>
                                        <td className={'text-end numero' + (resultado < 0 ? ' baja' : ' sube')}>{dineroConSigno(resultado)}</td>
                                        <td className="text-end numero">{dinero(c.por_cobrar)}</td>
                                        <td className={'text-end numero' + (Number(c.en_mora) > 0 ? ' texto-deuda' : '')}>{dinero(c.en_mora)}</td>
                                        <td className="columna-progreso">
                                            <BarraProgreso valor={Number(c.cobrado)} total={Number(c.cobrado) + Number(c.por_cobrar)} />
                                            <span className="secundario numero">{porcentaje.toFixed(0)}% cobrado</span>
                                        </td>
                                        <td className="text-end text-nowrap columna-acciones">
                                            <button type="button" className="btn btn-light btn-sm" onClick={() => verCondominio(c.id_condominio)}>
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
                                <th className="text-end numero">{sumar(condominios, 'departamentos')}</th>
                                <th className="text-end numero">{dineroConSigno(totalDisponible)}</th>
                                <th className="text-end numero">{dineroConSigno(totalResultado)}</th>
                                <th className="text-end numero">{dinero(porCobrar)}</th>
                                <th className="text-end numero">{dinero(enMora)}</th>
                                <th className="numero">{cobranza.toFixed(0)}% cobrado</th>
                                <th></th>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </section>
        </>
    );
}

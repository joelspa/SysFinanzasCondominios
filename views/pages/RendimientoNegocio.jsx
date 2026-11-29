import { useState } from 'react';
import useDatos from '../hooks/useDatos';
import Icono from '../components/Icono';
import Indicador from '../components/Indicador';
import Cargando from '../components/Cargando';
import Alerta from '../components/Alerta';
import Nota from '../components/Nota';
import CifraAnimada from '../components/CifraAnimada';
import BarraProgreso from '../components/BarraProgreso';
import Opciones from '../components/Opciones';
import { GraficoColumnas, BarrasHorizontales } from '../components/Graficos';
import { dinero, dineroConSigno, formatoFecha, mesCorto, mesLargo, mesAbreviado, desplazarMes, capitalizar, sumar, cantidad } from '../formato';
import { PERIODOS_NEGOCIO } from '../opciones';
import { variacion, margen, delCondominio, totales, porMes, porTipo, ordenar } from '../logica/negocio';
import { porcentaje, irA } from '../logica/resumen';

const SERIES = [
    { clave: 'ingresos', etiqueta: 'Ingresos', clase: 'serie-1' },
    { clave: 'gastos', etiqueta: 'Gastos', clase: 'serie-2' }
];

// Columnas de la tabla de rendimiento que se pueden ordenar
const COLUMNAS = [
    { campo: 'nombre', texto: 'Condominio' },
    { campo: 'ingresos', texto: 'Ingresos', numero: true },
    { campo: 'egresos', texto: 'Gastos', numero: true },
    { campo: 'resultado', texto: 'Resultado', numero: true },
    { campo: 'margen', texto: 'Margen', numero: true },
    { campo: 'aporte', texto: 'Aporte al total' }
];

// '2025-12' a '2026-11' -> 'Dic 2025 a Nov 2026'; un solo mes -> 'Noviembre 2026'
function textoRango(primero, ultimo) {
    return primero === ultimo ? capitalizar(mesLargo(primero)) : mesAbreviado(primero) + ' a ' + mesAbreviado(ultimo);
}

// '12%' o '—' cuando no se puede calcular (por ejemplo, el margen sin ingresos)
const textoPorcentaje = (valor) => valor === null ? '—' : valor.toFixed(0) + '%';

// Cómo cambió una cifra respecto al período anterior, con palabras y color (nunca solo color).
//   mejorSiSube: false para los gastos (que suban es malo)
function Variacion({ actual, anterior, mejorSiSube = true }) {
    let cambio = variacion(actual, anterior);
    if (cambio === null) {
        return <span className="indicador-detalle">Sin datos del período anterior para comparar</span>;
    }
    let bueno = mejorSiSube ? cambio >= 0 : cambio <= 0;
    return (
        <span className="indicador-detalle">
            <b className={bueno ? 'sube' : 'baja'}>{cambio >= 0 ? 'Sube' : 'Baja'} {Math.abs(cambio).toFixed(0)}%</b> respecto
            al período anterior ({dineroConSigno(anterior)})
        </span>
    );
}

// Rendimiento del negocio (solo el administrador): cuánto entró y salió en todos los condominios en un
// período, el resultado y el margen, comparado con el período anterior del mismo largo.
// El filtro de condominio cambia los indicadores, la evolución y los tipos; la tabla siempre compara a todos.
export default function RendimientoNegocio() {
    const [periodo, setPeriodo] = useState('12m');
    const [idCondominio, setIdCondominio] = useState('');
    const [orden, setOrden] = useState({ campo: 'ingresos', descendente: true });
    const [mensaje, setMensaje] = useState(null);
    const negocio = useDatos('/api/negocio/obtenerRendimiento?periodo=' + periodo, null);
    if (!negocio.datos) {
        return <Cargando texto="Cargando el rendimiento del negocio..." error={negocio.error && 'No se pudo cargar: ' + negocio.error} />;
    }

    const { Condominios: condominios, Meses, IngresosPorTipo, EgresosPorTipo, Rango: rango } = negocio.datos;
    const elegido = condominios.find((c) => String(c.id_condominio) === idCondominio);
    const t = totales(delCondominio(condominios, idCondominio));
    const resultado = t.ingresos - t.egresos;
    const resultadoAnterior = t.ingresos_anterior - t.egresos_anterior;
    const margenActual = margen(t.ingresos, t.egresos);
    const margenAnterior = margen(t.ingresos_anterior, t.egresos_anterior);
    const cantidadMeses = rango.meses.length;
    const totalIngresos = sumar(condominios, 'ingresos');

    const primero = rango.meses[0];
    const ultimo = rango.meses[cantidadMeses - 1];
    // Si el período llega hasta hoy, el anterior termina en el mismo día del mes (ej. «dic 2024 al 28 nov 2025»)
    const ultimoDiaAnterior = new Date(rango.hastaAnterior + 'T12:00:00');
    ultimoDiaAnterior.setDate(ultimoDiaAnterior.getDate() - 1);
    const textoAnterior = rango.incluyeHoy
        ? mesAbreviado(rango.desdeAnterior.slice(0, 7)) + ' al ' + formatoFecha(ultimoDiaAnterior.toLocaleDateString('en-CA'))
        : textoRango(rango.desdeAnterior.slice(0, 7), desplazarMes(rango.hastaAnterior.slice(0, 7), -1));

    // Evolución mes a mes de lo elegido (todos sumados o un condominio)
    const meses = porMes(rango.meses, delCondominio(Meses, idCondominio)).map((f) => ({
        clave: f.mes, etiqueta: mesCorto(f.mes), detalle: capitalizar(mesLargo(f.mes)),
        valores: { ingresos: f.ingresos, gastos: f.egresos },
        nota: (f.ingresos - f.egresos >= 0 ? 'Ganancia ' : 'Pérdida ') + dinero(Math.abs(f.ingresos - f.egresos))
    }));
    // Ingresos y gastos de cada condominio, para compararlos
    const comparacion = condominios.map((c) => ({
        clave: String(c.id_condominio), etiqueta: c.nombre, detalle: c.nombre,
        valores: { ingresos: Number(c.ingresos), gastos: Number(c.egresos) },
        nota: 'Resultado ' + dineroConSigno(Number(c.ingresos) - Number(c.egresos))
    }));
    const ingresosPorTipo = porTipo(delCondominio(IngresosPorTipo, idCondominio));
    const egresosPorTipo = porTipo(delCondominio(EgresosPorTipo, idCondominio));
    const conPorcentaje = (lista) => lista.map((d) => ({ ...d, etiqueta: d.etiqueta + ' · ' + textoPorcentaje(porcentaje(d.valor, sumar(lista, 'valor'))) }));
    const ordenados = ordenar(condominios, orden.campo, orden.descendente, totalIngresos);

    // Un clic en la misma columna invierte el orden; en otra, ordena por ella (los números de mayor a menor)
    function ordenarPor(campo) {
        setOrden(orden.campo === campo ? { campo, descendente: !orden.descendente } : { campo, descendente: campo !== 'nombre' });
    }

    return (
        <>
            <div className="encabezado">
                <div>
                    <h1>Rendimiento del negocio</h1>
                    <p>
                        {textoRango(primero, ultimo)}{rango.incluyeHoy && ' (hasta hoy)'} · comparado con {textoAnterior}
                        {elegido ? ' · ' + elegido.nombre : ' · ' + cantidad(condominios.length, 'condominio', 'condominios')}
                    </p>
                </div>
                <div className="encabezado-acciones selectores-negocio no-imprimir">
                    <select className="form-select" aria-label="Período" value={periodo} onChange={(e) => setPeriodo(e.target.value)}>
                        <Opciones lista={PERIODOS_NEGOCIO} />
                    </select>
                    <select className="form-select" aria-label="Condominio" value={idCondominio} onChange={(e) => setIdCondominio(e.target.value)}>
                        <option value="">Todos los condominios</option>
                        {condominios.map((c) => <option key={c.id_condominio} value={c.id_condominio}>{c.nombre}</option>)}
                    </select>
                    <button className="btn btn-light" onClick={() => window.print()}><Icono nombre="imprimir" tamano={16} /> Imprimir</button>
                </div>
            </div>

            {/* Si falló la carga de otro período, siguen las cifras del anterior: se avisa para que no se lean como del elegido */}
            {negocio.error && (
                <div className="mb-4">
                    <Nota tono="critico" titulo="No se pudo cargar el período elegido">
                        Se siguen mostrando las cifras de {textoRango(primero, ultimo)}. {negocio.error}
                    </Nota>
                </div>
            )}

            <div className="row g-3 mb-4 indicadores" data-guia="indicadores">
                <div className="col-sm-6 col-xl-3">
                    <Indicador etiqueta="Ingresos" icono="ingresos" valor={<CifraAnimada valor={t.ingresos} formato={dinero} />}>
                        <Variacion actual={t.ingresos} anterior={t.ingresos_anterior} />
                    </Indicador>
                </div>
                <div className="col-sm-6 col-xl-3">
                    <Indicador etiqueta="Gastos" icono="gastos" valor={<CifraAnimada valor={t.egresos} formato={dinero} />}>
                        <Variacion actual={t.egresos} anterior={t.egresos_anterior} mejorSiSube={false} />
                    </Indicador>
                </div>
                <div className="col-sm-6 col-xl-3">
                    <Indicador etiqueta="Resultado" icono="balanza" tono={resultado < 0 ? 'critico' : ''}
                        valor={<span className={resultado < 0 ? 'baja' : ''}><CifraAnimada valor={resultado} formato={dineroConSigno} /></span>}>
                        <Variacion actual={resultado} anterior={resultadoAnterior} />
                    </Indicador>
                </div>
                <div className="col-sm-6 col-xl-3">
                    <Indicador etiqueta="Margen" ayuda="margen" icono="grafico" tono={margenActual !== null && margenActual < 0 ? 'critico' : ''}
                        valor={textoPorcentaje(margenActual)}>
                        <span className="indicador-detalle">
                            {margenAnterior === null ? 'Sin datos del período anterior para comparar' : 'En el período anterior: ' + textoPorcentaje(margenAnterior)}
                        </span>
                        {margenActual !== null && <div className="medidor"><span style={{ width: Math.max(margenActual, 0) + '%' }}></span></div>}
                    </Indicador>
                </div>
            </div>

            <section className="panel mb-4">
                <div className="panel-cabecera">
                    <div>
                        <h2>Evolución mes a mes</h2>
                        <p>{elegido ? elegido.nombre : 'Todos los condominios sumados'} · sin movimientos anulados</p>
                    </div>
                    <div className="text-end">
                        <span className={'panel-total' + (resultado < 0 ? ' baja' : '')}>{dineroConSigno(resultado)}</span>
                        <small className="secundario">{resultado >= 0 ? 'de ganancia' : 'de pérdida'} en el período</small>
                    </div>
                </div>
                <div className="panel-cuerpo">
                    <GraficoColumnas datos={meses} series={SERIES} resaltarUltimo={rango.clave !== 'anio_anterior'} />
                </div>
            </section>

            <section className="panel panel-tabla mb-4">
                <div className="panel-cabecera">
                    <div>
                        <h2>Rendimiento por condominio</h2>
                        <p>Todos los condominios en el período · haga clic en un encabezado para ordenar</p>
                    </div>
                </div>
                <div className="panel-cuerpo">
                    <GraficoColumnas datos={comparacion} series={SERIES} resaltarUltimo={false} columna="Condominio" />
                </div>
                <div className="table-responsive">
                    <table className="table table-hover tabla">
                        <thead>
                            <tr>
                                {COLUMNAS.map((col) => {
                                    let activa = orden.campo === col.campo;
                                    return (
                                        <th key={col.campo} className={col.numero ? 'text-end' : ''}
                                            aria-sort={activa ? (orden.descendente ? 'descending' : 'ascending') : 'none'}>
                                            <button type="button" className={'boton-orden' + (activa ? ' activa' : '')} onClick={() => ordenarPor(col.campo)}>
                                                {col.texto}
                                                {activa && <Icono nombre="flecha" tamano={13} className={orden.descendente ? 'flecha-abajo' : 'flecha-arriba'} />}
                                            </button>
                                        </th>
                                    );
                                })}
                            </tr>
                        </thead>
                        <tbody>
                            {ordenados.map((c) => {
                                let ingresos = Number(c.ingresos);
                                let resultadoC = ingresos - Number(c.egresos);
                                let cambio = variacion(ingresos, c.ingresos_anterior);
                                let aporte = porcentaje(ingresos, totalIngresos);
                                return (
                                    <tr key={c.id_condominio} className={String(c.id_condominio) === idCondominio ? 'fila-elegida' : ''}>
                                        <td>
                                            <span className="fw-semibold text-nowrap">{c.nombre}</span>
                                            <button type="button" className="btn btn-link btn-sm p-0 d-block no-imprimir" onClick={() => irA(c.id_condominio, '/', setMensaje)}>
                                                Ver panel
                                            </button>
                                        </td>
                                        <td className="text-end numero">
                                            {dinero(ingresos)}
                                            {cambio !== null && (
                                                <span className={'secundario ' + (cambio >= 0 ? 'sube' : 'baja')}>{cambio >= 0 ? 'Sube' : 'Baja'} {Math.abs(cambio).toFixed(0)}%</span>
                                            )}
                                        </td>
                                        <td className="text-end numero">{dinero(c.egresos)}</td>
                                        <td className={'text-end numero fw-semibold' + (resultadoC < 0 ? ' baja' : ' sube')}>{dineroConSigno(resultadoC)}</td>
                                        <td className="text-end numero">{textoPorcentaje(margen(ingresos, c.egresos))}</td>
                                        <td className="columna-progreso">
                                            <BarraProgreso valor={ingresos} total={totalIngresos} />
                                            <span className="secundario numero">{textoPorcentaje(aporte)} de los ingresos</span>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                        <tfoot>
                            <tr>
                                <th>Total</th>
                                <th className="text-end numero">{dinero(totalIngresos)}</th>
                                <th className="text-end numero">{dinero(sumar(condominios, 'egresos'))}</th>
                                <th className="text-end numero">{dineroConSigno(totalIngresos - sumar(condominios, 'egresos'))}</th>
                                <th className="text-end numero">{textoPorcentaje(margen(totalIngresos, sumar(condominios, 'egresos')))}</th>
                                <th className="numero">{totalIngresos > 0 ? '100%' : '—'}</th>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </section>

            <div className="row g-4 mb-4">
                <div className="col-lg-6">
                    <section className="panel h-100">
                        <div className="panel-cabecera">
                            <div>
                                <h2>De dónde viene el dinero</h2>
                                <p>Ingresos por tipo · {elegido ? elegido.nombre : 'todos los condominios'}: {dinero(t.ingresos)}</p>
                            </div>
                        </div>
                        <div className="panel-cuerpo">
                            {ingresosPorTipo.length === 0
                                ? <div className="panel-vacio">No hubo ingresos en este período.</div>
                                : <BarrasHorizontales datos={conPorcentaje(ingresosPorTipo)} clase="serie-1" />}
                        </div>
                    </section>
                </div>
                <div className="col-lg-6">
                    <section className="panel h-100">
                        <div className="panel-cabecera">
                            <div>
                                <h2>A dónde va el dinero</h2>
                                <p>Gastos por tipo · {elegido ? elegido.nombre : 'todos los condominios'}: {dinero(t.egresos)}</p>
                            </div>
                        </div>
                        <div className="panel-cuerpo">
                            {egresosPorTipo.length === 0
                                ? <div className="panel-vacio">No hubo gastos en este período.</div>
                                : <BarrasHorizontales datos={conPorcentaje(egresosPorTipo)} clase="serie-2" />}
                        </div>
                    </section>
                </div>
            </div>

            <section className="panel panel-tabla">
                <div className="panel-cabecera">
                    <div>
                        <h2>Indicadores por departamento</h2>
                        <p>Promedios por mes del período · la cobranza es lo cobrado de los cargos emitidos en esos meses</p>
                    </div>
                </div>
                <div className="table-responsive">
                    <table className="table tabla">
                        <thead>
                            <tr>
                                <th>Condominio</th>
                                <th className="text-end">Departamentos</th>
                                <th className="text-end">Ingreso por departamento</th>
                                <th className="text-end">Gasto por departamento</th>
                                <th className="columna-progreso">Cobranza del período</th>
                                <th className="text-end">Morosidad hoy</th>
                            </tr>
                        </thead>
                        <tbody>
                            {condominios.map((c) => {
                                let conDepartamentos = c.departamentos > 0;
                                let porDepartamento = (monto) => conDepartamentos
                                    ? <>{dinero(Number(monto) / c.departamentos / rango.mesesTranscurridos)}<span className="secundario">al mes</span></>
                                    : '—';
                                return (
                                    <tr key={c.id_condominio} className={String(c.id_condominio) === idCondominio ? 'fila-elegida' : ''}>
                                        <td className="fw-semibold text-nowrap">{c.nombre}</td>
                                        <td className="text-end numero">{c.departamentos}</td>
                                        <td className="text-end numero">{porDepartamento(c.ingresos)}</td>
                                        <td className="text-end numero">{porDepartamento(c.egresos)}</td>
                                        <td className="columna-progreso">
                                            <BarraProgreso valor={Number(c.cobrado)} total={Number(c.emitido)} />
                                            <span className="secundario numero" title={dinero(c.cobrado) + ' de ' + dinero(c.emitido)}>
                                                {Number(c.emitido) > 0 ? textoPorcentaje(porcentaje(c.cobrado, c.emitido)) + ' cobrado' : 'Sin cargos en el período'}
                                            </span>
                                        </td>
                                        <td className={'text-end numero' + (c.departamentos_en_mora > 0 ? ' texto-deuda' : '')}>
                                            {conDepartamentos ? textoPorcentaje(porcentaje(c.departamentos_en_mora, c.departamentos)) : '—'}
                                            {conDepartamentos && <span className="secundario">{c.departamentos_en_mora} de {c.departamentos}</span>}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            </section>

            <Alerta mensaje={mensaje} onCerrar={() => setMensaje(null)} />
        </>
    );
}

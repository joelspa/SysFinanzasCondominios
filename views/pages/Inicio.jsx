import useDatos from '../hooks/useDatos';
import Icono from '../components/Icono';
import Estado from '../components/Estado';
import Indicador from '../components/Indicador';
import Cargando from '../components/Cargando';
import Nota from '../components/Nota';
import CifraAnimada from '../components/CifraAnimada';
import PrimerosPasos from '../secciones/PrimerosPasos';
import { GraficoColumnas, BarraEstados, BarrasHorizontales } from '../components/Graficos';
import { dinero, dineroConSigno, formatoFecha, hoy, mesActual, desplazarMes, mesCorto, mesLargo, capitalizar, sumar, cantidad } from '../formato';
import { enlaceFicha } from '../logica/departamentos';
import { esCuotaFutura } from '../logica/pagos';
import { porcentaje, nombreResultado, resultadoConSigno } from '../logica/resumen';
import { CONCEPTO_EXPENSAS } from '../opciones';

const SERIES = [
    { clave: 'ingresos', etiqueta: 'Ingresos', clase: 'serie-1' },
    { clave: 'gastos', etiqueta: 'Gastos', clase: 'serie-2' }
];

function saludo() {
    let hora = new Date().getHours();
    if (hora < 12) {
        return 'Buenos días';
    }
    return hora < 19 ? 'Buenas tardes' : 'Buenas noches';
}

// Pagos y gastos juntos, del más reciente al más antiguo
function ultimosMovimientos(ingresos, egresos, cantidad) {
    let lista = ingresos.map((i) => ({
        clave: 'i' + i.id_ingreso, fecha: i.fecha, entrada: true, etiqueta: i.departamento || 'Condominio',
        concepto: i.concepto, monto: i.monto, anulado: i.estado === 'anulado', enlace: '/ingreso/comprobante?id=' + i.id_ingreso
    })).concat(egresos.map((e) => ({
        clave: 'e' + e.id_egreso, fecha: e.fecha, entrada: false, etiqueta: 'Gasto',
        concepto: e.concepto, monto: e.monto, anulado: e.estado === 'anulado', enlace: '/egreso/comprobante?id=' + e.id_egreso
    })));
    return lista.sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, cantidad);
}

// Panel principal del condominio en el que se trabaja: indicadores calculados con los datos de cargos,
// ingresos, gastos y departamentos. El resumen de todos los condominios está en Resumen ejecutivo.
// Las cifras usan las mismas palabras y reglas que el Resumen ejecutivo (deuda de hoy, en mora, cobranza del mes).
export default function Inicio({ usuario }) {
    const cargos = useDatos('/api/cargo/obtenerCargos', { Cargos: [], Departamentos: [] });
    const ingresos = useDatos('/api/ingreso/obtenerIngresos', { Ingresos: [], Departamentos: [], Tipos: [], Pendientes: [] });
    const egresos = useDatos('/api/egreso/obtenerEgresos', { Egresos: [], Tipos: [], Caja: {} });
    const departamentos = useDatos('/api/departamento/obtenerDepartamentos', { Departamentos: [], Tipos: [] });

    const fuentes = [cargos, ingresos, egresos, departamentos];
    const error = fuentes.map((f) => f.error).find((e) => e);
    if (error || fuentes.some((f) => f.cargando)) {
        return <Cargando texto="Cargando el panel..." error={error && 'No se pudieron cargar los datos del panel: ' + error} />;
    }

    const listaCargos = cargos.datos.Cargos;
    const listaDepartamentos = departamentos.datos.Departamentos;
    const caja = egresos.datos.Caja;

    // Solo cuentan los movimientos registrados (los anulados no)
    const pagos = ingresos.datos.Ingresos.filter((i) => i.estado === 'registrado');
    const gastos = egresos.datos.Egresos.filter((e) => e.estado === 'registrado');
    const esteMes = mesActual();
    const delMes = (lista, mes) => lista.filter((m) => m.fecha.startsWith(mes));

    const saldoCaja = Number(caja.saldo);
    const entradaMes = sumar(delMes(pagos, esteMes));
    const salidaMes = sumar(delMes(gastos, esteMes));
    const resultadoMes = entradaMes - salidaMes;

    const meses = [5, 4, 3, 2, 1, 0].map((n) => {
        let clave = desplazarMes(esteMes, -n);
        let entrada = sumar(delMes(pagos, clave));
        let salida = sumar(delMes(gastos, clave));
        let resultado = entrada - salida;
        return {
            clave, etiqueta: capitalizar(mesCorto(clave)), detalle: capitalizar(mesLargo(clave)),
            valores: { ingresos: entrada, gastos: salida },
            nota: nombreResultado(resultado) + ' ' + resultadoConSigno(resultado)
        };
    });
    const resultadoPeriodo = meses.reduce((suma, m) => suma + m.valores.ingresos - m.valores.gastos, 0);

    // Gastos por tipo de los mismos 6 meses del gráfico
    const desde = meses[0].clave;
    const gastosRecientes = gastos.filter((e) => e.fecha.slice(0, 7) >= desde);
    const gastosPorTipo = egresos.datos.Tipos
        .map((t) => ({ etiqueta: t.nombre, valor: sumar(gastosRecientes.filter((e) => e.id_tipo_egreso == t.id_tipo_egreso)) }))
        .filter((t) => t.valor > 0)
        .sort((a, b) => b.valor - a.valor);

    // Deuda de hoy: lo que se debe sin las cuotas de un plan de pagos de los meses que vienen (se muestran aparte).
    // En mora: la parte vencida.
    const actuales = listaCargos.filter((c) => !esCuotaFutura(c));
    const enPlanesAFuturo = sumar(listaCargos.filter(esCuotaFutura), 'saldo');
    const vencidos = actuales.filter((c) => c.estado === 'vencido');
    const deudaHoy = sumar(actuales, 'saldo');
    const departamentosEnMora = new Set(vencidos.map((c) => c.id_departamento));

    // Cobranza del mes, con la misma regla que el Resumen ejecutivo: de los cargos de este mes (sin los anulados),
    // emitido = monto menos lo que pasó a un plan de pagos (se cobra en las cuotas del plan) y cobrado = lo pagado
    const cargosDelMes = listaCargos.filter((c) => c.periodo === esteMes && c.estado !== 'anulado');
    const cobrado = sumar(cargosDelMes, 'pagado');
    const enPlan = sumar(cargosDelMes, 'en_plan');
    const pendiente = sumar(cargosDelMes, 'saldo');
    const emitido = sumar(cargosDelMes) - enPlan;
    const porcentajeCobrado = porcentaje(cobrado, emitido);

    // Departamentos activos que todavía no tienen la expensa de este mes (falta emitirla)
    const activos = listaDepartamentos.filter((d) => d.estado === 'activo');
    const conExpensa = new Set(listaCargos.filter((c) => c.concepto === CONCEPTO_EXPENSAS && c.periodo === esteMes)
        .map((c) => c.id_departamento));
    const sinExpensa = activos.filter((d) => !conExpensa.has(d.id_departamento)).length;

    // Los departamentos que más deben hoy (deuda_hoy viene del servidor: services/deuda.js)
    const morosos = listaDepartamentos
        .map((d) => ({ ...d, deuda: Number(d.deuda_hoy) }))
        .filter((d) => d.deuda > 0)
        .sort((a, b) => b.deuda - a.deuda).slice(0, 6);
    const movimientos = ultimosMovimientos(ingresos.datos.Ingresos, egresos.datos.Egresos, 6);

    return (
        <>
            <div className="encabezado">
                <div>
                    <h1>{saludo()}, {usuario.nombre.split(' ')[0]}</h1>
                    <p>Resumen financiero del condominio al {formatoFecha(hoy())}.</p>
                </div>
                {/* «Registrar pago» ya está en la barra superior de todas las pantallas */}
                <div className="encabezado-acciones">
                    {usuario.condominios.length > 1 && (
                        <a className="btn btn-light" href="/resumen"><Icono nombre="grafico" tamano={16} /> Todos los condominios</a>
                    )}
                    <a className="btn btn-outline-primary" href="/egreso?nuevo=1"><Icono nombre="gastos" tamano={16} /> Registrar gasto</a>
                </div>
            </div>

            <PrimerosPasos usuario={usuario} tipos={departamentos.datos.Tipos} departamentos={listaDepartamentos}
                cargos={listaCargos} ingresos={ingresos.datos.Ingresos} />

            {/* Si todavía no hay ningún cargo, esto ya lo indica «Primeros pasos» */}
            {sinExpensa > 0 && listaCargos.length > 0 && (
                <div className="mb-3">
                    <Nota tono="aviso" titulo={(sinExpensa === 1 ? 'Falta ' : 'Faltan ') + cantidad(sinExpensa, 'expensa', 'expensas') + ' de ' + mesLargo(esteMes)}>
                        <div className="mt-2">
                            <a className="btn btn-sm btn-outline-primary" href="/cargo?generar=1">
                                <Icono nombre="generar" tamano={14} /> Generar expensas
                            </a>
                        </div>
                    </Nota>
                </div>
            )}

            <div className="row g-3 mb-4 indicadores" data-guia="indicadores">
                <div className="col-sm-6 col-xl-4">
                    <Indicador etiqueta="Disponible" ayuda="disponible" icono="caja" tono={saldoCaja < 0 ? 'critico' : ''}
                        valor={<CifraAnimada valor={saldoCaja} formato={dineroConSigno} />}>
                        <a className="indicador-detalle enlace" href="/caja">
                            Caja {dineroConSigno(caja.efectivo)} · Banco {dineroConSigno(caja.banco)}
                        </a>
                    </Indicador>
                </div>
                <div className="col-sm-6 col-xl-4">
                    <Indicador etiqueta={nombreResultado(resultadoMes) + ' del mes'} ayuda="resultadoMes" icono="balanza" tono={resultadoMes < 0 ? 'critico' : ''}
                        valor={<span className={resultadoMes < 0 ? 'baja' : ''}><CifraAnimada valor={resultadoMes} formato={resultadoConSigno} /></span>}>
                        <span className="indicador-detalle">
                            {capitalizar(mesLargo(esteMes))} · entró {dinero(entradaMes)} · salió {dinero(salidaMes)}
                        </span>
                    </Indicador>
                </div>
                <div className="col-sm-12 col-xl-4">
                    <Indicador etiqueta="Deuda de hoy" ayuda="deudaHoy" icono="reloj" tono="aviso"
                        valor={<CifraAnimada valor={deudaHoy} formato={dinero} />}>
                        <span className="indicador-detalle">
                            {departamentosEnMora.size === 0 ? 'Nada en mora'
                                : <><b className="baja">{dinero(sumar(vencidos, 'saldo'))} en mora</b> · {cantidad(departamentosEnMora.size, 'departamento', 'departamentos')}</>}
                            {enPlanesAFuturo > 0 && <> · {dinero(enPlanesAFuturo)} en planes de pago, a futuro</>}
                        </span>
                    </Indicador>
                </div>
            </div>

            <div className="row g-4 mb-4">
                <div className="col-xl-8">
                    <section className="panel h-100">
                        <div className="panel-cabecera">
                            <div>
                                <h2>Ingresos y gastos de los últimos 6 meses</h2>
                            </div>
                            <div className="text-end">
                                <span className={'panel-total' + (resultadoPeriodo < 0 ? ' baja' : '')}>{resultadoConSigno(resultadoPeriodo)}</span>
                                <small className="secundario">{nombreResultado(resultadoPeriodo)} de los 6 meses</small>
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
                                <h2>Cobranza de {mesLargo(esteMes)}</h2>
                                <p>De los cargos emitidos para este mes</p>
                            </div>
                        </div>
                        <div className="panel-cuerpo">
                            {cargosDelMes.length === 0 ? (
                                <div className="panel-vacio">Todavía no hay cargos de {mesLargo(esteMes)}.</div>
                            ) : (
                                <>
                                    <div className="cifra-grande">
                                        {porcentajeCobrado.toFixed(0)}%<small>cobrado</small>
                                    </div>
                                    <p className="secundario mb-3">{dinero(cobrado)} de {dinero(emitido)}</p>
                                    {/* Lo que pasó a un plan de pagos no se cuenta en lo emitido: se cobra en las cuotas del plan */}
                                    <BarraEstados segmentos={[
                                        { clave: 'cobrado', etiqueta: 'Cobrado', tono: 'bueno', monto: cobrado },
                                        ...(enPlan > 0 ? [{ clave: 'plan', etiqueta: 'En plan de pagos', tono: 'tono-plan', monto: enPlan, detalle: 'Se cobra en las cuotas del plan' }] : []),
                                        { clave: 'pendiente', etiqueta: 'Pendiente', tono: 'aviso', monto: pendiente }
                                    ]} />
                                </>
                            )}
                        </div>
                    </section>
                </div>
            </div>

            <div className="row g-4">
                <div className="col-lg-6 col-xl-4">
                    <section className="panel h-100 d-flex flex-column">
                        <div className="panel-cabecera">
                            <div>
                                <h2>Departamentos con deuda</h2>
                                <p>De mayor a menor deuda de hoy</p>
                            </div>
                        </div>
                        {morosos.length === 0 ? (
                            <div className="panel-vacio">Todos los departamentos están al día.</div>
                        ) : (
                            <ul className="lista">
                                {morosos.map((d) => (
                                    <li key={d.id_departamento}>
                                        <a className="etiqueta enlace-etiqueta" href={enlaceFicha(d.id_departamento)}>{d.numero}</a>
                                        <span className="flex-grow-1 text-truncate">
                                            {d.propietario || 'Sin propietario'}
                                            <span className="d-block mt-1">
                                                <Estado valor={departamentosEnMora.has(d.id_departamento) ? 'vencido' : 'pendiente'} />
                                            </span>
                                        </span>
                                        <span className="numero fw-semibold texto-deuda">{dinero(d.deuda)}</span>
                                    </li>
                                ))}
                            </ul>
                        )}
                        <a className="panel-pie" href="/cargo">Ver cuentas por cobrar <Icono nombre="flecha" tamano={16} /></a>
                    </section>
                </div>

                <div className="col-lg-6 col-xl-4">
                    <section className="panel h-100 d-flex flex-column">
                        <div className="panel-cabecera">
                            <div>
                                <h2>Últimos movimientos</h2>
                                <p>Pagos recibidos y gastos</p>
                            </div>
                        </div>
                        {movimientos.length === 0 ? (
                            <div className="panel-vacio">Aún no hay movimientos registrados.</div>
                        ) : (
                            <ul className="lista">
                                {movimientos.map((m) => (
                                    <li key={m.clave} className={m.anulado ? 'anulado' : ''}>
                                        <span className={'etiqueta' + (m.entrada ? '' : ' etiqueta-gasto')}>{m.etiqueta}</span>
                                        <a className="flex-grow-1 text-truncate enlace" href={m.enlace}>
                                            {m.concepto}
                                            <small className="secundario">{formatoFecha(m.fecha)}{m.anulado && ' · anulado'}</small>
                                        </a>
                                        <span className={'numero fw-semibold monto' + (m.entrada ? ' sube' : '')}>
                                            {m.entrada ? '+' : '−'}{dinero(m.monto)}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                        <div className="panel-pie-doble">
                            <a href="/ingreso">Ver ingresos</a>
                            <a href="/egreso">Ver gastos</a>
                        </div>
                    </section>
                </div>

                <div className="col-lg-12 col-xl-4">
                    <section className="panel h-100">
                        <div className="panel-cabecera">
                            <div>
                                <h2>Gastos por tipo</h2>
                                <p>Últimos 6 meses</p>
                            </div>
                        </div>
                        <div className="panel-cuerpo">
                            {gastosPorTipo.length === 0
                                ? <div className="panel-vacio">No hubo gastos en los últimos 6 meses.</div>
                                : <BarrasHorizontales datos={gastosPorTipo} clase="serie-2" />}
                        </div>
                    </section>
                </div>
            </div>
        </>
    );
}

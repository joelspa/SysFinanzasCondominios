import useDatos from '../hooks/useDatos';
import { parametro } from '../ruta';
import { dinero, formatoFecha, capitalizar, mesLargo, montoEnLetras } from '../formato';
import Cargando from '../components/Cargando';
import Membrete from '../components/Membrete';
import Icono from '../components/Icono';
import { DatosComprobante } from '../secciones/DocumentoComprobante';

// Marca del documento cuando el plan se cerró antes de terminar
const SELLOS = { anulado: 'ANULADO', incumplido: 'INCUMPLIDO' };
const CIERRES = { anulado: 'Plan anulado', incumplido: 'Plan dado por incumplido' };

// Convenio del plan de pagos, listo para imprimir y firmar: la deuda que entró al plan, sus cuotas y el compromiso.
// Mismo formato que el recibo (DocumentoComprobante).
export default function ConvenioPlan() {
    const idPlan = parametro('id');
    const convenio = useDatos('/api/plan-pago/obtenerConvenio?id=' + idPlan, null);
    const condominio = useDatos('/api/condominio/obtenerCondominio', null);
    if (!convenio.datos || !condominio.datos) {
        return <Cargando texto="Cargando el convenio..." error={convenio.error || condominio.error} />;
    }

    const { Plan: plan, Cargos: cargos, Cuotas: cuotas } = convenio.datos;
    const sello = SELLOS[plan.estado];

    return (
        <>
            <div className="comprobante-acciones no-imprimir">
                <a className="volver mb-0" href="/plan-pago"><Icono nombre="volver" tamano={16} /> Planes de pago</a>
                <button className="btn btn-primary" onClick={() => window.print()}>
                    <Icono nombre="imprimir" tamano={16} /> Imprimir o guardar PDF
                </button>
            </div>

            <article className={'panel comprobante documento-largo' + (sello ? ' comprobante-anulado' : '')}>
                {sello && <div className="sello-anulado" aria-hidden="true">{sello}</div>}

                <header className="comprobante-cabecera">
                    <Membrete condominio={condominio.datos} />
                    <div className="text-end">
                        <span className="secundario">Convenio de plan de pagos</span>
                        <strong className="comprobante-numero">N.º {plan.id_plan_pago}</strong>
                    </div>
                </header>

                <DatosComprobante datos={[
                    { etiqueta: 'Fecha', valor: formatoFecha(plan.fecha) },
                    { etiqueta: 'Departamento', valor: plan.departamento },
                    { etiqueta: 'Propietario', valor: plan.propietario },
                    { etiqueta: 'CI o NIT', valor: plan.propietario_documento },
                    ...(plan.numero_acta ? [{ etiqueta: 'Acta', valor: plan.numero_acta }] : [])
                ]} />

                <h2 className="documento-subtitulo">Deuda que entra al plan</h2>
                <table className="table tabla comprobante-tabla">
                    <thead>
                        <tr><th>Concepto</th><th>Período</th><th>Venció</th><th className="text-end">Monto</th></tr>
                    </thead>
                    <tbody>
                        {cargos.map((c, i) => (
                            <tr key={i}>
                                <td>{c.concepto}</td>
                                <td>{capitalizar(mesLargo(c.periodo))}</td>
                                <td>{formatoFecha(c.vencimiento)}</td>
                                <td className="text-end numero">{dinero(c.monto)}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                <div className="comprobante-totales">
                    <div className="comprobante-total"><span>Total de la deuda</span><span className="numero">{dinero(plan.monto)}</span></div>
                </div>
                <p className="comprobante-literal">Son: {montoEnLetras(plan.monto)}</p>

                <h2 className="documento-subtitulo">Cuotas del plan</h2>
                <table className="table tabla comprobante-tabla">
                    <thead>
                        <tr><th>N.º</th><th>Vence</th><th className="text-end">Monto</th></tr>
                    </thead>
                    <tbody>
                        {cuotas.map((c, i) => (
                            <tr key={c.id_cargo}>
                                <td>{i + 1} de {cuotas.length}</td>
                                <td>{formatoFecha(c.vencimiento)}</td>
                                <td className="text-end numero">{dinero(c.monto)}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>

                <p className="documento-texto">
                    Cada mes paga su expensa ({dinero(plan.expensa)}) más la cuota del plan, sin intereses.
                </p>
                <p className="documento-texto">
                    El propietario se compromete a pagar cada cuota hasta su vencimiento. Si deja de pagar, el plan se da
                    por incumplido y la deuda vuelve a ser exigible.
                </p>

                {sello && (
                    <p className="comprobante-pie texto-deuda">
                        {CIERRES[plan.estado]} el {formatoFecha(plan.fecha_cierre)}{plan.cerrado_por && ' por ' + plan.cerrado_por}. Motivo: {plan.motivo_cierre}
                    </p>
                )}

                <div className="comprobante-firmas">
                    <div>{plan.propietario}<span className="d-block">Propietario</span></div>
                    <div>Administrador</div>
                </div>
            </article>
        </>
    );
}

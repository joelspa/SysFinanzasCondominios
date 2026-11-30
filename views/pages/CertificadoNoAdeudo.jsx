import useDatos from '../hooks/useDatos';
import { parametro } from '../ruta';
import { dinero, formatoFecha, hoy } from '../formato';
import { enlaceCobro, enlaceFicha } from '../logica/departamentos';
import Cargando from '../components/Cargando';
import Membrete from '../components/Membrete';
import Icono from '../components/Icono';
import Nota from '../components/Nota';

// 'Ana Pérez (CI/NIT 7654321)'; sin el paréntesis si no tiene CI o NIT registrado
const textoPropietario = (r) => r.persona + (r.documento ? ' (CI/NIT ' + r.documento + ')' : '');

// Certificado de no adeudo del departamento, listo para imprimir. Solo se emite si no debe nada
// (ni siquiera cuotas futuras de un plan de pagos); si debe, muestra cuánto y ofrece registrar el pago.
export default function CertificadoNoAdeudo() {
    const idDepartamento = parametro('id');
    const ficha = useDatos('/api/departamento/obtenerFicha?id_departamento=' + idDepartamento, null);
    const condominio = useDatos('/api/condominio/obtenerCondominio', null);
    if (!ficha.datos || !condominio.datos) {
        return <Cargando texto="Preparando el certificado..." error={ficha.error || condominio.error} />;
    }

    const { Departamento: departamento, Residentes: residentes } = ficha.datos;
    const deuda = Number(departamento.deuda);
    const deudaHoy = Number(departamento.deuda_hoy);
    const vigentes = residentes.filter((r) => r.estado === 'activo');
    const faltaDocumento = vigentes.some((r) => !r.documento);
    const volver = (
        <a className="volver mb-0" href={enlaceFicha(departamento.id_departamento)}>
            <Icono nombre="volver" tamano={16} /> Departamento {departamento.numero}
        </a>
    );

    if (deuda > 0) {
        return (
            <>
                <div className="comprobante-acciones no-imprimir">{volver}</div>
                <section className="panel comprobante">
                    <Nota tono="critico" titulo="No se puede emitir el certificado: el departamento tiene deuda">
                        Debe hoy {dinero(deudaHoy)}
                        {deuda > deudaHoy && <> y {dinero(deuda - deudaHoy)} en cuotas futuras de su plan de pagos</>}.
                    </Nota>
                    <div className="mt-3">
                        <a className="btn btn-primary" href={enlaceCobro(departamento.id_departamento)}>
                            <Icono nombre="ingresos" tamano={16} /> Registrar pago
                        </a>
                    </div>
                </section>
            </>
        );
    }

    return (
        <>
            <div className="comprobante-acciones no-imprimir">
                {volver}
                <button className="btn btn-primary" onClick={() => window.print()}>
                    <Icono nombre="imprimir" tamano={16} /> Imprimir o guardar PDF
                </button>
            </div>
            {faltaDocumento && (
                <div className="aviso-vacio mb-3 no-imprimir">
                    <Nota tono="aviso">Falta el CI o NIT del propietario: puede agregarlo en Propietarios.</Nota>
                </div>
            )}

            <article className="panel comprobante">
                <header className="comprobante-cabecera">
                    <Membrete condominio={condominio.datos} />
                    <div className="text-end">
                        <span className="secundario">Certificado de no adeudo</span>
                        <strong className="comprobante-numero">Departamento {departamento.numero}</strong>
                        <span className="secundario">{formatoFecha(hoy())}</span>
                    </div>
                </header>

                <h1 className="documento-titulo">Certificado de no adeudo</h1>
                <p className="documento-texto">
                    El departamento <strong>{departamento.numero}</strong>
                    {vigentes.length > 0 && <>, de propiedad de <strong>{vigentes.map(textoPropietario).join(' y ')}</strong>,</>}
                    {' '}no tiene deudas con el condominio a la fecha de hoy, {formatoFecha(hoy())}.
                </p>

                <div className="comprobante-firmas firma-unica">
                    <div>Administrador</div>
                </div>
            </article>
        </>
    );
}

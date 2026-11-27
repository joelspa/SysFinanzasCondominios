import { useState, useEffect } from 'react';
import { enviar } from '../api';
import { dinero, formatoFecha, hoy, cantidad } from '../formato';
import Modal from '../components/Modal';
import Campo from '../components/Campo';
import Nota from '../components/Nota';
import Icono from '../components/Icono';

const FLUJO = ['Solicitud', 'Verificación', 'Aprobación', 'Aplicación'];

// 'YYYY-MM-DD' + días
function sumarDias(fecha, dias) {
    let d = new Date(fecha + 'T12:00:00');
    d.setDate(d.getDate() + dias);
    return d.toLocaleDateString('en-CA');
}

// Verificación y aprobación de una solicitud de préstamo (solo el administrador).
// Muestra, antes de confirmar, exactamente lo que se va a hacer (lo calcula el servidor): cuánto cubre,
// cuánto sale de los aportes voluntarios, a quién se le carga la redistribución y el plan de devolución.
//   onAprobar(datos) devuelve un mensaje de error o null si salió bien
export default function ModalAprobarPrestamo({ solicitud, onCerrar, onAprobar }) {
    // Los aportes vencen en la fecha límite de la cuota si todavía no pasó; si no, en 30 días
    const venceAportes = solicitud.fecha_limite_cuota >= hoy() ? solicitud.fecha_limite_cuota : sumarDias(hoy(), 30);
    const [plan, setPlan] = useState({
        numero_acta: '', cuotas_devolucion: 3, fecha_inicio_devolucion: sumarDias(hoy(), 30), vencimiento_redistribucion: venceAportes
    });
    const [vista, setVista] = useState(null);
    const [error, setError] = useState('');

    // Cada vez que cambia el plan se vuelve a calcular la vista previa (con una pequeña espera al escribir)
    useEffect(() => {
        setVista(null);
        let temporizador = setTimeout(async () => {
            let resultado = await enviar('/api/prestamo/vistaPreviaAprobacion', {
                id_solicitud: solicitud.id_solicitud, cuotas_devolucion: plan.cuotas_devolucion, fecha_inicio_devolucion: plan.fecha_inicio_devolucion
            });
            if (resultado.Success) {
                setVista(resultado.Data);
                setError('');
            } else {
                setError(resultado.Mensaje);
            }
        }, 300);
        return () => clearTimeout(temporizador);
    }, [plan.cuotas_devolucion, plan.fecha_inicio_devolucion]);

    function cambiar(e) {
        setPlan({ ...plan, [e.target.name]: e.target.value });
    }

    return (
        <Modal titulo="Aprobar préstamo de la comunidad" tamano="lg" textoAceptar="Aprobar y aplicar"
            descripcion={'Departamento ' + solicitud.departamento + ' · ' + solicitud.propietario}
            deshabilitado={!vista} error={error} onCerrar={onCerrar} onAceptar={() => onAprobar({ id_solicitud: solicitud.id_solicitud, ...plan })}>
            <ol className="flujo-prestamo" aria-label="Pasos del préstamo">
                {FLUJO.map((paso, i) => (
                    <li key={paso} className={i < 1 ? 'hecho' : i === 1 ? 'actual' : ''}>
                        <span>{i < 1 ? <Icono nombre="check" tamano={12} /> : i + 1}</span>{paso}
                    </li>
                ))}
            </ol>

            <div className="solicitud-resumen">
                <div><span>Cargo</span><strong>{solicitud.concepto}</strong></div>
                <div><span>Motivo de la solicitud</span><strong>{solicitud.motivo}</strong></div>
            </div>

            <div className="row g-3">
                <Campo etiqueta="Cuotas de devolución" requerido ancho="col-sm-4" ayuda="Sin intereses.">
                    <input name="cuotas_devolucion" type="number" min="1" max="60" className="form-control" value={plan.cuotas_devolucion} onChange={cambiar} />
                </Campo>
                <Campo etiqueta="Vence la primera cuota" requerido ancho="col-sm-4" ayuda="Las siguientes, cada mes.">
                    <input name="fecha_inicio_devolucion" type="date" className="form-control" value={plan.fecha_inicio_devolucion} onChange={cambiar} />
                </Campo>
                <Campo etiqueta="N.º de acta" ancho="col-sm-4" ayuda="Opcional: acta de la asamblea.">
                    <input name="numero_acta" className="form-control" maxLength="50" placeholder="Ej. 12/2026" value={plan.numero_acta} onChange={cambiar} />
                </Campo>
            </div>

            {!vista && !error && <div className="text-body-secondary small mt-3">Calculando cómo se aplicará...</div>}
            {vista && (
                <div className="plan-prestamo">
                    <div className="plan-cifras">
                        <div>
                            <span>El préstamo cubre</span>
                            <strong className="numero">{dinero(vista.monto)}</strong>
                            <small>Lo que le faltaba pagar{Number(solicitud.pagado) > 0 && <> (lo abonado, {dinero(solicitud.pagado)}, no se toca)</>}</small>
                        </div>
                        <div>
                            <span>Con aportes voluntarios</span>
                            <strong className="numero">{dinero(vista.aportes)}</strong>
                            <small>{Number(vista.disponibles) > 0 ? 'Disponibles en la cuota: ' + dinero(vista.disponibles) : 'La cuota no tiene aportes disponibles'}</small>
                        </div>
                        <div>
                            <span>Se reparte entre los demás</span>
                            <strong className="numero">{dinero(vista.redistribuido)}</strong>
                            <small>{cantidad(vista.participantes.length, 'propietario', 'propietarios')}, en partes iguales</small>
                        </div>
                    </div>

                    {vista.participantes.length > 0 && (
                        <>
                            <div className="d-flex flex-wrap justify-content-between align-items-end gap-2 mt-3">
                                <h6 className="mb-0">Cargo adicional para cada propietario</h6>
                                <label className="plan-vence">
                                    Vencen el
                                    <input name="vencimiento_redistribucion" type="date" className="form-control form-control-sm" min={hoy()}
                                        value={plan.vencimiento_redistribucion} onChange={cambiar} />
                                </label>
                            </div>
                            <table className="table tabla tabla-compacta mt-2">
                                <tbody>
                                    {vista.participantes.map((p) => (
                                        <tr key={p.id_departamento}>
                                            <td><span className="etiqueta">{p.numero}</span></td>
                                            <td>{p.propietario}</td>
                                            <td className="text-end numero fw-semibold">{dinero(p.monto)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </>
                    )}

                    {vista.excluidos.length > 0 && Number(vista.redistribuido) > 0 && (
                        <Nota tono="info">
                            No se incluye a {vista.excluidos.map((e) => e.numero).join(', ')}: ya tiene{vista.excluidos.length > 1 ? 'n' : ''} un préstamo
                            activo en esta cuota.
                        </Nota>
                    )}

                    <h6 className="mt-3">Plan de devolución de {solicitud.propietario}</h6>
                    <ul className="plan-cuotas">
                        {vista.devoluciones.map((d) => (
                            <li key={d.numero}><span>{d.numero} de {vista.devoluciones.length}</span><span>{formatoFecha(d.vencimiento)}</span><b className="numero">{dinero(d.monto)}</b></li>
                        ))}
                    </ul>
                    <Nota tono="info">
                        Cuando {solicitud.propietario} pague cada cuota, ese dinero se devuelve a los propietarios que aportaron, en proporción
                        a lo que cada uno realmente pagó, como saldo a favor.
                    </Nota>
                </div>
            )}
        </Modal>
    );
}

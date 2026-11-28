import { useState, useEffect } from 'react';
import { enviar } from '../api';
import { dinero, formatoFecha, hoy } from '../formato';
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

// Verificación y aprobación de una solicitud de plan de pagos (solo el administrador).
// Muestra, antes de confirmar, exactamente lo que se va a hacer (lo calcula el servidor): cuánto pasa
// al plan y cada cuota con su vencimiento.
//   onAprobar(datos) devuelve un mensaje de error o null si salió bien
export default function ModalAprobarPlan({ solicitud, onCerrar, onAprobar }) {
    const [plan, setPlan] = useState({ numero_acta: '', cuotas: 3, fecha_primera_cuota: sumarDias(hoy(), 30) });
    const [vista, setVista] = useState(null);
    const [error, setError] = useState('');

    // Cada vez que cambia el plan se vuelve a calcular la vista previa (con una pequeña espera al escribir)
    useEffect(() => {
        setVista(null);
        let temporizador = setTimeout(async () => {
            let resultado = await enviar('/api/plan-pago/vistaPreviaAprobacion', {
                id_solicitud: solicitud.id_solicitud, cuotas: plan.cuotas, fecha_primera_cuota: plan.fecha_primera_cuota
            });
            if (resultado.Success) {
                setVista(resultado.Data);
                setError('');
            } else {
                setError(resultado.Mensaje);
            }
        }, 300);
        return () => clearTimeout(temporizador);
    }, [plan.cuotas, plan.fecha_primera_cuota]);

    function cambiar(e) {
        setPlan({ ...plan, [e.target.name]: e.target.value });
    }

    return (
        <Modal titulo="Aprobar plan de pagos" tamano="lg" textoAceptar="Aprobar y aplicar"
            descripcion={'Departamento ' + solicitud.departamento + ' · ' + solicitud.propietario}
            deshabilitado={!vista} error={error} onCerrar={onCerrar} onAceptar={() => onAprobar({ id_solicitud: solicitud.id_solicitud, ...plan })}>
            <ol className="flujo-plan" aria-label="Pasos del plan de pagos">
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
                <Campo etiqueta="Cuotas" requerido ancho="col-sm-4" ayuda="Sin intereses.">
                    <input name="cuotas" type="number" min="1" max="60" className="form-control" value={plan.cuotas} onChange={cambiar} />
                </Campo>
                <Campo etiqueta="Vence la primera cuota" requerido ancho="col-sm-4" ayuda="Las siguientes, cada mes.">
                    <input name="fecha_primera_cuota" type="date" className="form-control" value={plan.fecha_primera_cuota} onChange={cambiar} />
                </Campo>
                <Campo etiqueta="N.º de acta" ancho="col-sm-4" ayuda="Opcional: acta de la asamblea o del acuerdo.">
                    <input name="numero_acta" className="form-control" maxLength="50" placeholder="Ej. 12/2026" value={plan.numero_acta} onChange={cambiar} />
                </Campo>
            </div>

            {!vista && !error && <div className="text-body-secondary small mt-3">Calculando el plan...</div>}
            {vista && (
                <div className="plan-vista">
                    <div className="plan-cifras">
                        <div>
                            <span>Pasa al plan</span>
                            <strong className="numero">{dinero(vista.monto)}</strong>
                            <small>Lo que le faltaba pagar{Number(solicitud.pagado) > 0 && <> (lo abonado, {dinero(solicitud.pagado)}, no se toca)</>}</small>
                        </div>
                        <div>
                            <span>Cuotas</span>
                            <strong className="numero">{vista.cuotas.length}</strong>
                            <small>Una por mes, sin intereses</small>
                        </div>
                        <div>
                            <span>Termina de pagar</span>
                            <strong className="numero">{formatoFecha(vista.cuotas[vista.cuotas.length - 1].vencimiento)}</strong>
                            <small>Vencimiento de la última cuota</small>
                        </div>
                    </div>

                    <h6 className="mt-3">Cuotas de {solicitud.propietario}</h6>
                    <ul className="plan-cuotas">
                        {vista.cuotas.map((c) => (
                            <li key={c.numero}><span>{c.numero} de {vista.cuotas.length}</span><span>{formatoFecha(c.vencimiento)}</span><b className="numero">{dinero(c.monto)}</b></li>
                        ))}
                    </ul>
                    <Nota tono="info">
                        Las cuotas quedan como cargos a nombre de {solicitud.propietario} y se cobran como cualquier otro cargo.
                        Nadie más paga su parte.
                    </Nota>
                </div>
            )}
        </Modal>
    );
}

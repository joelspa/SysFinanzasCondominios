import { useState, useEffect } from 'react';
import { enviar } from '../api';
import { dinero, formatoFecha, hoy, mesAbreviado, cantidad } from '../formato';
import Modal from '../components/Modal';
import Campo from '../components/Campo';
import EntradaMonto from '../components/EntradaMonto';
import Nota from '../components/Nota';

const MESES_MAXIMOS = 3;   // la primera cuota vence a más tardar 3 meses después de hoy (lo exige el servidor)

// Fecha local -> 'YYYY-MM-DD'
const comoTexto = (fecha) => fecha.toLocaleDateString('en-CA');

// El día del mes, sin pasar del último (día 31 en febrero -> 28 o 29)
function fechaDelMes(anio, mes, dia) {
    return new Date(anio, mes, Math.min(dia, new Date(anio, mes + 1, 0).getDate()));
}

// Próximo vencimiento de la expensa (después de hoy): la primera cuota vence ese mismo día, así paga las dos juntas
function proximoVencimiento(dia) {
    let ahora = new Date();
    let fecha = fechaDelMes(ahora.getFullYear(), ahora.getMonth(), dia);
    if (fecha <= ahora) {
        fecha = fechaDelMes(ahora.getFullYear(), ahora.getMonth() + 1, dia);
    }
    return comoTexto(fecha);
}

// Última fecha que se puede elegir para la primera cuota: hoy + 3 meses
function fechaMaxima() {
    let ahora = new Date();
    return comoTexto(fechaDelMes(ahora.getFullYear(), ahora.getMonth() + MESES_MAXIMOS, ahora.getDate()));
}

// Cuota del plan que se propone: la mitad de su expensa, pero sin pasar de 60 cuotas ni de la deuda
function cuotaPropuesta(expensa, deuda) {
    let cuota = Math.max(Math.round(Number(expensa) / 2), Math.ceil(Number(deuda) / 60));
    return Math.min(cuota, Number(deuda));
}

// Verificación y aprobación de una solicitud de plan de pagos (solo el administrador).
// Muestra, antes de confirmar, exactamente lo que se va a hacer (lo calcula el servidor): qué cargos
// vencidos pasan al plan, cuántas cuotas tendrá y cuánto pagará cada mes con su expensa.
//   solicitud: trae la deuda vencida de hoy, la expensa del departamento y el día de vencimiento del condominio
//   onAprobar(datos) devuelve un mensaje de error o null si salió bien
export default function ModalAprobarPlan({ solicitud, onCerrar, onAprobar }) {
    const [plan, setPlan] = useState({
        numero_acta: '', cuota_mensual: cuotaPropuesta(solicitud.cuota_mensual, solicitud.deuda_actual),
        fecha_primera_cuota: proximoVencimiento(Number(solicitud.dia_vencimiento))
    });
    const [vista, setVista] = useState(null);
    const [error, setError] = useState('');

    // Cada vez que cambia el plan se vuelve a calcular la vista previa (con una pequeña espera al escribir)
    useEffect(() => {
        setVista(null);
        let vigente = true;   // si el plan cambia mientras se espera la respuesta, esa respuesta ya no vale
        let temporizador = setTimeout(async () => {
            let resultado = await enviar('/api/plan-pago/vistaPreviaAprobacion', {
                id_solicitud: solicitud.id_solicitud, cuota_mensual: plan.cuota_mensual, fecha_primera_cuota: plan.fecha_primera_cuota
            });
            if (!vigente) {
                return;
            }
            if (resultado.Success) {
                setVista(resultado.Data);
                setError('');
            } else {
                setError(resultado.Mensaje);
            }
        }, 300);
        return () => {
            vigente = false;
            clearTimeout(temporizador);
        };
    }, [plan.cuota_mensual, plan.fecha_primera_cuota]);

    function cambiar(e) {
        setPlan({ ...plan, [e.target.name]: e.target.value });
    }

    const expensa = Number(solicitud.cuota_mensual);
    const ultima = vista ? vista.cuotas[vista.cuotas.length - 1] : null;

    return (
        <Modal titulo="Aprobar plan de pagos" tamano="lg" textoAceptar="Aprobar y aplicar"
            descripcion={'Departamento ' + solicitud.departamento + ' · ' + solicitud.propietario}
            deshabilitado={!vista} error={error} onCerrar={onCerrar} onAceptar={() => onAprobar({ id_solicitud: solicitud.id_solicitud, ...plan })}>
            <div className="solicitud-resumen">
                <div><span>Deuda vencida hoy</span><strong className="numero texto-deuda">{dinero(solicitud.deuda_actual)}</strong></div>
                <div><span>Su expensa mensual</span><strong className="numero">{dinero(expensa)}</strong></div>
                <div><span>Motivo de la solicitud</span><strong>{solicitud.motivo}</strong></div>
            </div>

            <div className="row g-3">
                <Campo etiqueta="Cuota del plan (Bs por mes)" requerido ancho="col-sm-4" ayuda="Lo que paga de más cada mes. Sin intereses.">
                    <EntradaMonto name="cuota_mensual" valor={plan.cuota_mensual} onChange={cambiar} />
                </Campo>
                <Campo etiqueta="Vence la primera cuota" requerido ancho="col-sm-4" ayuda="Con su expensa. Las siguientes, cada mes.">
                    <input name="fecha_primera_cuota" type="date" className="form-control" min={hoy()} max={fechaMaxima()}
                        value={plan.fecha_primera_cuota} onChange={cambiar} />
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
                            <strong className="numero">{dinero(vista.deuda)}</strong>
                            <small>{cantidad(vista.cargos.length, 'cargo vencido', 'cargos vencidos')} (lo abonado no se toca)</small>
                        </div>
                        <div>
                            <span>Pagará cada mes</span>
                            <strong className="numero">{dinero(expensa + Number(vista.cuota_mensual))}</strong>
                            <small>Expensa {dinero(expensa)} + plan {dinero(vista.cuota_mensual)}</small>
                        </div>
                        <div>
                            <span>Termina de pagar</span>
                            <strong className="numero">{formatoFecha(ultima.vencimiento)}</strong>
                            <small>{cantidad(vista.cuotas.length, 'cuota', 'cuotas')}{Number(ultima.monto) !== Number(vista.cuota_mensual) && ' (la última de ' + dinero(ultima.monto) + ')'}</small>
                        </div>
                    </div>

                    <h6 className="mt-3">Cargos vencidos que pasan al plan</h6>
                    <ul className="plan-cargos">
                        {vista.cargos.map((c) => (
                            <li key={c.id_cargo}>
                                <span className="flex-grow-1">{c.concepto} <span className="secundario">{mesAbreviado(c.periodo)} · venció el {formatoFecha(c.vencimiento)}</span></span>
                                <b className="numero">{dinero(c.saldo)}</b>
                            </li>
                        ))}
                    </ul>

                    <h6 className="mt-3">Cuotas del plan</h6>
                    <ul className="plan-cuotas">
                        {vista.cuotas.map((c) => (
                            <li key={c.numero}><span>{c.numero} de {vista.cuotas.length}</span><span>{formatoFecha(c.vencimiento)}</span><b className="numero">{dinero(c.monto)}</b></li>
                        ))}
                    </ul>
                    <Nota tono="info">Las cuotas se cobran junto con su expensa, como cualquier otro cargo.</Nota>
                </div>
            )}
        </Modal>
    );
}

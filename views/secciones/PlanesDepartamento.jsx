import { useState } from 'react';
import { dinero, formatoFecha, cantidad } from '../formato';
import BarraProgreso from '../components/BarraProgreso';
import Icono from '../components/Icono';
import ModalCerrarPlan, { puedeAnular, puedeDarIncumplido } from './ModalCerrarPlan';

// Plan de pagos activo del departamento (ficha del departamento): cuánto paga cada mes, cuánto le falta
// y si está al día, con su convenio y, para el administrador, anularlo o darlo por incumplido.
//   planes: models/planPagoModel.js ObtenerPorDepartamento (solo los activos)
//   esAdmin: muestra las acciones de cierre
//   onCerrado(texto): se cerró un plan; texto es el aviso para mostrar
// No muestra nada si el departamento no tiene un plan activo.
export default function PlanesDepartamento({ planes, esAdmin, onCerrado }) {
    const [aCerrar, setACerrar] = useState(null);   // { plan, tipo: 'anulado' | 'incumplido' }

    if (planes.length === 0) {
        return null;
    }

    function cerrado(texto) {
        setACerrar(null);
        onCerrado(texto);
    }

    return (
        <section className="planes-departamento">
            {planes.map((p) => (
                <div key={p.id_plan_pago} className={'panel plan-tarjeta' + (p.cuotas_vencidas > 0 ? ' atrasado' : '')}>
                    <span className="plan-titulo"><Icono nombre="plan" tamano={16} /> Plan de pagos N.º {p.id_plan_pago}</span>
                    <strong className="numero texto-deuda">{dinero(p.saldo)}</strong>
                    <span className="plan-detalle">
                        Falta pagar de una deuda de {dinero(p.monto)} · cada mes {dinero(p.expensa)} de expensa + {dinero(p.cuota_mensual)} del plan
                    </span>
                    <BarraProgreso valor={Number(p.pagado)} total={Number(p.monto)} />
                    <span className="plan-detalle">
                        {p.cuotas_pagadas} de {p.cuotas} cuotas pagadas · termina el {formatoFecha(p.fecha_ultima_cuota)}
                        {p.cuotas_vencidas > 0 && <b className="texto-deuda"> · {cantidad(p.cuotas_vencidas, 'cuota vencida', 'cuotas vencidas')}</b>}
                    </span>
                    <div className="plan-acciones no-imprimir">
                        <a className="btn btn-light btn-sm" href={'/plan-pago/convenio?id=' + p.id_plan_pago}>
                            <Icono nombre="imprimir" tamano={14} /> Convenio
                        </a>
                        {esAdmin && puedeDarIncumplido(p) && (
                            <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => setACerrar({ plan: p, tipo: 'incumplido' })}>
                                Dar por incumplido
                            </button>
                        )}
                        {esAdmin && puedeAnular(p) && (
                            <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => setACerrar({ plan: p, tipo: 'anulado' })}>
                                Anular
                            </button>
                        )}
                    </div>
                </div>
            ))}

            {aCerrar && <ModalCerrarPlan plan={aCerrar.plan} tipo={aCerrar.tipo} onCerrar={() => setACerrar(null)} onCerrado={cerrado} />}
        </section>
    );
}

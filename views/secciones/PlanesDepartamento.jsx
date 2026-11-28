import { dinero } from '../formato';
import BarraProgreso from '../components/BarraProgreso';
import Icono from '../components/Icono';

// Planes de pago activos del departamento (ficha del departamento): cuánto le falta y cuántas cuotas lleva.
//   planes: models/departamentoModel.js (solo los activos)
// No muestra nada si el departamento no tiene planes activos.
export default function PlanesDepartamento({ planes }) {
    if (planes.length === 0) {
        return null;
    }
    return (
        <section className="planes-departamento">
            {planes.map((p) => (
                <div key={p.id_plan_pago} className="panel plan-tarjeta">
                    <span className="plan-titulo"><Icono nombre="plan" tamano={16} /> Plan de pagos N.º {p.id_plan_pago}</span>
                    <strong className="numero texto-deuda">{dinero(p.saldo)}</strong>
                    <span className="plan-detalle">Por pagar de la cuota «{p.cuota}»</span>
                    <BarraProgreso valor={Number(p.pagado)} total={Number(p.monto)} />
                    <span className="plan-detalle">{p.cuotas_pagadas} de {p.cuotas} cuotas pagadas · pagó {dinero(p.pagado)} de {dinero(p.monto)}</span>
                </div>
            ))}
        </section>
    );
}

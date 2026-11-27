import { dinero, sumar, cantidad } from '../formato';
import BarraProgreso from '../components/BarraProgreso';
import Icono from '../components/Icono';

const ORIGENES = { excedente_pago: 'Excedente de pagos', devolucion_prestamo: 'Devolución de préstamos' };

// Estado de cuenta del propietario con la comunidad (ficha del departamento):
//   - deudor: lo que debe por préstamos de la comunidad y cuántas cuotas lleva pagadas
//   - aportante: lo que aportó a préstamos de otros, lo que ya recuperó y lo que le falta
//   - saldo a favor disponible, separado por origen
//   comunidad: { Deudas, Aportes, SaldoFavor } (models/departamentoModel.js)
// No muestra nada si el departamento no tiene préstamos, aportes ni saldo a favor.
export default function CuentaComunidad({ comunidad }) {
    const deudas = comunidad.Deudas.filter((d) => d.estado === 'activo');
    const aportes = comunidad.Aportes;
    const porOrigen = Object.keys(ORIGENES).map((origen) => ({
        origen, monto: sumar(comunidad.SaldoFavor.filter((s) => s.origen === origen), 'disponible')
    })).filter((o) => o.monto > 0);
    const saldoFavor = sumar(porOrigen, 'monto');

    if (deudas.length === 0 && aportes.length === 0 && saldoFavor === 0) {
        return null;
    }
    const porRecuperar = sumar(aportes, 'por_recuperar');
    const recuperado = sumar(aportes, 'monto_devuelto');

    return (
        <section className="cuenta-comunidad">
            {deudas.map((d) => (
                <div key={d.id_prestamo} className="panel comunidad-tarjeta deudor">
                    <span className="comunidad-titulo"><Icono nombre="prestamo" tamano={16} /> Debe a la comunidad</span>
                    <strong className="numero texto-deuda">{dinero(d.saldo)}</strong>
                    <span className="comunidad-detalle">Préstamo N.º {d.id_prestamo} de la cuota «{d.cuota}»</span>
                    <BarraProgreso valor={Number(d.devuelto)} total={Number(d.monto)} />
                    <span className="comunidad-detalle">{d.cuotas_pagadas} de {d.cuotas_devolucion} cuotas pagadas · devolvió {dinero(d.devuelto)} de {dinero(d.monto)}</span>
                </div>
            ))}
            {aportes.length > 0 && (
                <div className="panel comunidad-tarjeta aportante">
                    <span className="comunidad-titulo"><Icono nombre="cuota" tamano={16} /> Aportó a préstamos de vecinos</span>
                    <strong className="numero">Por recuperar: {dinero(porRecuperar)}</strong>
                    <span className="comunidad-detalle">Recuperado {dinero(recuperado)} · {cantidad(aportes.length, 'préstamo', 'préstamos')}</span>
                    <ul>
                        {aportes.map((a) => (
                            <li key={a.id_prestamo}>
                                Préstamo N.º {a.id_prestamo} ({a.deudor}): aportó {dinero(a.aportado)}
                                {Number(a.aportado) < Number(a.monto_aportado) && <> de {dinero(a.monto_aportado)}</>}, recuperó {dinero(a.monto_devuelto)}
                            </li>
                        ))}
                    </ul>
                </div>
            )}
            {saldoFavor > 0 && (
                <div className="panel comunidad-tarjeta favor">
                    <span className="comunidad-titulo"><Icono nombre="check" tamano={16} /> Saldo a favor disponible</span>
                    <strong className="numero sube">{dinero(saldoFavor)}</strong>
                    <span className="comunidad-detalle">Se descuenta solo de sus próximos cargos</span>
                    <ul>
                        {porOrigen.map((o) => <li key={o.origen}>{ORIGENES[o.origen]}: <b className="numero">{dinero(o.monto)}</b></li>)}
                    </ul>
                </div>
            )}
        </section>
    );
}

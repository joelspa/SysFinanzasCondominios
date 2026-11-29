import { capitalizar, mesLargo, mesAbreviado } from '../formato';
import { CONCEPTO_EXPENSAS } from '../opciones';

const MAXIMO = 3;

// Texto corto del cargo para la etiqueta: «Expensas» no se repite y de «Plan de pagos N.º 1: cuota 4 de 6»
// queda «cuota 4 de 6» (el concepto completo se ve al pasar el mouse)
function textoCorto(concepto) {
    if (concepto === CONCEPTO_EXPENSAS) {
        return '';
    }
    // Todo lo que va después del primer «: » (el resto del concepto también puede llevar «: »)
    let separador = concepto.indexOf(': ');
    return (separador >= 0 ? concepto.slice(separador + 2) : concepto) + ' · ';
}

// Etiquetas con los meses que cubre un pago (ej. "Nov 2026", "Dic 2026 · parcial")
export default function AplicacionesPago({ ingreso }) {
    if (!ingreso.aplica_deuda) {
        return <span className="text-body-tertiary small">No aplica a deudas</span>;
    }
    let aplicaciones = ingreso.aplicaciones || [];
    if (aplicaciones.length === 0) {
        let texto = ingreso.estado === 'anulado' ? '—' : Number(ingreso.aporte_voluntario) > 0 ? 'Aporte voluntario' : 'Saldo a favor';
        return <span className="text-body-tertiary small">{texto}</span>;
    }
    return (
        <div className="chips">
            {aplicaciones.slice(0, MAXIMO).map((a) => (
                <span key={a.id_cargo} className="chip" title={a.concepto + ' · ' + capitalizar(mesLargo(a.periodo))}>
                    {textoCorto(a.concepto)}{mesAbreviado(a.periodo)}
                    {Number(a.monto) < Number(a.total) && ' · parcial'}
                </span>
            ))}
            {aplicaciones.length > MAXIMO && <span className="chip chip-mas">+{aplicaciones.length - MAXIMO} más</span>}
        </div>
    );
}

import { dinero, formatoFecha, hoy } from '../formato';
import { formaReparto, textoEstadoCuota, porcentaje, estaVencida } from '../logica/cuotas';
import Estado from '../components/Estado';
import Icono from '../components/Icono';

// Barra del avance de una cuota con tres colores: cobrado, en planes de pago y lo que falta.
//   cuota: { emitido, cobrado, en_plan, faltante }
export function BarraCuota({ cuota }) {
    let base = Number(cuota.emitido);
    let partes = [
        { clave: 'cobrado', clase: 'cuota-cobrado', valor: Number(cuota.cobrado) },
        { clave: 'en_plan', clase: 'cuota-en-plan', valor: Number(cuota.en_plan) }
    ].filter((p) => p.valor > 0);
    return (
        <div className="cuota-barra" role="img"
            aria-label={'Cobrado ' + porcentaje(cuota.cobrado, base) + '%, en planes de pago ' + porcentaje(cuota.en_plan, base) + '%'}>
            {base > 0 && partes.map((p) => (
                <span key={p.clave} className={p.clase} style={{ width: (p.valor / base * 100) + '%' }}></span>
            ))}
        </div>
    );
}

// Leyenda de la barra con el monto de cada parte
export function LeyendaCuota({ cuota }) {
    let partes = [
        { clase: 'cuota-cobrado', texto: 'Cobrado', valor: cuota.cobrado },
        { clase: 'cuota-en-plan', texto: 'En planes de pago', valor: cuota.en_plan },
        { clase: 'cuota-falta', texto: 'Falta cobrar', valor: cuota.faltante }
    ];
    return (
        <ul className="cuota-leyenda">
            {partes.map((p) => (
                <li key={p.texto} className={Number(p.valor) === 0 && p.clase === 'cuota-en-plan' ? 'cero' : ''}>
                    <span className={'punto ' + p.clase}></span>
                    <span className="flex-grow-1">{p.texto}</span>
                    <span className="numero">{dinero(p.valor)}</span>
                </li>
            ))}
        </ul>
    );
}

// Tarjeta de una cuota extraordinaria en la lista.
//   esAdmin: muestra cerrar y anular (solo el administrador)
//   destacada: recién emitida (se resalta un momento)
export default function TarjetaCuota({ cuota, esAdmin, destacada, onCerrar, onAnular }) {
    let anulada = cuota.estado === 'anulada';
    let vencida = estaVencida(cuota, hoy());
    let avance = porcentaje(cuota.cobrado, cuota.emitido);
    let pendientes = Number(cuota.cargos_pendientes);

    return (
        <article className={'panel cuota-tarjeta' + (anulada ? ' anulada' : '') + (destacada ? ' destacada' : '')}>
            <div className="cuota-tarjeta-cabecera">
                <Estado valor={cuota.estado} texto={textoEstadoCuota(cuota.estado)} />
                <span className="etiqueta">{formaReparto(cuota.forma_reparto).corto}</span>
                {vencida && <span className="estado estado-critico">Plazo vencido</span>}
                <span className="cuota-numero">N.º {cuota.id_cuota_extraordinaria}</span>
            </div>

            <h3 className="cuota-motivo"><a href={'/cuota/detalle?id=' + cuota.id_cuota_extraordinaria}>{cuota.motivo}</a></h3>
            {cuota.descripcion && <p className="cuota-descripcion">{cuota.descripcion}</p>}
            <p className="cuota-fechas">
                <Icono nombre="calendario" tamano={14} />
                Emitida el {formatoFecha(cuota.fecha_emision)} · Fecha límite {formatoFecha(cuota.fecha_limite)}
            </p>

            <div className="cuota-cifras">
                <div>
                    <span>Meta</span>
                    <strong className="numero">{dinero(cuota.emitido)}</strong>
                </div>
                <div className="text-end">
                    <span>Cobrado</span>
                    <strong className={'cuota-porcentaje' + (avance >= 100 ? ' completo' : '')}>{avance}%</strong>
                </div>
            </div>
            <BarraCuota cuota={cuota} />
            <LeyendaCuota cuota={cuota} />

            {anulada ? (
                <p className="cuota-anulacion">
                    Anulada el {formatoFecha(cuota.fecha_anulacion)} por {cuota.anulada_por}: {cuota.motivo_anulacion}
                </p>
            ) : (
                <div className="cuota-tarjeta-pie">
                    <span className="cuota-pendientes">
                        {cuota.cargos} {cuota.cargos === 1 ? 'departamento' : 'departamentos'}
                        {cuota.estado === 'en_curso' && (pendientes === 0
                            ? <b className="sube"> · todos al día</b>
                            : <> · {pendientes} con saldo</>)}
                        {cuota.estado === 'cerrada' && <> · cerrada el {formatoFecha(cuota.fecha_cierre)}</>}
                    </span>
                    <div className="cuota-acciones">
                        <a className="btn btn-light btn-sm" href={'/cuota/detalle?id=' + cuota.id_cuota_extraordinaria}>Ver detalle</a>
                        {esAdmin && cuota.estado === 'en_curso' && (
                            <>
                                <button type="button" className="btn btn-outline-primary btn-sm" disabled={pendientes > 0}
                                    title={pendientes > 0 ? 'Se puede cerrar cuando no quedan cargos pendientes' : 'Cerrar la cuota'}
                                    onClick={() => onCerrar(cuota)}>
                                    <Icono nombre="check" tamano={14} /> Cerrar
                                </button>
                                <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => onAnular(cuota)}>
                                    <Icono nombre="anular" tamano={14} /> Anular
                                </button>
                            </>
                        )}
                    </div>
                </div>
            )}
        </article>
    );
}

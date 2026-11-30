import { useState, useId, Fragment } from 'react';
import Campo from '../components/Campo';
import EntradaMonto from '../components/EntradaMonto';
import Casilla from '../components/Casilla';
import Opciones from '../components/Opciones';
import Nota from '../components/Nota';
import Icono from '../components/Icono';
import VistaPreviaPago from './VistaPreviaPago';
import { METODOS_PAGO, MAX_MESES_ADELANTO, CONCEPTO_EXPENSAS } from '../opciones';
import { dinero, sumar, hoy, coincide } from '../formato';
import { periodosAdelantados, simularPago, tipoSugerido, esCuotaFutura, SIN_DEPARTAMENTO } from '../logica/pagos';
import { textoDepartamento } from '../logica/departamentos';

// Con más departamentos que estos se muestra un buscador sobre la lista
const LISTA_LARGA = 15;

// Métodos de pago como botones, en el orden en que más se usan
const ORDEN_METODOS = ['efectivo', 'QR', 'transferencia', 'tarjeta'];
const BOTONES_METODO = ORDEN_METODOS.map((valor) => METODOS_PAGO.find((m) => m.valor === valor));

// Campos del pago (izquierda) y cuenta del departamento con la vista previa (derecha).
// Arriba lo que se llena en cada cobro (departamento, monto, método, fecha); el resto va plegado en «Más datos».
//   pendientes: cargos con saldo de todos los departamentos (con las cuotas futuras de los planes de pago)
//   cuotas: cuotas extraordinarias en curso (para donar el excedente como aporte voluntario)
export default function FormularioPago({ formulario, cambiar, actualizar, departamentos, tipos, pendientes, cuotas = [] }) {
    const esNuevo = formulario.id_ingreso == 0;
    const aplica = formulario.aplica_deuda;
    // Ingreso del condominio (sin departamento). Si id_departamento está vacío y no es esto, todavía no se eligió:
    // la lista empieza vacía a propósito, para no cobrar al departamento equivocado
    const sinDepartamento = formulario.id_departamento === '' && (formulario.sin_departamento || !esNuevo);
    // «Más datos» va plegado al registrar; al corregir un recibo es casi lo único que se puede cambiar
    const masDatosAbierto = !esNuevo || formulario.mas_datos;
    const idMetodo = useId();
    const meses = Number(formulario.meses_adelantados) || 0;
    const departamento = departamentos.find((d) => d.id_departamento == formulario.id_departamento);
    const cuota = Number(departamento ? departamento.cuota_mensual : 0);
    // Su saldo a favor: excedente de pagos anteriores
    const saldoFavor = Number(departamento ? departamento.saldo_favor : 0);
    const [buscarDepartamento, setBuscarDepartamento] = useState('');
    const deudas = pendientes.filter((c) => c.id_departamento == formulario.id_departamento);
    // Lo que debe hoy (vencido y de este mes) y, aparte, las cuotas de su plan de pagos que todavía no tocan
    const deuda = sumar(deudas.filter((c) => !esCuotaFutura(c)), 'saldo');
    const deudaPlan = sumar(deudas.filter(esCuotaFutura), 'saldo');
    const deudaHoyDe = (idDepartamento) => sumar(pendientes.filter((c) => c.id_departamento == idDepartamento && !esCuotaFutura(c)), 'saldo');
    const listaDepartamentos = departamentos.filter((d) => d.id_departamento == formulario.id_departamento
        || coincide(buscarDepartamento, d.numero, d.propietario));
    const conAdelanto = esNuevo && aplica && departamento;
    // Lo que hay dentro de «Más datos», para verlo sin abrirlo
    const tipo = tipos.find((t) => t.id_tipo_ingreso == formulario.id_tipo_ingreso);
    const resumenMasDatos = [tipo ? tipo.nombre : '', formulario.concepto, formulario.pagador].filter((texto) => texto).join(' · ');

    const adelantos = conAdelanto
        ? periodosAdelantados(departamento.ultima_expensa, meses)
            .map((periodo) => ({ clave: 'nuevo-' + periodo, concepto: CONCEPTO_EXPENSAS, periodo, saldo: cuota, nuevo: true }))
        : [];
    const cargosVista = deudas.map((c) => ({
        clave: 'cargo-' + c.id_cargo, id_cargo: c.id_cargo, concepto: c.concepto, periodo: c.periodo, vencimiento: c.vencimiento, saldo: c.saldo
    })).concat(adelantos);
    const simulacion = simularPago(formulario.monto, saldoFavor, cargosVista);
    // Excedente de ESTE pago: lo que sobra después de cubrir las deudas (el saldo a favor anterior se usa primero)
    const excedente = conAdelanto ? Math.min(simulacion.aFavor, Number(formulario.monto) || 0) : 0;
    const esAporte = excedente > 0 && formulario.destino_excedente === 'aporte_voluntario';
    const cuotaAporte = cuotas.find((c) => c.id_cuota_extraordinaria == formulario.id_cuota_aporte);

    // Monto para dejar la cuenta al día más los meses adelantados (conPlan: también todo el plan de pagos).
    // El pago cubre del cargo más antiguo al más nuevo: al adelantar meses, las cuotas del plan de esos meses
    // se cubren antes que sus expensas, así que también se suman (si no, la última expensa adelantada queda debiendo).
    function sugerido(cantidadMeses, conPlan = false) {
        let periodos = departamento ? periodosAdelantados(departamento.ultima_expensa, cantidadMeses) : [];
        let ultimo = periodos[periodos.length - 1];
        let delPlan = conPlan ? deudaPlan
            : sumar(deudas.filter((c) => esCuotaFutura(c) && ultimo !== undefined && c.periodo <= ultimo), 'saldo');
        let valor = deuda + delPlan + cantidadMeses * cuota - saldoFavor;
        return valor > 0 ? valor.toFixed(2) : '';
    }

    // Enter en el buscador elige el primer departamento que coincide, en lugar de enviar el formulario
    // (registraría el pago al departamento que estaba elegido)
    function teclaBuscar(e) {
        if (e.key !== 'Enter') {
            return;
        }
        e.preventDefault();
        let primero = buscarDepartamento.trim() === '' ? null
            : departamentos.find((d) => coincide(buscarDepartamento, d.numero, d.propietario));
        if (primero) {
            elegirDepartamento(String(primero.id_departamento));
        }
    }

    // Sin departamento es un ingreso del condominio: no paga deudas. Al volver a elegir un
    // departamento se vuelve a proponer aplicarlo a su deuda.
    // Como quien paga se propone al propietario del departamento elegido (se puede cambiar: a veces paga otra persona).
    // Al pasar de un departamento a «Sin departamento» (o al revés) también cambian el tipo y el concepto
    // propuestos: un ingreso del condominio no es una expensa.
    function elegirDepartamento(valor) {
        let delCondominio = valor === SIN_DEPARTAMENTO;
        let cambiaDeClase = delCondominio !== sinDepartamento;
        let elegido = departamentos.find((d) => d.id_departamento == valor);
        actualizar({
            id_departamento: delCondominio ? '' : valor, sin_departamento: delCondominio, meses_adelantados: 0,
            aplica_deuda: delCondominio ? false : (sinDepartamento || aplica),
            pagador: elegido ? (elegido.propietario || '') : '',
            pagador_documento: elegido ? (elegido.documento_propietario || '') : '',
            ...(cambiaDeClase ? {
                id_tipo_ingreso: tipoSugerido(tipos, !delCondominio),
                concepto: delCondominio ? '' : 'Pago de expensas'
            } : {})
        });
    }

    function cambiarMeses(valor) {
        let cantidad = Math.min(Math.max(Math.trunc(Number(valor) || 0), 0), MAX_MESES_ADELANTO);
        actualizar({ meses_adelantados: cantidad, monto: sugerido(cantidad) });
    }

    return (
        <div className="row g-4">
            <div className="col-lg-7">
                <div className="row g-3">
                    {!esNuevo && (
                        <div className="col-12">
                            <Nota tono="info">El monto, la fecha, el departamento y el método no se cambian: si hay un error, anule el pago.</Nota>
                        </div>
                    )}
                    {esNuevo && departamentos.length > LISTA_LARGA && (
                        <Campo etiqueta="Buscar departamento">
                            <input type="search" className="form-control" placeholder="Ej. 203 o Gutiérrez" value={buscarDepartamento}
                                onChange={(e) => setBuscarDepartamento(e.target.value)} onKeyDown={teclaBuscar} />
                        </Campo>
                    )}
                    <Campo etiqueta="Departamento" requerido>
                        <select name="id_departamento" className="form-select" disabled={!esNuevo}
                            value={sinDepartamento ? SIN_DEPARTAMENTO : formulario.id_departamento}
                            onChange={(e) => elegirDepartamento(e.target.value)}>
                            <option value="" disabled>Elija un departamento…</option>
                            {listaDepartamentos.map((d) => (
                                <option key={d.id_departamento} value={d.id_departamento}>{textoDepartamento(d, deudaHoyDe(d.id_departamento))}</option>
                            ))}
                            <option value={SIN_DEPARTAMENTO}>Sin departamento (ingreso del condominio)</option>
                        </select>
                    </Campo>
                    {conAdelanto && (
                        <Campo etiqueta="Meses por adelantado" ancho="col-sm-6" ayuda={cuota > 0 ? 'Cuota mensual ' + dinero(cuota) : undefined}>
                            <div className="contador">
                                <button type="button" className="btn btn-light" aria-label="Quitar un mes"
                                    disabled={meses === 0} onClick={() => cambiarMeses(meses - 1)}>
                                    <Icono nombre="menos" tamano={16} />
                                </button>
                                <input type="number" className="form-control text-center" min="0" max={MAX_MESES_ADELANTO}
                                    aria-label="Meses por adelantado" value={meses} onChange={(e) => cambiarMeses(e.target.value)} />
                                <button type="button" className="btn btn-light" aria-label="Agregar un mes"
                                    disabled={meses === MAX_MESES_ADELANTO} onClick={() => cambiarMeses(meses + 1)}>
                                    <Icono nombre="mas" tamano={16} />
                                </button>
                            </div>
                        </Campo>
                    )}
                    <Campo etiqueta="Monto recibido (Bs)" requerido ancho={conAdelanto ? 'col-sm-6' : 'col-12'}>
                        {/* Sin departamento elegido, el foco empieza en la lista de departamentos */}
                        <EntradaMonto name="monto" className="monto-entrada" autoFocus={esNuevo && formulario.id_departamento !== ''}
                            disabled={!esNuevo} valor={formulario.monto} onChange={cambiar} />
                    </Campo>
                    {esNuevo && aplica && (deuda - saldoFavor > 0 || deudaPlan > 0) && (
                        <div className="col-12 atajos">
                            <span>Atajos:</span>
                            {sugerido(meses) !== '' && (
                                <button type="button" className="btn btn-sm btn-outline-primary"
                                    onClick={() => actualizar({ monto: sugerido(meses) })}>
                                    Poner al día: {dinero(sugerido(meses))}
                                </button>
                            )}
                            {deudaPlan > 0 && (
                                <button type="button" className="btn btn-sm btn-outline-secondary"
                                    title="Lo que debe hoy más todas las cuotas de su plan de pagos que todavía no vencen"
                                    onClick={() => actualizar({ monto: sugerido(meses, true) })}>
                                    Pagar también el plan: {dinero(sugerido(meses, true))}
                                </button>
                            )}
                            {cuota > 0 && deuda > cuota && (
                                <button type="button" className="btn btn-sm btn-outline-secondary"
                                    onClick={() => actualizar({ monto: cuota.toFixed(2) })}>
                                    Una cuota: {dinero(cuota)}
                                </button>
                            )}
                        </div>
                    )}
                    {excedente > 0 && (
                        <div className="col-12">
                            <fieldset className="excedente">
                                <legend>¿Qué hacer con el excedente de {dinero(excedente)}?</legend>
                                <label className={'excedente-opcion' + (!esAporte ? ' elegida' : '')}>
                                    <input type="radio" name="destino_excedente" value="saldo_favor" checked={!esAporte}
                                        onChange={() => actualizar({ destino_excedente: 'saldo_favor' })} />
                                    <span>
                                        <strong>Dejarlo como saldo a favor</strong> <span className="chip">Recomendado</span>
                                        <small>Se descuenta solo de sus próximos cargos.</small>
                                    </span>
                                </label>
                                <label className={'excedente-opcion' + (esAporte ? ' elegida' : '') + (cuotas.length === 0 ? ' deshabilitada' : '')}>
                                    <input type="radio" name="destino_excedente" value="aporte_voluntario" checked={esAporte} disabled={cuotas.length === 0}
                                        onChange={() => actualizar({
                                            destino_excedente: 'aporte_voluntario',
                                            id_cuota_aporte: formulario.id_cuota_aporte || (cuotas[0] ? cuotas[0].id_cuota_extraordinaria : '')
                                        })} />
                                    <span>
                                        <strong>Donarlo como aporte voluntario</strong>
                                        <small>
                                            {cuotas.length === 0 ? 'No hay cuotas extraordinarias en curso.'
                                                : 'Solo si el propietario lo pide. No baja la cuota de los demás ni se devuelve.'}
                                        </small>
                                    </span>
                                </label>
                                {esAporte && (
                                    <select className="form-select mt-2" aria-label="Cuota que recibe el aporte" value={formulario.id_cuota_aporte}
                                        onChange={(e) => actualizar({ id_cuota_aporte: e.target.value })}>
                                        {cuotas.map((c) => <option key={c.id_cuota_extraordinaria} value={c.id_cuota_extraordinaria}>
                                            Cuota N.º {c.id_cuota_extraordinaria}: {c.motivo}</option>)}
                                    </select>
                                )}
                            </fieldset>
                        </div>
                    )}
                    <Campo etiqueta="Método de pago" requerido>
                        {/* Botones en lugar de una lista: un solo clic (las flechas del teclado también lo cambian) */}
                        <div className="metodos-pago" role="radiogroup" aria-label="Método de pago">
                            {BOTONES_METODO.map((metodo) => (
                                <Fragment key={metodo.valor}>
                                    <input type="radio" className="btn-check" name="metodo_pago" id={idMetodo + metodo.valor} value={metodo.valor}
                                        checked={formulario.metodo_pago === metodo.valor} disabled={!esNuevo} onChange={cambiar} />
                                    <label className="btn btn-outline-primary" htmlFor={idMetodo + metodo.valor}>{metodo.texto}</label>
                                </Fragment>
                            ))}
                        </div>
                    </Campo>
                    {formulario.metodo_pago !== 'efectivo' && (
                        <Campo etiqueta="Nº de referencia" ancho="col-sm-6" ayuda="Para ubicarlo en el extracto del banco.">
                            <input name="referencia" className="form-control" maxLength="60" placeholder="Ej. 4587123"
                                value={formulario.referencia} onChange={cambiar} />
                        </Campo>
                    )}
                    <Campo etiqueta="Fecha de pago" requerido ancho="col-sm-6">
                        <input name="fecha" type="date" className="form-control" max={hoy()} disabled={!esNuevo}
                            value={formulario.fecha} onChange={cambiar} />
                    </Campo>

                    {esNuevo && (
                        <div className="col-12">
                            <button type="button" className="mas-datos-boton" aria-expanded={masDatosAbierto}
                                onClick={() => actualizar({ mas_datos: !masDatosAbierto })}>
                                <Icono nombre="flecha" tamano={14} className={masDatosAbierto ? 'flecha-abajo' : ''} />
                                <span>Más datos</span>
                                {!masDatosAbierto && <span className="mas-datos-resumen">{resumenMasDatos}</span>}
                            </button>
                        </div>
                    )}
                    {/* Plegado se oculta sin quitarlo del formulario: la ventana sigue sabiendo si algo cambió */}
                    <div className="col-12" hidden={!masDatosAbierto}>
                        <div className="row g-3">
                            <Campo etiqueta="Tipo de ingreso" requerido ancho="col-sm-6">
                                <select name="id_tipo_ingreso" className="form-select" value={formulario.id_tipo_ingreso} onChange={cambiar}>
                                    <Opciones lista={tipos} valor="id_tipo_ingreso" texto="nombre" />
                                </select>
                            </Campo>
                            <Campo etiqueta="Concepto" requerido ancho="col-sm-6">
                                <input name="concepto" className="form-control" maxLength="180" placeholder="Ej. Pago de expensas"
                                    value={formulario.concepto} onChange={cambiar} />
                            </Campo>
                            <Campo etiqueta="Recibí de" ancho="col-sm-7" ayuda="Puede ser otra persona.">
                                <input name="pagador" className="form-control" maxLength="120" placeholder="Nombre de quien paga"
                                    value={formulario.pagador} onChange={cambiar} />
                            </Campo>
                            <Campo etiqueta="CI o NIT" ancho="col-sm-5">
                                <input name="pagador_documento" className="form-control" maxLength="20"
                                    value={formulario.pagador_documento} onChange={cambiar} />
                            </Campo>
                            {esNuevo && departamento && (
                                <div className="col-12">
                                    <Casilla etiqueta="Aplicar a la deuda del departamento" marcado={aplica}
                                        descripcion="Desactívelo si no paga cargos (ej. alquiler del salón)."
                                        onCambiar={(valor) => actualizar({ aplica_deuda: valor, meses_adelantados: 0 })} />
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            <div className="col-lg-5">
                {departamento && (
                    <div className="cuenta-resumen">
                        <h6>Cuenta del departamento</h6>
                        <dl>
                            <dt>Propietario</dt>
                            <dd>{departamento.propietario || 'Sin propietario registrado'}</dd>
                            <dt>Debe hoy</dt>
                            <dd className={deuda > 0 ? 'texto-deuda' : ''}>{dinero(deuda)}</dd>
                            {deudaPlan > 0 && (
                                <>
                                    <dt>Plan de pagos (cuotas por venir)</dt>
                                    <dd>{dinero(deudaPlan)}</dd>
                                </>
                            )}
                            <dt>Saldo a favor</dt>
                            <dd className={saldoFavor > 0 ? 'sube' : ''}>{dinero(saldoFavor)}</dd>
                        </dl>
                    </div>
                )}
                {sinDepartamento ? (
                    <Nota tono="info">Ingreso sin departamento (alquiler a terceros, intereses).</Nota>
                ) : !departamento ? (
                    <Nota tono="info">Elija el departamento para ver su cuenta.</Nota>
                ) : !aplica ? (
                    <Nota tono="info">Este ingreso se registra sin aplicarse a la deuda del departamento.</Nota>
                ) : !esNuevo ? (
                    <Nota tono="info">Lo que cubre este recibo no cambia: se definió cuando se registró el pago.</Nota>
                ) : (
                    <VistaPreviaPago simulacion={simulacion} monto={formulario.monto}
                        aporte={esAporte ? { monto: excedente, cuota: cuotaAporte ? cuotaAporte.motivo : '' } : null} />
                )}
            </div>
        </div>
    );
}

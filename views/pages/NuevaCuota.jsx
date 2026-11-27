import { useState } from 'react';
import useDatos from '../hooks/useDatos';
import { enviar } from '../api';
import { navegar } from '../ruta';
import { dinero, decimal, formatoFecha, hoy, cantidad } from '../formato';
import { FORMAS_REPARTO, formaReparto, estimar, totalDe, sumarMontos, centavos, esMontoValido } from '../logica/cuotas';
import Icono from '../components/Icono';
import Campo from '../components/Campo';
import Nota from '../components/Nota';
import Cargando from '../components/Cargando';
import BotonIcono from '../components/BotonIcono';

const PASOS = [
    { numero: 1, texto: 'Datos de la cuota' },
    { numero: 2, texto: 'Departamentos' },
    { numero: 3, texto: 'Vista previa y emisión' }
];

// 'YYYY-MM-DD' + días (para proponer la fecha límite)
function sumarDias(fecha, dias) {
    let d = new Date(fecha + 'T12:00:00');
    d.setDate(d.getDate() + dias);
    return d.toLocaleDateString('en-CA');
}

// Indicador de los tres pasos. Se puede volver a un paso ya hecho.
function Pasos({ actual, onIr }) {
    return (
        <ol className="pasos">
            {PASOS.map((p) => {
                let estado = p.numero < actual ? 'hecho' : p.numero === actual ? 'actual' : '';
                return (
                    <li key={p.numero} className={estado} aria-current={p.numero === actual ? 'step' : undefined}>
                        <button type="button" disabled={p.numero >= actual} onClick={() => onIr(p.numero)}>
                            <span className="pasos-numero">{p.numero < actual ? <Icono nombre="check" tamano={14} /> : p.numero}</span>
                            <span className="pasos-texto">{p.texto}</span>
                        </button>
                    </li>
                );
            })}
        </ol>
    );
}

// Emisión de una cuota extraordinaria en tres pasos: datos, departamentos y vista previa (con montos
// ajustables a mano). Recién al pulsar «Emitir» se crean la cuota y sus cargos, en una sola transacción.
export default function NuevaCuota() {
    const datos = useDatos('/api/cuota/obtenerCuotas', null);
    const [paso, setPaso] = useState(1);
    const [cuota, setCuota] = useState({
        motivo: '', descripcion: '', forma_reparto: 'iguales', monto: '', fecha_emision: hoy(), fecha_limite: sumarDias(hoy(), 30)
    });
    const [elegidos, setElegidos] = useState(null);       // ids elegidos (null = todavía no se tocó: todos los que pueden)
    const [vista, setVista] = useState(null);             // { filas: [{ ..., calculado, monto }], total }
    const [error, setError] = useState('');
    const [ocupado, setOcupado] = useState(false);

    if (!datos.datos) {
        return <Cargando texto="Preparando la cuota..." error={datos.error} />;
    }

    const departamentos = datos.datos.Departamentos;
    const conDueno = departamentos.filter((d) => d.id_propietario);
    // Por defecto: todos para partes iguales y m²; ninguno para monto fijo (es para casos puntuales)
    const seleccion = elegidos ?? (cuota.forma_reparto === 'fijo' ? [] : conDueno.map((d) => d.id_departamento));
    const lista = conDueno.filter((d) => seleccion.includes(d.id_departamento));
    const estimados = estimar(cuota.forma_reparto, cuota.monto, lista);
    const forma = formaReparto(cuota.forma_reparto);
    const esFijo = cuota.forma_reparto === 'fijo';

    function cambiar(e) {
        setCuota({ ...cuota, [e.target.name]: e.target.value });
        setVista(null);
    }

    function elegirForma(valor) {
        setCuota({ ...cuota, forma_reparto: valor });
        setVista(null);
    }

    function alternar(id) {
        setElegidos(seleccion.includes(id) ? seleccion.filter((x) => x !== id) : [...seleccion, id]);
        setVista(null);
    }

    function elegirTodos(todos) {
        setElegidos(todos ? conDueno.map((d) => d.id_departamento) : []);
        setVista(null);
    }

    function validarDatos() {
        if (cuota.motivo.trim() === '') {
            return 'Escriba el motivo de la cuota';
        }
        if (!esMontoValido(cuota.monto)) {
            return esFijo ? 'Escriba el monto que pagará cada departamento' : 'Escriba el monto total a recaudar';
        }
        if (!cuota.fecha_emision || !cuota.fecha_limite) {
            return 'Indique la fecha de emisión y la fecha límite';
        }
        if (cuota.fecha_limite < cuota.fecha_emision) {
            return 'La fecha límite no puede ser anterior a la fecha de emisión';
        }
        return '';
    }

    // Pide al servidor el reparto definitivo y pasa a la vista previa
    async function verVistaPrevia() {
        if (lista.length === 0) {
            setError('Elija al menos un departamento');
            return;
        }
        setOcupado(true);
        let resultado = await enviar('/api/cuota/previsualizar', {
            forma_reparto: cuota.forma_reparto, monto: cuota.monto, departamentos: lista.map((d) => d.id_departamento)
        });
        setOcupado(false);
        if (!resultado.Success) {
            setError(resultado.Mensaje);
            return;
        }
        setVista({
            total: resultado.Data.Total,
            filas: resultado.Data.Filas.map((f) => ({ ...f, calculado: f.monto }))
        });
        setError('');
        setPaso(3);
    }

    function siguiente() {
        if (paso === 1) {
            let problema = validarDatos();
            setError(problema);
            if (!problema) {
                setPaso(2);
            }
        } else if (paso === 2) {
            verVistaPrevia();
        }
    }

    function ir(numero) {
        setError('');
        setPaso(numero);
    }

    function cambiarMonto(id, valor) {
        setVista({ ...vista, filas: vista.filas.map((f) => f.id_departamento === id ? { ...f, monto: valor } : f) });
    }

    function restablecer() {
        setVista({ ...vista, filas: vista.filas.map((f) => ({ ...f, monto: f.calculado })) });
    }

    async function emitir() {
        setOcupado(true);
        setError('');
        let resultado = await enviar('/api/cuota/emitirCuota', {
            motivo: cuota.motivo, descripcion: cuota.descripcion, forma_reparto: cuota.forma_reparto,
            fecha_emision: cuota.fecha_emision, fecha_limite: cuota.fecha_limite, monto_total: vista.total,
            cargos: vista.filas.map((f) => ({ id_departamento: f.id_departamento, monto: f.monto }))
        });
        setOcupado(false);
        if (!resultado.Success) {
            setError(resultado.Mensaje);
            return;
        }
        navegar('/cuota?emitida=' + resultado.Data.id_cuota_extraordinaria);
    }

    // Vista previa: suma de los montos (ajustados o no) y si coinciden con el total
    const montosValidos = vista ? vista.filas.every((f) => esMontoValido(f.monto)) : false;
    const suma = vista ? sumarMontos(vista.filas.map((f) => esMontoValido(f.monto) ? f.monto : 0)) : 0;
    const diferencia = vista ? (centavos(vista.total) - centavos(suma)) / 100 : 0;
    const ajustados = vista ? vista.filas.filter((f) => centavos(f.monto) !== centavos(f.calculado)).length : 0;
    const listo = vista && montosValidos && diferencia === 0;

    return (
        <>
            <a className="volver" href="/cuota"><Icono nombre="volver" tamano={16} /> Cuotas extraordinarias</a>
            <div className="encabezado">
                <div>
                    <h1>Nueva cuota extraordinaria</h1>
                    <p>Se cobra solo a los propietarios. Nada se guarda hasta que pulse «Emitir» en la vista previa.</p>
                </div>
            </div>

            <Pasos actual={paso} onIr={ir} />

            {paso === 1 && (
                <section className="panel panel-cuerpo nueva-cuota">
                    <div className="row g-3">
                        <Campo etiqueta="Motivo" requerido ancho="col-lg-8"
                            ayuda="Así aparece en los cargos y en los avisos de cobranza.">
                            <input name="motivo" className="form-control" maxLength="150" autoFocus
                                placeholder="Ej. Impermeabilización del techo" value={cuota.motivo} onChange={cambiar} />
                        </Campo>
                        <Campo etiqueta="Descripción" ancho="col-12" ayuda="Opcional: qué se va a hacer, quién lo aprobó, presupuestos...">
                            <textarea name="descripcion" className="form-control" rows="2" maxLength="500" value={cuota.descripcion} onChange={cambiar} />
                        </Campo>
                    </div>

                    <span className="form-label d-block mt-4 requerido">Forma de reparto</span>
                    <div className="opciones-reparto" role="radiogroup" aria-label="Forma de reparto">
                        {FORMAS_REPARTO.map((f) => (
                            <button key={f.valor} type="button" role="radio" aria-checked={cuota.forma_reparto === f.valor}
                                className={'opcion-reparto' + (cuota.forma_reparto === f.valor ? ' elegida' : '')}
                                onClick={() => elegirForma(f.valor)}>
                                <span className="opcion-reparto-icono"><Icono nombre={f.icono} tamano={20} /></span>
                                <strong>{f.texto}</strong>
                                <span>{f.descripcion}</span>
                                <small>{f.ejemplo}</small>
                            </button>
                        ))}
                    </div>

                    <div className="row g-3 mt-1">
                        <Campo etiqueta={esFijo ? 'Monto por departamento (Bs)' : 'Monto total a recaudar (Bs)'} requerido ancho="col-md-4"
                            ayuda={esFijo ? 'Cada departamento elegido paga este monto.' : 'Se reparte entre los departamentos que elija.'}>
                            <input name="monto" type="number" step="0.01" min="0" className="form-control" placeholder="0.00"
                                value={cuota.monto} onChange={cambiar} />
                        </Campo>
                        <Campo etiqueta="Fecha de emisión" requerido ancho="col-md-4">
                            <input name="fecha_emision" type="date" className="form-control" value={cuota.fecha_emision} onChange={cambiar} />
                        </Campo>
                        <Campo etiqueta="Fecha límite de pago" requerido ancho="col-md-4" ayuda="Después de esta fecha el cargo queda vencido.">
                            <input name="fecha_limite" type="date" className="form-control" min={cuota.fecha_emision}
                                value={cuota.fecha_limite} onChange={cambiar} />
                        </Campo>
                    </div>
                </section>
            )}

            {paso === 2 && (
                <section className="panel panel-tabla">
                    <div className="panel-cabecera">
                        <div>
                            <h2>¿A qué departamentos se cobra?</h2>
                            <p>{forma.texto} · {cantidad(lista.length, 'departamento elegido', 'departamentos elegidos')} de {conDueno.length}</p>
                        </div>
                        <div className="d-flex gap-2">
                            <button type="button" className="btn btn-light btn-sm" onClick={() => elegirTodos(true)}>Todos</button>
                            <button type="button" className="btn btn-light btn-sm" onClick={() => elegirTodos(false)}>Ninguno</button>
                        </div>
                    </div>
                    <div className="table-responsive">
                        <table className="table tabla tabla-eleccion">
                            <thead>
                                <tr>
                                    <th className="columna-casilla"><span className="visually-hidden">Elegir</span></th>
                                    <th>Departamento</th>
                                    <th>Propietario</th>
                                    <th className="text-end">m²</th>
                                    <th className="text-end">Pagaría (estimado)</th>
                                </tr>
                            </thead>
                            <tbody>
                                {departamentos.map((d) => {
                                    let elegido = seleccion.includes(d.id_departamento);
                                    let indice = lista.findIndex((x) => x.id_departamento === d.id_departamento);
                                    return (
                                        <tr key={d.id_departamento} className={!d.id_propietario ? 'deshabilitada' : elegido ? 'elegida' : ''}
                                            onClick={() => d.id_propietario && alternar(d.id_departamento)}>
                                            <td className="columna-casilla">
                                                <input type="checkbox" className="form-check-input" checked={elegido} disabled={!d.id_propietario}
                                                    aria-label={'Elegir ' + d.numero} onChange={() => alternar(d.id_departamento)}
                                                    onClick={(e) => e.stopPropagation()} />
                                            </td>
                                            <td><span className="etiqueta">{d.numero}</span> <span className="text-body-secondary small">Piso {d.piso}</span></td>
                                            <td>{d.propietario || <span className="text-body-tertiary">Sin propietario: no se le puede cobrar</span>}</td>
                                            <td className="text-end numero">{decimal(d.metros_cuadrados)}</td>
                                            <td className="text-end numero fw-semibold">{elegido && indice >= 0 ? dinero(estimados[indice]) : '—'}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                            <tfoot>
                                <tr>
                                    <th colSpan="4">Total a recaudar</th>
                                    <th className="text-end numero">{dinero(totalDe(cuota.forma_reparto, cuota.monto, lista.length))}</th>
                                </tr>
                            </tfoot>
                        </table>
                    </div>
                    {conDueno.length < departamentos.length && (
                        <div className="panel-cuerpo pt-0">
                            <Nota tono="info">
                                Los departamentos sin propietario no se pueden elegir: la cuota se cobra solo a propietarios.
                                Asígnelos en <a href="/propietario">Propietarios</a> si corresponde.
                            </Nota>
                        </div>
                    )}
                </section>
            )}

            {paso === 3 && vista && (
                <>
                    <section className="panel resumen-cuota">
                        <div>
                            <span>Motivo</span>
                            <strong>{cuota.motivo}</strong>
                        </div>
                        <div>
                            <span>Reparto</span>
                            <strong>{forma.texto}</strong>
                        </div>
                        <div>
                            <span>Emisión</span>
                            <strong>{formatoFecha(cuota.fecha_emision)}</strong>
                        </div>
                        <div>
                            <span>Fecha límite</span>
                            <strong>{formatoFecha(cuota.fecha_limite)}</strong>
                        </div>
                    </section>

                    <section className="panel panel-tabla">
                        <div className="panel-cabecera">
                            <div>
                                <h2>Vista previa de los cargos</h2>
                                <p>Puede ajustar a mano el monto de cada departamento. La suma debe ser igual al total de la cuota.</p>
                            </div>
                            {ajustados > 0 && (
                                <button type="button" className="btn btn-light btn-sm" onClick={restablecer}>
                                    <Icono nombre="historial" tamano={14} /> Restablecer montos calculados
                                </button>
                            )}
                        </div>
                        <div className="table-responsive">
                            <table className="table tabla tabla-vista-previa">
                                <thead>
                                    <tr>
                                        <th>Departamento</th>
                                        <th>Propietario</th>
                                        <th className="text-end">m²</th>
                                        <th className="text-end columna-monto">Monto (Bs)</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {vista.filas.map((f) => {
                                        let ajustado = centavos(f.monto) !== centavos(f.calculado);
                                        let invalido = !esMontoValido(f.monto);
                                        return (
                                            <tr key={f.id_departamento}>
                                                <td><span className="etiqueta">{f.numero}</span></td>
                                                <td>
                                                    {f.propietario}
                                                    {f.propietarios_activos > 1 && <span className="secundario">y {f.propietarios_activos - 1} copropietario(s): comparten el cargo</span>}
                                                </td>
                                                <td className="text-end numero">{decimal(f.metros_cuadrados)}</td>
                                                <td className="text-end columna-monto">
                                                    <div className="monto-editable">
                                                        <input type="number" step="0.01" min="0" aria-label={'Monto de ' + f.numero}
                                                            className={'form-control form-control-sm numero' + (invalido ? ' is-invalid' : ajustado ? ' ajustado' : '')}
                                                            value={f.monto} onChange={(e) => cambiarMonto(f.id_departamento, e.target.value)} />
                                                        {ajustado && <BotonIcono icono="historial" titulo={'Volver a ' + dinero(f.calculado)}
                                                            onClick={() => cambiarMonto(f.id_departamento, f.calculado)} />}
                                                    </div>
                                                    {ajustado && <span className="secundario">Calculado: {dinero(f.calculado)}</span>}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                                <tfoot>
                                    <tr>
                                        <th colSpan="3">Suma de los cargos · {cantidad(vista.filas.length, 'departamento', 'departamentos')}</th>
                                        <th className="text-end numero">{dinero(suma)}</th>
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                    </section>

                    <section className="panel panel-cuerpo emitir-cuota">
                        <div className="emitir-totales">
                            <div>
                                <span>Total de la cuota</span>
                                <strong className="numero">{dinero(vista.total)}</strong>
                            </div>
                            <div>
                                <span>Suma de los cargos</span>
                                <strong className="numero">{dinero(suma)}</strong>
                            </div>
                            <div className={diferencia === 0 ? 'cuadra' : 'no-cuadra'}>
                                <span>Diferencia</span>
                                <strong className="numero">{diferencia === 0 ? <><Icono nombre="check" tamano={16} /> Cuadra</> : dinero(diferencia)}</strong>
                            </div>
                        </div>
                        {!montosValidos && <Nota tono="critico">Cada monto debe ser mayor a 0 y tener hasta 2 decimales.</Nota>}
                        {montosValidos && diferencia !== 0 && (
                            <Nota tono="aviso" titulo="La suma no coincide con el total de la cuota">
                                {diferencia > 0 ? 'Faltan ' + dinero(diferencia) + ' por repartir.' : 'Sobran ' + dinero(-diferencia) + '.'}{' '}
                                Corrija los montos o use la suma como nuevo total.
                                <div className="mt-2">
                                    <button type="button" className="btn btn-sm btn-outline-primary"
                                        onClick={() => setVista({ ...vista, total: suma.toFixed(2) })}>
                                        Usar {dinero(suma)} como total
                                    </button>
                                </div>
                            </Nota>
                        )}
                        <Nota tono="info">
                            Se creará un cargo para cada departamento a nombre de su propietario, con vencimiento el
                            {' '}{formatoFecha(cuota.fecha_limite)}. Si un departamento tiene saldo a favor, se le descuenta automáticamente.
                        </Nota>
                        {error && <Nota tono="critico">{error}</Nota>}
                        <div className="emitir-acciones">
                            <button type="button" className="btn btn-light" onClick={() => ir(2)}>
                                <Icono nombre="volver" tamano={16} /> Atrás
                            </button>
                            <button type="button" className="btn btn-primary btn-lg" disabled={!listo || ocupado} onClick={emitir}>
                                {ocupado && <span className="spinner-border spinner-border-sm" aria-hidden="true"></span>}
                                Emitir cuota · {cantidad(vista.filas.length, 'cargo', 'cargos')} por {dinero(vista.total)}
                            </button>
                        </div>
                    </section>
                </>
            )}

            {paso < 3 && (
                <div className="pasos-acciones">
                    {error && <Nota tono="critico">{error}</Nota>}
                    <div className="d-flex justify-content-between gap-2">
                        {paso > 1 ? (
                            <button type="button" className="btn btn-light" onClick={() => ir(paso - 1)}>
                                <Icono nombre="volver" tamano={16} /> Atrás
                            </button>
                        ) : <a className="btn btn-light" href="/cuota">Cancelar</a>}
                        <button type="button" className="btn btn-primary" disabled={ocupado} onClick={siguiente}>
                            {ocupado && <span className="spinner-border spinner-border-sm" aria-hidden="true"></span>}
                            {paso === 1 ? 'Siguiente: departamentos' : 'Ver vista previa'} <Icono nombre="flecha" tamano={16} />
                        </button>
                    </div>
                </div>
            )}
        </>
    );
}

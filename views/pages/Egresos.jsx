import { useState, useEffect, useRef } from 'react';
import useCrud from '../hooks/useCrud';
import usePaginas from '../hooks/usePaginas';
import { parametro } from '../ruta';
import { coincide, dinero, dineroConSigno, formatoFecha, capitalizar, hoy, mesActual, mesLargo, sumar, numeroRecibo, textoAnulacion } from '../formato';
import { ESTADOS_MOVIMIENTO, METODOS_PAGO, METODO_EFECTIVO } from '../opciones';
import Encabezado from '../components/Encabezado';
import Alerta from '../components/Alerta';
import Resumen from '../components/Resumen';
import PanelTabla from '../components/PanelTabla';
import Buscador from '../components/Buscador';
import Filtro from '../components/Filtro';
import SinDatos from '../components/SinDatos';
import Estado from '../components/Estado';
import Acciones from '../components/Acciones';
import BotonIcono from '../components/BotonIcono';
import Modal from '../components/Modal';
import Campo from '../components/Campo';
import EntradaMonto from '../components/EntradaMonto';
import Opciones from '../components/Opciones';
import Nota from '../components/Nota';
import ModalAnular from '../secciones/ModalAnular';

export default function Egresos() {
    const crud = useCrud({
        rutas: { obtener: '/api/egreso/obtenerEgresos', guardar: '/api/egreso/guardarEgreso' },
        id: 'id_egreso', nombre: 'El gasto',
        accionAlCrear: (id) => ({ texto: 'Ver el comprobante', href: '/egreso/comprobante?id=' + id }),
        inicial: { Egresos: [], Tipos: [], Caja: { ingresos: 0, egresos: 0, ingresos_mes: 0, egresos_mes: 0, saldo: 0 } }
    });
    const [busqueda, setBusqueda] = useState('');
    const [filtroTipo, setFiltroTipo] = useState('');
    const [filtroEstado, setFiltroEstado] = useState('');
    const [aAnular, setAAnular] = useState(null);   // gasto que se va a anular

    const { Egresos: egresos, Tipos: tipos, Caja: caja } = crud.datos;
    const formulario = crud.formulario;

    function adicionar() {
        crud.abrirFormulario({
            id_egreso: 0, id_tipo_egreso: tipos.length > 0 ? tipos[0].id_tipo_egreso : '', concepto: '', proveedor: '',
            numero_documento: '', monto: '', fecha: hoy(), metodo_pago: 'efectivo', observacion: ''
        });
    }

    // Con ?nuevo=1 en la dirección se abre el formulario de un gasto nuevo (cuando ya cargaron los tipos)
    const abrirNuevo = useRef(parametro('nuevo') === '1');
    useEffect(() => {
        if (!crud.cargando && abrirNuevo.current) {
            adicionar();
            abrirNuevo.current = false;
            window.history.replaceState(null, '', '/egreso');
        }
    }, [crud.cargando]);

    async function anular(motivo) {
        let error = await crud.ejecutar('/api/egreso/anularEgreso', { id_egreso: aAnular.id_egreso, motivo },
            'El gasto se anuló y su monto volvió al saldo disponible');
        if (error) {
            return error;
        }
        setAAnular(null);
    }

    // De dónde sale el dinero de un gasto nuevo según su método de pago (en efectivo, de la caja;
    // con los demás, del banco) y cuánto hay ahí
    function cuentaDelGasto() {
        let enEfectivo = formulario.metodo_pago === METODO_EFECTIVO;
        return { nombre: enEfectivo ? 'la caja' : 'el banco', disponible: Number(enEfectivo ? caja.efectivo : caja.banco) };
    }

    const saldo = Number(caja.saldo);
    const resultadoMes = Number(caja.ingresos_mes) - Number(caja.egresos_mes);
    const opcionesTipo = tipos.map((t) => ({ valor: String(t.id_tipo_egreso), texto: t.nombre }));
    const filtrados = egresos.filter((e) => (filtroEstado === '' || e.estado === filtroEstado)
        && (filtroTipo === '' || String(e.id_tipo_egreso) === filtroTipo)
        && coincide(busqueda, e.concepto, e.proveedor, e.numero_documento, e.tipo_egreso, numeroRecibo(e.numero)));
    const totalFiltrado = sumar(filtrados.filter((e) => e.estado === 'registrado'));
    const paginas = usePaginas(filtrados);
    const tipoElegido = formulario ? tipos.find((t) => t.id_tipo_egreso == formulario.id_tipo_egreso) : null;
    const esNuevo = formulario ? formulario.id_egreso == 0 : true;
    const cuenta = formulario ? cuentaDelGasto() : null;

    return (
        <>
            <Encabezado titulo="Gastos"
                descripcion="Pagos a proveedores y personal."
                textoBoton="Registrar gasto" onAdicionar={adicionar} />
            <Alerta mensaje={crud.mensaje} onCerrar={crud.cerrarMensaje} />

            <Resumen items={[
                {
                    etiqueta: 'Disponible', valor: dineroConSigno(saldo), ayuda: 'disponible',
                    detalle: 'Caja ' + dineroConSigno(caja.efectivo) + ' · Banco ' + dineroConSigno(caja.banco),
                    tono: saldo < 0 ? 'critico' : 'bueno'
                },
                { etiqueta: 'Gastado en ' + mesLargo(mesActual()), valor: dinero(caja.egresos_mes) },
                // Negativo con signo (−Bs), nunca «pérdida» junto a un monto positivo
                {
                    etiqueta: 'Resultado de ' + mesLargo(mesActual()), valor: dineroConSigno(resultadoMes),
                    detalle: 'Ingresos ' + dinero(caja.ingresos_mes) + ' menos gastos',
                    tono: resultadoMes < 0 ? 'critico' : undefined
                }
            ]} />

            <PanelTabla mostrados={filtrados.length} total={egresos.length} paginas={paginas} herramientas={<>
                <Buscador valor={busqueda} onCambiar={setBusqueda} placeholder="Buscar por concepto, proveedor o factura" />
                <Filtro etiqueta="Filtrar por tipo" todos="Todos los tipos" opciones={opcionesTipo}
                    valor={filtroTipo} onCambiar={setFiltroTipo} />
                <Filtro etiqueta="Filtrar por estado" todos="Todos los estados" opciones={ESTADOS_MOVIMIENTO}
                    valor={filtroEstado} onCambiar={setFiltroEstado} />
            </>}>
                <thead>
                    <tr>
                        <th>Comprobante</th>
                        <th>Concepto</th>
                        <th>Pagado a</th>
                        <th>Método</th>
                        <th className="text-end">Monto</th>
                        <th>Estado</th>
                        <th className="text-end columna-acciones">Acciones</th>
                    </tr>
                </thead>
                <tbody>
                    {filtrados.length === 0 && <SinDatos columnas={7} cargando={crud.cargando} filtrado={egresos.length > 0}
                        titulo="Todavía no se registró ningún gasto"
                        texto="Registre cada pago del condominio a un proveedor o empleado, con su factura o recibo como respaldo."
                        accion={{ texto: 'Registrar el primer gasto', onClick: adicionar }} />}
                    {paginas.visibles.map((egreso) => (
                        <tr key={egreso.id_egreso} className={egreso.estado === 'anulado' ? 'anulado' : ''}>
                            <td className="text-nowrap">
                                <span className="numero fw-semibold">Nº {numeroRecibo(egreso.numero)}</span>
                                <span className="secundario">{formatoFecha(egreso.fecha)}</span>
                            </td>
                            <td>
                                {egreso.concepto}
                                <span className="secundario">{egreso.tipo_egreso}</span>
                            </td>
                            <td>
                                {egreso.proveedor || <span className="text-body-tertiary">—</span>}
                                {egreso.numero_documento && <span className="secundario">Doc. {egreso.numero_documento}</span>}
                            </td>
                            <td>{capitalizar(egreso.metodo_pago)}</td>
                            <td className="text-end numero fw-semibold monto">{dinero(egreso.monto)}</td>
                            <td>
                                <Estado valor={egreso.estado} />
                                {egreso.motivo_anulacion && <span className="secundario" title={textoAnulacion(egreso)}>{egreso.motivo_anulacion}</span>}
                            </td>
                            <Acciones onEditar={egreso.estado === 'registrado' ? () => crud.abrirFormulario(egreso) : undefined}
                                onEliminar={egreso.estado === 'registrado' ? () => setAAnular(egreso) : undefined}
                                tituloEliminar="Anular" iconoEliminar="anular">
                                <BotonIcono icono="recibo" titulo="Ver comprobante" href={'/egreso/comprobante?id=' + egreso.id_egreso} />
                            </Acciones>
                        </tr>
                    ))}
                </tbody>
                {filtrados.length > 0 && (
                    <tfoot>
                        <tr>
                            <th colSpan={4} className="text-end">Total registrado</th>
                            <th className="text-end numero">{dinero(totalFiltrado)}</th>
                            <th colSpan={2}></th>
                        </tr>
                    </tfoot>
                )}
            </PanelTabla>

            {formulario && (
                <Modal titulo={esNuevo ? 'Registrar gasto' : 'Corregir comprobante Nº ' + numeroRecibo(formulario.numero)}
                    textoAceptar={esNuevo ? 'Registrar gasto' : 'Guardar cambios'}
                    error={crud.error} onCerrar={crud.cerrarFormulario} onAceptar={crud.guardar}>
                    <div className="row g-3">
                        {!esNuevo && (
                            <div className="col-12">
                                <Nota tono="info">El monto, la fecha y el método no se cambian: si hay un error, anule el gasto.</Nota>
                            </div>
                        )}
                        <Campo etiqueta="Tipo de gasto" requerido ancho="col-md-6" ayuda={tipoElegido ? tipoElegido.descripcion : undefined}>
                            <select name="id_tipo_egreso" className="form-select" value={formulario.id_tipo_egreso} onChange={crud.cambiar}>
                                <Opciones lista={tipos} valor="id_tipo_egreso" texto="nombre" />
                            </select>
                        </Campo>
                        <Campo etiqueta="Fecha" requerido ancho="col-md-6">
                            <input name="fecha" type="date" className="form-control" max={hoy()} disabled={!esNuevo}
                                value={formulario.fecha} onChange={crud.cambiar} />
                        </Campo>
                        <Campo etiqueta="Concepto" requerido>
                            <input name="concepto" className="form-control" maxLength="180" placeholder="Ej. Mantenimiento mensual del ascensor"
                                autoFocus value={formulario.concepto} onChange={crud.cambiar} />
                        </Campo>
                        <Campo etiqueta="Pagado a (proveedor o persona)" ancho="col-md-7">
                            <input name="proveedor" className="form-control" maxLength="150" placeholder="Ej. Ascensores del Oriente SRL"
                                value={formulario.proveedor} onChange={crud.cambiar} />
                        </Campo>
                        <Campo etiqueta="Nº de factura o recibo" ancho="col-md-5">
                            <input name="numero_documento" className="form-control" maxLength="50" placeholder="Ej. 001234"
                                value={formulario.numero_documento} onChange={crud.cambiar} />
                        </Campo>
                        <Campo etiqueta="Monto (Bs)" requerido ancho="col-md-6">
                            <EntradaMonto name="monto" className="monto-entrada" disabled={!esNuevo} valor={formulario.monto} onChange={crud.cambiar} />
                        </Campo>
                        <Campo etiqueta="Método de pago" requerido ancho="col-md-6">
                            <select name="metodo_pago" className="form-select" value={formulario.metodo_pago} disabled={!esNuevo} onChange={crud.cambiar}>
                                <Opciones lista={METODOS_PAGO} />
                            </select>
                        </Campo>
                        <Campo etiqueta="Observación">
                            <textarea name="observacion" className="form-control" rows="2" maxLength="250"
                                value={formulario.observacion} onChange={crud.cambiar} />
                        </Campo>
                        {esNuevo && (
                            <div className="col-12">
                                {Number(formulario.monto) > cuenta.disponible ? (
                                    <Nota tono="aviso" titulo={'El gasto supera lo que hay en ' + cuenta.nombre + ' (' + dinero(cuenta.disponible) + ')'}>
                                        Se puede registrar igual, pero ese saldo quedará en negativo. Revise el método de pago
                                        o registre primero el depósito o retiro que falta en Caja y banco.
                                    </Nota>
                                ) : (
                                    <Nota tono="info">Disponible en {cuenta.nombre}: <b>{dinero(cuenta.disponible)}</b></Nota>
                                )}
                            </div>
                        )}
                    </div>
                </Modal>
            )}

            {aAnular && (
                <ModalAnular titulo="Anular gasto" placeholder="Ej. Se registró dos veces"
                    descripcion="Queda en el historial como anulado y su monto vuelve al saldo disponible."
                    onCerrar={() => setAAnular(null)} onConfirmar={anular}>
                    Comprobante Nº <b>{numeroRecibo(aAnular.numero)}</b>: gasto de <b>{dinero(aAnular.monto)}</b> por <b>{aAnular.concepto}</b> del {formatoFecha(aAnular.fecha)}.
                </ModalAnular>
            )}
        </>
    );
}

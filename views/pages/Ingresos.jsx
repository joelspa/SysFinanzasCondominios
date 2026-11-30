import { useState, useEffect, useRef } from 'react';
import useCrud from '../hooks/useCrud';
import usePaginas from '../hooks/usePaginas';
import { parametro, navegar } from '../ruta';
import { coincide, dinero, formatoFecha, capitalizar, hoy, mesActual, mesLargo, sumar, cantidad, numeroRecibo, textoAnulacion } from '../formato';
import { ESTADOS_MOVIMIENTO, METODOS_PAGO } from '../opciones';
import { tipoSugerido, esCuotaFutura, revisarPago } from '../logica/pagos';
import Encabezado from '../components/Encabezado';
import Alerta from '../components/Alerta';
import Resumen from '../components/Resumen';
import PanelTabla from '../components/PanelTabla';
import Buscador from '../components/Buscador';
import Filtro from '../components/Filtro';
import SinDatos from '../components/SinDatos';
import Estado from '../components/Estado';
import Acciones from '../components/Acciones';
import Icono from '../components/Icono';
import Modal from '../components/Modal';
import ModalAnular from '../secciones/ModalAnular';
import FormularioPago from '../secciones/FormularioPago';
import AplicacionesPago from '../secciones/AplicacionesPago';

// Recibo imprimible de un pago
const enlaceRecibo = (idIngreso) => '/ingreso/comprobante?id=' + idIngreso;

export default function Ingresos() {
    const ultimoPago = useRef(null);   // id del último pago registrado (para abrir su recibo)
    const crud = useCrud({
        rutas: { obtener: '/api/ingreso/obtenerIngresos', guardar: '/api/ingreso/guardarIngreso' },
        id: 'id_ingreso', nombre: 'El pago', inicial: { Ingresos: [], Departamentos: [], Tipos: [], Pendientes: [], CuotasEnCurso: [] },
        // useCrud entrega aquí el id del pago nuevo: se guarda para «Registrar e imprimir recibo»
        accionAlCrear: (id) => {
            ultimoPago.current = id;
            return { texto: 'Ver e imprimir el recibo', href: enlaceRecibo(id) };
        }
    });
    const [busqueda, setBusqueda] = useState('');
    const [filtroEstado, setFiltroEstado] = useState('');
    const [filtroMetodo, setFiltroMetodo] = useState('');
    const [aAnular, setAAnular] = useState(null);   // pago que se va a anular
    const [vuelta, setVuelta] = useState(0);         // cambia al registrar y cobrar otro: el formulario empieza de nuevo

    const { Ingresos: ingresos, Departamentos: departamentos, Tipos: tipos, Pendientes: pendientes, CuotasEnCurso: cuotas } = crud.datos;
    const formulario = crud.formulario;

    // El departamento empieza sin elegir (es fácil cobrar al equivocado), salvo que llegue elegido
    // (?departamento=ID, desde la ficha o el botón «Cobrar»); su propietario se propone como quien paga.
    // Si el condominio aún no tiene departamentos, queda como ingreso del condominio.
    //   metodo, fecha: los que se proponen (al cobrar varios seguidos se mantienen los del pago anterior:
    //   un recibo no cambia de fecha después, así que no conviene volver sola a la de hoy)
    function adicionar(idDepartamento, metodo = 'efectivo', fecha = hoy()) {
        let departamento = departamentos.find((d) => d.id_departamento == idDepartamento);
        let delCondominio = departamentos.length === 0;
        crud.abrirFormulario({
            id_ingreso: 0, id_departamento: departamento ? String(departamento.id_departamento) : '',
            sin_departamento: delCondominio, mas_datos: false,
            id_tipo_ingreso: tipoSugerido(tipos, !delCondominio),
            concepto: delCondominio ? '' : 'Pago de expensas', monto: '',
            fecha, metodo_pago: metodo, referencia: '', aplica_deuda: !delCondominio, meses_adelantados: 0,
            destino_excedente: 'saldo_favor', id_cuota_aporte: '',
            pagador: departamento ? departamento.propietario : '',
            pagador_documento: departamento ? departamento.documento_propietario : ''
        });
    }

    // Lo que falta antes de enviar: devuelve el mensaje (la ventana lo muestra) y abre «Más datos» si el campo está ahí
    function faltaAlgo() {
        let falta = revisarPago(formulario);
        if (falta && falta.enMasDatos) {
            crud.actualizarFormulario({ mas_datos: true });
        }
        return falta ? falta.mensaje : null;
    }

    // Botón principal: guarda el pago y abre su recibo para imprimirlo (al corregir un recibo, solo guarda)
    async function registrarEImprimir() {
        let falta = faltaAlgo();
        if (falta) {
            return falta;
        }
        let esNuevo = formulario.id_ingreso == 0;
        if (await crud.guardar() && esNuevo) {
            navegar(enlaceRecibo(ultimoPago.current));
        }
    }

    // Desde la ficha de un departamento se llega con ?departamento=ID para registrar su pago,
    // y desde el botón «Registrar pago» de la barra superior con ?nuevo=1
    const preseleccion = useRef(parametro('departamento') || (parametro('nuevo') === '1' ? 'nuevo' : null));
    useEffect(() => {
        if (!crud.cargando && preseleccion.current) {
            adicionar(preseleccion.current === 'nuevo' ? undefined : preseleccion.current);
            preseleccion.current = null;
            window.history.replaceState(null, '', '/ingreso');
        }
    }, [crud.cargando]);

    // Guarda el pago y deja el formulario listo para el siguiente (el día de cobranza se registran muchos seguidos)
    async function registrarYOtro() {
        let falta = faltaAlgo();
        if (falta) {
            return falta;
        }
        let { metodo_pago: metodo, fecha } = formulario;
        if (await crud.guardar({ seguir: true })) {
            adicionar(undefined, metodo, fecha);
            setVuelta(vuelta + 1);
        }
    }

    async function anular(motivo) {
        let error = await crud.ejecutar('/api/ingreso/anularIngreso', { id_ingreso: aAnular.id_ingreso, motivo },
            'El recibo se anuló y lo que cubría volvió a quedar pendiente');
        if (error) {
            return error;
        }
        setAAnular(null);
    }

    const registrados = ingresos.filter((i) => i.estado === 'registrado');
    const delMes = registrados.filter((i) => i.fecha.startsWith(mesActual()));
    const filtrados = ingresos.filter((i) => (filtroEstado === '' || i.estado === filtroEstado)
        && (filtroMetodo === '' || i.metodo_pago === filtroMetodo)
        && coincide(busqueda, i.concepto, i.departamento, i.tipo_ingreso, i.pagador, numeroRecibo(i.numero)));
    const totalFiltrado = sumar(filtrados.filter((i) => i.estado === 'registrado'));
    const paginas = usePaginas(filtrados);
    // Lo que se debe hoy: sin las cuotas de planes de pago de los meses que vienen (como en Departamentos y el panel)
    const deudaHoy = pendientes.filter((c) => !esCuotaFutura(c));

    return (
        <>
            <Encabezado titulo="Ingresos"
                descripcion="Pagos recibidos. Cubren primero la deuda más antigua."
                textoBoton="Registrar pago" onAdicionar={() => adicionar()} />
            <Alerta mensaje={crud.mensaje} onCerrar={crud.cerrarMensaje} />

            <Resumen items={[
                { etiqueta: 'Cobrado en ' + mesLargo(mesActual()), valor: dinero(sumar(delMes)), detalle: cantidad(delMes.length, 'pago', 'pagos') },
                { etiqueta: 'Deuda de hoy', valor: dinero(sumar(deudaHoy, 'saldo')), tono: deudaHoy.length > 0 ? 'critico' : undefined, ayuda: 'deudaHoy' },
                { etiqueta: 'Saldos a favor', valor: dinero(sumar(departamentos, 'saldo_favor')), detalle: 'Pagos adelantados sin aplicar', ayuda: 'saldoFavor' }
            ]} />

            <PanelTabla mostrados={filtrados.length} total={ingresos.length} paginas={paginas} herramientas={<>
                <Buscador valor={busqueda} onCambiar={setBusqueda} placeholder="Buscar por recibo, departamento, concepto o quien pagó" />
                <Filtro etiqueta="Filtrar por estado" todos="Todos los estados" opciones={ESTADOS_MOVIMIENTO}
                    valor={filtroEstado} onCambiar={setFiltroEstado} />
                <Filtro etiqueta="Filtrar por método de pago" todos="Todos los métodos" opciones={METODOS_PAGO}
                    valor={filtroMetodo} onCambiar={setFiltroMetodo} />
            </>}>
                <thead>
                    <tr>
                        <th>Recibo</th>
                        <th>Departamento</th>
                        <th>Concepto</th>
                        <th className="d-none d-xl-table-cell">Cubre</th>
                        <th className="text-end">Monto</th>
                        <th>Estado</th>
                        <th className="text-end columna-acciones">Acciones</th>
                    </tr>
                </thead>
                <tbody>
                    {filtrados.length === 0 && <SinDatos columnas={7} cargando={crud.cargando} filtrado={ingresos.length > 0}
                        titulo="Todavía no se registró ningún pago"
                        texto="Cada pago genera su recibo numerado y se aplica primero a la deuda más antigua del departamento."
                        accion={{ texto: 'Registrar el primer pago', onClick: () => adicionar() }} />}
                    {paginas.visibles.map((ingreso) => (
                        <tr key={ingreso.id_ingreso} className={ingreso.estado === 'anulado' ? 'anulado' : ''}>
                            <td className="text-nowrap">
                                <span className="numero fw-semibold">Nº {numeroRecibo(ingreso.numero)}</span>
                                <span className="secundario">{formatoFecha(ingreso.fecha)}</span>
                            </td>
                            <td>
                                {ingreso.departamento
                                    ? <span className="etiqueta">{ingreso.departamento}</span>
                                    : <span className="text-body-tertiary small">Condominio</span>}
                            </td>
                            <td>
                                {ingreso.concepto}
                                <span className="secundario">{ingreso.tipo_ingreso} · {capitalizar(ingreso.metodo_pago)}</span>
                            </td>
                            <td className="d-none d-xl-table-cell"><AplicacionesPago ingreso={ingreso} /></td>
                            <td className="text-end">
                                <span className="numero fw-semibold monto">{dinero(ingreso.monto)}</span>
                                {Number(ingreso.a_favor) > 0 && <span className="secundario sube">{dinero(ingreso.a_favor)} a favor</span>}
                                {Number(ingreso.aporte_voluntario) > 0 && (
                                    <span className="secundario texto-aporte" title={'Aporte voluntario a la cuota «' + ingreso.cuota_aporte + '»'}>
                                        {dinero(ingreso.aporte_voluntario)} aporte voluntario
                                    </span>
                                )}
                            </td>
                            <td>
                                <Estado valor={ingreso.estado} />
                                {ingreso.motivo_anulacion && <span className="secundario" title={textoAnulacion(ingreso)}>{ingreso.motivo_anulacion}</span>}
                            </td>
                            <Acciones onEditar={ingreso.estado === 'registrado' ? () => crud.abrirFormulario(ingreso) : undefined}
                                onEliminar={ingreso.estado === 'registrado' ? () => setAAnular(ingreso) : undefined}
                                tituloEliminar="Anular" iconoEliminar="anular">
                                <a className="btn btn-light btn-sm me-1" href={enlaceRecibo(ingreso.id_ingreso)}>
                                    <Icono nombre="recibo" tamano={14} /> Recibo
                                </a>
                            </Acciones>
                        </tr>
                    ))}
                </tbody>
                {filtrados.length > 0 && (
                    <tfoot>
                        <tr>
                            <th colSpan={3} className="text-end">Total registrado</th>
                            <th className="d-none d-xl-table-cell"></th>
                            <th className="text-end numero">{dinero(totalFiltrado)}</th>
                            <th colSpan={2}></th>
                        </tr>
                    </tfoot>
                )}
            </PanelTabla>

            {formulario && (
                <Modal key={vuelta} titulo={formulario.id_ingreso == 0 ? 'Registrar pago' : 'Corregir recibo Nº ' + numeroRecibo(formulario.numero)} tamano="lg"
                    textoAceptar={formulario.id_ingreso == 0 ? 'Registrar e imprimir recibo' : 'Guardar cambios'}
                    textoSecundario={formulario.id_ingreso == 0 ? 'Registrar y cobrar otro' : undefined} onSecundario={registrarYOtro}
                    error={crud.error} onCerrar={crud.cerrarFormulario} onAceptar={registrarEImprimir}>
                    <FormularioPago formulario={formulario} cambiar={crud.cambiar} actualizar={crud.actualizarFormulario}
                        departamentos={departamentos} tipos={tipos} pendientes={pendientes} cuotas={cuotas} />
                </Modal>
            )}

            {aAnular && (
                <ModalAnular titulo="Anular recibo" placeholder="Ej. Depósito rechazado por el banco"
                    descripcion="Queda en el historial como anulado y lo que cubría vuelve a quedar pendiente."
                    onCerrar={() => setAAnular(null)} onConfirmar={anular}>
                    Recibo Nº <b>{numeroRecibo(aAnular.numero)}</b> por <b>{dinero(aAnular.monto)}</b>
                    {aAnular.departamento ? <> del departamento <b>{aAnular.departamento}</b></> : ' (ingreso del condominio)'}
                    {' '}del {formatoFecha(aAnular.fecha)}.
                </ModalAnular>
            )}
        </>
    );
}

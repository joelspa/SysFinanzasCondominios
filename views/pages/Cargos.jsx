import { useState, useEffect, useRef } from 'react';
import useCrud from '../hooks/useCrud';
import usePaginas from '../hooks/usePaginas';
import { parametro } from '../ruta';
import { coincide, dinero, formatoFecha, capitalizar, mesLargo, mesAbreviado, mesActual, sumar, cantidad } from '../formato';
import { ESTADOS_CARGO, CONCEPTOS_CARGO } from '../opciones';
import { enlaceFicha, enlaceCobro, textoDepartamento } from '../logica/departamentos';
import { esCuotaFutura } from '../logica/pagos';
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
import ConfirmarEliminar from '../components/ConfirmarEliminar';
import Campo from '../components/Campo';
import EntradaMonto from '../components/EntradaMonto';
import Icono from '../components/Icono';
import ModalGenerarExpensas from '../secciones/ModalGenerarExpensas';
import PestanasCobro from '../secciones/PestanasCobro';

export default function Cargos() {
    const crud = useCrud({
        rutas: { obtener: '/api/cargo/obtenerCargos', guardar: '/api/cargo/guardarCargo', eliminar: '/api/cargo/eliminarCargo' },
        id: 'id_cargo', nombre: 'El cargo', inicial: { Cargos: [], Departamentos: [], DiaVencimiento: 10 }
    });
    const [busqueda, setBusqueda] = useState('');
    const [filtroEstado, setFiltroEstado] = useState('');
    const [filtroPeriodo, setFiltroPeriodo] = useState('');
    const [generando, setGenerando] = useState(false);
    const [verFuturas, setVerFuturas] = useState(false);   // mostrar las cuotas de planes de pago de los meses que vienen
    // Desde una cuota extraordinaria se llega con ?cuota=ID para ver solo sus cargos
    const [filtroCuota, setFiltroCuota] = useState(parametro('cuota') || '');

    const { Cargos: cargos, Departamentos: departamentos, DiaVencimiento: diaVencimiento } = crud.datos;
    const formulario = crud.formulario;

    // Desde el aviso del panel se llega con ?generar=1 para emitir las expensas del mes.
    // Se espera a que carguen los datos: la ventana los necesita para calcular cuántas faltan.
    const abrirGenerar = useRef(parametro('generar') === '1');
    useEffect(() => {
        if (!crud.cargando && abrirGenerar.current) {
            setGenerando(true);
            abrirGenerar.current = false;
        }
    }, [crud.cargando]);

    // Vencimiento propuesto para un mes: el día configurado en el condominio
    const vencimientoDe = (periodo) => periodo ? periodo + '-' + String(diaVencimiento).padStart(2, '0') : '';

    function adicionar() {
        let activos = departamentos.filter((d) => d.estado === 'activo');
        if (activos.length === 0) {
            crud.avisar('warning', 'Primero debe registrar al menos un departamento activo');
            return;
        }
        let periodo = mesActual();
        // El departamento no se propone: es fácil cargar al equivocado
        crud.abrirFormulario({
            id_cargo: 0, id_departamento: '', concepto: '', periodo,
            vencimiento: vencimientoDe(periodo), monto: ''
        });
    }

    function cambiar(e) {
        let cambios = { [e.target.name]: e.target.value };
        // Al cambiar el mes se propone el vencimiento de ese mes
        if (e.target.name === 'periodo') {
            cambios.vencimiento = vencimientoDe(e.target.value);
        }
        crud.actualizarFormulario(cambios);
    }

    function guardarCargo() {
        if (formulario.id_departamento === '') {
            return 'Elija el departamento al que se carga.';
        }
        return crud.guardar();
    }

    async function generar(periodo, dia) {
        let error = await crud.ejecutar('/api/cargo/generarExpensas', { periodo, dia_vencimiento: dia },
            (data) => 'Se emitieron ' + data.Creados + ' expensas de ' + mesLargo(periodo));
        if (error) {
            return error;
        }
        setGenerando(false);
    }

    // Lo que se cobra hasta este mes y, aparte, las cuotas de planes de pago que todavía no tocan
    const actuales = cargos.filter((c) => !esCuotaFutura(c));
    const futuras = cargos.filter(esCuotaFutura);
    const lista = verFuturas ? cargos : actuales;
    const periodos = [...new Set(lista.map((c) => c.periodo))]
        .map((periodo) => ({ valor: periodo, texto: capitalizar(mesLargo(periodo)) }));
    const filtrados = lista.filter((c) => (filtroEstado === '' || c.estado === filtroEstado)
        && (filtroCuota === '' || String(c.id_cuota_extraordinaria) === filtroCuota)
        && (filtroPeriodo === '' || c.periodo === filtroPeriodo)
        && coincide(busqueda, c.departamento, c.concepto, c.responsable));
    const vencidos = actuales.filter((c) => c.estado === 'vencido');
    const delMes = actuales.filter((c) => c.periodo === mesActual());
    const enPlanes = sumar(futuras, 'saldo');
    const paginas = usePaginas(filtrados);

    // Al ocultar las cuotas futuras, si el mes filtrado solo tenía cuotas futuras se quita el filtro
    // (si no, la tabla queda vacía y el filtro muestra «Todos los meses»: ese mes ya no está en la lista)
    function mostrarFuturas(mostrar) {
        setVerFuturas(mostrar);
        if (!mostrar && filtroPeriodo !== '' && !actuales.some((c) => c.periodo === filtroPeriodo)) {
            setFiltroPeriodo('');
        }
    }

    return (
        <>
            <Encabezado titulo="Cuentas por cobrar" descripcion="Expensas, multas y demás cargos de cada departamento."
                textoBoton="Nuevo cargo" onAdicionar={adicionar}>
                <a className="btn btn-light" href="/cargo/avisos">
                    <Icono nombre="imprimir" tamano={16} /> Avisos de cobranza
                </a>
                <button className="btn btn-outline-primary" data-guia="generar-expensas" onClick={() => setGenerando(true)}>
                    <Icono nombre="generar" tamano={16} /> Generar expensas
                </button>
            </Encabezado>
            <PestanasCobro activa="/cargo" />
            <Alerta mensaje={crud.mensaje} onCerrar={crud.cerrarMensaje} />

            <Resumen items={[
                // Lo emitido este mes = cobrado + lo que falta (lo que pasó a un plan de pagos se cuenta en las cuotas del plan)
                {
                    etiqueta: 'Emitido en ' + mesLargo(mesActual()), valor: dinero(sumar(delMes, 'pagado') + sumar(delMes, 'saldo')),
                    detalle: 'Ya cobrado ' + dinero(sumar(delMes, 'pagado'))
                },
                // Deuda de hoy: todo lo que se debe, vencido o no, sin las cuotas futuras de los planes de pago
                {
                    etiqueta: 'Deuda de hoy', valor: dinero(sumar(actuales, 'saldo')), ayuda: 'deudaHoy', tono: 'aviso',
                    detalle: enPlanes > 0 ? 'Aparte, ' + dinero(enPlanes) + ' en planes de pago, a futuro' : undefined
                },
                { etiqueta: 'En mora', valor: dinero(sumar(vencidos, 'saldo')), detalle: cantidad(vencidos.length, 'cargo vencido', 'cargos vencidos'), tono: vencidos.length > 0 ? 'critico' : undefined, ayuda: 'enMora' }
            ]} />

            {filtroCuota !== '' && (
                <div className="filtro-activo">
                    <Icono nombre="cuota" tamano={16} />
                    <span>Solo los cargos de la <b>cuota extraordinaria N.º {filtroCuota}</b></span>
                    <a href="/cuota">Ver la cuota</a>
                    <button type="button" className="boton-icono" aria-label="Quitar el filtro" title="Ver todos los cargos"
                        onClick={() => { setFiltroCuota(''); window.history.replaceState(null, '', '/cargo'); }}>
                        <Icono nombre="cerrar" tamano={15} />
                    </button>
                </div>
            )}

            <PanelTabla mostrados={filtrados.length} total={lista.length} paginas={paginas} herramientas={<>
                <Buscador valor={busqueda} onCambiar={setBusqueda} placeholder="Buscar por departamento, concepto o responsable" />
                <Filtro etiqueta="Filtrar por estado" todos="Todos los estados" opciones={ESTADOS_CARGO}
                    valor={filtroEstado} onCambiar={setFiltroEstado} />
                <Filtro etiqueta="Filtrar por mes" todos="Todos los meses" opciones={periodos}
                    valor={filtroPeriodo} onCambiar={setFiltroPeriodo} />
                {futuras.length > 0 && (
                    <label className="form-check form-switch interruptor-tabla">
                        <input type="checkbox" className="form-check-input" checked={verFuturas} onChange={(e) => mostrarFuturas(e.target.checked)} />
                        <span className="form-check-label">Mostrar {cantidad(futuras.length, 'cuota futura', 'cuotas futuras')} de planes de pago</span>
                    </label>
                )}
            </>}>
                <thead>
                    <tr>
                        <th>Período</th>
                        <th>Departamento</th>
                        <th>Concepto</th>
                        <th className="d-none d-xl-table-cell">Responsable</th>
                        <th className="text-end">Monto</th>
                        <th className="text-end">Saldo</th>
                        <th>Estado</th>
                        <th className="text-end columna-acciones">Acciones</th>
                    </tr>
                </thead>
                <tbody>
                    {filtrados.length === 0 && <SinDatos columnas={8} cargando={crud.cargando} filtrado={cargos.length > 0}
                        titulo="Todavía no hay cobros emitidos"
                        texto="Al empezar cada mes, genere las expensas: se crea un cobro para cada departamento con la cuota de su tipo."
                        accion={{ texto: 'Generar expensas', onClick: () => setGenerando(true) }} />}
                    {paginas.visibles.map((cargo) => {
                        // Los cargos de una cuota, las cuotas de un plan y lo que pasó a un plan no se editan ni se eliminan
                        let fijo = cargo.tipo || Number(cargo.en_plan) > 0;
                        return (
                            <tr key={cargo.id_cargo}>
                                <td className="text-nowrap">{mesAbreviado(cargo.periodo)}</td>
                                <td><a className="etiqueta enlace-etiqueta" href={enlaceFicha(cargo.id_departamento)}>{cargo.departamento}</a></td>
                                <td className="celda-concepto">
                                    {/* El concepto de una cuota o de un plan ya dice qué es: lleva a su pantalla */}
                                    {cargo.tipo === 'cuota_extraordinaria' && <a href={'/cuota/detalle?id=' + cargo.id_cuota_extraordinaria}>{cargo.concepto}</a>}
                                    {cargo.tipo === 'cuota_plan_pago' && <a href="/plan-pago">{cargo.concepto}</a>}
                                    {!cargo.tipo && cargo.concepto}
                                    <span className="secundario">Vence {formatoFecha(cargo.vencimiento)}</span>
                                </td>
                                <td className="d-none d-xl-table-cell">{cargo.responsable || <span className="text-body-tertiary">Sin responsable</span>}</td>
                                <td className="text-end numero">
                                    {dinero(cargo.monto)}
                                    {Number(cargo.pagado) > 0 && Number(cargo.saldo) > 0 && <span className="secundario">pagó {dinero(cargo.pagado)}</span>}
                                </td>
                                <td className={'text-end numero fw-semibold' + (Number(cargo.saldo) > 0 ? ' texto-deuda' : '')}>{dinero(cargo.saldo)}</td>
                                <td><Estado valor={cargo.estado} /></td>
                                {/* Con saldo se ofrece cobrar; si ya está pagado, ver la ficha del departamento */}
                                {/* Con deuda vencida se ofrece pedir un plan de pagos para todo lo atrasado */}
                                <Acciones onEditar={fijo ? undefined : () => crud.abrirFormulario(cargo)}
                                    onEliminar={fijo ? undefined : () => crud.confirmarEliminar(cargo)}>
                                    {cargo.estado === 'vencido' && cargo.tipo !== 'cuota_plan_pago' && (
                                        <BotonIcono icono="plan" titulo="Deuda vencida: solicitar plan de pagos" href={'/plan-pago?departamento=' + cargo.id_departamento} />
                                    )}
                                    {Number(cargo.saldo) > 0 && !esCuotaFutura(cargo)
                                        ? <a className="btn btn-light btn-sm me-1" href={enlaceCobro(cargo.id_departamento)}><Icono nombre="ingresos" tamano={14} /> Cobrar</a>
                                        : <BotonIcono icono="ficha" titulo="Ver ficha del departamento" href={enlaceFicha(cargo.id_departamento)} />}
                                </Acciones>
                            </tr>
                        );
                    })}
                </tbody>
            </PanelTabla>

            {formulario && (
                <Modal titulo={formulario.id_cargo == 0 ? 'Nuevo cargo' : 'Editar cargo'}
                    descripcion="Si el departamento tiene saldo a favor, se descuenta de este cargo."
                    error={crud.error} onCerrar={crud.cerrarFormulario} onAceptar={guardarCargo}>
                    <div className="row g-3">
                        <Campo etiqueta="Departamento" requerido ancho="col-md-6"
                            ayuda={formulario.id_cargo != 0 ? 'El departamento de un cargo no se puede cambiar' : undefined}>
                            <select name="id_departamento" className="form-select" value={formulario.id_departamento}
                                autoFocus={formulario.id_cargo == 0} disabled={formulario.id_cargo != 0} onChange={cambiar}>
                                <option value="" disabled>Elija un departamento…</option>
                                {departamentos.map((d) => <option key={d.id_departamento} value={d.id_departamento}>{textoDepartamento(d)}</option>)}
                            </select>
                        </Campo>
                        <Campo etiqueta="Concepto" requerido ancho="col-md-6">
                            <input name="concepto" className="form-control" maxLength="180" list="conceptos-cargo" placeholder="Ej. Multa"
                                autoFocus={formulario.id_cargo != 0} value={formulario.concepto} onChange={cambiar} />
                        </Campo>
                        <datalist id="conceptos-cargo">
                            {CONCEPTOS_CARGO.map((concepto) => <option key={concepto} value={concepto} />)}
                        </datalist>
                        <Campo etiqueta="Mes" requerido ancho="col-md-6">
                            <input name="periodo" type="month" className="form-control" value={formulario.periodo} onChange={cambiar} />
                        </Campo>
                        <Campo etiqueta="Vencimiento" requerido ancho="col-md-6">
                            <input name="vencimiento" type="date" className="form-control" value={formulario.vencimiento} onChange={cambiar} />
                        </Campo>
                        <Campo etiqueta="Monto (Bs)" requerido>
                            <EntradaMonto name="monto" valor={formulario.monto} onChange={cambiar} />
                        </Campo>
                    </div>
                </Modal>
            )}

            {crud.aEliminar && (
                <ConfirmarEliminar titulo="Eliminar cargo" onCerrar={crud.cancelarEliminar} onAceptar={crud.eliminar}>
                    ¿Está seguro que desea eliminar el cargo <b>{crud.aEliminar.concepto} {mesLargo(crud.aEliminar.periodo)}</b> del
                    departamento <b>{crud.aEliminar.departamento}</b>? Solo se pueden eliminar cargos sin pagos.
                </ConfirmarEliminar>
            )}

            {generando && (
                <ModalGenerarExpensas departamentos={departamentos} cargos={cargos} diaVencimiento={diaVencimiento}
                    onCerrar={() => setGenerando(false)} onConfirmar={generar} />
            )}
        </>
    );
}

import { useState } from 'react';
import useCrud from '../hooks/useCrud';
import { navegar } from '../ruta';
import { coincide, dinero, decimal, sumar } from '../formato';
import { ESTADOS_REGISTRO, PROPIEDAD } from '../opciones';
import { propiedad, enlaceFicha, enlaceCobro } from '../logica/departamentos';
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
import Nota from '../components/Nota';
import Modal from '../components/Modal';
import ConfirmarEliminar from '../components/ConfirmarEliminar';
import Campo from '../components/Campo';
import Opciones from '../components/Opciones';

export default function Departamentos() {
    const crud = useCrud({
        rutas: {
            obtener: '/api/departamento/obtenerDepartamentos',
            guardar: '/api/departamento/guardarDepartamento',
            eliminar: '/api/departamento/eliminarDepartamento'
        },
        id: 'id_departamento', nombre: 'El departamento', inicial: { Departamentos: [], Tipos: [] }
    });
    const [busqueda, setBusqueda] = useState('');
    const [filtroEstado, setFiltroEstado] = useState('');
    const [filtroPropiedad, setFiltroPropiedad] = useState('');

    const { Departamentos: departamentos, Tipos: tipos } = crud.datos;
    const formulario = crud.formulario;

    // Cada condominio define sus tipos (con la cuota): sin al menos uno no se puede crear un departamento
    const sinTipos = !crud.cargando && tipos.length === 0;

    function adicionar() {
        if (sinTipos) {
            crud.avisar('warning', 'Primero cree los tipos de departamento de este condominio en Configuración');
            return;
        }
        crud.abrirFormulario({
            id_departamento: 0, numero: '', piso: '', metros_cuadrados: '', estado: 'activo',
            id_tipo_departamento: tipos[0].id_tipo_departamento
        });
    }

    const activos = departamentos.filter((d) => d.estado === 'activo');
    const sinDueno = activos.filter((d) => propiedad(d) === 'sin_propietario');
    const conDeuda = departamentos.filter((d) => Number(d.deuda_hoy) > 0);
    const filtrados = departamentos.filter((d) => (filtroEstado === '' || d.estado === filtroEstado)
        && (filtroPropiedad === '' || propiedad(d) === filtroPropiedad)
        && coincide(busqueda, d.numero, d.tipo_departamento, d.propietario, d.piso));

    return (
        <>
            <Encabezado titulo="Departamentos" descripcion="Unidades del condominio con su propietario y estado de cuenta."
                textoBoton="Nuevo departamento" onAdicionar={adicionar} />
            <Alerta mensaje={crud.mensaje} onCerrar={crud.cerrarMensaje} />

            {sinTipos && (
                <div className="mb-3">
                    <Nota tono="aviso" titulo="Este condominio todavía no tiene tipos de departamento">
                        Cada tipo define la cuota mensual de sus departamentos. Créelos en{' '}
                        <a href="/configuracion#tipoDepartamento">Configuración</a> y después registre los departamentos.
                    </Nota>
                </div>
            )}

            <Resumen items={[
                { etiqueta: 'Departamentos activos', valor: activos.length, detalle: decimal(sumar(activos, 'metros_cuadrados')) + ' m² en total' },
                {
                    etiqueta: 'Sin propietario', valor: sinDueno.length,
                    detalle: sinDueno.length === 0 ? 'Todos tienen propietario' : 'Asígnelo en Propietarios: sus expensas quedan sin responsable',
                    tono: sinDueno.length > 0 ? 'aviso' : undefined
                },
                { etiqueta: 'Expensas mensuales', valor: dinero(sumar(activos, 'cuota_mensual')) },
                {
                    etiqueta: 'Deuda total', valor: dinero(sumar(departamentos, 'deuda_hoy')), ayuda: 'deudaTotal',
                    detalle: conDeuda.length + (conDeuda.length === 1 ? ' departamento con deuda' : ' departamentos con deuda'),
                    tono: conDeuda.length > 0 ? 'critico' : undefined
                }
            ]} />

            <PanelTabla mostrados={filtrados.length} total={departamentos.length} herramientas={<>
                <Buscador valor={busqueda} onCambiar={setBusqueda} placeholder="Buscar por número, tipo o propietario" />
                <Filtro etiqueta="Filtrar por propietario" todos="Con y sin propietario" opciones={PROPIEDAD}
                    valor={filtroPropiedad} onCambiar={setFiltroPropiedad} />
                <Filtro etiqueta="Filtrar por estado" todos="Todos los estados" opciones={ESTADOS_REGISTRO}
                    valor={filtroEstado} onCambiar={setFiltroEstado} />
            </>}>
                <thead>
                    <tr>
                        <th>Departamento</th>
                        <th>Tipo</th>
                        <th>Propietario</th>
                        <th className="text-end">Deuda</th>
                        <th>Estado</th>
                        <th className="text-end columna-acciones">Acciones</th>
                    </tr>
                </thead>
                <tbody>
                    {filtrados.length === 0 && <SinDatos columnas={6} cargando={crud.cargando} filtrado={departamentos.length > 0}
                        titulo="Todavía no hay departamentos"
                        texto="Registre cada departamento con su tipo: el tipo define la cuota mensual que paga."
                        accion={{ texto: 'Registrar el primer departamento', onClick: adicionar }} />}
                    {filtrados.map((departamento) => (
                        // Toda la fila abre la ficha (salvo los enlaces y botones que tiene adentro)
                        <tr key={departamento.id_departamento} className="fila-enlace"
                            onClick={(e) => { if (!e.target.closest('a, button')) navegar(enlaceFicha(departamento.id_departamento)); }}>
                            <td>
                                <a className="etiqueta enlace-etiqueta me-2" href={enlaceFicha(departamento.id_departamento)}>{departamento.numero}</a>
                                <span className="text-body-secondary small">Piso {departamento.piso} · {decimal(departamento.metros_cuadrados)} m²</span>
                            </td>
                            <td>
                                {departamento.tipo_departamento}
                                <span className="secundario">Cuota {dinero(departamento.cuota_mensual)}</span>
                            </td>
                            <td>
                                {departamento.propietario || <span className="text-body-tertiary">Sin propietario</span>}
                                {departamento.propietarios_activos > 1 && (
                                    <span className="secundario">y {departamento.propietarios_activos - 1} copropietario{departamento.propietarios_activos > 2 ? 's' : ''} más</span>
                                )}
                            </td>
                            <td className={'text-end numero fw-semibold' + (Number(departamento.deuda_hoy) > 0 ? ' texto-deuda' : '')}>
                                {dinero(departamento.deuda_hoy)}
                                {Number(departamento.deuda) > Number(departamento.deuda_hoy) && (
                                    <span className="secundario">{dinero(Number(departamento.deuda) - Number(departamento.deuda_hoy))} del plan, a futuro</span>
                                )}
                                {Number(departamento.saldo_favor) > 0 && <span className="secundario sube">{dinero(departamento.saldo_favor)} a favor</span>}
                            </td>
                            <td><Estado valor={departamento.estado} /></td>
                            {/* Con historial no se elimina: se marca como inactivo al editarlo */}
                            <Acciones onEditar={() => crud.abrirFormulario(departamento)}
                                onEliminar={departamento.con_historial ? undefined : () => crud.confirmarEliminar(departamento)}>
                                {Number(departamento.deuda_hoy) > 0 && (
                                    <BotonIcono icono="ingresos" titulo="Cobrar" href={enlaceCobro(departamento.id_departamento)} />
                                )}
                                <a className="btn btn-light btn-sm ms-1" href={enlaceFicha(departamento.id_departamento)}>Ficha</a>
                            </Acciones>
                        </tr>
                    ))}
                </tbody>
            </PanelTabla>

            {formulario && (
                <Modal titulo={formulario.id_departamento == 0 ? 'Nuevo departamento' : 'Editar departamento'}
                    descripcion="La cuota mensual se toma del tipo de departamento."
                    error={crud.error} onCerrar={crud.cerrarFormulario} onAceptar={crud.guardar}>
                    <div className="row g-3">
                        <Campo etiqueta="Número" requerido ancho="col-md-6">
                            <input name="numero" className="form-control" maxLength="15" placeholder="Ej. A-101"
                                autoFocus value={formulario.numero} onChange={crud.cambiar} />
                        </Campo>
                        <Campo etiqueta="Piso" requerido ancho="col-md-6" ayuda="0 = planta baja">
                            <input name="piso" type="number" className="form-control" placeholder="Ej. 1"
                                value={formulario.piso} onChange={crud.cambiar} />
                        </Campo>
                        <Campo etiqueta="Tipo de departamento" requerido
                            ayuda={<>Los tipos y sus cuotas se administran en <a href="/configuracion#tipoDepartamento">Configuración</a>.</>}>
                            <select name="id_tipo_departamento" className="form-select" value={formulario.id_tipo_departamento} onChange={crud.cambiar}>
                                <Opciones lista={tipos} valor="id_tipo_departamento"
                                    texto={(tipo) => tipo.nombre + ' — cuota ' + dinero(tipo.cuota_mensual)} />
                            </select>
                        </Campo>
                        <Campo etiqueta="Superficie (m²)" requerido ancho="col-md-6">
                            <input name="metros_cuadrados" type="number" step="0.01" min="0" className="form-control" placeholder="Ej. 80.50"
                                value={formulario.metros_cuadrados} onChange={crud.cambiar} />
                        </Campo>
                        <Campo etiqueta="Estado" requerido ancho="col-md-6">
                            <select name="estado" className="form-select" value={formulario.estado} onChange={crud.cambiar}>
                                <Opciones lista={ESTADOS_REGISTRO} />
                            </select>
                        </Campo>
                    </div>
                </Modal>
            )}

            {crud.aEliminar && (
                <ConfirmarEliminar titulo="Eliminar departamento" onCerrar={crud.cancelarEliminar} onAceptar={crud.eliminar}>
                    ¿Está seguro que desea eliminar el departamento <b>{crud.aEliminar.numero}</b>? Solo se puede eliminar
                    si no tiene residentes, cargos ni pagos registrados.
                </ConfirmarEliminar>
            )}
        </>
    );
}

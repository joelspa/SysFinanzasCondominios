import useCrud from '../hooks/useCrud';
import { enviar } from '../api';
import Alerta from '../components/Alerta';
import SinDatos from '../components/SinDatos';
import Acciones from '../components/Acciones';
import Modal from '../components/Modal';
import ConfirmarEliminar from '../components/ConfirmarEliminar';
import Campo from '../components/Campo';
import Casilla from '../components/Casilla';
import Icono from '../components/Icono';

const condominioNuevo = { nombre: '', direccion: '', dia_vencimiento: 10, copiar_tipos: true };

// Condominios del sistema (Configuración, solo el administrador): crear uno nuevo, pasar a trabajar en otro
// o eliminar uno vacío. Las cifras de cada condominio están en el Resumen ejecutivo.
//   usuario: quien tiene la sesión abierta (trae el condominio en el que está trabajando)
export default function ListaCondominios({ usuario }) {
    const crud = useCrud({
        rutas: { obtener: '/api/condominio/obtenerCondominios' },
        id: 'id_condominio', nombre: 'El condominio', inicial: []
    });
    const condominios = crud.datos;
    const formulario = crud.formulario;
    const actual = usuario.condominios.find((c) => c.id_condominio === usuario.id_condominio);

    async function administrar(condominio) {
        let resultado = await enviar('/api/condominio/seleccionarCondominio', { id_condominio: condominio.id_condominio });
        if (resultado.Success) {
            window.location.href = '/';
        } else {
            crud.avisar('danger', resultado.Mensaje);
        }
    }

    // Después de crear o eliminar se recarga la página completa: así el selector del menú
    // también muestra la lista nueva. Si falla, devuelven el mensaje para mostrarlo.
    async function crear() {
        let resultado = await enviar('/api/condominio/crearCondominio', formulario);
        if (!resultado.Success) {
            return resultado.Mensaje;
        }
        window.location.reload();
    }

    async function eliminar() {
        let resultado = await enviar('/api/condominio/eliminarCondominio', { id_condominio: crud.aEliminar.id_condominio });
        if (resultado.Success) {
            window.location.reload();
            return;
        }
        crud.cancelarEliminar();
        crud.avisar('danger', resultado.Mensaje);
    }

    return (
        <>
            <Alerta mensaje={crud.mensaje} onCerrar={crud.cerrarMensaje} />
            <section className="panel panel-tabla">
                <div className="panel-cabecera">
                    <div>
                        <h2>Condominios</h2>
                        <p>Para comparar sus cifras, vea el <a href="/resumen">Resumen ejecutivo</a>.</p>
                    </div>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => crud.abrirFormulario(condominioNuevo)}>
                        <Icono nombre="mas" tamano={15} /> Nuevo condominio
                    </button>
                </div>
                <div className="table-responsive">
                    <table className="table table-hover tabla">
                        <thead>
                            <tr>
                                <th>Condominio</th>
                                <th className="text-end">Departamentos</th>
                                <th className="text-end">Vencen el día</th>
                                <th className="text-end columna-acciones">Acciones</th>
                            </tr>
                        </thead>
                        <tbody>
                            {condominios.length === 0 && <SinDatos columnas={4} cargando={crud.cargando} />}
                            {condominios.map((condominio) => {
                                let enUso = condominio.id_condominio === usuario.id_condominio;
                                return (
                                    <tr key={condominio.id_condominio}>
                                        <td>
                                            <strong>{condominio.nombre}</strong>
                                            {enUso && <span className="chip">En uso</span>}
                                            <span className="secundario">{condominio.direccion}</span>
                                        </td>
                                        <td className="text-end numero">{condominio.departamentos}</td>
                                        <td className="text-end numero">{condominio.dia_vencimiento}</td>
                                        {/* Solo se elimina un condominio vacío y que no sea el que está en uso */}
                                        <Acciones onEliminar={!enUso && !condominio.con_movimientos ? () => crud.confirmarEliminar(condominio) : undefined}>
                                            {!enUso && (
                                                <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => administrar(condominio)}>
                                                    Trabajar en este
                                                </button>
                                            )}
                                        </Acciones>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            </section>

            {formulario && (
                <Modal titulo="Nuevo condominio" textoAceptar="Crear condominio"
                    descripcion="El NIT, el teléfono y el correo se completan después en «Datos del condominio»."
                    onCerrar={crud.cerrarFormulario} onAceptar={crear}>
                    <div className="row g-3">
                        <Campo etiqueta="Nombre del condominio" requerido>
                            <input name="nombre" className="form-control" maxLength="120" placeholder="Ej. Condominio Los Jardines"
                                autoFocus value={formulario.nombre} onChange={crud.cambiar} />
                        </Campo>
                        <Campo etiqueta="Dirección" requerido>
                            <input name="direccion" className="form-control" maxLength="200"
                                value={formulario.direccion} onChange={crud.cambiar} />
                        </Campo>
                        <Campo etiqueta="Día de vencimiento de las expensas" requerido ancho="col-md-6" ayuda="Entre 1 y 28.">
                            <input name="dia_vencimiento" type="number" min="1" max="28" className="form-control"
                                value={formulario.dia_vencimiento} onChange={crud.cambiar} />
                        </Campo>
                        <div className="col-12">
                            <Casilla etiqueta={'Copiar los tipos de departamento de ' + actual.nombre}
                                descripcion="Con sus cuotas mensuales. Después puede cambiarlos."
                                marcado={formulario.copiar_tipos} onCambiar={(valor) => crud.actualizarFormulario({ copiar_tipos: valor })} />
                        </div>
                    </div>
                </Modal>
            )}

            {crud.aEliminar && (
                <ConfirmarEliminar titulo="Eliminar condominio" onCerrar={crud.cancelarEliminar} onAceptar={eliminar}>
                    ¿Eliminar el condominio <b>{crud.aEliminar.nombre}</b>? Se puede porque todavía no tiene departamentos, pagos ni gastos.
                </ConfirmarEliminar>
            )}
        </>
    );
}

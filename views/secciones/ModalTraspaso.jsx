import { useState, useId } from 'react';
import Modal from '../components/Modal';
import Campo from '../components/Campo';
import Opciones from '../components/Opciones';
import Nota from '../components/Nota';
import Casilla from '../components/Casilla';
import { dinero, hoy, coincide } from '../formato';

const PERSONA_VACIA = { nombre: '', documento: '', telefono: '', correo: '' };
const PARA_BUSCAR = 8;   // con más personas que estas, la lista lleva un buscador

// 'Ana Pérez · CI 7654321'
export const textoPersona = (p) => p.nombre + (p.documento ? ' · CI ' + p.documento : '');

// true si ya se eligió una persona registrada o se escribió el nombre de la nueva
export function personaElegida(idPersona, personaNueva) {
    return personaNueva ? personaNueva.nombre.trim() !== '' : !!idPersona;
}

// Elige a una persona registrada o pide los datos de una persona nueva (el servidor la registra al guardar,
// junto con la propiedad o el traspaso). Lo usan este traspaso y la asignación de propietarios.
//   personas: las que se pueden elegir. Si no hay ninguna, se piden directamente los datos de la nueva
//   idPersona: la elegida ('' = ninguna)
//   personaNueva: { nombre, documento, telefono, correo }, o vacío si se elige una registrada
//   onCambiar({ idPersona, personaNueva })
//   permitirNueva: false para no ofrecer «Persona nueva» (al editar una propiedad ya registrada)
export function ElegirPersona({ etiqueta, personas, idPersona, personaNueva, onCambiar, permitirNueva = true }) {
    const [busqueda, setBusqueda] = useState('');
    const id = useId();
    const sinPersonas = personas.length === 0;
    const nueva = permitirNueva && (!!personaNueva || sinPersonas);
    const datos = personaNueva || PERSONA_VACIA;
    // La elegida se sigue mostrando aunque no coincida con lo buscado
    const lista = personas.filter((p) => p.id_persona == idPersona || coincide(busqueda, p.nombre, p.documento));

    function cambiarNueva(e) {
        onCambiar({ idPersona: '', personaNueva: { ...datos, [e.target.name]: e.target.value } });
    }

    return (
        <div>
            <label className="form-label requerido mb-1" htmlFor={nueva ? undefined : id}>{etiqueta}</label>
            {!nueva && (
                <>
                    {personas.length > PARA_BUSCAR && (
                        <input type="search" className="form-control mb-2" placeholder="Buscar por nombre o CI" aria-label="Buscar persona por nombre o CI"
                            value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
                    )}
                    <select id={id} className="form-select" value={idPersona}
                        onChange={(e) => onCambiar({ idPersona: e.target.value, personaNueva: '' })}>
                        <option value="">{lista.length > 0 ? 'Elija una persona…' : 'Ninguna coincide'}</option>
                        <Opciones lista={lista} valor="id_persona" texto={textoPersona} />
                    </select>
                </>
            )}
            {permitirNueva && !sinPersonas && (
                <Casilla etiqueta="Persona nueva" descripcion="No está en la lista: escriba sus datos." marcado={nueva}
                    onCambiar={(marcado) => onCambiar({ idPersona: '', personaNueva: marcado ? { ...PERSONA_VACIA } : '' })} />
            )}
            {nueva && (
                <div className="row g-2 mt-1">
                    <Campo etiqueta="Nombre completo" requerido>
                        <input name="nombre" className="form-control" maxLength="120" placeholder="Ej. Ana Pérez"
                            autoFocus={!sinPersonas} value={datos.nombre} onChange={cambiarNueva} />
                    </Campo>
                    <Campo etiqueta="CI o NIT" ancho="col-sm-6">
                        <input name="documento" className="form-control" maxLength="20" placeholder="Ej. 7654321 SC"
                            value={datos.documento} onChange={cambiarNueva} />
                    </Campo>
                    <Campo etiqueta="Teléfono" ancho="col-sm-6">
                        <input name="telefono" className="form-control" maxLength="25" placeholder="Ej. 70000000"
                            value={datos.telefono} onChange={cambiarNueva} />
                    </Campo>
                    <Campo etiqueta="Correo electrónico">
                        <input name="correo" type="email" className="form-control" maxLength="120" placeholder="nombre@correo.com"
                            value={datos.correo} onChange={cambiarNueva} />
                    </Campo>
                </div>
            )}
        </div>
    );
}

// Traspaso de propiedad: cierra al propietario actual y registra al nuevo (una persona registrada o una nueva).
// La deuda es del departamento: si tiene, pasa al nuevo propietario y hay que confirmarlo.
//   idDepartamento: departamento elegido al abrir (opcional)
//   onConfirmar(datos) devuelve un mensaje de error o null si salió bien. datos lleva id_propietario_nuevo
//   o, si es una persona nueva, persona_nueva
export default function ModalTraspaso({ departamentos, personas, idDepartamento, onCerrar, onConfirmar }) {
    const [datos, setDatos] = useState({
        id_departamento: idDepartamento || (departamentos.length > 0 ? departamentos[0].id_departamento : ''),
        id_propietario_nuevo: '', persona_nueva: '', fecha: hoy(), observacion: '', confirmar_deuda: false
    });

    const departamento = departamentos.find((d) => d.id_departamento == datos.id_departamento);
    const deuda = Number(departamento ? departamento.deuda : 0);
    const saldoFavor = Number(departamento ? departamento.saldo_favor : 0);
    const candidatos = personas.filter((p) => !departamento || p.id_persona != departamento.id_propietario);

    function cambiar(e) {
        let cambios = { [e.target.name]: e.target.value };
        if (e.target.name === 'id_departamento') {
            cambios.confirmar_deuda = false;
        }
        setDatos({ ...datos, ...cambios });
    }

    return (
        <Modal titulo="Traspaso de propiedad" textoAceptar="Registrar traspaso"
            descripcion="El propietario actual quedará en el historial con su fecha de salida."
            deshabilitado={!personaElegida(datos.id_propietario_nuevo, datos.persona_nueva) || (deuda > 0 && !datos.confirmar_deuda)}
            onCerrar={onCerrar} onAceptar={() => onConfirmar(datos)}>
            <div className="row g-3">
                <Campo etiqueta="Departamento" requerido ancho="col-md-6">
                    <select name="id_departamento" className="form-select" value={datos.id_departamento} onChange={cambiar}>
                        <Opciones lista={departamentos} valor="id_departamento" texto="numero" />
                    </select>
                </Campo>
                <Campo etiqueta="Fecha del traspaso" requerido ancho="col-md-6">
                    <input name="fecha" type="date" className="form-control" max={hoy()} value={datos.fecha} onChange={cambiar} />
                </Campo>

                <div className="col-12">
                    <div className="traspaso-flujo">
                        <div>
                            <span className="secundario">Propietario actual</span>
                            <strong>{departamento && departamento.propietario ? departamento.propietario : 'Sin propietario'}</strong>
                        </div>
                        <span className="traspaso-flecha" aria-hidden="true">→</span>
                        <div className="flex-grow-1">
                            <ElegirPersona etiqueta="Nuevo propietario" personas={candidatos}
                                idPersona={datos.id_propietario_nuevo} personaNueva={datos.persona_nueva}
                                onCambiar={({ idPersona, personaNueva }) => setDatos({ ...datos, id_propietario_nuevo: idPersona, persona_nueva: personaNueva })} />
                        </div>
                    </div>
                </div>

                {deuda > 0 ? (
                    <div className="col-12">
                        <Nota tono="aviso" titulo={'El nuevo propietario asume una deuda de ' + dinero(deuda)}>
                            La deuda pertenece al departamento: los cargos pendientes pasan a nombre del nuevo
                            propietario. Si el propietario actual va a pagarla, registre primero ese pago.
                        </Nota>
                        <Casilla etiqueta="Confirmo que el nuevo propietario asume la deuda pendiente"
                            marcado={datos.confirmar_deuda} onCambiar={(valor) => setDatos({ ...datos, confirmar_deuda: valor })} />
                    </div>
                ) : (
                    <div className="col-12">
                        <Nota tono="bueno">El departamento no tiene deudas pendientes.</Nota>
                    </div>
                )}
                {saldoFavor > 0 && (
                    <div className="col-12">
                        <Nota tono="info">
                            El departamento tiene {dinero(saldoFavor)} a favor: se queda en el departamento y cubrirá
                            los próximos cargos del nuevo propietario.
                        </Nota>
                    </div>
                )}

                <Campo etiqueta="Observación">
                    <textarea name="observacion" className="form-control" rows="2" maxLength="250"
                        placeholder="Ej. Compraventa según minuta notarial Nº 123" value={datos.observacion} onChange={cambiar} />
                </Campo>
            </div>
        </Modal>
    );
}

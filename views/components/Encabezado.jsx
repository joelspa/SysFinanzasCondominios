import Icono from './Icono';

// Título de la página con el botón para adicionar un registro.
// children: botones adicionales que van antes del botón principal
//   deshabilitado: el botón principal se muestra pero no se puede usar (la página explica por qué con una Nota);
//                  motivo: el porqué, también como texto al pasar el mouse
export default function Encabezado({ titulo, descripcion, textoBoton = 'Adicionar', onAdicionar, deshabilitado, motivo, children }) {
    return (
        <div className="encabezado">
            <div>
                <h1>{titulo}</h1>
                <p>{descripcion}</p>
            </div>
            <div className="encabezado-acciones">
                {children}
                {onAdicionar && (
                    <button className="btn btn-primary" data-guia="accion-principal" onClick={onAdicionar}
                        disabled={deshabilitado} title={deshabilitado ? motivo : undefined}>
                        <Icono nombre="mas" tamano={16} /> {textoBoton}
                    </button>
                )}
            </div>
        </div>
    );
}

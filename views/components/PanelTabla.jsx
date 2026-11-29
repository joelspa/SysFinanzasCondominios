// Tarjeta con la barra de búsqueda y filtros, el contador de registros y la tabla.
// children son las partes de la tabla: <thead>, <tbody> y opcionalmente <tfoot>.
//   paginas: opcional, lo que devuelve usePaginas (muestra el botón «Mostrar más» si quedan filas)
export default function PanelTabla({ herramientas, mostrados, total, paginas, children }) {
    return (
        <section className="panel panel-tabla">
            <div className="tabla-herramientas">
                {herramientas}
                <span className="tabla-conteo">{mostrados} de {total} registros</span>
            </div>
            <div className="table-responsive">
                <table className="table table-hover tabla">{children}</table>
            </div>
            {paginas && paginas.quedan > 0 && (
                <div className="tabla-mas">
                    <button type="button" className="btn btn-light btn-sm" onClick={paginas.verMas}>
                        Mostrar {Math.min(paginas.quedan, 50)} más
                    </button>
                    <span>Se muestran {mostrados - paginas.quedan} de {mostrados}</span>
                </div>
            )}
        </section>
    );
}

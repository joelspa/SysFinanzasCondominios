import Icono from '../components/Icono';
import Nota from '../components/Nota';

// Se muestra cuando el servidor falló al revisar la sesión (por ejemplo, la base de datos no responde).
// No es lo mismo que no haber ingresado: la sesión puede seguir abierta, así que no se pide volver a ingresar.
export default function ErrorInicio({ mensaje }) {
    return (
        <div className="ingreso">
            <section className="ingreso-marca">
                <span className="menu-logo"><Icono nombre="departamentos" tamano={22} /></span>
                <h1>Finanzas de Condominios</h1>
                <p>Cobros, gastos y cuentas por cobrar de cada condominio, en un solo lugar.</p>
            </section>

            <main className="ingreso-contenido">
                <div className="ingreso-formulario">
                    <h2>No se pudo cargar el sistema</h2>
                    <p className="secundario">El servidor tuvo un problema. Sus datos no se perdieron: espere un momento y vuelva a intentar.</p>
                    <div className="mb-3"><Nota tono="critico">{mensaje}</Nota></div>
                    <button type="button" className="btn btn-primary w-100" onClick={() => window.location.reload()}>
                        Reintentar
                    </button>
                </div>
            </main>
        </div>
    );
}

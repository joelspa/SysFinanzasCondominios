import Encabezado from '../components/Encabezado';
import Icono from '../components/Icono';
import { GLOSARIO } from '../glosario';
import { tieneGuia } from '../guias';
import { RUTAS_ADMIN } from '../opciones';

// Las etapas del trabajo, en el orden en que se hacen: de la puesta en marcha al cierre del mes
//   ruta: pantalla a la que lleva «Ir» (puede traer la pestaña, ej. '/configuracion#condominios')
const ETAPAS = [
    {
        titulo: 'Para empezar',
        descripcion: 'Se hace una sola vez por condominio.',
        pasos: [
            { texto: 'Completar los datos del condominio y la cuota mensual de cada tipo de departamento', ruta: '/configuracion', pantalla: 'Configuración' },
            { texto: 'Registrar los departamentos', ruta: '/departamento', pantalla: 'Departamentos' },
            { texto: 'Registrar a cada propietario, con su CI o NIT, en su departamento', ruta: '/propietario', pantalla: 'Propietarios' },
            { texto: 'Crear un usuario para cada persona que use el sistema', ruta: '/usuario', pantalla: 'Usuarios' }
        ]
    },
    {
        titulo: 'Todos los meses',
        descripcion: 'El trabajo de cada mes, en orden.',
        pasos: [
            { texto: 'Generar las expensas del mes', ruta: '/cargo', pantalla: 'Cuentas por cobrar' },
            { texto: 'Imprimir y repartir los avisos de cobranza', ruta: '/cargo/avisos', pantalla: 'Cuentas por cobrar' },
            { texto: 'Registrar cada pago y entregar su recibo', ruta: '/ingreso', pantalla: 'Ingresos' },
            { texto: 'Registrar los gastos, con su factura o recibo', ruta: '/egreso', pantalla: 'Gastos' },
            { texto: 'Depositar en el banco el efectivo cobrado y anotarlo', ruta: '/caja', pantalla: 'Caja y banco' },
            { texto: 'Imprimir el reporte del mes y presentar las cuentas a los propietarios', ruta: '/reporte', pantalla: 'Reporte mensual' }
        ]
    },
    {
        titulo: 'Cuando haga falta',
        descripcion: 'Situaciones que no se dan todos los meses.',
        pasos: [
            { texto: 'Se vende un departamento: abrir su ficha y registrar el traspaso', ruta: '/departamento', pantalla: 'Departamentos' },
            { texto: 'Hay un error en un recibo o en un gasto: anularlo y registrarlo de nuevo', ruta: '/ingreso', pantalla: 'Ingresos o Gastos' },
            { texto: 'Hay que cobrar una multa: crear un cargo nuevo para ese departamento', ruta: '/cargo', pantalla: 'Cuentas por cobrar' },
            { texto: 'La comunidad necesita dinero para una obra: emitir una cuota extraordinaria', ruta: '/cuota', pantalla: 'Cuentas por cobrar › Cuotas extraordinarias' },
            { texto: 'Un propietario acumuló una deuda grande: registrar su solicitud de plan de pagos', ruta: '/plan-pago', pantalla: 'Cuentas por cobrar › Planes de pago' },
            { texto: 'Imprimir el convenio de un plan aprobado para que lo firme el propietario', ruta: '/plan-pago', pantalla: 'Cuentas por cobrar › Planes de pago' },
            { texto: 'Un plan se aprobó por error y no tiene pagos: anularlo y la deuda vuelve como estaba', ruta: '/plan-pago', pantalla: 'Cuentas por cobrar › Planes de pago' },
            { texto: 'El propietario dejó de pagar su plan: darlo por incumplido y lo que falta vuelve a ser deuda vencida', ruta: '/plan-pago', pantalla: 'Cuentas por cobrar › Planes de pago' },
            { texto: 'Un propietario pide constancia de que no debe: imprimir el certificado de no adeudo desde su ficha', ruta: '/departamento', pantalla: 'Departamentos' },
            { texto: 'Entra dinero que no es de un departamento: registrarlo como ingreso sin departamento', ruta: '/ingreso', pantalla: 'Ingresos' },
            { texto: 'Se administra otro condominio: crearlo y elegirlo para trabajar en él', ruta: '/configuracion#condominios', pantalla: 'Configuración › Condominios' },
            { texto: 'Rendir cuentas de todos los condominios juntos: imprimir el resumen ejecutivo', ruta: '/resumen', pantalla: 'Resumen ejecutivo' },
            { texto: 'Ver lo que entró y salió en un período y comparar los condominios', ruta: '/negocio', pantalla: 'Ingresos y gastos' }
        ]
    }
];

const PREGUNTAS = [
    {
        pregunta: '¿Qué pasa si un vecino paga menos de lo que debe?',
        respuesta: 'El pago cubre primero su deuda más antigua, lo que falta queda pendiente y, si pasa su fecha de vencimiento, queda en mora.'
    },
    {
        pregunta: '¿Y si paga de más o quiere adelantar meses?',
        respuesta: 'Lo que sobra queda como saldo a favor y se descuenta solo de la próxima expensa; para adelantar meses, use «Meses por adelantado» al registrar el pago.'
    },
    {
        pregunta: 'Me equivoqué en un recibo, ¿cómo lo corrijo?',
        respuesta: 'Con el lápiz se corrigen el concepto, el método y quién pagó; si el error está en el monto, la fecha o el departamento, anúlelo y registre uno nuevo.'
    },
    {
        pregunta: '¿Por qué no puedo eliminar un pago o un gasto?',
        respuesta: 'Para que las cuentas se puedan revisar: se anulan, dejan de contar y quedan en el historial con el motivo, quién y cuándo.'
    },
    {
        pregunta: '¿Qué pasa con la deuda cuando se vende un departamento?',
        respuesta: 'La deuda es del departamento, no de la persona: con el traspaso, lo pendiente pasa al nuevo propietario y lo pagado queda a nombre del anterior.'
    },
    {
        pregunta: '¿Cómo sé qué departamentos deben?',
        respuesta: 'En el panel principal («Departamentos con deuda»), en Cuentas por cobrar con el filtro «Vencido» y al final del reporte mensual.'
    },
    {
        pregunta: '¿Por qué la caja y el banco tienen saldos distintos?',
        respuesta: 'El efectivo queda en la caja y lo demás en el banco; al llevar efectivo al banco, registre el depósito en Caja y banco.'
    },
    {
        pregunta: '¿Qué puede hacer un usuario que no es administrador?',
        respuesta: 'Todo el trabajo diario en los condominios que tiene asignados; la configuración, los usuarios e Ingresos y gastos son del administrador.'
    },
    {
        pregunta: 'Olvidé mi contraseña',
        respuesta: 'Pídale al administrador una nueva y después cámbiela con el ícono de llave, abajo en el menú.'
    },
    {
        pregunta: '¿Puedo volver a ver la guía de una pantalla?',
        respuesta: 'Sí: pulse el ícono de información de la barra superior o «Ver guía» junto a cada paso de esta página.'
    }
];

// '/configuracion#condominios' -> { base: '/configuracion', guia: '/configuracion?guia=1#condominios' }
function partesRuta(ruta) {
    let [base, pestana] = ruta.split('#');
    return { base, guia: base + '?guia=1' + (pestana ? '#' + pestana : '') };
}

// Centro de ayuda: el trabajo paso a paso (cada paso lleva a su pantalla y a su guía),
// las preguntas frecuentes y el glosario
export default function CentroAyuda({ usuario }) {
    const esAdmin = usuario.rol === 'admin';
    // Algunas claves antiguas comparten la definición con otra (ej. porCobrar y deudaHoy): cada término va una vez
    const glosario = [...new Set(Object.values(GLOSARIO))].sort((a, b) => a.termino.localeCompare(b.termino, 'es'));
    let numero = 0;

    return (
        <div className="centro-ayuda">
            <Encabezado titulo="Ayuda" descripcion="Cómo se usa el sistema, las dudas más comunes y qué significa cada término." />

            <nav className="ayuda-indice" aria-label="Secciones de la ayuda">
                <a href="#paso-a-paso">El trabajo paso a paso</a>
                <a href="#preguntas">Preguntas frecuentes</a>
                <a href="#glosario">Glosario</a>
            </nav>

            <section id="paso-a-paso" className="ayuda-seccion">
                <h2>El trabajo paso a paso</h2>
                <div className="ayuda-etapas">
                    {ETAPAS.map((etapa) => (
                        <div className="panel ayuda-etapa" key={etapa.titulo}>
                            <div className="panel-cabecera">
                                <div><h3>{etapa.titulo}</h3><p>{etapa.descripcion}</p></div>
                            </div>
                            <ol className="ayuda-pasos">
                                {etapa.pasos.map((paso) => {
                                    let { base, guia } = partesRuta(paso.ruta);
                                    let soloAdmin = RUTAS_ADMIN.includes(base);
                                    numero += 1;
                                    return (
                                        <li key={paso.texto}>
                                            <span className="ayuda-numero" aria-hidden="true">{numero}</span>
                                            <div className="flex-grow-1">
                                                {paso.texto}
                                                <span className="secundario">
                                                    Menú: {paso.pantalla}{soloAdmin && ' · lo hace el administrador'}
                                                </span>
                                            </div>
                                            {(esAdmin || !soloAdmin) && (
                                                <div className="ayuda-enlaces">
                                                    {tieneGuia(base) && <a className="btn btn-sm btn-light" href={guia}>Ver guía</a>}
                                                    <a className="btn btn-sm btn-outline-primary" href={paso.ruta} aria-label={'Ir a ' + paso.pantalla}>
                                                        Ir <Icono nombre="flecha" tamano={14} />
                                                    </a>
                                                </div>
                                            )}
                                        </li>
                                    );
                                })}
                            </ol>
                        </div>
                    ))}
                </div>
            </section>

            <section id="preguntas" className="ayuda-seccion">
                <h2>Preguntas frecuentes</h2>
                <div className="panel ayuda-preguntas">
                    {PREGUNTAS.map((p) => (
                        <details key={p.pregunta}>
                            <summary>{p.pregunta}<Icono nombre="flecha" tamano={16} className="ayuda-flecha" /></summary>
                            <p>{p.respuesta}</p>
                        </details>
                    ))}
                </div>
            </section>

            <section id="glosario" className="ayuda-seccion">
                <h2>Glosario</h2>
                <dl className="panel ayuda-glosario">
                    {glosario.map((g) => (
                        <div key={g.termino}><dt>{g.termino}</dt><dd>{g.texto}</dd></div>
                    ))}
                </dl>
            </section>
        </div>
    );
}

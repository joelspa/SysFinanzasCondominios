// Guías de cada pantalla: 2 o 3 pasos cortos que resaltan una parte de la página y explican para qué sirve.
// Cada paso: { objetivo, titulo, texto }. objetivo es un selector CSS; sin objetivo, el paso va centrado.
// Los pasos cuyo objetivo no está en pantalla (por ejemplo, un botón que el rol no ve) se saltan solos.
// Cada guía recibe al usuario de la sesión, por si el texto depende de su nombre o de su rol.
const GUIAS = {
    '/': (usuario) => [
        {
            objetivo: '[data-guia="menu"]',
            titulo: 'Bienvenido/a, ' + usuario.nombre.split(' ')[0],
            texto: 'El menú sigue el orden del trabajo: en Finanzas se emite lo que se cobra, se registran pagos y gastos y al cerrar el mes se imprime el reporte.'
        },
        {
            objetivo: '[data-guia="indicadores"]',
            titulo: 'Cómo está el condominio hoy',
            texto: 'El dinero disponible, el superávit o déficit del mes y la deuda de hoy. El «?» de cada cifra explica qué significa.'
        },
        {
            objetivo: '.barra-rapida',
            titulo: 'Siempre a mano',
            texto: '«Registrar pago» e «Ir a un departamento» están en todas las pantallas; el ícono de información abre la guía de cada pantalla y el «?», la ayuda completa.'
        }
    ],
    '/negocio': () => [
        {
            objetivo: '.selectores-negocio',
            titulo: 'Elija el período y el condominio',
            texto: 'Todo se compara con el período anterior del mismo largo; con «Todos los condominios» se ven sumados.'
        },
        {
            objetivo: '[data-guia="indicadores"]',
            titulo: 'Lo que entró y lo que salió',
            texto: 'Ingresos, gastos y el superávit o déficit del período, con cuánto cambió cada uno.'
        },
        {
            objetivo: '.panel-tabla',
            titulo: 'Cada condominio',
            texto: 'Ordene la tabla con los encabezados; «Ver panel» entra a trabajar en ese condominio.'
        }
    ],
    '/resumen': () => [
        {
            objetivo: '[data-guia="indicadores"]',
            titulo: 'Todos sus condominios juntos',
            texto: 'El dinero disponible, el superávit o déficit del mes, la deuda de hoy y la morosidad, sumados.'
        },
        {
            objetivo: '.lista-avisos',
            titulo: 'Lo que requiere atención',
            texto: 'Con «Ver» pasa a ese condominio y abre la pantalla donde se resuelve.'
        },
        {
            objetivo: '.panel-tabla',
            titulo: 'Cómo está cada uno',
            texto: 'El estado resume la salud de cada condominio (el «?» del título explica la regla); «Ver panel» entra a ese condominio.'
        }
    ],
    '/cargo': () => [
        {
            objetivo: '[data-guia="generar-expensas"]',
            titulo: 'Al empezar cada mes',
            texto: 'Genere las expensas: se crea un cargo para cada departamento con la cuota de su tipo. Para una multa, use «Nuevo cargo».'
        },
        {
            objetivo: '.pestanas',
            titulo: 'Todo lo que se cobra',
            texto: 'En las pestañas están también las cuotas extraordinarias y los planes de pago.'
        },
        {
            objetivo: '.panel-tabla',
            titulo: 'Cada cargo con su saldo',
            texto: 'El botón «Cobrar» de la fila abre el pago de ese departamento; el estado dice si está pendiente, pagado o vencido.'
        }
    ],
    '/ingreso': () => [
        {
            objetivo: '[data-guia="accion-principal"]',
            titulo: 'Registrar un pago',
            texto: 'Elija el departamento y escriba el monto: antes de guardar verá a qué meses se aplica, siempre primero la deuda más antigua.'
        },
        {
            objetivo: '.panel-tabla',
            titulo: 'Cada fila es un recibo',
            texto: 'Desde aquí se ve e imprime el recibo, se corrige un dato o se anula si hubo un error.'
        }
    ],
    '/egreso': () => [
        {
            objetivo: '[data-guia="accion-principal"]',
            titulo: 'Registrar un gasto',
            texto: 'Anote a quién se le pagó y el número de su factura o recibo: queda como respaldo en el reporte del mes.'
        },
        {
            objetivo: '.panel-tabla',
            titulo: 'Cada gasto con su comprobante',
            texto: 'Si un gasto tiene un error en el monto o la fecha, anúlelo y regístrelo de nuevo.'
        }
    ],
    '/caja': () => [
        {
            objetivo: '.resumen',
            titulo: 'Dónde está el dinero',
            texto: 'Lo cobrado en efectivo está en la caja; lo que entra por transferencia, QR o tarjeta, en el banco.'
        },
        {
            objetivo: '[data-guia="accion-principal"]',
            titulo: 'Depósitos y retiros',
            texto: 'Cuando lleve efectivo al banco (o saque dinero del banco), regístrelo aquí para que los dos saldos coincidan con la realidad.'
        }
    ],
    '/reporte': () => [
        {
            objetivo: '.selector-mes',
            titulo: 'Elija el mes',
            texto: 'Con cuánto empezó el condominio, qué entró, qué salió, con cuánto terminó y la cobranza al cierre del mes.'
        },
        {
            objetivo: '.encabezado-acciones .btn-primary',
            titulo: 'Imprimir o guardar en PDF',
            texto: 'Para presentar las cuentas del mes a los propietarios.'
        }
    ],
    '/departamento': () => [
        {
            objetivo: '[data-guia="accion-principal"]',
            titulo: 'Registrar un departamento',
            texto: 'Cada departamento tiene un tipo, y el tipo define cuánto paga de expensa cada mes.'
        },
        {
            objetivo: '.panel-tabla',
            titulo: 'La ficha de cada departamento',
            texto: 'Haga clic en el número para ver su estado de cuenta, sus pagos y su propietario.'
        }
    ],
    '/departamento/ficha': () => [
        {
            objetivo: '.ficha-cabecera',
            titulo: 'Todo sobre este departamento',
            texto: 'Desde aquí se imprime su estado de cuenta o el certificado de no adeudo y se registra un pago.'
        },
        {
            objetivo: '[data-guia="traspasar"]',
            titulo: 'Si se vende el departamento',
            texto: 'La deuda es del departamento, no de la persona: con el traspaso, el nuevo dueño asume lo que se debe.'
        }
    ],
    '/cuota': () => [
        {
            objetivo: '[data-guia="accion-principal"]',
            titulo: 'Una cuota para cada necesidad',
            texto: 'Cuando la comunidad necesita reunir dinero para una obra, emita una cuota: se reparte entre los propietarios y cada uno recibe su cargo.'
        },
        {
            objetivo: '.cuota-tarjeta',
            titulo: 'El avance de un vistazo',
            texto: 'Verde: lo cobrado. Azul: lo que pasó a planes de pago. Gris: lo que falta.'
        }
    ],
    '/cuota/nueva': () => [
        {
            objetivo: '.pasos',
            titulo: 'Tres pasos',
            texto: 'Datos, departamentos y vista previa: nada se guarda hasta que pulse «Emitir».'
        },
        {
            objetivo: '.opciones-reparto',
            titulo: 'Cómo se reparte',
            texto: 'En partes iguales, según los m² de cada departamento, o un monto fijo solo a algunos.'
        }
    ],
    '/cuota/detalle': () => [
        {
            objetivo: '.cuota-avance',
            titulo: 'Cómo va la cuota',
            texto: 'Cuánto se cobró, cuánto pasó a planes de pago, cuánto falta y los aportes voluntarios.'
        },
        {
            objetivo: '.pestanas',
            titulo: 'Todo el detalle',
            texto: 'Los cargos de cada departamento, quién debe todavía y los aportes voluntarios.'
        }
    ],
    '/plan-pago': () => [
        {
            objetivo: '[data-guia="accion-principal"]',
            titulo: 'Cuando alguien acumuló una deuda grande',
            texto: 'Registre la solicitud: al aprobarla, toda su deuda vencida pasa a cuotas mensuales sin intereses.'
        },
        {
            objetivo: '.panel-tabla',
            titulo: 'Solicitudes y planes',
            texto: 'Aquí se aprueban las solicitudes. En la pestaña de planes, «Convenio» lo imprime para firmar; un plan aprobado por error se anula y uno que se dejó de pagar se da por incumplido.'
        }
    ],
    '/propietario': () => [
        {
            objetivo: '[data-guia="accion-principal"]',
            titulo: 'El dueño de cada departamento',
            texto: 'Registre a la persona con su CI o NIT y asígnela a su departamento: las expensas se emiten a su nombre.'
        },
        {
            objetivo: '[data-guia="traspaso"]',
            titulo: 'Cuando cambia el dueño',
            texto: 'Use el traspaso: deja el historial y pasa la deuda pendiente al nuevo propietario.'
        }
    ],
    '/configuracion': () => [
        {
            objetivo: '.pestanas',
            titulo: 'La configuración',
            texto: 'Los datos del condominio, los tipos de departamento con su cuota, los tipos de ingreso y de gasto, y los condominios del sistema.'
        },
        {
            objetivo: '[name="dia_vencimiento"]',
            titulo: 'El día de vencimiento',
            texto: 'Después de ese día del mes, una expensa impaga pasa a estar en mora.'
        }
    ],
    '/usuario': () => [
        {
            objetivo: '[data-guia="accion-principal"]',
            titulo: 'Quién usa el sistema',
            texto: 'Cree un usuario para cada persona y asígnele los condominios que puede ver.'
        },
        {
            objetivo: '.panel-tabla',
            titulo: 'Desactivar en lugar de borrar',
            texto: 'Quien ya registró pagos o gastos no se elimina: se desactiva y deja de poder ingresar.'
        }
    ],
    '/cargo/avisos': () => [
        {
            objetivo: '.comprobante-acciones',
            titulo: 'Un aviso por departamento',
            texto: 'Puede limitarlo a los departamentos con deuda vencida; al imprimir, cada aviso sale en su propia hoja.'
        }
    ]
};

// Pasos de la guía de una pantalla (lista vacía si no tiene guía)
export function guiaDe(ruta, usuario) {
    return GUIAS[ruta] ? GUIAS[ruta](usuario) : [];
}

export function tieneGuia(ruta) {
    return Boolean(GUIAS[ruta]);
}

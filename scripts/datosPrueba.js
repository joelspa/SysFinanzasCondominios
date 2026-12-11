// Carga datos de prueba para ver el sistema funcionando: tres condominios con departamentos, propietarios
// y un año de historia (expensas, pagos puntuales, atrasados y parciales, multas, alquileres de áreas
// comunes, gastos, depósitos al banco, un traspaso, cuotas extraordinarias y planes de pago).
// Los pagos, gastos, cuotas y planes se registran con los mismos modelos que usa la aplicación: así se
// aplican igual que si se cargaran desde las pantallas (recibos correlativos, pagos a las deudas más
// antiguas, etc.). Los datos salen siempre iguales (los números "al azar" usan una semilla fija).
// Se ejecuta UNA vez (después de npm run demo, para que el tesorero de prueba también vea dos de los
// condominios). Los condominios que ya tenga la base no se tocan.
// Uso: npm run datos
const fs = require('fs');
const path = require('path');

const archivoEnv = path.join(__dirname, '..', '.env.local');
if (fs.existsSync(archivoEnv)) {
    process.loadEnvFile(archivoEnv);
}
const db = require('../config/db');
const { hoy } = require('../utils/fecha');
const { sumarMeses } = require('../utils/periodo');
const { repartir } = require('../services/reparto');
const cargoModel = new (require('../models/cargoModel'))();
const ingresoModel = new (require('../models/ingresoModel'))();
const egresoModel = new (require('../models/egresoModel'))();
const cajaModel = new (require('../models/cajaModel'))();
const cuotaModel = new (require('../models/cuotaModel'))();
const planPagoModel = new (require('../models/planPagoModel'))();
const traspasoModel = new (require('../models/traspasoModel'))();

const HOY = hoy();
const MES_ACTUAL = HOY.slice(0, 7);
const CANTIDAD_MESES = 12;
const MESES = Array.from({ length: CANTIDAD_MESES }, (x, i) => sumarMeses(MES_ACTUAL, i - CANTIDAD_MESES + 1));   // del más antiguo al actual
const hace = (n) => sumarMeses(MES_ACTUAL, -n);   // el mes de hace n meses ('YYYY-MM')
const NOMBRES_MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

// ===== Números "al azar" que siempre salen iguales (semilla fija) =====
let semilla = 2026;
function azar() {
    semilla = (semilla * 1103515245 + 12345) % 2147483648;
    return semilla / 2147483648;
}
const entre = (min, max) => min + Math.floor(azar() * (max - min + 1));
const elegir = (lista) => lista[Math.floor(azar() * lista.length)];
const variar = (monto, porcentaje) => Math.round(monto * (1 + (azar() * 2 - 1) * porcentaje / 100));

// ===== Fechas =====
const diasDelMes = (periodo) => new Date(Number(periodo.slice(0, 4)), Number(periodo.slice(5, 7)), 0).getDate();
const fecha = (periodo, dia) => periodo + '-' + String(Math.min(dia, diasDelMes(periodo))).padStart(2, '0');
const nombreMes = (periodo) => NOMBRES_MES[Number(periodo.slice(5, 7)) - 1] + ' ' + periodo.slice(0, 4);

// ===== Datos de los condominios =====
// departamentos: [número, piso, tipo (posición en tipos), m², perfil de pago]
// perfil: puntual, tarde, moroso (dejó de pagar hace 3 meses), parcial (paga la mitad), adelantado (pagó
// 3 meses juntos al principio). sinDueno: todavía no tiene propietario.
// planes: planes de pago que se aprueban { numero, hace (mes), dia, cuota (Bs de más por mes), atrasado (no pagó este mes) }
const CONDOMINIOS = [
    {
        nombre: 'Torres del Sol', direccion: 'Av. Banzer, 4.º anillo, Santa Cruz de la Sierra', nit: '1029384021',
        telefono: '3-3456789', correo: 'administracion@torresdelsol.bo', dia: 10, tesorero: true,
        tipos: [['Básico', '1 dormitorio', 450], ['Clásico', '2 dormitorios', 620], ['Suite', '3 dormitorios con suite', 850]],
        departamentos: [
            ['101', 1, 0, 55, 'puntual'], ['102', 1, 1, 78, 'puntual'], ['103', 1, 0, 56, 'tarde'],
            ['201', 2, 1, 80, 'puntual'], ['202', 2, 2, 105, 'adelantado'], ['203', 2, 1, 79, 'moroso'],
            ['301', 3, 0, 55, 'puntual'], ['302', 3, 2, 110, 'puntual'], ['303', 3, 1, 81, 'parcial'],
            ['401', 4, 2, 112, 'puntual'], ['402', 4, 1, 80, 'tarde'], ['403', 4, 0, 57, 'puntual']
        ],
        planes: [{ numero: '203', hace: 1, dia: 26, cuota: 310, motivo: 'Estuvo sin trabajo dos meses y pide pagar lo atrasado en cuotas' }],
        multas: [['303', 6, 'Multa por ruidos molestos', 150]],
        alquiler: { concepto: 'Alquiler del salón de eventos', monto: [250, 400], cantidad: [1, 3] },
        gastos: [
            ['Sueldos', 'Sueldo del portero', 'Mario Quispe', 2600, 28, 'transferencia'],
            ['Sueldos', 'Sueldo de limpieza (medio tiempo)', 'Rosa Choque', 1300, 28, 'transferencia'],
            ['Servicios', 'Energía eléctrica de áreas comunes', 'CRE', 680, 18, 'transferencia'],
            ['Servicios', 'Agua potable', 'SAGUAPAC', 390, 18, 'QR'],
            ['Servicios', 'Internet de portería', 'Tigo', 180, 12, 'QR'],
            ['Mantenimiento', 'Mantenimiento mensual del ascensor', 'Ascensores del Oriente', 520, 15, 'transferencia'],
            ['Administrativos', 'Artículos de limpieza', 'Supermercado Hipermaxi', 160, 8, 'efectivo']
        ],
        extras: [[8, 'Reparaciones', 'Reparación del portón eléctrico', 'Automatismos Santa Cruz', 950, 'transferencia'],
            [2, 'Reparaciones', 'Cambio de cerradura de la puerta principal', 'Cerrajería Rivero', 480, 'efectivo']]
    },
    {
        nombre: 'Residencial Los Pinos', direccion: 'Calle Los Pinos 230, Equipetrol, Santa Cruz de la Sierra', nit: '2038475012',
        telefono: '3-3341122', correo: 'directorio@lospinos.bo', dia: 5, tesorero: true,
        tipos: [['Estándar', 'Casa de 2 dormitorios', 600], ['Familiar', 'Casa de 3 dormitorios', 850], ['Penthouse', 'Casa con terraza y piscina', 1300]],
        departamentos: [
            ['C-01', 1, 0, 120, 'puntual'], ['C-02', 1, 1, 160, 'puntual'], ['C-03', 1, 1, 158, 'tarde'],
            ['C-04', 1, 2, 240, 'puntual'], ['C-05', 1, 0, 118, 'moroso'], ['C-06', 1, 1, 162, 'puntual'],
            ['C-07', 1, 1, 121, 'parcial'], ['C-08', 1, 2, 250, 'puntual']
        ],
        planes: [{ numero: 'C-07', hace: 6, dia: 12, cuota: 300, atrasado: true, motivo: 'Pagó solo la mitad varios meses por una enfermedad en la familia' }],
        multas: [['C-03', 2, 'Multa por mascota sin correa en áreas comunes', 100]],
        alquiler: { concepto: 'Alquiler de la churrasquera', monto: [150, 200], cantidad: [1, 2] },
        gastos: [
            ['Sueldos', 'Servicio de seguridad', 'Seguridad Integral SRL', 3000, 27, 'transferencia'],
            ['Mantenimiento', 'Jardinería', 'Jardines Verdes', 800, 20, 'transferencia'],
            ['Mantenimiento', 'Mantenimiento de la piscina', 'Piscinas Santa Cruz', 650, 22, 'transferencia'],
            ['Servicios', 'Energía eléctrica de áreas comunes', 'CRE', 520, 16, 'transferencia'],
            ['Servicios', 'Agua potable', 'SAGUAPAC', 330, 16, 'QR'],
            ['Administrativos', 'Comisión bancaria', 'Banco Mercantil Santa Cruz', 35, 30, 'transferencia']
        ],
        extras: [[3, 'Reparaciones', 'Pintura de la fachada (contratista)', 'Pinturas El Arco', 7600, 'transferencia']]
    },
    {
        nombre: 'Edificio Mirador', direccion: 'Av. Cristo Redentor 1550, Santa Cruz de la Sierra', nit: '3047561029',
        telefono: '3-3528800', correo: 'mirador.edificio@gmail.com', dia: 15, tesorero: false,
        tipos: [['Monoambiente', 'Un ambiente con baño', 350], ['Dos dormitorios', '2 dormitorios y living', 550]],
        departamentos: [
            ['1A', 1, 0, 38, 'puntual'], ['1B', 1, 1, 64, 'tarde'], ['2A', 2, 0, 38, 'puntual'],
            ['2B', 2, 1, 65, 'moroso'], ['3A', 3, 0, 39, 'puntual'], ['3B', 3, 1, 66, 'sinDueno']
        ],
        planes: [],
        multas: [],
        alquiler: null,
        gastos: [
            ['Sueldos', 'Limpieza de áreas comunes', 'Juana Mamani', 900, 28, 'transferencia'],
            ['Servicios', 'Energía eléctrica de áreas comunes', 'CRE', 310, 19, 'QR'],
            ['Servicios', 'Agua potable', 'SAGUAPAC', 210, 19, 'QR']
        ],
        extras: [[1, 'Reparaciones', 'Arreglo de la bomba de agua', 'Electro Bombas Oriente', 650, 'transferencia']]
    }
];

const NOMBRES = ['Carlos', 'María', 'Jorge', 'Ana', 'Luis', 'Patricia', 'Fernando', 'Gabriela', 'Ricardo', 'Verónica', 'Marcelo',
    'Claudia', 'Rodrigo', 'Silvia', 'Daniel', 'Carla', 'Álvaro', 'Lucía', 'Sergio', 'Paola', 'Javier', 'Mónica', 'Hugo', 'Andrea', 'Diego'];
const APELLIDOS = ['Gutiérrez', 'Rojas', 'Vargas', 'Suárez', 'Mendoza', 'Flores', 'Justiniano', 'Áñez', 'Rivero', 'Paz', 'Montaño',
    'Salvatierra', 'Cuéllar', 'Antelo', 'Saucedo', 'Pinto', 'Velasco', 'Soliz', 'Arteaga', 'Ortiz'];
const METODOS = ['efectivo', 'efectivo', 'transferencia', 'transferencia', 'QR'];

// 'María Áñez Paz' -> 'maria.anez@example.com' (se quitan las tildes y la ñ)
function correoDe(nombre) {
    let partes = nombre.normalize('NFD').replace(/[^a-zA-Z ]/g, '').toLowerCase().split(' ');
    return partes[0] + '.' + partes[1] + '@example.com';
}

// Registra a una persona nueva con sus datos de contacto
async function crearPersona(t, nombre) {
    let documento = String(entre(4000000, 9999999)) + ' SC';
    let persona = await t.one('INSERT INTO persona (nombre, documento, telefono, correo) VALUES ($1, $2, $3, $4) RETURNING id_persona',
        [nombre, documento, '7' + entre(1000000, 9999999), correoDe(nombre)]);
    return { id: persona.id_persona, nombre, documento };
}

// ===== Estructura: condominio, tipos, departamentos y propietarios (en una transacción) =====
async function crearEstructura(t, datos, indice) {
    let { id_condominio: id } = await t.one('INSERT INTO condominio (nombre, direccion, nit, telefono, correo, dia_vencimiento) '
        + 'VALUES ($1, $2, $3, $4, $5, $6) RETURNING id_condominio',
        [datos.nombre, datos.direccion, datos.nit, datos.telefono, datos.correo, datos.dia]);
    let tipos = [];
    for (let [nombre, descripcion, cuota] of datos.tipos) {
        tipos.push(await t.one('INSERT INTO tipo_departamento (id_condominio, nombre, descripcion, cuota_mensual) '
            + 'VALUES ($1, $2, $3, $4) RETURNING id_tipo_departamento, cuota_mensual', [id, nombre, descripcion, cuota]));
    }
    let departamentos = [];
    for (let [i, [numero, piso, tipo, metros, perfil]] of datos.departamentos.entries()) {
        let { id_departamento } = await t.one('INSERT INTO departamento (id_condominio, numero, piso, estado, id_tipo_departamento, metros_cuadrados) '
            + "VALUES ($1, $2, $3, 'activo', $4, $5) RETURNING id_departamento", [id, numero, piso, tipos[tipo].id_tipo_departamento, metros]);
        let dep = { id: id_departamento, numero, perfil, cuota: Number(tipos[tipo].cuota_mensual) };
        if (perfil !== 'sinDueno') {
            let persona = await crearPersona(t, NOMBRES[(indice * 9 + i) % NOMBRES.length] + ' ' + elegir(APELLIDOS) + ' ' + elegir(APELLIDOS));
            await t.none('INSERT INTO residente (id_departamento, id_persona, fecha_inicio) VALUES ($1, $2, $3)',
                [id_departamento, persona.id, entre(2018, 2024) + '-' + String(entre(1, 12)).padStart(2, '0') + '-01']);
            dep.propietario = persona.nombre;
            dep.documento = persona.documento;
        }
        departamentos.push(dep);
    }
    // Quien compra un departamento en el traspaso de prueba (Edificio Mirador)
    let comprador = indice === 2 ? await crearPersona(t, 'Roberto Égüez Salvatierra') : null;
    return { id, departamentos, comprador };
}

// ===== Movimientos: se arma la lista de lo que pasó cada día y se ejecuta en orden de fecha =====
function agenda() {
    let eventos = [];
    return {
        agregar: (dia, orden, accion) => { if (dia <= HOY) eventos.push({ dia, orden, accion }); },
        ejecutar: async () => {
            eventos.sort((a, b) => a.dia.localeCompare(b.dia) || a.orden - b.orden);
            for (let e of eventos) {
                await e.accion(e.dia);
            }
            return eventos.length;
        }
    };
}

async function cargarMovimientos(datos, condominio, ids) {
    let C = condominio.id;
    let usuario = datos.tesorero && ids.tesorero ? ids.tesorero : ids.admin;
    let { agregar, ejecutar } = agenda();
    const porNumero = (numero) => condominio.departamentos.find((dep) => dep.numero === numero);
    const pagar = (dep, monto, dia, concepto, extra = {}) => {
        let metodo = elegir(METODOS);
        return ingresoModel.GuardarIngreso(C, {
            id_departamento: dep.id, id_tipo_ingreso: ids.tipos.Expensas, id_usuario: usuario, concepto, monto, fecha: dia,
            metodo_pago: metodo, aplica_deuda: true, pagador: dep.propietario, pagador_documento: dep.documento,
            referencia: metodo === 'efectivo' ? null : 'OP-' + entre(100000, 999999), meses_adelantados: 0,
            destino_excedente: 'saldo_favor', id_cuota_aporte: null, ...extra
        });
    };
    // Registra un gasto como lo haría el tesorero: si en la cuenta de la que sale (la caja si es en efectivo; si no,
    // el banco) no alcanza, antes pasa lo que falta desde la otra cuenta (un depósito o un retiro, en múltiplos de
    // Bs 10). Así ninguna cuenta queda en negativo, como exige la aplicación, sea cual sea el día en que se carguen los datos.
    const gastar = async (gasto) => {
        let saldos = await cajaModel.ObtenerSaldos(C);
        let enEfectivo = gasto.metodo_pago === 'efectivo';
        let falta = Number(gasto.monto) - Number(enEfectivo ? saldos.efectivo : saldos.banco);
        if (falta > 0) {
            await cajaModel.GuardarMovimiento(C, { id_usuario: usuario, sentido: enEfectivo ? 'banco_a_caja' : 'caja_a_banco',
                monto: Math.ceil(falta / 10) * 10, fecha: gasto.fecha, observacion: (enEfectivo ? 'Retiro' : 'Depósito') + ' para pagar: ' + gasto.concepto });
        }
        return egresoModel.GuardarEgreso(C, gasto);
    };

    MESES.forEach((periodo, m) => {
        let ultimos = CANTIDAD_MESES - m;   // 1 = mes actual, 2 = el anterior...
        // Día 1: se emiten las expensas del mes (y el saldo a favor de quien pagó adelantado se aplica solo)
        agregar(fecha(periodo, 1), 0, () => cargoModel.GenerarExpensas(C, { periodo, dia_vencimiento: datos.dia }));

        // Pagos de expensas según el perfil de cada departamento
        for (let dep of condominio.departamentos) {
            let p = dep.perfil;
            let plan = datos.planes.find((x) => x.numero === dep.numero);
            let concepto = 'Expensas de ' + nombreMes(periodo);
            if (plan && periodo > hace(plan.hace)) {
                // Con un plan de pagos: cada mes paga su expensa más la cuota del plan (salvo si está atrasado este mes)
                if (!(plan.atrasado && ultimos === 1)) {
                    agregar(fecha(periodo, entre(1, datos.dia)), 1, (d) => pagar(dep, dep.cuota + plan.cuota, d, concepto + ' y cuota del plan de pagos'));
                }
                continue;
            }
            if (p === 'sinDueno' || (p === 'moroso' && ultimos <= 3) || (p === 'adelantado' && (m === 1 || m === 2))) {
                continue;
            }
            let dia = p === 'tarde' ? fecha(periodo, datos.dia + entre(4, 16)) : fecha(periodo, entre(1, datos.dia));
            let monto = p === 'parcial' ? Math.round(dep.cuota / 2) : p === 'adelantado' && m === 0 ? dep.cuota * 3 : dep.cuota;
            if (p === 'parcial') {
                concepto = 'Pago parcial de expensas de ' + nombreMes(periodo);
            } else if (p === 'adelantado' && m === 0) {
                concepto = 'Expensas de ' + nombreMes(periodo) + ' a ' + nombreMes(sumarMeses(periodo, 2)) + ' (adelantado)';
            }
            agregar(dia, 1, (d) => pagar(dep, monto, d, concepto));
        }

        // Alquileres de áreas comunes a terceros (no pagan deudas de ningún departamento)
        if (datos.alquiler) {
            let cantidadAlquileres = entre(...datos.alquiler.cantidad);
            for (let i = 0; i < cantidadAlquileres; i++) {
                let metodo = elegir(['efectivo', 'QR']);
                agregar(fecha(periodo, entre(3, 27)), 2, (d) => ingresoModel.GuardarIngreso(C, {
                    id_departamento: null, id_tipo_ingreso: ids.tipos['Alquiler de área común'], id_usuario: usuario,
                    concepto: datos.alquiler.concepto, monto: entre(...datos.alquiler.monto), fecha: d, metodo_pago: metodo, aplica_deuda: false,
                    pagador: elegir(NOMBRES) + ' ' + elegir(APELLIDOS), pagador_documento: null,
                    referencia: metodo === 'QR' ? 'QR-' + entre(100000, 999999) : null, meses_adelantados: 0
                }));
            }
        }

        // Gastos fijos del mes y gastos extraordinarios
        for (let [tipo, concepto, proveedor, monto, dia, metodo] of datos.gastos) {
            agregar(fecha(periodo, dia), 3, (d) => gastar({
                id_usuario: usuario, id_tipo_egreso: ids.tiposGasto[tipo], concepto: concepto + ' de ' + nombreMes(periodo), proveedor,
                numero_documento: tipo === 'Sueldos' ? null : 'F-' + entre(1000, 99999), monto: tipo === 'Sueldos' ? monto : variar(monto, 12),
                fecha: d, metodo_pago: metodo, observacion: null
            }));
        }
        for (let [mes, tipo, concepto, proveedor, monto, metodo] of datos.extras) {
            if (periodo === hace(mes)) {
                agregar(fecha(periodo, 28), 3, (d) => gastar({
                    id_usuario: usuario, id_tipo_egreso: ids.tiposGasto[tipo], concepto, proveedor, numero_documento: 'F-' + entre(1000, 99999),
                    monto, fecha: d, metodo_pago: metodo, observacion: null
                }));
            }
        }

        // Día 21: se deposita en el banco gran parte del efectivo de la caja
        agregar(fecha(periodo, 21), 4, async (d) => {
            let { efectivo } = await cajaModel.ObtenerSaldos(C);
            let monto = Math.floor(Number(efectivo) * 0.7 / 10) * 10;
            if (monto >= 300) {
                await cajaModel.GuardarMovimiento(C, { id_usuario: usuario, sentido: 'caja_a_banco', monto, fecha: d,
                    observacion: 'Depósito N.º ' + entre(10000, 99999) });
            }
        });
    });

    // Multas (cargos sueltos), que vencen a los 15 días
    for (let [numero, mes, concepto, monto] of datos.multas) {
        agregar(fecha(hace(mes), 12), 2, (d) => cargoModel.GuardarCargo(C, {
            id_departamento: porNumero(numero).id, concepto, periodo: hace(mes), monto, vencimiento: fecha(hace(mes), 27)
        }));
    }

    // Planes de pago: se piden y se aprueban; la primera cuota vence con la expensa del mes siguiente
    for (let plan of datos.planes) {
        let dep = porNumero(plan.numero);
        agregar(fecha(hace(plan.hace), plan.dia), 7, async (d) => {
            let solicitud = await planPagoModel.Solicitar(C, { id_departamento: dep.id, motivo: plan.motivo, fecha_solicitud: d, id_usuario: usuario });
            await planPagoModel.Aprobar(C, { id_solicitud: solicitud.id_solicitud, numero_acta: entre(1, 12) + '/' + d.slice(0, 4),
                cuota_mensual: plan.cuota, fecha_primera_cuota: fecha(hace(plan.hace - 1), datos.dia), id_usuario: ids.admin });
        });
    }

    if (datos.nombre === 'Torres del Sol') {
        agregarCuotaEnCurso(agregar, condominio, ids, pagar);
        // Un recibo con el monto mal digitado: se anula y se registra bien
        agregar(fecha(hace(2), 26), 5, async (d) => {
            let malo = await pagar(porNumero('101'), 45, d, 'Expensas (monto mal digitado)');
            await ingresoModel.AnularIngreso(C, { id_ingreso: malo.id_ingreso, motivo: 'Monto mal digitado: era otro departamento', id_usuario: usuario });
        });
    }
    if (datos.nombre === 'Residencial Los Pinos') {
        agregarCuotaCerrada(agregar, condominio, ids, pagar);
        // Una solicitud de plan que la asamblea rechazó
        agregar(fecha(hace(1), 12), 7, async (d) => {
            let solicitud = await planPagoModel.Solicitar(C, { id_departamento: porNumero('C-05').id,
                motivo: 'Pide pagar lo atrasado en 12 cuotas', fecha_solicitud: d, id_usuario: usuario });
            await planPagoModel.Rechazar(C, { id_solicitud: solicitud.id_solicitud, id_usuario: ids.admin,
                motivo: 'La asamblea pidió que primero abone al menos un mes de lo que debe' });
        });
        // Un gasto registrado dos veces: se anula
        agregar(fecha(hace(1), 9), 5, async (d) => {
            let gasto = await gastar({ id_usuario: usuario, id_tipo_egreso: ids.tiposGasto.Mantenimiento,
                concepto: 'Compra de focos LED', proveedor: 'Ferretería Bolivia', numero_documento: 'F-5531', monto: 240, fecha: d,
                metodo_pago: 'efectivo', observacion: null });
            await egresoModel.AnularEgreso(C, { id_egreso: gasto.id_egreso, motivo: 'Factura registrada dos veces', id_usuario: usuario });
        });
    }
    if (datos.nombre === 'Edificio Mirador') {
        // 1A se vendió: desde ahí paga el nuevo propietario
        let vendido = porNumero('1A');
        agregar(fecha(hace(4), 20), 5, async (d) => {
            await traspasoModel.RealizarTraspaso(C, { id_departamento: vendido.id, id_propietario_nuevo: condominio.comprador.id, fecha: d,
                observacion: 'Compraventa con minuta ante notario', confirmar_deuda: true, id_usuario: usuario });
            vendido.propietario = condominio.comprador.nombre;
            vendido.documento = condominio.comprador.documento;
        });
        // 2B dejó de pagar hace 3 meses y pidió un plan: la solicitud espera al administrador. Es del 20 de este
        // mes o de hoy si todavía no llegó el 20 (así siempre hay una solicitud pendiente para probar)
        agregar(fecha(hace(0), Math.min(20, Number(HOY.slice(8, 10)))), 7, (d) => planPagoModel.Solicitar(C, { id_departamento: porNumero('2B').id,
            motivo: 'Le redujeron el sueldo y pide pagar lo atrasado en cuotas', fecha_solicitud: d, id_usuario: usuario }));
    }
    return ejecutar();
}

// Torres del Sol: cuota extraordinaria en curso de Bs 7.200 (Bs 600 por departamento). Casi todos pagan,
// 301 dona Bs 100 de más como aporte voluntario, 203 (moroso) la pasa a su plan de pagos y 303 todavía no pagó.
function agregarCuotaEnCurso(agregar, condominio, ids, pagar) {
    let C = condominio.id;
    let deps = condominio.departamentos;
    let emision = fecha(hace(2), 3);
    let cuota = {};
    agregar(emision, 2, async (d) => {
        let montos = repartir(7200, deps.map(() => 1));
        cuota = await cuotaModel.Emitir(C, { motivo: 'Cambio de la bomba de agua', descripcion: 'La bomba principal se quemó; '
            + 'se aprobó el cambio en la asamblea del ' + emision + '.', forma_reparto: 'iguales', monto_total: 7200, fecha_emision: d,
            fecha_limite: fecha(hace(1), 25), id_usuario: ids.admin, cargos: deps.map((dep, i) => ({ id_departamento: dep.id, monto: montos[i] })) });
    });
    const porNumero = (numero) => deps.find((dep) => dep.numero === numero);
    const concepto = 'Cuota extraordinaria: cambio de la bomba de agua';
    // Pagan su parte completa (algunos en dos veces)
    for (let numero of ['101', '102', '201', '202', '302', '401', '403']) {
        agregar(fecha(hace(2), entre(20, 28)), 6, (d) => pagar(porNumero(numero), 600, d, concepto));
    }
    for (let numero of ['103', '402']) {
        agregar(fecha(hace(2), 27), 6, (d) => pagar(porNumero(numero), 300, d, concepto + ' (1 de 2)'));
        agregar(fecha(hace(1), 24), 6, (d) => pagar(porNumero(numero), 300, d, concepto + ' (2 de 2)'));
    }
    // 301 paga Bs 700 y dona el excedente a la obra
    agregar(fecha(hace(1), 24), 6, (d) => pagar(porNumero('301'), 700, d, concepto,
        { destino_excedente: 'aporte_voluntario', id_cuota_aporte: cuota.id_cuota_extraordinaria }));
}

// Residencial Los Pinos: cuota de Bs 8.000 por m² para pintar la fachada. Todos se pusieron al día y la
// pagaron, así que la cuota quedó cerrada.
function agregarCuotaCerrada(agregar, condominio, ids, pagar) {
    let C = condominio.id;
    let deps = condominio.departamentos;
    agregar(fecha(hace(4), 2), 2, async (d) => {
        let previa = await cuotaModel.Previsualizar(C, { forma_reparto: 'm2', monto: 8000, departamentos: deps.map((dep) => dep.id) });
        await cuotaModel.Emitir(C, { motivo: 'Pintura de la fachada', descripcion: 'Pintura exterior de todas las casas, aprobada en asamblea.',
            forma_reparto: 'm2', monto_total: 8000, fecha_emision: d, fecha_limite: fecha(hace(3), 28), id_usuario: ids.admin,
            cargos: previa.Filas.map((f) => ({ id_departamento: f.id_departamento, monto: f.monto })) });
    });
    for (let dep of deps) {
        // Paga todo lo que debe hasta ese día: la cuota y lo que tuviera atrasado (las cuotas futuras de un plan, no)
        agregar(fecha(hace(3), entre(20, 27)), 6, async (d) => {
            let { deuda } = await db.one('SELECT COALESCE(SUM(saldo), 0) AS deuda FROM v_cargo WHERE id_departamento = $1 AND vencimiento <= $2',
                [dep.id, fecha(hace(3), 28)]);
            if (Number(deuda) > 0) {
                await pagar(dep, Number(deuda), d, 'Cuota de pintura de la fachada y saldo pendiente');
            }
        });
    }
    agregar(fecha(hace(3), 28), 9, async () => {
        let cuota = await db.one("SELECT id_cuota_extraordinaria FROM cuota_extraordinaria WHERE id_condominio = $1", [C]);
        await cuotaModel.Cerrar(C, { id_cuota_extraordinaria: cuota.id_cuota_extraordinaria, id_usuario: ids.admin });
    });
}

// Busca los tipos de ingreso y de gasto por nombre (los que trae database/datos_iniciales.sql)
async function tiposPorNombre(tabla, columnaId, necesarios) {
    let filas = await db.any('SELECT ' + columnaId + ' AS id, nombre FROM ' + tabla);
    let tipos = Object.fromEntries(filas.map((x) => [x.nombre, x.id]));
    let faltan = necesarios.filter((nombre) => !tipos[nombre]);
    if (faltan.length > 0) {
        throw new Error('Faltan los tipos ' + faltan.join(', ') + ' en ' + tabla + ' (los crea database/datos_iniciales.sql)');
    }
    return tipos;
}

async function cargar() {
    let existe = await db.oneOrNone("SELECT 1 FROM condominio WHERE nombre = 'Torres del Sol'");
    if (existe) {
        throw new Error('Los datos de prueba ya se cargaron. Para volver a cargarlos, recree la base con schema.sql y datos_iniciales.sql');
    }
    let admin = await db.oneOrNone("SELECT id_usuario FROM usuario WHERE rol = 'admin' ORDER BY id_usuario LIMIT 1");
    if (!admin) {
        throw new Error('No hay ningún administrador: ejecute primero npm run demo');
    }
    let tesorero = await db.oneOrNone("SELECT id_usuario FROM usuario WHERE correo = 'tesorero@condominio.com'");
    let ids = {
        admin: admin.id_usuario, tesorero: tesorero ? tesorero.id_usuario : null,
        tipos: await tiposPorNombre('tipo_ingreso', 'id_tipo_ingreso', ['Expensas', 'Alquiler de área común']),
        tiposGasto: await tiposPorNombre('tipo_egreso', 'id_tipo_egreso', ['Servicios', 'Sueldos', 'Mantenimiento', 'Reparaciones', 'Administrativos'])
    };

    for (let [i, datos] of CONDOMINIOS.entries()) {
        let condominio = await db.tx((t) => crearEstructura(t, datos, i));
        if (datos.tesorero && ids.tesorero) {
            await db.none('INSERT INTO usuario_condominio (id_usuario, id_condominio) VALUES ($1, $2) ON CONFLICT DO NOTHING',
                [ids.tesorero, condominio.id]);
        }
        let movimientos = await cargarMovimientos(datos, condominio, ids);
        console.log('  ' + datos.nombre.padEnd(24) + condominio.departamentos.length + ' departamentos, ' + movimientos + ' movimientos');
    }
}

console.log('Cargando datos de prueba (' + MESES[0] + ' a ' + MES_ACTUAL + ')...');
cargar()
    .then(() => console.log('Listo. Ingrese como admin@condominio.com y vea el Resumen ejecutivo.'))
    .catch((error) => {
        console.error('No se terminaron de cargar los datos. Error: ' + error.message);
        process.exitCode = 1;
    })
    .finally(() => db.$pool.end());

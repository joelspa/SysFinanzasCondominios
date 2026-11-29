// Carga datos de prueba para ver el sistema funcionando: tres condominios con departamentos, propietarios
// y seis meses de historia (expensas, pagos puntuales, atrasados y parciales, alquileres de áreas comunes,
// gastos, depósitos al banco, una cuota extraordinaria con un plan de pagos y otra ya cerrada).
// Los pagos, gastos y cuotas se registran con los mismos modelos que usa la aplicación: así se aplican
// igual que si se cargaran desde las pantallas (recibos correlativos, pagos a las deudas más antiguas, etc.).
// Los datos salen siempre iguales (los números "al azar" usan una semilla fija).
// Se ejecuta UNA vez, sobre una base recién creada con schema.sql (y después de npm run demo, para que
// el tesorero de prueba también vea dos de los condominios).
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

const HOY = hoy();
const MES_ACTUAL = HOY.slice(0, 7);
const MESES = [5, 4, 3, 2, 1, 0].map((n) => sumarMeses(MES_ACTUAL, -n));   // los últimos 6 meses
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
// perfil de pago de cada departamento: puntual, tarde, moroso (dejó de pagar hace 3 meses), parcial
// (paga la mitad), adelantado (pagó 3 meses juntos al principio). sinDueno: todavía no tiene propietario.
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
        extras: [[2, 'Reparaciones', 'Cambio de cerradura de la puerta principal', 'Cerrajería Rivero', 480, 'efectivo']]
    },
    {
        nombre: 'Residencial Los Pinos', direccion: 'Calle Los Pinos 230, Equipetrol, Santa Cruz de la Sierra', nit: '2038475012',
        telefono: '3-3341122', correo: 'directorio@lospinos.bo', dia: 5, tesorero: true,
        tipos: [['Estándar', 'Casa de 2 dormitorios', 600], ['Familiar', 'Casa de 3 dormitorios', 850], ['Penthouse', 'Casa con terraza y piscina', 1300]],
        departamentos: [
            ['C-01', 1, 0, 120, 'puntual'], ['C-02', 1, 1, 160, 'puntual'], ['C-03', 1, 1, 158, 'tarde'],
            ['C-04', 1, 2, 240, 'puntual'], ['C-05', 1, 0, 118, 'moroso'], ['C-06', 1, 1, 162, 'puntual'],
            ['C-07', 1, 0, 121, 'parcial'], ['C-08', 1, 2, 250, 'puntual']
        ],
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
const SIN_TILDES = (texto) => texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const METODOS = ['efectivo', 'efectivo', 'transferencia', 'transferencia', 'QR'];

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
            let nombre = NOMBRES[(indice * 9 + i) % NOMBRES.length] + ' ' + elegir(APELLIDOS) + ' ' + elegir(APELLIDOS);
            let partes = SIN_TILDES(nombre).split(' ');
            let documento = String(entre(4000000, 9999999)) + ' SC';
            let persona = await t.one('INSERT INTO persona (nombre, documento, telefono, correo) VALUES ($1, $2, $3, $4) RETURNING id_persona',
                [nombre, documento, '7' + entre(1000000, 9999999), partes[0] + '.' + partes[1] + '@example.com']);
            await t.none("INSERT INTO residente (id_departamento, id_persona, tipo_relacion, fecha_inicio) VALUES ($1, $2, 'propietario', $3)",
                [id_departamento, persona.id_persona, entre(2018, 2025) + '-' + String(entre(1, 12)).padStart(2, '0') + '-01']);
            dep.propietario = nombre;
            dep.documento = documento;
        }
        departamentos.push(dep);
    }
    return { id, departamentos };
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
    const pagar = (dep, monto, dia, concepto, extra = {}) => {
        let metodo = elegir(METODOS);
        return ingresoModel.GuardarIngreso(C, {
            id_departamento: dep.id, id_tipo_ingreso: ids.tipos.Expensas, id_usuario: usuario, concepto, monto, fecha: dia,
            metodo_pago: metodo, aplica_deuda: true, pagador: dep.propietario, pagador_documento: dep.documento,
            referencia: metodo === 'efectivo' ? null : 'OP-' + entre(100000, 999999), meses_adelantados: 0,
            destino_excedente: 'saldo_favor', id_cuota_aporte: null, ...extra
        });
    };

    MESES.forEach((periodo, m) => {
        // Día 1: se emiten las expensas del mes (y el saldo a favor de quien pagó adelantado se aplica solo)
        agregar(fecha(periodo, 1), 0, () => cargoModel.GenerarExpensas(C, { periodo, dia_vencimiento: datos.dia }));

        // Pagos de expensas según el perfil de cada departamento
        for (let dep of condominio.departamentos) {
            let concepto = 'Expensas de ' + nombreMes(periodo);
            let p = dep.perfil;
            if (p === 'sinDueno' || (p === 'moroso' && m >= 3) || (p === 'adelantado' && (m === 1 || m === 2))) {
                continue;
            }
            let dia = p === 'tarde' ? fecha(periodo, datos.dia + entre(4, 16)) : fecha(periodo, entre(1, datos.dia));
            let monto = p === 'parcial' ? Math.round(dep.cuota / 2) : p === 'adelantado' && m === 0 ? dep.cuota * 3 : dep.cuota;
            if (p === 'adelantado' && m === 0) {
                concepto = 'Expensas de ' + nombreMes(periodo) + ' a ' + nombreMes(sumarMeses(periodo, 2)) + ' (adelantado)';
            }
            agregar(dia, 1, (d) => pagar(dep, monto, d, p === 'parcial' ? 'Pago parcial de expensas de ' + nombreMes(periodo) : concepto));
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
            agregar(fecha(periodo, dia), 3, (d) => egresoModel.GuardarEgreso(C, {
                id_usuario: usuario, id_tipo_egreso: ids.tiposGasto[tipo], concepto: concepto + ' de ' + nombreMes(periodo), proveedor,
                numero_documento: tipo === 'Sueldos' ? null : 'F-' + entre(1000, 99999), monto: tipo === 'Sueldos' ? monto : variar(monto, 12),
                fecha: d, metodo_pago: metodo, observacion: null
            }));
        }
        for (let [hace, tipo, concepto, proveedor, monto, metodo] of datos.extras) {
            if (5 - m === hace) {
                agregar(fecha(periodo, 28), 3, (d) => egresoModel.GuardarEgreso(C, {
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

    if (datos.nombre === 'Torres del Sol') {
        agregarCuotaConPlan(agregar, condominio, ids, pagar);
        // Un recibo con el monto mal digitado: se anula y se registra bien
        let dep = condominio.departamentos[0];
        agregar(fecha(MESES[3], 26), 5, async (d) => {
            let malo = await pagar(dep, 45, d, 'Expensas (monto mal digitado)');
            await ingresoModel.AnularIngreso(C, { id_ingreso: malo.id_ingreso, motivo: 'Monto mal digitado: era otro departamento', id_usuario: usuario });
        });
    }
    if (datos.nombre === 'Residencial Los Pinos') {
        agregarCuotaCerrada(agregar, condominio, ids, pagar);
        // Un gasto registrado dos veces: se anula
        agregar(fecha(MESES[4], 9), 5, async (d) => {
            let gasto = await egresoModel.GuardarEgreso(C, { id_usuario: usuario, id_tipo_egreso: ids.tiposGasto.Mantenimiento,
                concepto: 'Compra de focos LED', proveedor: 'Ferretería Bolivia', numero_documento: 'F-5531', monto: 240, fecha: d,
                metodo_pago: 'efectivo', observacion: null });
            await egresoModel.AnularEgreso(C, { id_egreso: gasto.id_egreso, motivo: 'Factura registrada dos veces', id_usuario: usuario });
        });
    }
    return ejecutar();
}

// Torres del Sol: cuota extraordinaria en curso de Bs 7.200 (Bs 600 por departamento). Casi todos pagan,
// 301 dona Bs 100 de más como aporte voluntario, 102 la está pagando con un plan de pagos, 203 (moroso)
// tiene su solicitud de plan pendiente y 303 todavía no pagó.
function agregarCuotaConPlan(agregar, condominio, ids, pagar) {
    let C = condominio.id;
    let deps = condominio.departamentos;
    let emision = fecha(MESES[3], 3);
    let limite = fecha(MESES[4], 25);
    let cuota = {};
    agregar(emision, 2, async (d) => {
        let montos = repartir(7200, deps.map(() => 1));
        cuota = await cuotaModel.Emitir(C, { motivo: 'Cambio de la bomba de agua', descripcion: 'La bomba principal se quemó; '
            + 'se aprobó el cambio en la asamblea del ' + emision + '.', forma_reparto: 'iguales', monto_total: 7200, fecha_emision: d,
            fecha_limite: limite, id_usuario: ids.admin, cargos: deps.map((dep, i) => ({ id_departamento: dep.id, monto: montos[i] })) });
    });
    const porNumero = (numero) => deps.find((dep) => dep.numero === numero);
    const concepto = 'Cuota extraordinaria: cambio de la bomba de agua';
    // Pagan su parte completa (algunos en dos veces)
    for (let numero of ['101', '201', '202', '302', '401', '403']) {
        agregar(fecha(MESES[3], entre(20, 28)), 6, (d) => pagar(porNumero(numero), 600, d, concepto));
    }
    for (let numero of ['103', '402']) {
        agregar(fecha(MESES[3], 27), 6, (d) => pagar(porNumero(numero), 300, d, concepto + ' (1 de 2)'));
        agregar(fecha(MESES[4], 24), 6, (d) => pagar(porNumero(numero), 300, d, concepto + ' (2 de 2)'));
    }
    // 301 paga Bs 700 y dona el excedente a la obra
    agregar(fecha(MESES[4], 24), 6, (d) => pagar(porNumero('301'), 700, d, concepto,
        { destino_excedente: 'aporte_voluntario', id_cuota_aporte: cuota.id_cuota_extraordinaria }));
    // 102 abona Bs 200 y el resto lo paga con un plan de 4 cuotas
    let conPlan = porNumero('102');
    agregar(fecha(MESES[3], 24), 6, (d) => pagar(conPlan, 200, d, concepto + ' (a cuenta)'));
    agregar(fecha(MESES[4], 5), 7, async (d) => {
        let cargo = await db.one("SELECT id_cargo FROM cargo WHERE id_departamento = $1 AND tipo = 'cuota_extraordinaria'", [conPlan.id]);
        let solicitud = await planPagoModel.Solicitar(C, { id_cargo: cargo.id_cargo, motivo: 'Tuvo gastos médicos este mes y pidió pagar en cuotas',
            fecha_solicitud: d, id_usuario: ids.admin });
        await planPagoModel.Aprobar(C, { id_solicitud: solicitud.id_solicitud, numero_acta: '07/' + d.slice(0, 4), cuotas: 4,
            fecha_primera_cuota: fecha(MESES[4], 28), id_usuario: ids.admin });
    });
    agregar(fecha(MESES[4], 27), 8, (d) => pagar(conPlan, 100, d, 'Plan de pagos: cuota 1 de 4'));
    agregar(fecha(MESES[5], 26), 8, (d) => pagar(conPlan, 100, d, 'Plan de pagos: cuota 2 de 4'));
    // 203 (moroso) no pagó la cuota: su solicitud de plan espera la aprobación del administrador
    agregar(fecha(MESES[5], 12), 9, async (d) => {
        let cargo = await db.one("SELECT id_cargo FROM cargo WHERE id_departamento = $1 AND tipo = 'cuota_extraordinaria'", [porNumero('203').id]);
        await planPagoModel.Solicitar(C, { id_cargo: cargo.id_cargo, motivo: 'Se quedó sin trabajo y pide pagar su parte en cuotas',
            fecha_solicitud: d, id_usuario: ids.admin });
    });
}

// Residencial Los Pinos: cuota de Bs 8.000 por m² para pintar la fachada. Todos se pusieron al día y la
// pagaron, así que la cuota quedó cerrada.
function agregarCuotaCerrada(agregar, condominio, ids, pagar) {
    let C = condominio.id;
    let deps = condominio.departamentos;
    agregar(fecha(MESES[1], 2), 2, async (d) => {
        let previa = await cuotaModel.Previsualizar(C, { forma_reparto: 'm2', monto: 8000, departamentos: deps.map((dep) => dep.id) });
        await cuotaModel.Emitir(C, { motivo: 'Pintura de la fachada', descripcion: 'Pintura exterior de todas las casas, aprobada en asamblea.',
            forma_reparto: 'm2', monto_total: 8000, fecha_emision: d, fecha_limite: fecha(MESES[2], 28), id_usuario: ids.admin,
            cargos: previa.Filas.map((f) => ({ id_departamento: f.id_departamento, monto: f.monto })) });
    });
    for (let dep of deps) {
        // Paga toda su deuda de ese momento: la cuota y lo que tuviera atrasado
        agregar(fecha(MESES[2], entre(20, 27)), 6, async (d) => {
            let { deuda } = await db.one('SELECT deuda FROM v_departamento WHERE id_departamento = $1', [dep.id]);
            if (Number(deuda) > 0) {
                await pagar(dep, Number(deuda), d, 'Cuota de pintura de la fachada y saldo pendiente');
            }
        });
    }
    agregar(fecha(MESES[2], 28), 9, async () => {
        let cuota = await db.one("SELECT id_cuota_extraordinaria FROM cuota_extraordinaria WHERE id_condominio = $1", [C]);
        await cuotaModel.Cerrar(C, { id_cuota_extraordinaria: cuota.id_cuota_extraordinaria, id_usuario: ids.admin });
    });
}

async function cargar() {
    let existe = await db.oneOrNone("SELECT 1 FROM condominio WHERE nombre = 'Torres del Sol'");
    if (existe) {
        throw new Error('Los datos de prueba ya se cargaron. Para volver a cargarlos, recree la base con schema.sql');
    }
    let admin = await db.oneOrNone("SELECT id_usuario FROM usuario WHERE rol = 'admin' ORDER BY id_usuario LIMIT 1");
    if (!admin) {
        throw new Error('No hay ningún administrador: ejecute primero npm run demo');
    }
    let tesorero = await db.oneOrNone("SELECT id_usuario FROM usuario WHERE correo = 'tesorero@condominio.com'");
    let tipos = await db.any('SELECT id_tipo_ingreso, nombre FROM tipo_ingreso');
    let tiposGasto = await db.any('SELECT id_tipo_egreso, nombre FROM tipo_egreso');
    let ids = {
        admin: admin.id_usuario, tesorero: tesorero ? tesorero.id_usuario : null,
        tipos: Object.fromEntries(tipos.map((x) => [x.nombre, x.id_tipo_ingreso])),
        tiposGasto: Object.fromEntries(tiposGasto.map((x) => [x.nombre, x.id_tipo_egreso]))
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
    .then(() => console.log('Listo. Ingrese como admin@condominio.com y vea Inicio → Todos los condominios.'))
    .catch((error) => {
        console.error('No se terminaron de cargar los datos. Error: ' + error.message);
        process.exitCode = 1;
    })
    .finally(() => db.$pool.end());

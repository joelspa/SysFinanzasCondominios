const mensajeError = require('./mensajeError');
const { hoy } = require('../utils/fecha');

// Espera la promesa del modelo y envía la respuesta estándar de la API:
// { Success: true, Data } si salió bien o { Success: false, Mensaje } si falló
function responder(res, promesa) {
    res.type('json');
    promesa.then(function (data) {
        let respuesta = { "Success": true };
        if (data !== undefined && data !== null) {
            respuesta.Data = data;
        }
        res.send(respuesta);
    }).catch(function (error) {
        res.send({ "Success": false, "Mensaje": mensajeError(error) });
    });
}

// Responde con un error de validación sin llegar al modelo
function rechazar(res, mensaje) {
    res.type('json');
    res.send({ "Success": false, "Mensaje": mensaje });
}

// Copia del body solo los campos indicados; los vacíos quedan en null para que la BD los valide
// (a diferencia de "|| null", conserva el 0, por ejemplo piso 0 = planta baja)
function leerCampos(body, campos) {
    let data = {};
    for (let campo of campos) {
        let valor = body[campo];
        data[campo] = (valor === undefined || valor === '') ? null : valor;
    }
    return data;
}

// Persona nueva que se registra junto con su propiedad (al asignar un propietario o en un traspaso):
// { nombre, documento, telefono, correo }, o null si se eligió una persona que ya existe
function leerPersonaNueva(body) {
    let nueva = body.persona_nueva;
    if (!nueva || typeof nueva !== 'object') {
        return null;
    }
    let persona = leerCampos(nueva, ['nombre', 'documento', 'telefono', 'correo']);
    persona.nombre = persona.nombre ? String(persona.nombre).trim() : null;
    return persona;
}

// Monto con a lo sumo 2 decimales (centavos) y mayor que 0
function esMonto(valor) {
    return /^\d+(\.\d{1,2})?$/.test(String(valor ?? '').trim()) && Number(valor) > 0;
}

// Motivo escrito por el usuario (de una anulación, un rechazo, una solicitud...) sin espacios a los lados ('' si no se escribió)
function leerMotivo(body) {
    return String(body.motivo || '').trim();
}

// Formato de período mensual: 'YYYY-MM'
const PERIODO = /^\d{4}-(0[1-9]|1[0-2])$/;

// Día de vencimiento de las expensas: del 1 al 28 para que exista en todos los meses
function esDiaVencimiento(dia) {
    return Number.isInteger(dia) && dia >= 1 && dia <= 28;
}

// true si la fecha tiene el formato 'YYYY-MM-DD' (el de los campos de fecha). Las reglas de fechas (no futura,
// mes no cerrado) comparan ese texto: otro formato que la base también acepta (ej. '2026-1-5') las saltaría
function esFecha(fecha) {
    return /^\d{4}-\d{2}-\d{2}$/.test(String(fecha));
}

// true si la fecha ('YYYY-MM-DD') es posterior a hoy: no se registran movimientos que aún no ocurrieron
function esFechaFutura(fecha) {
    return String(fecha) > hoy();
}

module.exports = { responder, rechazar, leerCampos, leerMotivo, leerPersonaNueva, esMonto, PERIODO, esDiaVencimiento, esFecha, esFechaFutura };

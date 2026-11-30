const planPagoModel = require('../models/planPagoModel');
const { responder, rechazar, leerMotivo, esFechaFutura } = require('./respuesta');
const { hoy } = require('../utils/fecha');
const { sumarMesesFecha } = require('../services/planPago');
const objPlanPagoModel = new planPagoModel();

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const MESES_PRIMERA_CUOTA = 3;   // la primera cuota vence, a más tardar, 3 meses después de hoy

// Cierres posibles de un plan activo (services/planPago.js)
const CIERRES = ['anulado', 'incumplido'];

// Condiciones del plan en la aprobación (también las usa la vista previa). Devuelve el mensaje de error o null.
function validarPlan(b) {
    if (!(Number(b.cuota_mensual) > 0)) {
        return 'Indique cuánto pagará de más cada mes (la cuota del plan)';
    }
    if (!FECHA.test(b.fecha_primera_cuota || '') || b.fecha_primera_cuota < hoy()) {
        return 'La primera cuota del plan debe vencer hoy o una fecha futura';
    }
    if (b.fecha_primera_cuota > sumarMesesFecha(hoy(), MESES_PRIMERA_CUOTA)) {
        return 'La primera cuota debe vencer dentro de los próximos ' + MESES_PRIMERA_CUOTA + ' meses';
    }
    return null;
}

module.exports = {
    obtenerPlanes: (req, res) => {
        responder(res, objPlanPagoModel.ObtenerPlanes(req.idCondominio));
    },
    // Administrador o tesorero
    solicitarPlan: (req, res) => {
        let motivo = String(req.body.motivo || '').trim();
        let fecha = req.body.fecha_solicitud || hoy();
        if (!Number(req.body.id_departamento)) {
            return rechazar(res, 'Elija el departamento que pide el plan de pagos');
        }
        if (motivo === '') {
            return rechazar(res, 'Escriba el motivo de la solicitud');
        }
        if (!FECHA.test(fecha) || esFechaFutura(fecha)) {
            return rechazar(res, 'La fecha de la solicitud no puede ser posterior a hoy');
        }
        responder(res, objPlanPagoModel.Solicitar(req.idCondominio, {
            id_departamento: Number(req.body.id_departamento), motivo: motivo.slice(0, 300), fecha_solicitud: fecha, id_usuario: req.usuario.id_usuario
        }).then((nueva) => nueva.id_solicitud));
    },
    // Solo el administrador (verificación antes de aprobar)
    vistaPreviaAprobacion: (req, res) => {
        let error = validarPlan(req.body);
        if (error) {
            return rechazar(res, error);
        }
        responder(res, objPlanPagoModel.VistaPrevia(req.idCondominio, {
            id_solicitud: req.body.id_solicitud, cuota_mensual: Number(req.body.cuota_mensual), fecha_primera_cuota: req.body.fecha_primera_cuota
        }));
    },
    aprobarSolicitud: (req, res) => {
        let b = req.body;
        let error = validarPlan(b);
        if (error) {
            return rechazar(res, error);
        }
        responder(res, objPlanPagoModel.Aprobar(req.idCondominio, {
            id_solicitud: b.id_solicitud, numero_acta: String(b.numero_acta || '').trim().slice(0, 50) || null,
            cuota_mensual: Number(b.cuota_mensual), fecha_primera_cuota: b.fecha_primera_cuota, id_usuario: req.usuario.id_usuario
        }));
    },
    // Convenio imprimible de un plan
    obtenerConvenio: (req, res) => {
        responder(res, objPlanPagoModel.ObtenerConvenio(req.idCondominio, Number(req.query.id)));
    },
    // Anular un plan aprobado por error o darlo por incumplido
    cerrarPlan: (req, res) => {
        let motivo = leerMotivo(req.body);
        if (!CIERRES.includes(req.body.tipo)) {
            return rechazar(res, 'Indique si el plan se anula o se da por incumplido');
        }
        if (motivo === '') {
            return rechazar(res, 'Indique el motivo');
        }
        responder(res, objPlanPagoModel.Cerrar(req.idCondominio, {
            id_plan_pago: Number(req.body.id_plan_pago), tipo: req.body.tipo, motivo: motivo.slice(0, 200), id_usuario: req.usuario.id_usuario
        }));
    },
    rechazarSolicitud: (req, res) => {
        let motivo = leerMotivo(req.body);
        if (motivo === '') {
            return rechazar(res, 'Indique el motivo del rechazo');
        }
        responder(res, objPlanPagoModel.Rechazar(req.idCondominio, {
            id_solicitud: req.body.id_solicitud, motivo: motivo.slice(0, 200), id_usuario: req.usuario.id_usuario
        }));
    }
};

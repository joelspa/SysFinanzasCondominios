const planPagoModel = require('../models/planPagoModel');
const { responder, rechazar, leerMotivo, esFechaFutura } = require('./respuesta');
const { hoy } = require('../utils/fecha');
const objPlanPagoModel = new planPagoModel();

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

// Cuotas acordadas en la aprobación (también lo usa la vista previa). Devuelve el mensaje de error o null.
function validarPlan(b) {
    let cuotas = Number(b.cuotas);
    if (!Number.isInteger(cuotas) || cuotas < 1 || cuotas > 60) {
        return 'El plan de pagos debe tener entre 1 y 60 cuotas';
    }
    if (!FECHA.test(b.fecha_primera_cuota || '')) {
        return 'Indique cuándo vence la primera cuota del plan';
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
        if (!Number(req.body.id_cargo)) {
            return rechazar(res, 'Elija el cargo que el propietario no puede pagar de una vez');
        }
        if (motivo === '') {
            return rechazar(res, 'Escriba el motivo de la solicitud');
        }
        if (!FECHA.test(fecha) || esFechaFutura(fecha)) {
            return rechazar(res, 'La fecha de la solicitud no puede ser posterior a hoy');
        }
        responder(res, objPlanPagoModel.Solicitar(req.idCondominio, {
            id_cargo: Number(req.body.id_cargo), motivo: motivo.slice(0, 300), fecha_solicitud: fecha, id_usuario: req.usuario.id_usuario
        }).then((nueva) => nueva.id_solicitud));
    },
    // Solo el administrador (verificación antes de aprobar)
    vistaPreviaAprobacion: (req, res) => {
        let error = validarPlan(req.body);
        if (error) {
            return rechazar(res, error);
        }
        responder(res, objPlanPagoModel.VistaPrevia(req.idCondominio, {
            id_solicitud: req.body.id_solicitud, cuotas: Number(req.body.cuotas), fecha_primera_cuota: req.body.fecha_primera_cuota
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
            cuotas: Number(b.cuotas), fecha_primera_cuota: b.fecha_primera_cuota, id_usuario: req.usuario.id_usuario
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

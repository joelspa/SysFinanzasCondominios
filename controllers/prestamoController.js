const prestamoModel = require('../models/prestamoModel');
const { responder, rechazar, leerMotivo, esFechaFutura } = require('./respuesta');
const objPrestamoModel = new prestamoModel();

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const hoy = () => new Date().toLocaleDateString('en-CA');

// Plan de devolución de la aprobación (también lo usa la vista previa). Devuelve el mensaje de error o null.
function validarPlan(b) {
    let cuotas = Number(b.cuotas_devolucion);
    if (!Number.isInteger(cuotas) || cuotas < 1 || cuotas > 60) {
        return 'El plan de devolución debe tener entre 1 y 60 cuotas';
    }
    if (!FECHA.test(b.fecha_inicio_devolucion || '')) {
        return 'Indique cuándo vence la primera cuota de devolución';
    }
    return null;
}

module.exports = {
    obtenerPrestamos: (req, res) => {
        responder(res, objPrestamoModel.ObtenerPrestamos(req.idCondominio));
    },
    // Administrador o tesorero
    solicitarPrestamo: (req, res) => {
        let motivo = String(req.body.motivo || '').trim();
        let fecha = req.body.fecha_solicitud || hoy();
        if (!Number(req.body.id_cargo)) {
            return rechazar(res, 'Elija el cargo que el propietario no puede pagar');
        }
        if (motivo === '') {
            return rechazar(res, 'Escriba el motivo de la solicitud');
        }
        if (!FECHA.test(fecha) || esFechaFutura(fecha)) {
            return rechazar(res, 'La fecha de la solicitud no puede ser posterior a hoy');
        }
        responder(res, objPrestamoModel.Solicitar(req.idCondominio, {
            id_cargo: Number(req.body.id_cargo), motivo: motivo.slice(0, 300), fecha_solicitud: fecha, id_usuario: req.usuario.id_usuario
        }).then((nueva) => nueva.id_solicitud));
    },
    // Solo el administrador (verificación antes de aprobar)
    vistaPreviaAprobacion: (req, res) => {
        let error = validarPlan(req.body);
        if (error) {
            return rechazar(res, error);
        }
        responder(res, objPrestamoModel.VistaPrevia(req.idCondominio, {
            id_solicitud: req.body.id_solicitud, cuotas_devolucion: Number(req.body.cuotas_devolucion),
            fecha_inicio_devolucion: req.body.fecha_inicio_devolucion
        }));
    },
    aprobarSolicitud: (req, res) => {
        let b = req.body;
        let error = validarPlan(b);
        if (error) {
            return rechazar(res, error);
        }
        if (!FECHA.test(b.vencimiento_redistribucion || '') || b.vencimiento_redistribucion < hoy()) {
            return rechazar(res, 'El vencimiento de los cargos de redistribución debe ser hoy o una fecha futura');
        }
        responder(res, objPrestamoModel.Aprobar(req.idCondominio, {
            id_solicitud: b.id_solicitud, numero_acta: String(b.numero_acta || '').trim().slice(0, 50) || null,
            cuotas_devolucion: Number(b.cuotas_devolucion), fecha_inicio_devolucion: b.fecha_inicio_devolucion,
            vencimiento_redistribucion: b.vencimiento_redistribucion, id_usuario: req.usuario.id_usuario
        }));
    },
    rechazarSolicitud: (req, res) => {
        let motivo = leerMotivo(req.body);
        if (motivo === '') {
            return rechazar(res, 'Indique el motivo del rechazo');
        }
        responder(res, objPrestamoModel.Rechazar(req.idCondominio, {
            id_solicitud: req.body.id_solicitud, motivo: motivo.slice(0, 200), id_usuario: req.usuario.id_usuario
        }));
    }
};

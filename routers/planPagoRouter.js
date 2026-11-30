const express = require('express');
const router = express.Router();
const controller = require('../controllers/planPagoController');
const { soloAdmin } = require('../middlewares/sesion');

// Registrar una solicitud o imprimir un convenio: administrador o tesorero.
// Verificar, aprobar, rechazar, anular o dar por incumplido: solo el administrador.
router.get('/obtenerPlanes', controller.obtenerPlanes);
router.get('/obtenerConvenio', controller.obtenerConvenio);
router.post('/solicitarPlan', controller.solicitarPlan);
router.post('/vistaPreviaAprobacion', soloAdmin, controller.vistaPreviaAprobacion);
router.post('/aprobarSolicitud', soloAdmin, controller.aprobarSolicitud);
router.post('/rechazarSolicitud', soloAdmin, controller.rechazarSolicitud);
router.post('/cerrarPlan', soloAdmin, controller.cerrarPlan);

module.exports = router;

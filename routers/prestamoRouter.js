const express = require('express');
const router = express.Router();
const controller = require('../controllers/prestamoController');
const { soloAdmin } = require('../middlewares/sesion');

// Registrar una solicitud: administrador o tesorero. Verificar, aprobar o rechazar: solo el administrador.
router.get('/obtenerPrestamos', controller.obtenerPrestamos);
router.post('/solicitarPrestamo', controller.solicitarPrestamo);
router.post('/vistaPreviaAprobacion', soloAdmin, controller.vistaPreviaAprobacion);
router.post('/aprobarSolicitud', soloAdmin, controller.aprobarSolicitud);
router.post('/rechazarSolicitud', soloAdmin, controller.rechazarSolicitud);

module.exports = router;

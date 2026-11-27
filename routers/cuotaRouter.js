const express = require('express');
const router = express.Router();
const controller = require('../controllers/cuotaController');
const { soloAdmin } = require('../middlewares/sesion');

// Emitir: administrador o tesorero. Anular y cerrar: solo el administrador.
router.get('/obtenerCuotas', controller.obtenerCuotas);
router.get('/obtenerDetalle', controller.obtenerDetalle);
router.post('/previsualizar', controller.previsualizar);
router.post('/emitirCuota', controller.emitirCuota);
router.post('/anularCuota', soloAdmin, controller.anularCuota);
router.post('/cerrarCuota', soloAdmin, controller.cerrarCuota);

module.exports = router;

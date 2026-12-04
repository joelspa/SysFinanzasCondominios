const express = require('express');
const router = express.Router();
const controller = require('../controllers/reporteController');
const { soloAdmin } = require('../middlewares/sesion');

// Cerrar un mes: administrador o tesorero. Reabrirlo: solo el administrador.
router.get('/obtenerMensual', controller.obtenerMensual);
router.post('/cerrarMes', controller.cerrarMes);
router.post('/reabrirMes', soloAdmin, controller.reabrirMes);

module.exports = router;

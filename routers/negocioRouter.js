const express = require('express');
const router = express.Router();
const controller = require('../controllers/negocioController');
const { soloAdmin } = require('../middlewares/sesion');

// Solo el administrador ve el rendimiento de todo el negocio
router.get('/obtenerRendimiento', soloAdmin, controller.obtenerRendimiento);

module.exports = router;

const express = require('express');
const router = express.Router();
const controller = require('../controllers/resumenController');

// Administrador y tesorero (cada uno ve solo los condominios que puede usar)
router.get('/obtenerResumen', controller.obtenerResumen);

module.exports = router;

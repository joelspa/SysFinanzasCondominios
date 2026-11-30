const express = require('express');
const router = express.Router();
const controller = require('../controllers/indexController');

router.get(['/', '/login', '/resumen', '/negocio', '/ayuda', '/departamento', '/departamento/ficha', '/departamento/certificado',
    '/propietario', '/cargo', '/cuota', '/cuota/nueva', '/cuota/detalle', '/plan-pago', '/plan-pago/convenio', '/ingreso',
    '/ingreso/comprobante', '/egreso', '/egreso/comprobante', '/caja', '/reporte', '/cargo/avisos', '/configuracion', '/usuario'], controller.get);

// Pantallas que cambiaron de lugar: los enlaces guardados siguen funcionando
//   Residentes pasó a llamarse Propietarios (fase 9)
//   Personas se registra ahora dentro de Propietarios y Condominios está en Configuración (fase 13)
router.get('/residente', (req, res) => res.redirect('/propietario'));
router.get('/persona', (req, res) => res.redirect('/propietario'));
router.get('/condominio', (req, res) => res.redirect('/configuracion#condominios'));

module.exports = router;

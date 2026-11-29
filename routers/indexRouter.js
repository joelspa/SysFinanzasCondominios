const express = require('express');
const router = express.Router();
const controller = require('../controllers/indexController');

router.get(['/', '/login', '/resumen', '/negocio', '/condominio', '/ayuda', '/persona', '/departamento', '/departamento/ficha', '/propietario',
    '/cargo', '/cuota', '/cuota/nueva', '/cuota/detalle', '/plan-pago', '/ingreso', '/ingreso/comprobante', '/egreso', '/egreso/comprobante', '/caja', '/reporte', '/cargo/avisos', '/configuracion', '/usuario'], controller.get);

// La pantalla Residentes pasó a llamarse Propietarios (fase 9): los enlaces guardados siguen funcionando
router.get('/residente', (req, res) => res.redirect('/propietario'));

module.exports = router;

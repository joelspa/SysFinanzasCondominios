const resumenModel = require('../models/resumenModel');
const { responder } = require('./respuesta');
const objResumenModel = new resumenModel();

module.exports = {
    // Resumen ejecutivo de todos los condominios que puede ver el usuario
    obtenerResumen: (req, res) => {
        responder(res, objResumenModel.ObtenerResumen(req.usuario));
    }
};

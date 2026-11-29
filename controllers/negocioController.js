const negocioModel = require('../models/negocioModel');
const { responder } = require('./respuesta');
const { hoy } = require('../utils/fecha');
const { PERIODOS, rangoDePeriodo } = require('../utils/periodo');
const objNegocioModel = new negocioModel();

module.exports = {
    // Rendimiento de todos los condominios en un período (?periodo=mes|3m|12m|anio|anio_anterior; si no, 12 meses)
    obtenerRendimiento: (req, res) => {
        let clave = PERIODOS.includes(req.query.periodo) ? req.query.periodo : '12m';
        let rango = rangoDePeriodo(clave, hoy());
        responder(res, objNegocioModel.ObtenerRendimiento(rango).then((datos) => ({ ...datos, Rango: { clave, ...rango } })));
    }
};

const reporteModel = require('../models/reporteModel');
const { responder, rechazar, leerMotivo, PERIODO } = require('./respuesta');
const objReporteModel = new reporteModel();

module.exports = {
    obtenerMensual: (req, res) => {
        let periodo = req.query.periodo || '';
        if (!PERIODO.test(periodo)) {
            return rechazar(res, 'Seleccione el mes del reporte');
        }
        responder(res, objReporteModel.ObtenerMensual(req.idCondominio, periodo));
    },
    cerrarMes: (req, res) => {
        let periodo = req.body.periodo || '';
        if (!PERIODO.test(periodo)) {
            return rechazar(res, 'Seleccione el mes que quiere cerrar');
        }
        responder(res, objReporteModel.CerrarMes(req.idCondominio, periodo, req.usuario.id_usuario));
    },
    reabrirMes: (req, res) => {
        let periodo = req.body.periodo || '';
        let motivo = leerMotivo(req.body);
        if (!PERIODO.test(periodo)) {
            return rechazar(res, 'Seleccione el mes que quiere reabrir');
        }
        if (motivo === '') {
            return rechazar(res, 'Indique el motivo de la reapertura');
        }
        responder(res, objReporteModel.ReabrirMes(req.idCondominio, periodo, motivo, req.usuario.id_usuario));
    }
};

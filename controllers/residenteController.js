const residenteModel = require('../models/residenteModel');
const { responder, leerCampos, leerPersonaNueva } = require('./respuesta');
const objResidenteModel = new residenteModel();

const CAMPOS = ['id_departamento', 'id_persona', 'fecha_inicio', 'fecha_fin', 'estado'];

module.exports = {
    obtenerResidentes: (req, res) => {
        responder(res, objResidenteModel.ObtenerResidentes(req.idCondominio, req.usuario.rol === 'admin'));
    },
    guardarResidente: (req, res) => {
        let data = {
            id_residente: req.body.id_residente, ...leerCampos(req.body, CAMPOS),
            confirmar_copropiedad: req.body.confirmar_copropiedad === true, todas: req.usuario.rol === 'admin'
        };
        if (data.id_residente == 0) {
            data.persona_nueva = leerPersonaNueva(req.body);
            responder(res, objResidenteModel.GuardarResidente(req.idCondominio, data).then((nuevo) => nuevo.id_residente));
        } else {
            responder(res, objResidenteModel.ActualizarResidente(req.idCondominio, data));
        }
    },
    eliminarResidente: (req, res) => {
        responder(res, objResidenteModel.EliminarResidente(req.idCondominio, { id_residente: req.body.id_residente }));
    }
};
